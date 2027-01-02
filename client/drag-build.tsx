import { type AgentRef, usePaseo } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/react-native";
import { useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { BoardColumn } from "../shared/columns";
import type { AgentConfig } from "../shared/start-agent";
import { Button, CheckBox, errorMessage, GREEN, type Theme } from "./controls";
import { Dialog } from "./dialog";
import { useMenu } from "./menu";
import { AgentButtons, agentChoices, lastBuild, savedAgent, useAgentPicker, useResumeBuild, useStartBuild } from "./start-agent";
import { type BoardCard, cardRef } from "./use-boards";
import type { Prefs } from "./use-prefs";

type Asking = { card: BoardCard; to: BoardColumn } & (
  // `build` is the chat to go on with, `goesOn` that there is work to go on with at all.
  { what: "start"; build: string | null; goesOn: boolean } | { what: "stop"; agents: readonly AgentRef[] }
);

export const hasOpenPull = (card: BoardCard) => !!card.pull && card.pull.state !== "merged";

// Dragging an issue to In progress says that work on it goes on, so that can start a builder
// too, or wake the one that stopped. Asks the first time, or every time, as you like. Dragging
// it away from a builder at work always asks.
export function useDragBuild({ theme, boardId, prefs, updatePrefs, building, setStarting, move }: {
  theme: Theme;
  boardId: string | null;
  prefs: Prefs;
  updatePrefs(patch: Partial<Prefs>): void;
  // The builders at work, by the link of their issue.
  building: ReadonlyMap<string, readonly AgentRef[]>;
  setStarting(change: (urls: readonly string[]) => readonly string[]): void;
  move(card: BoardCard, to: BoardColumn): void;
}) {
  const paseo = usePaseo();
  const toast = useToast();
  const startBuild = useStartBuild(boardId);
  const resumeBuild = useResumeBuild(boardId);
  const [asking, setAsking] = useState<Asking | null>(null);

  const start = async ({ card, to, build, goesOn }: Extract<Asking, { what: "start" }>, config: () => Promise<AgentConfig> | AgentConfig) => {
    const arrived = () => setStarting((urls) => urls.filter((url) => url !== card.url));
    setStarting((urls) => [...urls, card.url]);
    if (card.column !== "in-progress" || to.role !== "in-progress") move(card, to);
    try {
      if (goesOn) await resumeBuild(card, build, await config());
      else await startBuild(card, await config());
      toast.show(goesOn ? `Went on with the build for ${cardRef(card)}.` : `Started the build for ${cardRef(card)}.`);
      // By then Paseo knows the agent is at work.
      setTimeout(arrived, 3_000);
      return true;
    } catch (error) {
      arrived();
      toast.error(goesOn ? `Couldn't go on with the build for ${cardRef(card)}: ${errorMessage(error)}` : `Moved ${cardRef(card)}, but couldn't start the build: ${errorMessage(error)}`);
      return false;
    }
  };

  const stop = useMutation({
    mutationFn: async ({ agents }: Extract<Asking, { what: "stop" }>) => {
      // Plugins have no plain stop. This opens the chat again, which ends what it was doing and keeps what was said.
      for (const agent of agents) await paseo.agents.ref(agent).reload();
    },
    onSuccess: (_result, { card, to }) => {
      setAsking(null);
      toast.show(`Stopped the build for ${cardRef(card)}.`);
      move(card, to);
    },
    onError: (error) => toast.error(`Couldn't stop the build: ${errorMessage(error)}`),
  });

  const planFor = async (card: BoardCard, to: BoardColumn) => {
    const build = await lastBuild(paseo, card.url).catch(() => null);
    return { what: "start" as const, card, to, build, goesOn: build !== null || hasOpenPull(card) };
  };

  return {
    asking: asking !== null,
    // You chose it from a menu, so this doesn't ask. Answers whether it started.
    async run(card: BoardCard, to: BoardColumn) {
      return start(await planFor(card, to), () => savedAgent(paseo, card.project.projectRootPath, prefs));
    },
    // A card with a builder at work stays in progress until that stops, so this asks. Otherwise it just moves.
    moveAway(card: BoardCard, to: BoardColumn) {
      const agents = building.get(card.url);
      if (agents && card.column === "in-progress" && to.role !== "in-progress") setAsking({ what: "stop", card, to, agents });
      else move(card, to);
    },
    // `busy`: it is still being written up, or has a start of its own planned.
    async drop(card: BoardCard, to: BoardColumn, busy: boolean) {
      if (to.role !== "in-progress" || !(card.column === "todo" || card.column === "in-review")) return this.moveAway(card, to);
      if (busy) return move(card, to);
      // With a pull request that is ready it can't just move: without a builder it belongs in review.
      const stays = card.column === "in-review" && hasOpenPull(card) && card.pull!.state !== "draft";
      if (prefs.dragBuild === "never" && !stays) return move(card, to);
      const plan = await planFor(card, to);
      if (prefs.dragBuild === "always") void start(plan, () => savedAgent(paseo, card.project.projectRootPath, prefs));
      else setAsking(plan);
    },
    dialog:
      asking?.what === "start" ? (
        <AskBuild
          key={asking.card.key}
          theme={theme}
          card={asking.card}
          to={asking.to.title}
          goesOn={asking.goesOn}
          hasChat={asking.build !== null}
          onlyWithBuild={asking.card.column === "in-review" && hasOpenPull(asking.card) && asking.card.pull!.state !== "draft"}
          // The card never left its column.
          onClose={() => setAsking(null)}
          onChoose={(config, remember) => {
            setAsking(null);
            if (remember) updatePrefs({ dragBuild: config ? "always" : "never" });
            if (config) void start(asking, () => config);
            else move(asking.card, asking.to);
          }}
        />
      ) : asking ? (
        <Dialog
          theme={theme}
          title="Stop the build?"
          onClose={() => setAsking(null)}
          footer={
            <>
              <Button theme={theme} label="Keep building" disabled={stop.isPending} onPress={() => setAsking(null)} />
              <Button theme={theme} label={stop.isPending ? "Stopping…" : "Stop build"} icon="Square" primary disabled={stop.isPending} onPress={() => stop.mutate(asking)} />
            </>
          }
        >
          <Text style={{ color: theme.colors.foreground, fontSize: 14, lineHeight: 20 }}>
            An agent is working on <Text style={{ fontWeight: "600" }}>{asking.card.title}</Text>. Until it stops, the card stays in progress.
          </Text>
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13, lineHeight: 19 }}>
            {asking.to.role === "done" ? "Stopping it also closes the issue." : `Stopping it moves the card to ${asking.to.title}${asking.to.role === "todo" && asking.card.behind === "in-review" ? ", but as its pull request is open, it then shows in review" : ""}.`} The chat and the work so far stay, so you can go on later.
          </Text>
        </Dialog>
      ) : null,
  };
}

