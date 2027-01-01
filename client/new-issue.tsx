import { useRpc } from "@getpaseo/plugin/client";
import { Icon, ScrollView, TextInput, useToast } from "@getpaseo/plugin/client/react-native";
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { KeyboardAvoidingView, Pressable, Text, View } from "react-native";
import { type Card, createCardRpc, type DraftStatus } from "../shared/board";
import { Button, dashed, DraftBadge, errorMessage, GREEN, IconButton, inputStyle, PriorityTag, type Theme, TypeTag } from "./controls";
import { useEscape } from "./escape";
import { MenuButton } from "./filter-bar";
import { AttachmentThumbs, canAttach, useAttachments } from "./images";
import { Menu, type MenuOption, useMenu } from "./menu";
import type { PaseoProject } from "./paseo-types";
import { RepoIcon } from "./repo-icon";
import { useAgentPicker } from "./start-agent";
import { type BoardCard, boardCard, type BoardRepo, cardRef } from "./use-boards";
import { isWeb } from "./web";

const FILL = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;

type Sent = { id: number; text: string; repo: string; card?: BoardCard; error?: string };

// A chat for new issues: type, send, done. Each message becomes an issue right
// away and an agent writes it up after that, so there are no fields to fill in.
// You pick the project first, each time it opens: a wrong guess would go unnoticed.
// Stays mounted while closed, so what you typed is still there when you return.
export function NewIssue({
  theme,
  compact,
  open,
  targets,
  boardId,
  drafts,
  onClose: close,
  onCreated,
  onOpen,
}: {
  theme: Theme;
  compact: boolean;
  open: boolean;
  // Repos the issue can go to.
  targets: BoardRepo[];
  boardId: string | null;
  drafts: Map<string, DraftStatus>;
  onClose(): void;
  onCreated(project: PaseoProject, card: Card): void;
  onOpen(key: string): void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const createCard = useRpc(createCardRpc);
  const rootRef = useRef<View>(null);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const nextId = useRef(0);
  const menu = useMenu(rootRef);
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [pickedLabels, setLabels] = useState<string[]>([]);
  const [pickedType, setType] = useState<string | null>(null);
  const [pickedPriority, setPriority] = useState<string | null>(null);
  const [sent, setSent] = useState<Sent[]>([]);
  const attachments = useAttachments(open, toast.error, { text: true, drop: true });
  const chosen = targets.find((t) => t.project.projectId === picked);
  // Hooks need a project before there is a choice; nothing can be sent until then.
  const target = chosen ?? targets[0];
  const { project, repo, fields } = target;
  // A choice made for one repo may not exist in the next.
  const has = (options: { name: string }[], name: string | null) => (options.some((o) => o.name === name) ? name : null);
  const type = has(fields.types, pickedType);
  const priority = has(fields.priorities, pickedPriority);
  const labels = pickedLabels.filter((name) => fields.labels.some((label) => label.name === name));
  const picker = useAgentPicker(project.projectRootPath);
  // Sending before the agents are known would leave the issue as you typed it.
  const waiting = !picker.config && !picker.query.isError && (picker.query.isPending || !!picker.query.data?.loading);
  const ready = !!chosen && text.trim() !== "" && !waiting;
  const agentName = picker.config?.provider.startsWith("claude") ? "Claude" : "the agent";
  const onClose = () => {
    setPicked(null);
    close();
  };
  useEscape(onClose, open);

  const patch = (id: number, change: Partial<Sent>) => setSent((list) => list.map((item) => (item.id === id ? { ...item, ...change } : item)));
  const send = async () => {
    if (!ready) return;
    const id = nextId.current++;
    setSent((list) => [...list, { id, text: text.trim(), repo: repo.nameWithOwner }]);
    const input = {
      repo: repo.nameWithOwner,
      boardId,
      text,
      files: attachments.files,
      images: attachments.images,
      type,
      priority,
      labels,
      fields,
      project: { projectId: project.projectId, projectRootPath: project.projectRootPath },
      config: picker.config ? { ...picker.config } : null,
    };
    // The next idea can be typed while this one is being saved.
    setText("");
    setLabels([]);
    setType(null);
    setPriority(null);
    attachments.clear();
    try {
      const card = boardCard(await createCard(input), repo, project);
      patch(id, { card });
      onCreated(project, card);
      void queryClient.invalidateQueries({ queryKey: ["drafts"] });
      if (!card.onBoard) toast.error(`Created ${cardRef(card)}, but couldn't add it to this GitHub project.`);
    } catch (error) {
      patch(id, { error: errorMessage(error) });
      toast.error(`Couldn't create the issue: ${errorMessage(error)}`);
      // Back in the field, unless you're already typing the next one.
      setText((current) => current || input.text);
      setLabels((current) => (current.length > 0 ? current : input.labels));
      setType((current) => current ?? input.type);
      setPriority((current) => current ?? input.priority);
      attachments.restore({ images: input.images, files: input.files });
    }
  };

  if (!open) return null;

  const muted = { color: theme.colors.foregroundMuted, fontSize: 13, lineHeight: 19 };
  const projects = [...targets].sort((a, b) => a.project.projectDisplayName.localeCompare(b.project.projectDisplayName));
  const auto = { value: "", label: picker.config ? `Let ${agentName} decide` : "None", icon: <Icon name="Sparkles" size={16} color={theme.colors.foregroundMuted} /> };
  const menus: Record<string, { options: MenuOption[]; selected: string[]; multiple?: boolean; onSelect(value: string): void }> = {
    project: {
      options: projects.map(({ project }) => ({
        value: project.projectId,
        label: project.projectDisplayName,
        icon: <RepoIcon project={project} name={project.projectDisplayName} />,
      })),
      selected: [project.projectId],
      onSelect: setPicked,
    },
    type: {
      options: [auto, ...fields.types.map((t) => ({ value: t.name, label: t.name, icon: <TypeTag type={t} /> }))],
      selected: [type ?? ""],
      onSelect: (value) => setType(value || null),
    },
    priority: {
      options: [auto, ...fields.priorities.map((p) => ({ value: p.name, label: p.name, icon: <PriorityTag priority={p} /> }))],
      selected: [priority ?? ""],
      onSelect: (value) => setPriority(value || null),
    },
    labels: {
      options: fields.labels.map(({ name, color }) => ({ value: name, label: name, color: `#${color}` })),
      selected: labels,
      multiple: true,
      onSelect: (value) => setLabels(labels.includes(value) ? labels.filter((name) => name !== value) : [...labels, value]),
    },
  };
  // What is left open, and so up to the agent.
  const left = [fields.types.length > 0 && !type && "type", fields.priorities.length > 0 && !priority && "priority", fields.labels.length > 0 && labels.length === 0 && "labels"].filter((part) => part !== false);
  const openMenu = menu.menu ? menus[menu.menu.id] : undefined;

  return (
    <View ref={rootRef} style={{ ...FILL, zIndex: 10, alignItems: "center", justifyContent: "center", padding: compact ? 0 : 24 }}>
      <Pressable accessibilityLabel="Close the new issue" onPress={onClose} style={{ ...FILL, backgroundColor: "rgba(0, 0, 0, 0.45)" }} />
      <View
        accessibilityLabel="New issue"
        style={{
          width: "100%",
          maxWidth: 720,
          height: "100%",
          maxHeight: compact ? undefined : 600,
          overflow: "hidden",
          borderRadius: compact ? 0 : 14,
          borderWidth: compact ? 0 : 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface0,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: 16,
            paddingVertical: 12,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.border,
          }}
        >
          <Text style={{ flex: 1, color: theme.colors.foreground, fontSize: 15, fontWeight: "600" }}>New issue</Text>
          <IconButton theme={theme} icon="X" size={16} accessibilityLabel="Close" onPress={onClose} />
        </View>
        {!chosen ? (
          <ProjectTiles theme={theme} compact={compact} targets={projects} onPick={setPicked} />
        ) : (
          <KeyboardAvoidingView enabled={!isWeb} behavior="padding" style={{ flex: 1, minHeight: 0 }}>
            <ScrollView
              ref={scrollRef}
              onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
              style={{ flex: 1 }}
              contentContainerStyle={{ flexGrow: 1, gap: 16, padding: 16 }}
              keyboardShouldPersistTaps="handled"
            >
              {sent.length === 0 ? (
                <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 6, padding: 16 }}>
                  <Text style={{ color: theme.colors.foreground, fontSize: 16, fontWeight: "600" }}>What's on your mind?</Text>
                  <Text style={{ ...muted, maxWidth: 400, textAlign: "center" }}>
                    {picker.config || waiting
                      ? `Your message is saved as an issue right away. Then ${agentName} reads the code and writes the title and description.`
                      : "No agent is ready on this host, so the issue is saved as you type it."}
                  </Text>
                </View>
              ) : (
                sent.map((item) => <Message key={item.id} theme={theme} item={item} draft={item.card && drafts.get(item.card.key)} onOpen={onOpen} />)
              )}
            </ScrollView>
            <View style={{ padding: 12, borderTopWidth: 1, borderTopColor: theme.colors.border }}>
              <View style={{ gap: 8, padding: 8, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.surface1 }}>
                {attachments.images.length + attachments.files.length > 0 ? (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, padding: 6 }}>
                    <AttachmentThumbs theme={theme} attachments={attachments} />
                  </View>
                ) : null}
                <TextInput
                  accessibilityLabel="Your issue"
                  value={text}
                  onChangeText={setText}
                  multiline
                  autoFocus
                  placeholder="Describe your idea or what's wrong"
                  placeholderTextColor={theme.colors.foregroundMuted}
                  onKeyPress={(event) => {
                    // Enter sends, as in a chat; Shift+Enter, and Enter on a phone, starts a new line.
                    const { key, shiftKey, isComposing } = event.nativeEvent as { key: string; shiftKey?: boolean; isComposing?: boolean };
                    if (!isWeb || compact || key !== "Enter" || shiftKey || isComposing) return;
                    event.preventDefault();
                    void send();
                  }}
                  style={[
                    { height: Math.min(180, Math.max(48, 12 + 21 * text.split("\n").length)), padding: 6, color: theme.colors.foreground, fontSize: 15, lineHeight: 21, textAlignVertical: "top" },
                    isWeb ? ({ outlineStyle: "none" } as object) : null,
                  ]}
                />
                <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                  {canAttach ? (
                    <IconButton theme={theme} icon="Paperclip" size={16} accessibilityLabel="Add images or text files" onPress={attachments.pick} />
                  ) : null}
                  <MenuButton theme={theme} icon={<RepoIcon project={project} name={project.projectDisplayName} size={14} />} label={project.projectDisplayName} accessibilityLabel="Project" onOpen={(button) => menu.open("project", button)} />
                  {fields.types.length > 0 ? (
                    <MenuButton theme={theme} icon="Shapes" label={type ?? "Add type"} accessibilityLabel="Type (optional)" active={!!type} onOpen={(button) => menu.open("type", button)} />
                  ) : null}
                  {fields.priorities.length > 0 ? (
                    <MenuButton theme={theme} icon="Flag" label={priority ?? "Add priority"} accessibilityLabel="Priority (optional)" active={!!priority} onOpen={(button) => menu.open("priority", button)} />
                  ) : null}
                  {fields.labels.length > 0 ? (
                    <MenuButton
                      theme={theme}
                      icon="Tag"
                      label={labels.length > 0 ? labels.join(", ") : "Add label"}
                      accessibilityLabel="Labels (optional)"
                      active={labels.length > 0}
                      onOpen={(button) => menu.open("labels", button)}
                    />
                  ) : null}
                  <View style={{ marginLeft: "auto" }}>
                    <Button theme={theme} label="Create" icon="ArrowUp" accessibilityLabel="Create the issue" color={GREEN} disabled={!ready} onPress={() => void send()} />
                  </View>
                </View>
              </View>
              {picker.config && left.length > 0 ? (
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingTop: 8 }}>
                  <Icon name="Sparkles" size={12} color={theme.colors.foregroundMuted} />
                  <Text style={{ flexShrink: 1, color: theme.colors.foregroundMuted, fontSize: 12 }}>
                    Not filled in? {agentName === "Claude" ? "Claude" : "The agent"} picks the {left.join(", ").replace(/, ([^,]*)$/, " and $1")}.
                  </Text>
                </View>
              ) : null}
            </View>
          </KeyboardAvoidingView>
        )}
        {attachments.over ? (
          <View style={{ ...FILL, pointerEvents: "none", padding: 12, backgroundColor: theme.colors.surface0, opacity: 0.95 }}>
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 10, ...dashed(theme.colors.accent, { radius: 12 }) }}>
              <Icon name="Paperclip" size={24} color={theme.colors.accent} />
              <Text style={{ color: theme.colors.foreground, fontSize: 15, fontWeight: "600" }}>Drop images or text files here</Text>
            </View>
          </View>
        ) : null}
      </View>
      {menu.menu && openMenu ? <Menu theme={theme} menu={menu.menu} {...openMenu} onClose={menu.close} /> : null}
    </View>
  );
}

