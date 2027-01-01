import { openExternalUrl } from "@getpaseo/plugin/client";
import { copyText, ScrollView, TextInput, useToast } from "@getpaseo/plugin/client/react-native";
import { SettingsCard, SettingsSelect } from "@getpaseo/plugin/client/ui";
import { type ReactNode, type RefObject, useRef, useState } from "react";
import { KeyboardAvoidingView, Pressable, Text, View } from "react-native";
import { type CardPatch, COLUMNS, type ColumnId, type DraftStatus, type Fields, type Option, type Schedule } from "../shared/board";
import { timeAgo } from "../shared/time";
import { Button, DraftBadge, IconButton, inputStyle, LabelPill, ScheduleBadge, Skeleton, TaskProgress, type Theme } from "./controls";
import { useEscape } from "./escape";
import { IssueBody } from "./issue-body";
import { IssueChat, SkeletonLines, StartingChat, useIssueChats, useShownChat } from "./issue-chats";
import { PullRequests, usePulls } from "./pull-request";
import { RepoTag } from "./repo-icon";
import { useBuild, useDiscussion } from "./start-agent";
import type { PaseoProject } from "./paseo-types";
import { type BoardCard, repoName } from "./use-boards";
import { isWeb } from "./web";

const NONE = "none";
const FILL = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;

// From this width the fields get their own column beside the description.
const TWO_COLUMNS = 760;

// The size the window had last, so the next one doesn't start in the narrow layout.
let lastSize = { width: 0, height: 0 };
function useWindowSize() {
  const [size, setSize] = useState(lastSize);
  const set = (next: typeof lastSize) => {
    lastSize = next;
    setSize(next);
  };
  return [size, set] as const;
}

