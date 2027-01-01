import { useRpc } from "@getpaseo/plugin/client";
import { Icon, ScrollView, TextInput, useToast } from "@getpaseo/plugin/client/react-native";
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { KeyboardAvoidingView, Pressable, Text, View } from "react-native";
import { type Card, createCardRpc, type DraftStatus } from "../shared/board";
import { Button, DraftBadge, errorMessage, IconButton, type Theme } from "./controls";
import { MenuButton } from "./filter-bar";
import { AttachmentThumbs, canAttach, useAttachments } from "./images";
import { Menu, useMenu } from "./menu";
import type { PaseoProject } from "./paseo-types";
import { useAgentPicker } from "./start-agent";
import { type BoardCard, boardCard, type BoardRepo, cardRef } from "./use-boards";
import { isWeb, useEscape } from "./web";

const FILL = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;

type Sent = { id: number; text: string; repo: string; card?: BoardCard; error?: string };

// A chat for new issues: type, send, done. Each message becomes an issue right
// away and an agent writes it up after that, so there are no fields to fill in.
// Stays mounted while closed, so what you typed is still there when you return.
export function NewIssue({
  theme,
  compact,
  open,
  targets,
  boardId,
  defaultProjectId,
  drafts,
  onClose,
  onPickProject,
  onCreated,
  onOpen,
}: {
  theme: Theme;
  compact: boolean;
  open: boolean;
  // Repos the issue can go to.
  targets: BoardRepo[];
  boardId: string | null;
  defaultProjectId?: string;
  drafts: Map<string, DraftStatus>;
  onClose(): void;
  onPickProject(projectId: string): void;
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
  const [sent, setSent] = useState<Sent[]>([]);
  const attachments = useAttachments(open, toast.error, { text: true });
  const target = targets.find((t) => t.project.projectId === (picked ?? defaultProjectId)) ?? targets[0];
  const { project, repo, fields } = target;
  // A label picked for one repo may not exist in the next.
  const labels = pickedLabels.filter((name) => fields.labels.some((label) => label.name === name));
  const picker = useAgentPicker(project.projectRootPath);
  // Sending before the agents are known would leave the issue as you typed it.
  const waiting = !picker.config && !picker.query.isError && (picker.query.isPending || !!picker.query.data?.loading);
  const ready = text.trim() !== "" && !waiting;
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
      labels,
      fields,
      project: { projectId: project.projectId, projectRootPath: project.projectRootPath },
      config: picker.config ? { ...picker.config } : null,
    };
    // The next idea can be typed while this one is being saved.
    setText("");
    setLabels([]);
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
      attachments.restore({ images: input.images, files: input.files });
    }
  };

  if (!open) return null;

  const muted = { color: theme.colors.foregroundMuted, fontSize: 13, lineHeight: 19 };
  const menus = {
    project: {
      options: targets.map((t) => ({ value: t.project.projectId, label: t.project.projectDisplayName })),
      selected: [project.projectId],
      onSelect: (value: string) => {
        setPicked(value);
        onPickProject(value);
      },
    },
    labels: {
      options: fields.labels.map(({ name, color }) => ({ value: name, label: name, color: `#${color}` })),
      selected: labels,
      multiple: true,
      onSelect: (value: string) => setLabels(labels.includes(value) ? labels.filter((name) => name !== value) : [...labels, value]),
    },
  };
  const openMenu = menu.menu ? menus[menu.menu.id as keyof typeof menus] : undefined;

  return (
    <View ref={rootRef} style={{ ...FILL, zIndex: 10, alignItems: "center", justifyContent: "center", padding: compact ? 0 : 24 }}>
      <Pressable accessibilityLabel="Close the new issue" onPress={onClose} style={{ ...FILL, backgroundColor: "rgba(0, 0, 0, 0.45)" }} />
      <View
        accessibilityLabel="New issue"
        style={{
          width: "100%",
          maxWidth: 680,
          height: "100%",
          maxHeight: compact ? undefined : 560,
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
                    ? "Your message is saved as an issue right away. Then the agent reads the code and fills in the title, description, type, priority and labels."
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
                <MenuButton theme={theme} icon="Folder" label={project.projectDisplayName} accessibilityLabel="Project" onOpen={(button) => menu.open("project", button)} />
                {fields.labels.length > 0 ? (
                  <MenuButton
                    theme={theme}
                    icon="Tag"
                    label={labels.length > 0 ? labels.join(", ") : "Label"}
                    accessibilityLabel="Labels (optional)"
                    active={labels.length > 0}
                    onOpen={(button) => menu.open("labels", button)}
                  />
                ) : null}
                <View style={{ marginLeft: "auto" }}>
                  <Button theme={theme} label="Create" icon="ArrowUp" accessibilityLabel="Create the issue" primary disabled={!ready} onPress={() => void send()} />
                </View>
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>
      </View>
      {menu.menu && openMenu ? <Menu theme={theme} menu={menu.menu} {...openMenu} onClose={menu.close} /> : null}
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