// The first step: every project as a tile with its icon. Typing narrows them down and Enter takes the first.
function ProjectTiles({ theme, compact, targets, onPick }: { theme: Theme; compact: boolean; targets: BoardRepo[]; onPick(projectId: string): void }) {
  const [query, setQuery] = useState("");
  const wanted = query.trim().toLowerCase();
  const shown = targets.filter(({ project, repo }) => `${project.projectDisplayName} ${repo.nameWithOwner}`.toLowerCase().includes(wanted));
  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <View style={{ gap: 14, paddingHorizontal: compact ? 16 : 20, paddingTop: compact ? 16 : 20 }}>
        <Text style={{ color: theme.colors.foreground, fontSize: 18, fontWeight: "600" }}>Select project</Text>
        <TextInput
          accessibilityLabel="Search projects"
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => wanted && shown.length > 0 && onPick(shown[0].project.projectId)}
          placeholder="Search projects"
          placeholderTextColor={theme.colors.foregroundMuted}
          // On a phone the keyboard would cover the tiles.
          autoFocus={!compact}
          style={inputStyle(theme)}
        />
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 14, padding: compact ? 16 : 20, paddingTop: 14 }} keyboardShouldPersistTaps="handled">
        {shown.length === 0 ? <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>No project found</Text> : null}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          {shown.map(({ project, repo }) => (
            <Pressable
              key={project.projectId}
              accessibilityRole="button"
              accessibilityLabel={`Select ${project.projectDisplayName}`}
              onPress={() => onPick(project.projectId)}
              style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
                flexBasis: compact ? "46%" : "30%",
                flexGrow: 1,
                // A last row with room to spare doesn't stretch its tiles.
                maxWidth: compact ? "48.5%" : "32.3%",
                minWidth: 0,
                alignItems: "center",
                gap: 10,
                paddingHorizontal: 10,
                paddingVertical: 18,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: hovered ? theme.colors.accent : theme.colors.border,
                backgroundColor: pressed || hovered ? theme.colors.surface2 : theme.colors.surface1,
              })}
            >
              <RepoIcon project={project} name={project.projectDisplayName} size={36} />
              <View style={{ maxWidth: "100%", alignItems: "center", gap: 2 }}>
                <Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "500" }} numberOfLines={1}>
                  {project.projectDisplayName}
                </Text>
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }} numberOfLines={1}>
                  {repo.nameWithOwner}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