// An issue over the board: wide on a desktop, the whole surface on a phone.
// Drawn by the plugin because Paseo's own dialog is too narrow to read in.
export function CardDetail({
  theme,
  compact,
  card,
  fields,
  board,
  boardId,
  discuss,
  schedule,
  draft: writing,
  saving,
  onClose,
  onMove,
  onUpdate,
  onOpenLabels,
  onBuildStarted,
  onOpenAgent,
  onArchive,
}: {
  theme: Theme;
  compact: boolean;
  card: BoardCard;
  fields: Fields;
  // Name of the GitHub project behind the columns, if one is used.
  board: string | null;
  boardId: string | null;
  // Opened to talk about the issue.
  discuss: boolean;
  schedule?: Schedule;
  // Set while an agent writes up this new issue, or when that failed.
  draft?: DraftStatus;
  // A change is on its way to GitHub.
  saving: boolean;
  onClose(): void;
  onMove(column: ColumnId): void;
  // `onSaved` runs once GitHub has the change.
  onUpdate(patch: CardPatch, onSaved?: () => void): void;
  onOpenLabels(button: View | null): void;
  onBuildStarted(): void;
  onOpenAgent(agentId: string): void;
  onArchive(): void;
}) {
  const toast = useToast();
  const [{ width, height }, setSize] = useWindowSize();
  const [draft, setDraft] = useState<Draft | null>(null);
  // Asking whether an edit may be thrown away.
  const [discarding, setDiscarding] = useState(false);
  const labelsRef = useRef<View>(null);
  const wide = width >= TWO_COLUMNS;
  const padding = compact ? 16 : 32;
  const done = card.column === "done";
  const rootRef = useRef<View>(null);
  const branches = usePulls(card).data?.pulls.map((pull) => pull.branch) ?? [];
  const discussions = useIssueChats(card, "discuss", branches);
  const builds = useIssueChats(card, "build", branches);
  const { shown: discussion, pick: pickDiscussion } = useShownChat(discussions);
  const { shown: build, pick: pickBuild } = useShownChat(builds);
  const [picked, setTab] = useState<Tab>(discuss ? "discussion" : "details");
  const tabs = TABS.filter(({ id }) => id === "details" || (id === "build" ? build !== null : !done || discussion !== null));
  const tab = tabs.some(({ id }) => id === picked) ? picked : "details";
  // Until you choose, the discussion shows unless there is a message you didn't send.
  const [starting, setStarting] = useState<boolean | null>(null);
  const beingWritten = !!writing && !writing.error;
  const composer = useDiscussion({
    theme,
    compact,
    card,
    rootRef,
    active: tab === "discussion" && !draft,
    onStarted: (agentId) => {
      pickDiscussion(agentId);
      setStarting(false);
    },
  });
  const builder = useBuild({
    theme,
    card,
    boardId,
    rootRef,
    writing: beingWritten,
    built: build !== null,
    onShow: () => setTab("build"),
    onStarted: (agentId) => {
      pickBuild(agentId);
      setTab("build");
      onBuildStarted();
    },
  });
  const typed = composer.typed || builder.typed;
  const showDiscussion = discussion !== null && !(starting ?? composer.typed);
  const changed = !!draft && (draft.title.trim() !== draft.from.title || draft.body !== plainLines(draft.from.body));
  const stopEditing = () => {
    setDraft(null);
    setDiscarding(false);
  };
  // Leaving steps back one level: out of the editor first, then out of the issue.
  const leave = () => {
    if (!draft) onClose();
    else if (changed) setDiscarding(true);
    else stopEditing();
  };
  useEscape(leave);
  const saveDraft = () => {
    if (!draft) return;
    const body = draft.body === plainLines(draft.from.body) ? draft.from.body : draft.body;
    onUpdate({ edit: { title: draft.title.trim(), body, from: draft.from } }, stopEditing);
  };
  const copyLink = () =>
    copyText(card.url).then(
      () => toast.show("Link copied."),
      () => toast.error(`Couldn't copy the link: ${card.url}`),
    );
  const text = { color: theme.colors.foreground, fontSize: 13 };

  const title = beingWritten ? (
    <Skeleton theme={theme} width="55%" height={compact ? 22 : 26} />
  ) : (
    <Text
      style={{ color: theme.colors.foreground, fontSize: compact ? 19 : 24, fontWeight: "700", lineHeight: compact ? 26 : 32 }}
      // The chats need the room more.
      numberOfLines={tab === "details" ? undefined : compact ? 1 : 2}
      selectable
    >
      {card.title}
    </Text>
  );
  const body = beingWritten ? (
    <SkeletonLines theme={theme} widths={["92%", "78%", "85%", "40%"]} />
  ) : (
    <IssueBody theme={theme} body={card.body} disabled={saving} onToggle={(task) => onUpdate({ task })} />
  );
  const editor = draft ? (
    <View style={{ gap: 12 }}>
      <TextInput
        accessibilityLabel="Title"
        value={draft.title}
        onChangeText={(value) => setDraft({ ...draft, title: value })}
        editable={!saving}
        autoFocus
        style={{ ...inputStyle(theme), fontSize: 17, fontWeight: "600" }}
        placeholder="Title"
        placeholderTextColor={theme.colors.foregroundMuted}
      />
      <TextInput
        accessibilityLabel="Description"
        value={draft.body}
        onChangeText={(value) => setDraft({ ...draft, body: value })}
        editable={!saving}
        multiline
        // Fills what the header, title and buttons leave of the view.
        style={{ ...inputStyle(theme, true), height: Math.max(240, height - (compact ? 220 : 260)), lineHeight: 21 }}
        placeholder="Description (Markdown, optional)"
        placeholderTextColor={theme.colors.foregroundMuted}
      />
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        {discarding ? (
          <>
            <Text style={text}>Discard your changes?</Text>
            <Button theme={theme} label="Discard" icon="Trash2" onPress={stopEditing} />
            <Button theme={theme} label="Keep editing" primary onPress={() => setDiscarding(false)} />
          </>
        ) : (
          <>
            <Button
              theme={theme}
              label={saving ? "Saving…" : "Save"}
              icon="Check"
              primary
              disabled={saving || !changed || !draft.title.trim()}
              onPress={saveDraft}
            />
            <Button theme={theme} label="Cancel" disabled={saving} onPress={leave} />
          </>
        )}
      </View>
    </View>
  ) : null;
  const details = (
    <>
      {/* Hidden while editing: these leave the issue, and the draft with it. */}
      {!draft ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {!done ? <Button theme={theme} label="Close issue" icon="CircleCheck" onPress={() => onMove("done")} /> : null}
          <Button theme={theme} label="Archive" icon="Archive" onPress={onArchive} />
        </View>
      ) : null}
      {/* Otherwise the build button shows it. */}
      {done && schedule ? <ScheduleBadge theme={theme} schedule={schedule} long /> : null}

      <SettingsCard>
        <SettingsSelect
          label="Status"
          value={card.column}
          options={COLUMNS.map((column) => ({ value: column.id, label: column.title }))}
          onValueChange={(column) => column !== card.column && onMove(column)}
        />
        <OptionSelect
          label="Priority"
          options={fields.priorities}
          value={card.priority}
          disabled={saving}
          onChange={(priority) => onUpdate({ priority })}
        />
        <OptionSelect label="Type" options={fields.types} value={card.type} disabled={saving} onChange={(type) => onUpdate({ type })} />
      </SettingsCard>

      <Field theme={theme} label="Labels">
        <View ref={labelsRef} style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
          {card.labels.map((label) => (
            <LabelPill key={label.name} theme={theme} name={label.name} color={label.color} />
          ))}
          <IconButton
            theme={theme}
            icon="Plus"
            label={card.labels.length === 0 ? "Add" : undefined}
            accessibilityLabel="Change labels"
            onPress={() => onOpenLabels(labelsRef.current)}
          />
        </View>
      </Field>
      <Field theme={theme} label="Repo">
        <View style={{ flexDirection: "row" }}>
          <RepoTag theme={theme} project={card.project} name={repoName(card)} />
        </View>
      </Field>
      {board ? (
        <Field theme={theme} label="Project">
          <Text style={text}>{board}</Text>
        </Field>
      ) : null}
      {card.assignees.length > 0 ? (
        <Field theme={theme} label="Assignees">
          <Text style={text}>{card.assignees.map((login) => `@${login}`).join(", ")}</Text>
        </Field>
      ) : null}
      <Field theme={theme} label="Updated">
        <Text style={text}>{ago(card.updatedAt)}</Text>
      </Field>
      <Field theme={theme} label="Created">
        <Text style={text}>{ago(card.createdAt)}</Text>
      </Field>
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, lineHeight: 17 }}>
        {done
          ? "Archive hides this card with the kanban:archived label; the issue stays closed as completed."
          : "Archive closes the issue as not planned and hides it. Reopen it on GitHub to bring it back."}
      </Text>
    </>
  );

  const chat =
    tab === "build" && build ? (
      <>
        <PullRequests theme={theme} card={card} padding={12} />
        <IssueChat theme={theme} card={card} agentId={build} chats={builds} onPick={pickBuild} onOpen={onOpenAgent} />
      </>
    ) : showDiscussion ? (
      <IssueChat theme={theme} card={card} agentId={discussion} chats={discussions} onPick={pickDiscussion} onOpen={onOpenAgent} onNew={done ? undefined : () => setStarting(true)} />
    ) : beingWritten ? (
      // What you typed: the issue still holds it.
      <StartingChat theme={theme} text={card.body || card.title} />
    ) : (
      <>
        {discussion ? (
          <View style={{ flexDirection: "row", paddingHorizontal: 12, paddingTop: 8 }}>
            <IconButton theme={theme} icon="ArrowLeft" label="Back to the discussion" accessibilityLabel="Back to the discussion" onPress={() => setStarting(false)} />
          </View>
        ) : null}
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 6, padding: 16 }}>
          <Text style={{ color: theme.colors.foreground, fontSize: 16, fontWeight: "600" }}>Talk it through</Text>
          <Text style={{ maxWidth: 400, color: theme.colors.foregroundMuted, fontSize: 13, lineHeight: 19, textAlign: "center" }}>
            The agent reads the code and keeps the issue up to date with what you decide. Happy with it? Start the build.
          </Text>
        </View>
        {composer.field}
      </>
    );
  const heading = (
    <View style={{ gap: 10, paddingTop: compact ? 14 : 24 }}>
      <View style={{ paddingHorizontal: padding }}>{title}</View>
      <TabBar theme={theme} padding={padding} tabs={tabs} tab={tab} onChange={setTab} />
    </View>
  );

  return (
    <CardWindow
      theme={theme}
      compact={compact}
      label={`Issue ${card.number}`}
      rootRef={rootRef}
      // A stray click doesn't throw away what you typed for an agent.
      onPressOutside={() => !typed && leave()}
      onSize={setSize}
      overlay={composer.menu ?? builder.menu}
    >
      <HeaderRow theme={theme} padding={padding}>
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>#{card.number}</Text>
        <RepoTag theme={theme} project={card.project} name={repoName(card)} />
        <TaskProgress theme={theme} body={card.body} />
        {writing ? <DraftBadge theme={theme} draft={writing} /> : null}
        <View style={{ flex: 1 }} />
        {!draft && !beingWritten ? (
          <IconButton
            theme={theme}
            icon="Pencil"
            size={16}
            accessibilityLabel="Edit the title and description"
            onPress={() => {
              setTab("details");
              setDraft({ title: card.title, body: plainLines(card.body), from: { title: card.title, body: card.body } });
            }}
          />
        ) : null}
        <IconButton theme={theme} icon="Link" size={16} accessibilityLabel="Copy the GitHub link" onPress={copyLink} />
        <IconButton theme={theme} icon="ExternalLink" size={16} accessibilityLabel="Open on GitHub" onPress={() => void openExternalUrl(card.url)} />
        <IconButton theme={theme} icon="X" size={16} accessibilityLabel="Close" onPress={leave} />
      </HeaderRow>
      {wide ? (
        <View style={{ flex: 1, minHeight: 0, flexDirection: "row" }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            {editor ? null : heading}
            {editor || tab === "details" ? (
              <ScrollView key={card.key} style={{ flex: 1 }} contentContainerStyle={{ gap: 20, padding, paddingTop: 20, paddingBottom: 48 }}>
                {editor ?? (
                  <>
                    <PullRequests theme={theme} card={card} />
                    {body}
                  </>
                )}
              </ScrollView>
            ) : (
              <View style={{ flex: 1, minHeight: 0 }}>{chat}</View>
            )}
          </View>
          <ScrollView style={SIDEBAR(theme)} contentContainerStyle={{ gap: 16, padding: 20 }}>
            {done || draft ? null : builder.button}
            {details}
          </ScrollView>
        </View>
      ) : (
        // Keeps the chat field above the keyboard in the phone apps.
        <KeyboardAvoidingView enabled={!isWeb} behavior="padding" style={{ flex: 1, minHeight: 0 }}>
          {editor ? null : heading}
          {editor || tab === "details" ? (
            <ScrollView key={card.key} style={{ flex: 1 }} contentContainerStyle={{ gap: 16, padding, paddingBottom: 48 }}>
              {editor ?? (
                <>
                  <PullRequests theme={theme} card={card} />
                  {body}
                  <View style={{ height: 1, backgroundColor: theme.colors.border }} />
                  {details}
                </>
              )}
            </ScrollView>
          ) : (
            <View style={{ flex: 1, minHeight: 0 }}>{chat}</View>
          )}
          {done || draft || tab === "build" ? null : (
            <View style={{ padding: 12, borderTopWidth: 1, borderTopColor: theme.colors.border }}>{builder.button}</View>
          )}
        </KeyboardAvoidingView>
      )}
    </CardWindow>
  );
}

