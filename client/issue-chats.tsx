import { type AgentRef, useAgent, useAgents, useWorkspaces } from "@getpaseo/plugin/client";
import { ScrollView } from "@getpaseo/plugin/client/react-native";
import { AgentChat } from "@getpaseo/plugin/client/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { GOAL_KEY, ISSUE_KEY, isIssueWorkspace } from "../shared/chats";
import { timeAgo } from "../shared/time";
import { Button, IconButton, type Theme } from "./controls";
import type { BoardCard } from "./use-boards";

// Chats in Paseo that are already about this issue, the latest first.
export function useIssueChats(card: BoardCard, branches: readonly string[]): readonly AgentRef[] {
  const issue = { number: card.number, projectId: card.project.projectId, branches };
  const workspaces = useWorkspaces({ where: (workspace) => !workspace.archivingAt && isIssueWorkspace(workspace, issue) });
  return useAgents({
    where: (agent) =>
      !agent.background && !agent.parentAgentId && (agent.metadata[ISSUE_KEY] === card.url || workspaces.some((workspace) => workspace.key === agent.workspace.key)),
    orderBy: ["lastActivityAt", "desc"],
  });
}

// Which chat the card shows: the one you started or picked, otherwise the latest
// when the card opened. It doesn't jump to another chat that gets a message.
export function useShownChat(chats: readonly AgentRef[]) {
  const [picked, pick] = useState<string | null>(null);
  // A chat you just started takes a moment to appear in the list.
  const listed = useRef(new Set<string>());
  for (const chat of chats) listed.current.add(chat.id);
  const first = useRef<string | undefined>(undefined);
  if (!chats.some((chat) => chat.id === first.current)) first.current = chats[0]?.id;
  const known = picked !== null && (chats.some((chat) => chat.id === picked) || !listed.current.has(picked));
  return { shown: known ? picked : (first.current ?? null), pick };
}

// The conversation as Paseo shows it in a tab, with the other chats above it.
export function IssueChat({
  theme,
  card,
  agentId,
  chats,
  onPick,
  onOpen,
  onNew,
}: {
  theme: Theme;
  card: BoardCard;
  agentId: string;
  chats: readonly AgentRef[];
  onPick(agentId: string): void;
  onOpen(agentId: string): void;
  // Missing on a closed issue.
  onNew?(): void;
}) {
  return (
    <View accessibilityLabel="Chat about this issue" style={{ flex: 1, minHeight: 0 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 12, paddingVertical: 6 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: 4 }}>
          {chats.map((chat) => (
            <ChatTab key={chat.key} theme={theme} card={card} chat={chat} selected={chat.id === agentId} onPress={() => onPick(chat.id)} />
          ))}
        </ScrollView>
        {onNew ? <IconButton theme={theme} icon="Plus" size={16} accessibilityLabel="Start a new chat" onPress={onNew} /> : null}
        <IconButton theme={theme} icon="Maximize2" size={14} accessibilityLabel="Go to chat" onPress={() => onOpen(agentId)} />
      </View>
      {AgentChat ? (
        <View style={{ flex: 1, minHeight: 0 }}>
          <Conversation key={agentId} agentId={agentId} />
        </View>
      ) : (
        // An app older than this part of Paseo.
        <View style={{ alignItems: "flex-start", padding: 12 }}>
          <Button theme={theme} label="Go to chat" icon="ArrowRight" primary onPress={() => onOpen(agentId)} />
        </View>
      )}
    </View>
  );
}

function Conversation({ agentId }: { agentId: string }) {
  // Null for a moment after you start a chat.
  const agent = useAgent(agentId);
  // Paseo's full composer could switch a discussion out of reading only.
  const discussing = agent?.metadata[GOAL_KEY] === "discuss";
  return <AgentChat agentId={agentId} composer={!agent ? false : discussing ? { controls: "none", placeholder: "Ask a question, or for a change to the issue" } : undefined} />;
}

function ChatTab({ theme, card, chat, selected, onPress }: { theme: Theme; card: BoardCard; chat: AgentRef; selected: boolean; onPress(): void }) {
  const agent = useAgent(chat);
  const queryClient = useQueryClient();
  const working = agent?.status === "running" || agent?.status === "initializing";
  // By the end of a turn the agent may have changed the issue or opened a pull request.
  const was = useRef(working);
  useEffect(() => {
    if (was.current && !working) {
      void queryClient.invalidateQueries({ queryKey: ["board", card.project.projectRootPath] });
      void queryClient.invalidateQueries({ queryKey: ["pulls", card.key] });
    }
    was.current = working;
  }, [working]);
  if (!agent) return null;
  const [status, color] =
    agent.attentionReason === "permission"
      ? ["Needs your permission", theme.colors.statusWarning]
      : agent.status === "error"
        ? ["Stopped with an error", theme.colors.statusDanger]
        : working
          ? ["Working", theme.colors.statusSuccess]
          : ["Waiting for you", theme.colors.foregroundMuted];
  const goal = agent.metadata[GOAL_KEY];
  const title = goal === "discuss" ? "Discussion" : goal === "build" ? "Build" : (agent.title ?? "Untitled chat");
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={`${title}: ${status}`}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{ flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: selected ? theme.colors.surface2 : "transparent" }}
    >
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color }} />
      <Text style={{ maxWidth: 200, color: selected ? theme.colors.foreground : theme.colors.foregroundMuted, fontSize: 13, fontWeight: "500" }} numberOfLines={1}>
        {title}
      </Text>
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>{selected ? `${status} · ${timeAgo(agent.lastActivityAt)}` : timeAgo(agent.lastActivityAt)}</Text>
    </Pressable>
  );
}
