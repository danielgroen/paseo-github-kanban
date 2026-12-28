import { Modal, ScrollView } from "@getpaseo/plugin/client/react-native";
import { ExternalLink, SettingsCard, SettingsSelect } from "@getpaseo/plugin/client/ui";
import { useRef } from "react";
import { Text, View } from "react-native";
import { type CardPatch, COLUMNS, type ColumnId, type Fields, type Option, type Schedule } from "../shared/board";
import { Button, IconButton, LabelPill, RepoTag, ScheduleBadge, type Theme } from "./controls";
import { IssueBody } from "./issue-body";
import { type BoardCard, cardRef, repoName } from "./use-boards";
import { useEscape } from "./web";

const NONE = "none";

type Props = {
  theme: Theme;
  // A sheet on phones, a panel next to the board everywhere else.
  compact: boolean;
  card: BoardCard;
  fields: Fields;
  schedule?: Schedule;
  // A change is on its way to GitHub.
  saving: boolean;
  onClose(): void;
  onMove(column: ColumnId): void;
  onUpdate(patch: CardPatch): void;
  onOpenLabels(button: View | null): void;
  onStartAgent(): void;
  onArchive(): void;
};

export function CardDetail(props: Props) {
  const { theme, compact, card, onClose } = props;
  // Paseo's own sheet closes itself.
  useEscape(onClose, !compact);
  if (compact) {
    return (
      <Modal title={cardRef(card)} open onOpenChange={(open) => !open && onClose()}>
        <Modal.Content>
          <Detail {...props} />
        </Modal.Content>
      </Modal>
    );
  }
  return (
    <View
      style={{
        width: "45%",
        minWidth: 400,
        maxWidth: 760,
        borderLeftWidth: 1,
        borderTopWidth: 1,
        borderColor: theme.colors.border,
        borderTopLeftRadius: 12,
        backgroundColor: theme.colors.surface0,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 20, paddingVertical: 12 }}>
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>#{card.number}</Text>
        <RepoTag theme={theme} name={repoName(card)} />
        <View style={{ flex: 1 }} />
        <ExternalLink href={card.url}>Open on GitHub</ExternalLink>
        <IconButton theme={theme} icon="X" accessibilityLabel="Close the card" onPress={onClose} />
      </View>
      <ScrollView key={card.key} style={{ flex: 1 }} contentContainerStyle={{ gap: 16, paddingHorizontal: 20, paddingBottom: 32 }}>
        <Detail {...props} />
      </ScrollView>
    </View>
  );
}

function Detail({ theme, compact, card, fields, schedule, saving, onMove, onUpdate, onOpenLabels, onStartAgent, onArchive }: Props) {
  const heading = { color: theme.colors.foregroundMuted, fontSize: 12, fontWeight: "600" as const };
  const done = card.column === "done";
  return (
    <>
      <Text style={{ color: theme.colors.foreground, fontSize: 20, fontWeight: "600", lineHeight: 27 }} selectable>
        {card.title}
      </Text>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {!done ? <Button theme={theme} label="Start agent" icon="Play" primary onPress={onStartAgent} /> : null}
        {!done ? <Button theme={theme} label="Close issue" icon="CircleCheck" onPress={() => onMove("done")} /> : null}
        <Button theme={theme} label="Archive" icon="Archive" onPress={onArchive} />
      </View>
      {schedule ? <ScheduleBadge theme={theme} schedule={schedule} long /> : null}

      <SettingsCard>
        <SettingsSelect
          label="Column"
          value={card.column}
          options={COLUMNS.map((column) => ({ value: column.id, label: column.title }))}
          onValueChange={(column) => column !== card.column && onMove(column)}
        />
        <OptionSelect label="Type" options={fields.types} value={card.type} disabled={saving} onChange={(type) => onUpdate({ type })} />
        <OptionSelect
          label="Priority"
          options={fields.priorities}
          value={card.priority}
          disabled={saving}
          onChange={(priority) => onUpdate({ priority })}
        />
      </SettingsCard>

      <Labels theme={theme} card={card} fields={fields} compact={compact} saving={saving} onUpdate={onUpdate} onOpenLabels={onOpenLabels} />

      <View style={{ height: 1, backgroundColor: theme.colors.border }} />
      <IssueBody theme={theme} body={card.body} disabled={saving} onToggle={(task) => onUpdate({ task })} />

      {compact ? <ExternalLink href={card.url}>Open on GitHub</ExternalLink> : null}
      <Text style={[heading, { fontWeight: "400" }]}>
        {done
          ? "Archive hides this card with the kanban:archived label; the issue stays closed as completed."
          : "Archive closes the issue as not planned and hides it. Reopen it on GitHub to bring it back."}
      </Text>
    </>
  );
}

// A type or priority. Hidden when the repo has none to choose from.
export function OptionSelect({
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

function Labels({
  theme,
  card,
  fields,
  compact,
  saving,
  onUpdate,
  onOpenLabels,
}: Pick<Props, "theme" | "card" | "fields" | "compact" | "saving" | "onUpdate" | "onOpenLabels">) {
  // The dropdown can't show above Paseo's sheet, so on phones every label is a toggle.
  if (compact) {
    return (
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {fields.labels.map(({ name, color }) => {
          const on = card.labels.some((label) => label.name === name);
          return (
            <LabelPill
              key={name}
              theme={theme}
              name={name}
              color={color}
              selected={on}
              onPress={saving ? undefined : () => onUpdate(on ? { removeLabel: name } : { addLabel: name })}
            />
          );
        })}
      </View>
    );
  }
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
      {card.labels.map((label) => (
        <LabelPill key={label.name} theme={theme} name={label.name} color={label.color} />
      ))}
      <LabelsButton theme={theme} onOpen={onOpenLabels} />
    </View>
  );
}

function LabelsButton({ theme, onOpen }: { theme: Theme; onOpen(button: View | null): void }) {
  const ref = useRef<View>(null);
  return (
    <View ref={ref}>
      <IconButton theme={theme} icon="Tag" label="Labels" accessibilityLabel="Change labels" onPress={() => onOpen(ref.current)} />
    </View>
  );
}