// The card of an issue that is still being created, so the window you typed it in
// turns into the card without a step in between.
export function PendingCard({ theme, compact, project, name, text, onClose }: { theme: Theme; compact: boolean; project: PaseoProject; name: string; text: string; onClose(): void }) {
  const [{ width }, setSize] = useWindowSize();
  const padding = compact ? 16 : 32;
  return (
    <CardWindow theme={theme} compact={compact} label="Creating the issue" onPressOutside={onClose} onSize={setSize}>
      <HeaderRow theme={theme} padding={padding}>
        <RepoTag theme={theme} project={project} name={name} />
        <Text style={{ flex: 1, color: theme.colors.foregroundMuted, fontSize: 13 }}>Creating the issue…</Text>
        <IconButton theme={theme} icon="X" size={16} accessibilityLabel="Close" onPress={onClose} />
      </HeaderRow>
      <View style={{ flex: 1, minHeight: 0, flexDirection: "row" }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ gap: 10, paddingTop: compact ? 14 : 24 }}>
            <View style={{ paddingHorizontal: padding }}>
              <Skeleton theme={theme} width="55%" height={compact ? 22 : 26} />
            </View>
            <TabBar theme={theme} padding={padding} tabs={TABS.slice(0, 2)} tab="discussion" />
          </View>
          <StartingChat theme={theme} text={text} />
        </View>
        {width >= TWO_COLUMNS ? (
          <View style={{ ...SIDEBAR(theme), gap: 20, padding: 20 }}>
            <Skeleton theme={theme} width="100%" height={44} />
            <SkeletonLines theme={theme} widths={["60%", "85%", "70%", "75%", "50%"]} />
          </View>
        ) : null}
      </View>
    </CardWindow>
  );
}