function Message({ theme, item, draft, onOpen }: { theme: Theme; item: Sent; draft?: DraftStatus; onOpen(key: string): void }) {
  const { card, error } = item;
  return (
    <View style={{ gap: 8 }}>
      <View style={{ alignSelf: "flex-end", maxWidth: "85%", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, backgroundColor: theme.colors.surface2 }}>
        <Text style={{ color: theme.colors.foreground, fontSize: 14, lineHeight: 20 }} selectable>
          {item.text}
        </Text>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
        <Icon
          name={error ? "TriangleAlert" : card ? "CircleCheck" : "Clock"}
          size={14}
          color={error ? theme.colors.statusDanger : card ? theme.colors.statusSuccess : theme.colors.foregroundMuted}
        />
        <Text style={{ flexShrink: 1, color: theme.colors.foregroundMuted, fontSize: 13 }}>
          {error ? `Not created: ${error}` : card ? `Created ${cardRef(card)}` : `Saving to ${item.repo}…`}
        </Text>
        {draft ? <DraftBadge theme={theme} draft={draft} long /> : null}
        {card ? <Button theme={theme} label="Open" accessibilityLabel={`Open ${cardRef(card)}`} onPress={() => onOpen(card.key)} /> : null}
      </View>
    </View>
  );
}
