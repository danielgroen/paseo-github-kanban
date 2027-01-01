import { openExternalUrl, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import { Icon, Modal, ScrollView, useToast } from "@getpaseo/plugin/client/react-native";
import { useEffect, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { type CardPatch, COLUMNS, type ColumnId, type DraftStatus, type Schedule } from "../shared/board";
import { compareCards, type FilterId, matches, NO_FILTERS, SORTS, type SortId } from "../shared/filters";
import { type FieldId, fieldsFor, toggleHidden } from "../shared/fields";
import { LABELS } from "../shared/projects";
import { CardDetail } from "./card-detail";
import {
  Button,
  ColumnHeading,
  columnColor,
  DoneMenuButton,
  DraftBadge,
  errorMessage,
  GitHubIcon,
  GREEN,
  IconButton,
  LabelPill,
  LANE_COLOR,
  fieldsLabel,
  NewIssueTile,
  PriorityTag,
  ScheduleBadge,
  TaskProgress,
  type Theme,
  TypeTag,
} from "./controls";
import { type CardDrag, DragOverlay, Draggable, useCardDrag } from "./drag";
import { FILTER_IDS, FilterBar, filterOptions, MenuButton } from "./filter-bar";
import { ListView } from "./list-view";
import { Menu, type MenuOption, useMenu } from "./menu";
import { NewIssue } from "./new-issue";
import { RepoIcon } from "./repo-icon";
import type { AgentGoal } from "./start-agent";
import {
  type BoardCard,
  cardRef,
  repoName,
  useArchiveCard,
  useDrafts,
  useMoveCard,
  usePutCard,
  useSchedules,
  useUpdateCard,
} from "./use-boards";
import { useBoardData } from "./use-board-data";
import { usePrefs } from "./use-prefs";

// Narrower than this and a column scrolls out of view instead of squeezing its cards.
const MIN_COLUMN_WIDTH = 300;
const COLUMN_GAP = 12;
const BOARD_PADDING = 24;

type ViewMode = "board" | "list";

export function BoardSurface({ theme, layout, navigation }: PluginSurfaceProps) {
  const toast = useToast();
  const { prefs, ready: prefsReady, update: updatePrefs } = usePrefs();
  const { view, sort, filters, hidden } = prefs;
  const shows = (field: FieldId) => !hidden.includes(field);

  const { projects, gitHubBoards, boardId, boards } = useBoardData({ prefs, ready: prefsReady }, { poll: true, focus: true });
  const projectBoards = gitHubBoards.data?.boards ?? [];
  const boardUrl = projectBoards.find((b) => b.id === boardId)?.url;
  // Save the automatic choice, or a second project would send you back to labels.
  useEffect(() => {
    if (prefsReady && boardId && prefs.board === null) updatePrefs({ board: boardId });
  }, [prefsReady, boardId, prefs.board]);

  const schedules = useSchedules();
  const drafts = useDrafts(boards);
  const putCard = usePutCard(boardId ?? null);
  const move = useMoveCard(boardId ?? null, (error) => toast.error(`Couldn't move the card: ${errorMessage(error)}`));
  const archive = useArchiveCard(boardId ?? null, (error) => toast.error(`Couldn't archive the card: ${errorMessage(error)}`));
  const update = useUpdateCard(boardId ?? null, (error) => toast.error(`Couldn't save the change: ${errorMessage(error)}`));
  const drag = useCardDrag((card, column) => move.mutate({ card, column }));

  const [openCard, setOpenCard] = useState<string | null>(null);
  // Whether the open card was opened to start an agent.
  const [starting, setStarting] = useState(false);
  const openIssue = (key: string) => {
    setStarting(false);
    setOpenCard(key);
  };
  const startAgentOn = (key: string) => {
    setStarting(true);
    setOpenCard(key);
  };
  const [clearingDone, setClearingDone] = useState(false);
  const [creating, setCreating] = useState(false);
  const startCreating = boards.repos.length > 0 ? () => setCreating(true) : undefined;
  const [compactColumn, setCompactColumn] = useState<ColumnId>("todo");
  const menu = useMenu(drag.rootRef);
  const [boardWidth, setBoardWidth] = useState(0);

  const cards = useMemo(() => boards.cards.filter((card) => card.onBoard), [boards.cards]);
  // Open issues you'd otherwise lose sight of: they aren't in the chosen project.
  const elsewhere = boards.cards.filter((card) => !card.onBoard && card.column !== "done").length;
  // A project often covers a few of your repos; the rest would only fill the filters.
  const repos = useMemo(
    () =>
      boardId
        ? boards.repos.filter(({ repo: { nameWithOwner } }) =>
            filters.repos.includes(nameWithOwner) || cards.some((card) => card.repo.nameWithOwner === nameWithOwner))
        : boards.repos,
    [boardId, boards.repos, cards, filters.repos],
  );
  const options = useMemo(() => filterOptions(repos, cards), [repos, cards]);
  const shown = useMemo(() => cards.filter((card) => matches(card, filters)), [cards, filters]);
  const byColumn = useMemo(() => {
    const groups = new Map<ColumnId, BoardCard[]>(COLUMNS.map((c) => [c.id, []]));
    for (const card of shown) groups.get(card.column)!.push(card);
    for (const [column, cards] of groups) {
      // What was finished last matters more there than how urgent it was.
      cards.sort(compareCards(column === "done" && sort.by === "priority" ? { by: "updated", reverse: false } : sort));
    }
    return groups;
  }, [shown, sort]);

  const styles = useMemo(
    () => ({
      screen: { flex: 1, backgroundColor: theme.colors.surface0 },
      header: {
        flexDirection: "row" as const,
        flexWrap: "wrap" as const,
        alignItems: "center" as const,
        gap: 8,
        paddingHorizontal: layout.compact ? 16 : 24,
        paddingTop: layout.compact ? 12 : 20,
        paddingBottom: 12,
      },
      // On a phone a long board name is cut off instead of pushing the buttons down.
      titleBlock: layout.compact ? { flex: 1, minWidth: 0 } : { flexShrink: 1, gap: 2 },
      title: { color: theme.colors.foreground, fontSize: layout.compact ? 18 : 20, fontWeight: "600" as const },
      muted: { color: theme.colors.foregroundMuted, fontSize: 12 },
      spacer: { flex: 1 },
      message: { padding: layout.compact ? 16 : 24, gap: 12, alignItems: "flex-start" as const },
      messageText: { color: theme.colors.foregroundMuted, fontSize: 14 },
      notice: { color: theme.colors.foregroundMuted, fontSize: 12, paddingHorizontal: layout.compact ? 16 : 24, paddingBottom: 8 },
      columns: { gap: COLUMN_GAP, paddingHorizontal: BOARD_PADDING, paddingBottom: 16 },
      tabs: { flexGrow: 0, paddingHorizontal: 16 },
      tabsContent: { gap: 8, paddingBottom: 8 },
    }),
    [theme, layout.compact],
  );

  const toggleFilter = (id: FilterId, value: string) => {
    const picked = filters[id];
    updatePrefs({ filters: { ...filters, [id]: picked.includes(value) ? picked.filter((v) => v !== value) : [...picked, value] } });
  };

  const archiveKey = (key: string) => {
    const target = boards.cards.find((c) => c.key === key);
    if (target) archive.mutate(target);
  };
  const clearDone = () => {
    setClearingDone(false);
    const done = byColumn.get("done")!;
    for (const c of done) archive.mutate(c);
    toast.show(`Archived ${done.length} done ${done.length === 1 ? "card" : "cards"}.`);
  };

  const columnWidth = Math.max(
    MIN_COLUMN_WIDTH,
    Math.floor((boardWidth - 2 * BOARD_PADDING - (COLUMNS.length - 1) * COLUMN_GAP) / COLUMNS.length),
  );

  let body: React.ReactNode;
  if (projects.isError) {
    body = <Message styles={styles} text={errorMessage(projects.error)} />;
  } else if (projects.data && projects.data.length === 0) {
    body = <Message styles={styles} text="Add a git project in Paseo to see its GitHub issues here." />;
  } else if (gitHubBoards.isError && !gitHubBoards.data) {
    body = (
      <Message styles={styles} text={`Couldn't load your GitHub projects: ${errorMessage(gitHubBoards.error)}`}>
        <Button theme={theme} label="Try again" icon="RotateCw" onPress={() => gitHubBoards.refetch()} />
      </Message>
    );
  } else if (boards.repos.length === 0 && boards.failed.length > 0 && !boards.fetching) {
    body = (
      <Message styles={styles} text={errorMessage(boards.failed[0].error)}>
        <Button theme={theme} label="Try again" icon="RotateCw" onPress={() => boards.refetch()} />
      </Message>
    );
  } else if (!boards.ready || !projects.data) {
    body = <Message styles={styles} text="Loading issues…" />;
  } else if (view === "list") {
    body = (
      <ListView
        theme={theme}
        compact={layout.compact}
        byColumn={byColumn}
        schedules={schedules}
        openKey={openCard}
        onOpen={openIssue}
        onStartAgent={startAgentOn}
        onArchive={archiveKey}
        onDoneMenu={(button) => menu.open("done", button)}
        drafts={drafts}
        onCreate={startCreating}
        shows={shows}
      />
    );
  } else if (layout.compact) {
    body = (
      <>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs} contentContainerStyle={styles.tabsContent}>
          {COLUMNS.map((column) => (
            <ColumnTab
              key={column.id}
              theme={theme}
              column={column.id}
              title={column.title}
              count={byColumn.get(column.id)!.length}
              selected={compactColumn === column.id}
              dropping={drag.hover === column.id && drag.dragging?.card.column !== column.id}
              dropRef={drag.target(column.id)}
              onPress={() => setCompactColumn(column.id)}
            />
          ))}
        </ScrollView>
        <Column
          theme={theme}
          cards={byColumn.get(compactColumn)!}
          drafts={drafts}
          onCreate={compactColumn === "todo" ? startCreating : undefined}
          shows={shows}
          schedules={schedules}
          drag={drag}
          openKey={null}
          onOpen={openIssue}
          onStartAgent={startAgentOn}
          onArchive={archiveKey}
          compact
        />
      </>
    );
  } else {
    body = (
      <View ref={drag.viewportRef} style={{ flex: 1, minWidth: 0 }} onLayout={(e) => setBoardWidth(e.nativeEvent.layout.width)}>
        <ScrollView
          ref={drag.scrollerRef}
          horizontal
          // Touch would scroll the board away under a lifted card; a mouse can't.
          scrollEnabled={layout.platform === "web" || !drag.active}
          onScroll={(e) => drag.onScroll(e.nativeEvent.contentOffset.x)}
          scrollEventThrottle={16}
          style={{ flex: 1 }}
          contentContainerStyle={styles.columns}
        >
          {COLUMNS.map((column) => (
            <Column
              key={column.id}
              theme={theme}
              column={column.id}
              title={column.title}
              width={columnWidth}
              cards={byColumn.get(column.id)!}
              drafts={drafts}
              onCreate={column.id === "todo" ? startCreating : undefined}
              shows={shows}
              schedules={schedules}
              drag={drag}
              openKey={openCard}
              onOpen={openIssue}
              onStartAgent={startAgentOn}
              onArchive={archiveKey}
              onDoneMenu={(button) => menu.open("done", button)}
            />
          ))}
        </ScrollView>
      </View>
    );
  }

  const card = boards.cards.find((c) => c.key === openCard);
  const cardFields = boards.repos.find((r) => r.repo.nameWithOwner === card?.repo.nameWithOwner)?.fields;
  const updateCard = (patch: CardPatch, onSaved?: () => void) =>
    card && cardFields && update.mutate({ card, fields: cardFields, patch }, { onSuccess: onSaved });
  const agentStarted = (started: BoardCard, agentId: string, goal: AgentGoal = "build") => {
    setOpenCard(null);
    // Talking an issue through isn't work in progress yet.
    if (goal === "build") move.mutate({ card: started, column: "in-progress" });
    navigation?.openAgent({ agentId });
  };
  const openMenu = menuContent();
  function menuContent(): { options: MenuOption[]; selected: string[]; multiple?: boolean; onSelect(value: string): void; onClear?(): void } | null {
    const id = menu.menu?.id;
    const filterId = FILTER_IDS.find((f) => f === id);
    if (filterId) {
      return {
        options: options[filterId],
        selected: filters[filterId],
        multiple: true,
        onSelect: (value) => toggleFilter(filterId, value),
        onClear: () => updatePrefs({ filters: { ...filters, [filterId]: [] } }),
      };
    }
    if (id === "sort") {
      return {
        options: SORTS.map((s) => ({ value: s.id, label: s.label })),
        selected: [sort.by],
        onSelect: (value) => updatePrefs({ sort: { by: value as SortId, reverse: false } }),
      };
    }
    if (id === "done") {
      return {
        options: [{ value: "archive", label: "Archive all", icon: <Icon name="Archive" size={14} color={theme.colors.foregroundMuted} /> }],
        selected: [],
        onSelect: () => setClearingDone(true),
      };
    }
    if (id === "fields") {
      const fields = fieldsFor(view);
      return {
        options: fields.map((field) => ({ value: field.id, label: field.label })),
        selected: fields.map((field) => field.id).filter(shows),
        multiple: true,
        onSelect: (value) => updatePrefs({ hidden: toggleHidden(hidden, value) }),
      };
    }
    if (id === "board") {
      return {
        options: [
          ...projectBoards.map((b) => ({ value: b.id, label: b.owner ? `${b.title} (${b.owner})` : b.title })),
          { value: LABELS, label: "All issues, by kanban label" },
        ],
        selected: [boardId ?? LABELS],
        // Another project has other repos and labels, so filters would only hide its cards.
        onSelect: (value) => value !== (boardId ?? LABELS) && updatePrefs({ board: value, filters: NO_FILTERS }),
      };
    }
    if (id === "card-labels" && card && cardFields) {
      const on = card.labels.map((label) => label.name);
      return {
        options: cardFields.labels.map(({ name, color }) => ({ value: name, label: name, color: `#${color}` })),
        selected: on,
        multiple: true,
        // One change at a time, so an answer from GitHub never undoes a newer click.
        onSelect: (value) => !update.isPending && updateCard(on.includes(value) ? { removeLabel: value } : { addLabel: value }),
      };
    }
    return null;
  }
  // Some repos loaded and some didn't: say which and why, without hiding the rest.
  const skipped = boards.repos.length > 0 ? boards.failed : [];

  const canSwitch = boardId !== undefined && projectBoards.length > 0;
  const summary =
    boards.repos.length > 0 ? (
      <Text style={styles.muted}>
        {shown.length === cards.length ? shown.length : `${shown.length} of ${cards.length}`}{" "}
        {cards.length === 1 ? "issue" : "issues"} · {repos.length} {repos.length === 1 ? "repo" : "repos"}
        {elsewhere > 0 ? ` · ${elsewhere} open not on this board` : ""}
      </Text>
    ) : null;

  return (
    <View ref={drag.rootRef} style={styles.screen}>
      <View style={styles.header}>
        <View style={styles.titleBlock}>
          <View accessibilityLabel="GitHub issues" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <GitHubIcon size={layout.compact ? 18 : 20} color={theme.colors.foreground} />
            {layout.compact && canSwitch ? null : (
              <Text style={styles.title} numberOfLines={1}>
                Issues
              </Text>
            )}
            {canSwitch ? (
              <View style={{ flexShrink: 1, minWidth: 0 }}>
                <MenuButton
                  theme={theme}
                  icon={layout.compact ? undefined : "SquareKanban"}
                  label={projectBoards.find((b) => b.id === boardId)?.title ?? "All issues"}
                  accessibilityLabel="Switch board"
                  onOpen={(button) => menu.open("board", button)}
                />
              </View>
            ) : null}
          </View>
          {layout.compact ? null : summary}
        </View>
        {layout.compact ? null : <View style={styles.spacer} />}
        <Button
          theme={theme}
          icon="ExternalLink"
          label={layout.compact ? undefined : "Open on GitHub"}
          accessibilityLabel={boardUrl ? "Open this board on GitHub" : "Open your issues on GitHub"}
          disabled={boardId === undefined}
          onPress={() => void openExternalUrl(boardUrl ?? "https://github.com/issues")}
        />
        <Button
          theme={theme}
          // On a phone the board's name needs the room.
          label={layout.compact ? undefined : "New issue"}
          accessibilityLabel="New issue"
          icon="Plus"
          color={GREEN}
          disabled={!startCreating}
          onPress={() => startCreating?.()}
        />
        {layout.compact ? <View style={{ width: "100%" }}>{summary}</View> : null}
      </View>

      {skipped.length > 0 ? (
        <Text style={styles.notice} numberOfLines={2}>
          Couldn't load {skipped.map((f) => `${f.project.projectDisplayName} (${errorMessage(f.error)})`).join(", ")}.
        </Text>
      ) : null}

      {boards.repos.length > 0 ? (
        <FilterBar
          theme={theme}
          compact={layout.compact}
          filters={filters}
          sort={sort}
          options={options}
          trailing={
            <>
              <IconButton
                theme={theme}
                icon="RotateCw"
                accessibilityLabel={boards.fetching ? "Refreshing" : "Refresh from GitHub"}
                onPress={() => !boards.fetching && void boards.refetch()}
              />
              <ViewToggle theme={theme} view={view} onChange={(next) => updatePrefs({ view: next })} />
            </>
          }
          hiddenCount={fieldsFor(view).filter((field) => !shows(field.id)).length}
          onOpen={menu.open}
          onReverse={() => updatePrefs({ sort: { ...sort, reverse: !sort.reverse } })}
          onReset={() => updatePrefs({ filters: NO_FILTERS })}
        />
      ) : null}

      <View style={{ flex: 1, minHeight: 0 }}>{body}</View>

      {boards.repos.length > 0 ? (
        <NewIssue
          theme={theme}
          compact={layout.compact}
          open={creating}
          drafts={drafts}
          targets={boards.repos}
          boardId={boardId ?? null}
          onClose={() => setCreating(false)}
          onCreated={putCard}
          onOpen={(key) => {
            setCreating(false);
            openIssue(key);
          }}
        />
      ) : null}

      <Modal title="Archive all done cards" open={clearingDone} onOpenChange={setClearingDone}>
        <Modal.Content>
          <Text style={{ color: theme.colors.foreground, fontSize: 14, lineHeight: 20 }}>
            Hide the {byColumn.get("done")!.length} cards shown in Done? Each issue gets the kanban:archived label and stays closed as
            completed. Remove the label on GitHub to bring a card back.
          </Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button theme={theme} label="Archive all" icon="Archive" primary onPress={clearDone} />
            <Button theme={theme} label="Cancel" onPress={() => setClearingDone(false)} />
          </View>
        </Modal.Content>
      </Modal>

      {card && cardFields ? (
        <CardDetail
          key={card.key}
          theme={theme}
          compact={layout.compact}
          card={card}
          fields={cardFields}
          board={projectBoards.find((b) => b.id === boardId)?.title ?? null}
          schedule={schedules.get(card.key)}
          draft={drafts.get(card.key)}
          saving={update.isPending}
          onClose={() => setOpenCard(null)}
          onMove={(column) => move.mutate({ card, column })}
          onUpdate={updateCard}
          onOpenLabels={(button) => menu.open("card-labels", button)}
          boardId={boardId ?? null}
          startAgent={starting}
          onOpenAgent={(agentId) => {
            setOpenCard(null);
            navigation?.openAgent({ agentId });
          }}
          onAgentStarted={(agentId, goal) => agentStarted(card, agentId, goal)}
          onArchive={() => {
            setOpenCard(null);
            archive.mutate(card);
            toast.show(`Archived ${cardRef(card)}. Reopen it on GitHub to bring it back.`);
          }}
        />
      ) : null}

      {menu.menu && openMenu ? <Menu theme={theme} menu={menu.menu} {...openMenu} onClose={menu.close} /> : null}

      <DragOverlay drag={drag}>{(dragged) => <CardTile theme={theme} card={dragged} shows={shows} lifted />}</DragOverlay>
    </View>
  );
}

function ViewToggle({ theme, view, onChange }: { theme: Theme; view: ViewMode; onChange(view: ViewMode): void }) {
  const options = [
    { id: "board", icon: "Kanban", label: "Board view" },
    { id: "list", icon: "List", label: "List view" },
  ] as const;
  return (
    <View
      style={{
        flexDirection: "row",
        gap: 2,
        padding: 2,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface1,
      }}
    >
      {options.map((option) => {
        const selected = option.id === view;
        return (
          <Pressable
            key={option.id}
            accessibilityRole="button"
            accessibilityLabel={option.label}
            accessibilityState={{ selected }}
            onPress={() => onChange(option.id)}
            style={{
              paddingHorizontal: 8,
              paddingVertical: 6,
              borderRadius: 6,
              backgroundColor: selected ? theme.colors.surface2 : "transparent",
            }}
          >
            <Icon name={option.icon} size={14} color={selected ? theme.colors.foreground : theme.colors.foregroundMuted} />
          </Pressable>
        );
      })}
    </View>
  );
}

function Message({
  styles,
  text,
  children,
}: {
  styles: { message: object; messageText: object };
  text: string;
  children?: React.ReactNode;
}) {
  return (
    <View style={styles.message}>
      <Text style={styles.messageText}>{text}</Text>
      {children}
    </View>
  );
}

function Column({
  theme,
  column,
  title,
  width,
  cards,
  schedules,
  drafts,
  drag,
  openKey,
  compact,
  onOpen,
  onStartAgent,
  onArchive,
  onDoneMenu,
  onCreate,
  shows,
}: {
  theme: Theme;
  column?: ColumnId;
  title?: string;
  width?: number;
  cards: BoardCard[];
  schedules: Map<string, Schedule>;
  drafts: Map<string, DraftStatus>;
  drag: CardDrag;
  openKey: string | null;
  compact?: boolean;
  onOpen(key: string): void;
  onStartAgent(key: string): void;
  onArchive(key: string): void;
  onDoneMenu?(button: View | null): void;
  // Shows a tile for a new issue below the cards.
  onCreate?(): void;
  shows(field: FieldId): boolean;
}) {
  const dropping = !!column && drag.hover === column && drag.dragging?.card.column !== column;
  return (
    <View
      ref={column ? drag.target(column) : undefined}
      style={{
        ...(width ? { width } : { flex: 1, minWidth: 0 }),
        gap: 8,
        // Always bordered (transparent at rest) so highlighting a drop target doesn't shift the layout.
        padding: compact ? 0 : 8,
        borderRadius: 12,
        borderWidth: compact ? 0 : 1,
        borderColor: dropping ? theme.colors.accent : "transparent",
        backgroundColor: dropping ? theme.colors.surface1 : compact ? "transparent" : LANE_COLOR,
      }}
    >
      {column && title ? (
        <ColumnHeading
          theme={theme}
          column={column}
          title={title}
          count={cards.length}
          trailing={
            column === "done" && cards.length > 0 && onDoneMenu ? (
              <DoneMenuButton theme={theme} onOpen={onDoneMenu} />
            ) : null
          }
        />
      ) : null}
      <ScrollView
        // Only as tall as its cards, so the tile follows the last one and stays in view when they scroll.
        style={onCreate ? { flexGrow: 0, flexShrink: 1 } : { flex: 1 }}
        scrollEnabled={!drag.active}
        contentContainerStyle={{ gap: 8, paddingHorizontal: compact ? 16 : 0, paddingBottom: onCreate ? 0 : 16 }}
      >
        {/* An empty column needs no text: the lane shows it's there. A phone has no lanes. */}
        {cards.length === 0 && compact && !onCreate ? (
          <View style={{ height: 96, borderRadius: 10, backgroundColor: LANE_COLOR }} />
        ) : (
          cards.map((card) => (
            <Draggable key={card.key} drag={drag} card={card}>
              <CardTile
                theme={theme}
                card={card}
                schedule={schedules.get(card.key)}
                draft={drafts.get(card.key)}
                shows={shows}
                open={card.key === openKey}
                onPress={() => !drag.justDropped() && onOpen(card.key)}
                onStartAgent={() => onStartAgent(card.key)}
                onArchive={() => onArchive(card.key)}
                onLongPress={drag.arm ? () => drag.arm!(card.key) : undefined}
                onPressOut={drag.disarm}
              />
            </Draggable>
          ))
        )}
      </ScrollView>
      {onCreate ? (
        <View style={{ flexShrink: 0, paddingHorizontal: compact ? 16 : 0, paddingBottom: compact ? 16 : 0 }}>
          <NewIssueTile theme={theme} onPress={onCreate} />
        </View>
      ) : null}
    </View>
  );
}

function CardTile({
  theme,
  card,
  schedule,
  draft,
  shows,
  lifted,
  open,
  onPress,
  onLongPress,
  onPressOut,
  onStartAgent,
  onArchive,
}: {
  theme: Theme;
  card: BoardCard;
  schedule?: Schedule;
  draft?: DraftStatus;
  shows(field: FieldId): boolean;
  // The copy that follows the pointer while dragging.
  lifted?: boolean;
  // Its details are showing.
  open?: boolean;
  onPress?(): void;
  onLongPress?(): void;
  onPressOut?(): void;
  onStartAgent?(): void;
  onArchive?(): void;
}) {
  const ref = cardRef(card);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${ref}: ${card.title}${fieldsLabel(card)}`}
      accessibilityHint="Opens the card. Drag it to another column to move it."
      onPress={onPress}
      onLongPress={onLongPress}
      onPressOut={onPressOut}
      delayLongPress={250}
      style={({ pressed }) => ({
        gap: 6,
        padding: 12,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: lifted || open ? theme.colors.accent : theme.colors.border,
        backgroundColor: pressed || lifted ? theme.colors.surface2 : theme.colors.surface1,
      })}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {shows("project") ? <RepoIcon project={card.project} name={repoName(card)} size={20} /> : null}
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }} numberOfLines={1} selectable={false}>
          {shows("number") ? `#${card.number}` : ""}
        </Text>
        <View style={{ flex: 1 }} />
        {schedule ? <ScheduleBadge theme={theme} schedule={schedule} /> : null}
        {onStartAgent && card.column !== "done" ? (
          <IconButton theme={theme} icon="Play" accessibilityLabel={`Start an agent on ${ref}`} onPress={onStartAgent} />
        ) : null}
        {onArchive && card.column === "done" ? (
          <IconButton theme={theme} icon="Archive" accessibilityLabel={`Archive ${ref}`} onPress={onArchive} />
        ) : null}
      </View>
      <Text style={{ color: theme.colors.foreground, fontSize: 14, lineHeight: 20 }} numberOfLines={3} selectable={false}>
        {card.title}
      </Text>
      {draft ? <DraftBadge theme={theme} draft={draft} /> : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 10, rowGap: 6 }}>
        {card.type && shows("type") ? <TypeTag type={card.type} size={14} /> : null}
        {card.priority && shows("priority") ? <PriorityTag priority={card.priority} /> : null}
        {shows("tasks") ? <TaskProgress theme={theme} body={card.body} /> : null}
        {(shows("labels") ? card.labels : []).map((label) => (
          <LabelPill key={label.name} theme={theme} name={label.name} color={label.color} />
        ))}
        {(shows("assignees") ? card.assignees : []).map((login) => (
          <Text key={login} style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>
            @{login}
          </Text>
        ))}
      </View>
    </Pressable>
  );
}

function ColumnTab({
  theme,
  column,
  title,
  count,
  selected,
  dropping,
  dropRef,
  onPress,
}: {
  theme: Theme;
  column: ColumnId;
  title: string;
  count: number;
  selected: boolean;
  dropping: boolean;
  dropRef(view: View | null): void;
  onPress(): void;
}) {
  return (
    <Pressable
      ref={dropRef}
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      accessibilityLabel={`${title}, ${count} cards`}
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: dropping ? theme.colors.accent : "transparent",
        backgroundColor: selected || dropping ? theme.colors.surface2 : "transparent",
      }}
    >
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: columnColor(theme, column) }} />
      <Text style={{ color: selected ? theme.colors.foreground : theme.colors.foregroundMuted, fontSize: 13 }}>
        {title} {count}
      </Text>
    </Pressable>
  );
}