const SIDEBAR = (theme: Theme) => ({ flexGrow: 0, flexShrink: 0, width: 320, borderLeftWidth: 1, borderLeftColor: theme.colors.border });

// The window itself, over a dimmed board.
function CardWindow({
  theme,
  compact,
  label,
  rootRef,
  overlay,
  children,
  onPressOutside,
  onSize,
}: {
  theme: Theme;
  compact: boolean;
  label: string;
  rootRef?: RefObject<View | null>;
  // Menus, drawn over everything.
  overlay?: ReactNode;
  children: ReactNode;
  onPressOutside(): void;
  onSize(size: { width: number; height: number }): void;
}) {
  return (
    <View ref={rootRef} style={{ ...FILL, zIndex: 10, alignItems: "center", justifyContent: "center", padding: compact ? 0 : 24 }}>
      <Pressable accessibilityLabel="Close the issue" onPress={onPressOutside} style={{ ...FILL, backgroundColor: "rgba(0, 0, 0, 0.45)" }} />
      <View
        accessibilityLabel={label}
        onLayout={({ nativeEvent: { layout } }) => onSize({ width: layout.width, height: layout.height })}
        style={{
          width: "100%",
          maxWidth: 1120,
          height: "100%",
          overflow: "hidden",
          borderRadius: compact ? 0 : 14,
          borderWidth: compact ? 0 : 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface0,
        }}
      >
        {children}
      </View>
      {overlay}
    </View>
  );
}

