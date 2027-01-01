import { ScrollView } from "@getpaseo/plugin/client/react-native";
import { Pressable, Text, View } from "react-native";
import { COLUMNS, type ColumnId, type DraftStatus, type Schedule } from "../shared/board";
import type { FieldId } from "../shared/fields";
import { timeAgo } from "../shared/time";
import {
  ColumnHeading,
  DraftBadge,
  IconButton,
  LabelPill,
  LANE_COLOR,
  fieldsLabel,
  NewIssueTile,
  PriorityTag,
  ScheduleBadge,
  TaskProgress,
  TextAction,
  type Theme,
  TypeTag,
} from "./controls";
import { RepoTag } from "./repo-icon";
import { type BoardCard, cardRef, repoName } from "./use-boards";

// Every card on one scrolling page, grouped by column in board order.
export function ListView({
  theme,
  compact,
  byColumn,
  schedules,
  drafts,
  openKey,
  onOpen,
  onStartAgent,
  onArchive,
  onClearDone,
  onCreate,
  shows,
}: {
  theme: Theme;
  compact: boolean;
  byColumn: Map<ColumnId, BoardCard[]>;
  schedules: Map<string, Schedule>;
  drafts: Map<string, DraftStatus>;
  openKey: string | null;
  onOpen(key: string): void;
  onStartAgent(key: string): void;
  onArchive(key: string): void;
  onClearDone(): void;
  onCreate?(): void;
  shows(field: FieldId): boolean;
}) {
  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ gap: 20, paddingHorizontal: compact ? 16 : 24, paddingBottom: 24 }}
    >
      {COLUMNS.map((column) => {
        const cards = byColumn.get(column.id)!;
        return (
          <View key={column.id} style={{ gap: 6 }}>
            <ColumnHeading
              theme={theme}
              column={column.id}
              title={column.title}
              count={cards.length}
              trailing={
                column.id === "done" && cards.length > 0 ? (
                  <TextAction theme={theme} label="Clear" accessibilityLabel="Archive all done cards" onPress={onClearDone} />
                ) : null
              }
            />
            {cards.length === 0 ? column.id === "todo" && onCreate ? null : (
              <View style={{ height: 40, borderRadius: 10, backgroundColor: LANE_COLOR }} />
            ) : (
              <View
                style={{
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  borderRadius: 10,
                  backgroundColor: theme.colors.surface1,
                  overflow: "hidden",
                }}
              >
                {cards.map((card, index) => (
                  <ListRow
                    key={card.key}
                    theme={theme}
                    card={card}
                    compact={compact}
                    schedule={schedules.get(card.key)}
                    draft={drafts.get(card.key)}
                    shows={shows}
                    first={index === 0}
                    open={card.key === openKey}
                    onPress={() => onOpen(card.key)}
                    onStartAgent={() => onStartAgent(card.key)}
                    onArchive={() => onArchive(card.key)}
                  />
                ))}
              </View>
            )}
            {column.id === "todo" && onCreate ? <NewIssueTile theme={theme} slim onPress={onCreate} /> : null}
          </View>
        );
      })}
    </ScrollView>
  );
}

function ListRow({
  theme,
  card,
  compact,
  schedule,
  draft,
  shows,
  first,
  open,
  onPress,
  onStartAgent,
  onArchive,
}: {
  theme: Theme;
  card: BoardCard;
  compact: boolean;
  schedule?: Schedule;
  draft?: DraftStatus;
  shows(field: FieldId): boolean;
  first: boolean;
  open: boolean;
  onPress(): void;
  onStartAgent(): void;
  onArchive(): void;
}) {
  const muted = { color: theme.colors.foregroundMuted, fontSize: 12 };
  const title = { color: theme.colors.foreground, fontSize: 14, lineHeight: 20 };
  const age = timeAgo(card.updatedAt);
  const ref = cardRef(card);
  const number = shows("number") ? `#${card.number}` : "";
  const place = shows("project") ? `${repoName(card)}${number}` : number;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${ref}: ${card.title}${fieldsLabel(card)}, updated ${age === "now" ? "just now" : `${age} ago`}`}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingHorizontal: 12,
        paddingVertical: 10,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: theme.colors.border,
        backgroundColor: pressed || open ? theme.colors.surface2 : "transparent",
      })}
    >
      {/* Fixed slots, also when empty, so every row lines up. */}
      <View style={{ flexDirection: "row", gap: 6 }}>
        {shows("priority") ? <View style={{ width: 16 }}>{card.priority ? <PriorityTag priority={card.priority} /> : null}</View> : null}
        {shows("type") ? <View style={{ width: 16 }}>{card.type ? <TypeTag type={card.type} /> : null}</View> : null}
      </View>
      {compact ? (
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={title} numberOfLines={2}>
            {card.title}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={[muted, { flexShrink: 1 }]} numberOfLines={1}>
              {[shows("updated") && age, place].filter(Boolean).join(" · ")}
            </Text>
            {shows("tasks") ? <TaskProgress theme={theme} body={card.body} /> : null}
            {schedule ? <ScheduleBadge theme={theme} schedule={schedule} /> : null}
            {draft ? <DraftBadge theme={theme} draft={draft} /> : null}
          </View>
        </View>
      ) : (
        <>
          {shows("number") ? (
            <Text style={[muted, { width: 40, fontVariant: ["tabular-nums"] }]} numberOfLines={1}>
              #{card.number}
            </Text>
          ) : null}
          <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={[title, { flexShrink: 1 }]} numberOfLines={1}>
              {card.title}
            </Text>
            {(shows("labels") ? card.labels : []).slice(0, 2).map((label) => (
              <LabelPill key={label.name} theme={theme} name={label.name} color={label.color} />
            ))}
            {shows("labels") && card.labels.length > 2 ? <Text style={muted}>+{card.labels.length - 2}</Text> : null}
          </View>
          {draft ? <DraftBadge theme={theme} draft={draft} /> : null}
          {schedule ? <ScheduleBadge theme={theme} schedule={schedule} /> : null}
          {shows("assignees") && card.assignees.length > 0 ? (
            <Text style={muted} numberOfLines={1}>
              @{card.assignees[0]}
              {card.assignees.length > 1 ? ` +${card.assignees.length - 1}` : ""}
            </Text>
          ) : null}
          {shows("tasks") ? (
            <View style={{ width: 56 }}>
              <TaskProgress theme={theme} body={card.body} />
            </View>
          ) : null}
          {shows("project") ? (
            <View style={{ width: 160, flexDirection: "row" }}>
              <RepoTag theme={theme} project={card.project} name={repoName(card)} />
            </View>
          ) : null}
          {shows("updated") ? (
            <Text style={[muted, { width: 48, textAlign: "right", fontVariant: ["tabular-nums"] }]} numberOfLines={1}>
              {age}
            </Text>
          ) : null}
        </>
      )}
      {/* Same slot either way so rows line up: start open cards, archive done ones. */}
      {card.column !== "done" ? (
        <IconButton theme={theme} icon="Play" accessibilityLabel={`Start an agent on ${ref}`} onPress={onStartAgent} />
      ) : (
        <IconButton theme={theme} icon="Archive" accessibilityLabel={`Archive ${ref}`} onPress={onArchive} />
      )}
    </Pressable>
  );
}
