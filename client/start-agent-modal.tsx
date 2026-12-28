import type { PaseoAgentConfig, PaseoApi } from "./paseo-types";
import { usePaseo, useSettings } from "@getpaseo/plugin/client";
import { Modal, TextInput, useToast } from "@getpaseo/plugin/client/react-native";
import { SettingsCard, SettingsSelect } from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Text, View } from "react-native";
import { boardSettings, type Card } from "../shared/board";
import { type AgentConfig, startAgent } from "../shared/start-agent";
import { runAtLabel, schedulePresets } from "../shared/time";
import { Button, errorMessage, inputStyle, ScheduleBadge, type Theme } from "./controls";
import { ImageAttachments, useImages } from "./images";
import { type BoardCard, cardRef, useScheduleActions, useSchedules } from "./use-boards";

const NOW = "now";

// "build" goes straight to a pull request; "discuss" talks the issue through first.
export type AgentGoal = "build" | "discuss";
const GOALS: { value: AgentGoal; label: string }[] = [
  { value: "build", label: "Build it" },
  { value: "discuss", label: "Discuss first" },
];

export function agentPrompt(card: Card, repo: string, goal: AgentGoal = "build"): string {
  const deliver = `ommit your work and open a pull request whose description includes "Closes #${card.number}".`;
  if (goal === "discuss") {
    return [
      `Let's discuss GitHub issue #${card.number} in ${repo}: ${card.title}`,
      "The issue is attached.",
      "",
      "Don't change anything yet. Read the issue and the code it touches, then tell me briefly:",
      "- whether the issue is still relevant",
      "- how you would approach it, and what the alternatives are",
      "- what you need me to decide",
      "",
      `Wait for my go-ahead before you build anything. After that, c${deliver}`,
    ].join("\n");
  }
  return [
    `Work on GitHub issue #${card.number} in ${repo}: ${card.title}`,
    "The issue is attached.",
    "",
    "When you're done:",
    `C${deliver}`,
  ].join("\n");
}

type Choice = { value: string; label: string };
type AgentOption = Choice & { config: PaseoAgentConfig; thinking: Choice[]; defaultThinking?: string };

// ponytail: hand-picked "provider/model", in menu order; edit when a new model ships.
const PINNED_MODELS = ["claude/claude-fable-5-1", "claude/claude-opus-5-5", "codex/gpt-6-astra", "codex/gpt-5.6-sol"];

type Model = NonNullable<Awaited<ReturnType<PaseoApi["providers"]["snapshot"]>>["entries"][number]["models"]>[number];

const thinkingOf = (model: Model | undefined) => ({
  thinking: (model?.thinkingOptions ?? []).map((option) => ({ value: option.id, label: option.label })),
  defaultThinking: model?.defaultThinkingOptionId ?? model?.thinkingOptions?.find((option) => option.isDefault)?.id,
});

// Your Paseo agent profiles (they carry mode and feature settings), then the
// pinned models no profile already covers, in PINNED_MODELS order.
async function loadAgentOptions(paseo: PaseoApi, cwd: string) {
  const [{ config }, { entries }] = await Promise.all([paseo.config.get(), paseo.providers.snapshot({ cwd })]);
  const ready = entries.filter((entry) => entry.enabled !== false && entry.status === "ready");
  const readyIds = new Set(ready.map((entry) => entry.provider));
  const models = new Map<string, { entry: (typeof ready)[number]; model: Model }>(
    ready.flatMap((entry) => (entry.models ?? []).map((model) => [`${entry.provider}/${model.id}`, { entry, model }])),
  );
  const profiles = (config.agentProfiles ?? [])
    .filter((profile) => readyIds.has(profile.provider))
    .map((profile) => {
      const key = profile.model ? `${profile.provider}/${profile.model}` : profile.provider;
      const { thinking, defaultThinking } = thinkingOf(models.get(key)?.model);
      return {
        key,
        value: `profile:${profile.id}`,
        label: profile.name,
        config: {
          provider: key,
          modeId: profile.modeId,
          thinkingOptionId: profile.thinkingOptionId,
          featureValues: profile.featureValues,
        },
        thinking,
        defaultThinking: profile.thinkingOptionId ?? defaultThinking,
      };
    });
  const pinned = PINNED_MODELS.filter((key) => models.has(key) && !profiles.some((p) => p.key === key)).map((key) => {
    const { entry, model } = models.get(key)!;
    return {
      key,
      value: `model:${key}`,
      label: `${entry.label ?? entry.provider} · ${model.label}`,
      config: { provider: key },
      ...thinkingOf(model),
    };
  });
  // Profiles for unpinned models go last.
  const rank = (key: string) => (PINNED_MODELS.includes(key) ? PINNED_MODELS.indexOf(key) : PINNED_MODELS.length);
  const options: AgentOption[] = [...profiles, ...pinned].sort((a, b) => rank(a.key) - rank(b.key));
  return { options, loading: entries.some((entry) => entry.status === "loading") };
}