function AskBuild({ theme, card, to, goesOn, hasChat, onlyWithBuild, onClose, onChoose }: {
  theme: Theme;
  card: BoardCard;
  to: string;
  goesOn: boolean;
  hasChat: boolean;
  // It can't just move.
  onlyWithBuild: boolean;
  onClose(): void;
  onChoose(config: AgentConfig | null, remember: boolean): void;
}) {
  const rootRef = useRef<View>(null);
  const menu = useMenu(rootRef);
  const picker = useAgentPicker(card.project.projectRootPath);
  const [remember, setRemember] = useState(true);
  return (
    <Dialog
      theme={theme}
      title={goesOn ? "Continue the build?" : "Start the build too?"}
      rootRef={rootRef}
      menu={menu}
      menus={agentChoices(picker)}
      onClose={onClose}
      footer={
        <>
          {onlyWithBuild ? <Button theme={theme} label="Cancel" onPress={onClose} /> : <Button theme={theme} label="Only move" onPress={() => onChoose(null, remember)} />}
          <Button
            theme={theme}
            label={goesOn ? "Continue build" : "Start build"}
            icon="Hammer"
            color={GREEN}
            disabled={!picker.config}
            onPress={() => {
              picker.remember();
              onChoose(picker.config!, remember);
            }}
          />
        </>
      }
    >
      <Text style={{ color: theme.colors.foreground, fontSize: 14, lineHeight: 20 }}>
        <Text style={{ fontWeight: "600" }}>{card.title}</Text> {onlyWithBuild ? "has an open pull request, so it is only in progress while an agent works on it." : `moves to ${to}.`}{" "}
        {hasChat ? "The agent that built it can go on where it stopped." : goesOn ? "An agent can go on with the work in its pull request." : "An agent can start on it right away."}
      </Text>
      {hasChat ? null : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          <AgentButtons theme={theme} picker={picker} onOpen={menu.open} />
        </View>
      )}
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: remember }}
        aria-checked={remember}
        accessibilityLabel="Remember my choice"
        onPress={() => setRemember(!remember)}
        style={{ flexDirection: "row", alignItems: "flex-start", gap: 10, paddingVertical: 4 }}
      >
        <View style={{ paddingTop: 1 }}>
          <CheckBox theme={theme} checked={remember} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: theme.colors.foreground, fontSize: 13, lineHeight: 18 }}>Remember my choice</Text>
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, lineHeight: 17 }}>You can change it in the board settings.</Text>
        </View>
      </Pressable>
    </Dialog>
  );
}