function HeaderRow({ theme, padding, children }: { theme: Theme; padding: number; children: ReactNode }) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        paddingHorizontal: padding,
        paddingVertical: 12,
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.border,
      }}
    >
      {children}
    </View>
  );
}

const TABS = [
  { id: "details", label: "Details" },
  { id: "discussion", label: "Discussion" },
  { id: "build", label: "Build" },
] as const;
type Tab = (typeof TABS)[number]["id"];

function TabBar({ theme, padding, tabs, tab, onChange }: { theme: Theme; padding: number; tabs: readonly (typeof TABS)[number][]; tab: Tab; onChange?(tab: Tab): void }) {
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: "row", gap: 20, paddingHorizontal: padding, borderBottomWidth: 1, borderBottomColor: theme.colors.border }}>
      {tabs.map(({ id, label }) => (
        <Pressable
          key={id}
          accessibilityRole="tab"
          accessibilityLabel={label}
          accessibilityState={{ selected: tab === id }}
          onPress={() => onChange?.(id)}
          style={{ paddingVertical: 10, borderBottomWidth: 2, borderBottomColor: tab === id ? theme.colors.accent : "transparent" }}
        >
          <Text style={{ color: tab === id ? theme.colors.foreground : theme.colors.foregroundMuted, fontSize: 14, fontWeight: "500" }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

type Draft = { title: string; body: string; from: { title: string; body: string } };

// GitHub's web editor saves Windows line endings; a text field turns them into plain ones.
const plainLines = (body: string) => body.replaceAll("\r\n", "\n");

function ago(iso: string): string {
  const age = timeAgo(iso);
  if (age === "now") return "Just now";
  // Older dates come back as a date, not an age.
  return /^\d+[mhd]$/.test(age) ? `${age} ago` : age;
}

function Field({ theme, label, children }: { theme: Theme; label: string; children: ReactNode }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
      <Text style={{ width: 72, paddingVertical: 2, color: theme.colors.foregroundMuted, fontSize: 13 }}>{label}</Text>
      <View style={{ flex: 1, minWidth: 0, paddingVertical: 2 }}>{children}</View>
    </View>
  );
}

// A type or priority. Hidden when the repo has none to choose from.
function OptionSelect({
  label,
  options,
  value,
  disabled,
  onChange,
}: {
  label: string;
  options: readonly Option[];
  value: { name: string } | null;
  disabled?: boolean;
  onChange(name: string | null): void;
}) {
  if (options.length === 0) return null;
  return (
    <SettingsSelect
      label={label}
      value={value?.name ?? NONE}
      options={[{ value: NONE, label: "None" }, ...options.map(({ name }) => ({ value: name, label: name }))]}
      disabled={disabled}
      onValueChange={(name) => name !== (value?.name ?? NONE) && onChange(name === NONE ? null : name)}
    />
  );
}