// Agent and thinking level for a new agent in `cwd`, defaulting to the last ones started.
export function useAgentPicker(cwd: string) {
  const paseo = usePaseo();
  const settings = useSettings(boardSettings);
  const query = useQuery({
    queryKey: ["agents", cwd],
    queryFn: () => loadAgentOptions(paseo, cwd),
    refetchInterval: (query) => (query.state.data?.loading ? 2_000 : false),
  });
  const [pickedAgent, setAgent] = useState<string | null>(null);
  const [pickedThinking, setThinking] = useState<string | null>(null);

  const options = query.data?.options ?? [];
  const saved = settings.status === "ready" ? settings.values : null;
  const agent = options.find((o) => o.value === (pickedAgent ?? saved?.agent)) ?? options[0];
  // A level the new model doesn't have falls back to its default.
  const thinking =
    agent?.thinking.find((t) => t.value === (pickedThinking ?? saved?.thinking))?.value ??
    agent?.defaultThinking ??
    agent?.thinking[0]?.value;
  const config = agent && (thinking ? { ...agent.config, thinkingOptionId: thinking } : agent.config);

  const remember = () => {
    if (settings.status !== "ready" || !agent) return;
    const values = { ...settings.values, agent: agent.value, thinking: thinking ?? settings.values.thinking };
    if (values.agent !== settings.values.agent || values.thinking !== settings.values.thinking) {
      void settings.save(values, settings.revision);
    }
  };

  return { query, options, agent, thinking, config, setAgent, setThinking, remember };
}

export function AgentPicker({ theme, picker }: { theme: Theme; picker: ReturnType<typeof useAgentPicker> }) {
  const { query, options, agent, thinking } = picker;
  if (!agent) {
    return (
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>
        {query.isError ? errorMessage(query.error) : query.isLoading || query.data?.loading ? "Loading agents…" : "No agents are ready on this host."}
      </Text>
    );
  }
  return (
    <SettingsCard>
      <SettingsSelect
        label="Agent"
        hint="Runs in a new worktree with this issue attached."
        value={agent.value}
        options={options}
        onValueChange={picker.setAgent}
      />
      {thinking ? (
        <SettingsSelect label="Thinking" value={thinking} options={agent.thinking} onValueChange={picker.setThinking} />
      ) : null}
    </SettingsCard>
  );
}

// Starts or schedules an agent on a card, from its tile, list row or detail view.
export function StartAgentModal({
  theme,
  card,
  reference,
  boardId,
  initialGoal,
  onClose,
  onStarted,
}: {
  theme: Theme;
  card: BoardCard;
  reference: string;
  boardId: string | null;
  initialGoal: AgentGoal;
  onClose(): void;
  onStarted(agentId: string, goal: AgentGoal): void;
}) {
  return (
    <Modal title={`Start agent on ${reference}`} open onOpenChange={(open) => !open && onClose()}>
      <Modal.Content>
        <Text style={{ color: theme.colors.foreground, fontSize: 16, fontWeight: "600", lineHeight: 22 }}>{card.title}</Text>
        <StartAgent theme={theme} card={card} boardId={boardId} initialGoal={initialGoal} onStarted={onStarted} onClose={onClose} />
      </Modal.Content>
    </Modal>
  );
}

