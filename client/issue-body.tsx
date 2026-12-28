import { Icon } from "@getpaseo/plugin/client/react-native";
import { Markdown } from "@getpaseo/plugin/client/ui";
import { useMemo } from "react";
import { Pressable, Text, View } from "react-native";
import { splitBody } from "../shared/tasks";
import type { Theme } from "./controls";

// An issue description in Paseo's own Markdown, with task lists you can tick.
export function IssueBody({
  theme,
  body,
  disabled,
  onToggle,
}: {
  theme: Theme;
  body: string;
  disabled: boolean;
  onToggle(task: { line: number; text: string; checked: boolean }): void;
}) {
  const parts = useMemo(() => splitBody(body), [body]);
  if (!body.trim()) return <Text style={{ color: theme.colors.foregroundMuted, fontSize: 14 }}>No description.</Text>;
  return (
    <View style={{ gap: 4 }}>
      {parts.map((part, index) => {
        if (part.kind === "text") {
          // Issue templates leave HTML comments behind that GitHub doesn't show.
          const text = part.text.replace(/<!--[\s\S]*?-->/g, "").trim();
          return text ? <Markdown key={`text-${index}`}>{text}</Markdown> : null;
        }
        return (
          <View key={`task-${part.line}`} style={{ flexDirection: "row", alignItems: "flex-start", gap: 8, paddingLeft: part.indent * 20 }}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: part.checked, disabled }}
              accessibilityLabel={part.text}
              disabled={disabled}
              hitSlop={8}
              onPress={() => onToggle({ line: part.line, text: part.text, checked: !part.checked })}
              style={{
                width: 16,
                height: 16,
                marginTop: 5,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 4,
                borderWidth: 1,
                borderColor: part.checked ? theme.colors.accent : theme.colors.foregroundMuted,
                backgroundColor: part.checked ? theme.colors.accent : "transparent",
              }}
            >
              {part.checked ? <Icon name="Check" size={12} color={theme.colors.accentForeground} /> : null}
            </Pressable>
            <View style={{ flex: 1, minWidth: 0, opacity: part.checked ? 0.6 : 1 }}>
              <Markdown>{part.text}</Markdown>
            </View>
          </View>
        );
      })}
    </View>
  );
}