function StartAgent({
  theme,
  card,
  boardId,
  initialGoal,
  onStarted,
  onClose,
}: {
  theme: Theme;
  card: BoardCard;
  boardId: string | null;
  initialGoal: AgentGoal;
  onStarted(agentId: string, goal: AgentGoal): void;
  onClose(): void;
}) {
  const paseo = usePaseo();
  const toast = useToast();
  const picker = useAgentPicker(card.project.projectRootPath);
  const [goal, setGoal] = useState(initialGoal);
  // Each goal keeps its own text, so switching back and forth loses no edits.
  const [prompts, setPrompts] = useState<Record<AgentGoal, string>>(() => ({
    build: agentPrompt(card, card.repo.nameWithOwner, "build"),
    discuss: agentPrompt(card, card.repo.nameWithOwner, "discuss"),
  }));
  const prompt = prompts[goal];
  const images = useImages(true, toast.error);
  const scheduled = useSchedules().get(card.key);
  const schedules = useScheduleActions((error) => toast.error(`Couldn't update the schedule: ${errorMessage(error)}`));
  // Fixed when the view opens, so "In 1 hour" doesn't drift while you type.
  const [presets] = useState(() => schedulePresets());
  const [when, setWhen] = useState(NOW);
  // A conversation needs you there, so only building can be scheduled.
  const runAt = goal === "build" ? presets.find((p) => p.at === when)?.at : undefined;

  const start = useMutation({
    mutationFn: (config: AgentConfig) => startAgent(paseo, { card, project: card.project, config, prompt, images: images.images }),
    onSuccess: (agentId) => {
      picker.remember();
      if (scheduled) schedules.cancel.mutate(scheduled);
      onStarted(agentId, goal);
    },
    onError: (error) => toast.error(`Couldn't start the agent: ${errorMessage(error)}`),
  });
  const schedule = (config: AgentConfig, at: string) => {
    const { projectId, projectRootPath } = card.project;
    const { key: _key, repo, project: _project, ...data } = card;
    schedules.create.mutate(
      { repo: repo.nameWithOwner, card: data, runAt: at, project: { projectId, projectRootPath }, config: { ...config }, prompt, boardId },
      {
        onSuccess: () => {
          picker.remember();
          toast.show(`${cardRef(card)} starts at ${runAtLabel(at)}.`);
          onClose();
        },
      },
    );
  };
  const { config } = picker;
  const muted = { color: theme.colors.foregroundMuted, fontSize: 12 };

  return (
    <View style={{ gap: 8 }}>
      {scheduled ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <ScheduleBadge theme={theme} schedule={scheduled} long />
          <View style={{ flex: 1 }} />
          <Button
            theme={theme}
            label={scheduled.error ? "Dismiss" : "Cancel"}
            accessibilityLabel={scheduled.error ? "Dismiss the failed schedule" : "Cancel the scheduled start"}
            disabled={schedules.cancel.isPending}
            onPress={() => schedules.cancel.mutate(scheduled)}
          />
        </View>
      ) : null}
      <SettingsCard>
        <SettingsSelect label="Goal" value={goal} options={GOALS} onValueChange={(value) => setGoal(value as AgentGoal)} />
      </SettingsCard>
      <AgentPicker theme={theme} picker={picker} />
      <TextInput
        accessibilityLabel="First message"
        value={prompt}
        onChangeText={(text) => setPrompts((current) => ({ ...current, [goal]: text }))}
        multiline
        style={inputStyle(theme, true)}
        placeholderTextColor={theme.colors.foregroundMuted}
      />
      <ImageAttachments theme={theme} images={images} />
      {goal === "build" ? (
        <SettingsCard>
          <SettingsSelect
            label="When"
            hint={runAt ? "Paseo starts the agent then, even with the app closed." : undefined}
            value={when}
            options={[{ value: NOW, label: "Now" }, ...presets.map((p) => ({ value: p.at, label: p.label }))]}
            onValueChange={setWhen}
          />
        </SettingsCard>
      ) : null}
      {runAt && images.images.length > 0 ? <Text style={muted}>Images aren't kept for scheduled starts.</Text> : null}
      <View style={{ flexDirection: "row" }}>
        {runAt ? (
          <Button
            theme={theme}
            label={schedules.create.isPending ? "Scheduling…" : scheduled ? "Reschedule" : "Schedule"}
            icon="Clock"
            primary
            disabled={!config || !prompt.trim() || schedules.create.isPending}
            onPress={() => config && schedule(config, runAt)}
          />
        ) : (
          <Button
            theme={theme}
            label={start.isPending ? "Starting…" : goal === "discuss" ? "Start discussion" : "Start agent"}
            icon={goal === "discuss" ? "MessageCircle" : "Play"}
            primary
            disabled={!config || !prompt.trim() || start.isPending}
            onPress={() => config && start.mutate(config)}
          />
        )}
      </View>
    </View>
  );
}
