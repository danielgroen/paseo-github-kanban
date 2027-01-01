import type { PluginAgentSnapshot } from "@getpaseo/plugin";
import { type AgentRef, useAgent, useAgents, usePaseo, useWorkspaces } from "@getpaseo/plugin/client";
import { ScrollView } from "@getpaseo/plugin/client/react-native";
import { AgentChat } from "@getpaseo/plugin/client/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { type AgentGoal, GOAL_KEY, ISSUE_KEY, isIssueWorkspace } from "../shared/chats";
import { firstLine } from "../shared/tasks";
import { timeAgo } from "../shared/time";
import { Button, IconButton, Skeleton, type Theme } from "./controls";
import type { BoardCard } from "./use-boards";

// Chats in Paseo that are already about this issue, the latest first. Anything that
// isn't a discussion counts as building: also a chat you started on its branch yourself.
export function useIssueChats(card: BoardCard, goal: AgentGoal, branches: readonly string[]): readonly AgentRef[] {
  const issue = { number: card.number, projectId: card.project.projectId, branches };
  const workspaces = useWorkspaces({ where: (workspace) => !workspace.archivingAt && isIssueWorkspace(workspace, issue) });
  return useAgents({
    where: (agent) =>
      !agent.background &&
      !agent.parentAgentId &&
      (agent.metadata[GOAL_KEY] === "discuss") === (goal === "discuss") &&
      (agent.metadata[ISSUE_KEY] === card.url || workspaces.some((workspace) => workspace.key === agent.workspace.key)),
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
  // Missing where a new one isn't started from here.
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

type AgentState = PluginAgentSnapshot;
const isWorking = (agent: AgentState | null | undefined) => agent?.status === "running" || agent?.status === "initializing";

function statusOf(theme: Theme, agent: AgentState): [string, string] {
  if (agent.attentionReason === "permission") return ["Needs your permission", theme.colors.statusWarning];
  if (agent.status === "error") return ["Stopped with an error", theme.colors.statusDanger];
  if (isWorking(agent)) return ["Working", theme.colors.statusSuccess];
  return ["Waiting for you", theme.colors.foregroundMuted];
}

// Loads the issue again at the end of a chat's turn: by then the agent may have
// changed it or opened a pull request. Draws nothing.
export function TurnWatcher({ card, chat }: { card: BoardCard; chat: AgentRef }) {
  const agent = useAgent(chat);
  const queryClient = useQueryClient();
  const working = isWorking(agent);
  const was = useRef(working);
  useEffect(() => {
    if (was.current && !working) {
      void queryClient.invalidateQueries({ queryKey: ["board", card.project.projectRootPath] });
      void queryClient.invalidateQueries({ queryKey: ["pulls", card.key] });
      void queryClient.invalidateQueries({ queryKey: ["drafts"] });
    }
    was.current = working;
  }, [working]);
  return null;
}

// What the chat is doing, or the start of its last answer, so you don't miss a
// question while you read the issue. Without an id, the chat is on its way.
export function ChatStatus({ theme, agentId, onShow }: { theme: Theme; agentId: string | null; onShow(): void }) {
  const paseo = usePaseo();
  const agent = useAgent(agentId ?? "");
  const working = !agent || isWorking(agent);
  const answer = useQuery({
    queryKey: ["answer", agentId, agent?.lastActivityAt],
    enabled: !!agentId && !working,
    queryFn: async () => {
      const { entries } = await paseo.agents.ref(agentId!).timeline.refetch({ direction: "tail", limit: 1, wholeTurns: true });
      const last = entries.map(({ item }) => item).findLast((item) => item.type === "assistant_message");
      return last ? firstLine(last.text) : null;
    },
  });
  const [status, color] = agent ? statusOf(theme, agent) : ["Working", theme.colors.statusSuccess];
  const text = working && agent?.attentionReason !== "permission" ? `${agentName(agent?.provider)} is working on it…` : (status === "Waiting for you" && answer.data) || status;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Show the chat" onPress={onShow} style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 4 }}>
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color }} />
      <Text style={{ flex: 1, minWidth: 0, color: theme.colors.foregroundMuted, fontSize: 13 }} numberOfLines={1}>
        {text}
      </Text>
      <Text style={{ color: theme.colors.accent, fontSize: 13, fontWeight: "500" }}>Show chat</Text>
    </Pressable>
  );
}

const agentName = (provider: string | undefined) => (!provider || provider.startsWith("claude") ? "Claude" : "The agent");

// Stands in for the chat while its agent starts: your message, and an answer on its way.
export function StartingChat({ theme, text }: { theme: Theme; text: string }) {
  return (
    <ScrollView accessibilityLabel="The agent is starting" style={{ flex: 1 }} contentContainerStyle={{ gap: 20, padding: 20 }}>
      <View style={{ alignSelf: "flex-end", maxWidth: "85%", paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14, backgroundColor: theme.colors.surface2 }}>
        <Text style={{ color: theme.colors.foreground, fontSize: 15, lineHeight: 21 }}>{text}</Text>
      </View>
      <SkeletonLines theme={theme} widths={["72%", "88%", "46%"]} />
    </ScrollView>
  );
}

export function SkeletonLines({ theme, widths }: { theme: Theme; widths: `${number}%`[] }) {
  return (
    <View style={{ gap: 12 }}>
      {widths.map((width, index) => (
        <Skeleton key={index} theme={theme} width={width} height={14} />
      ))}
    </View>
  );
}

function Conversation({ agentId }: { agentId: string }) {
  // Null for a moment after you start a chat.
  const agent = useAgent(agentId);
  // Paseo's full composer could switch a discussion out of reading only.
  const discussing = agent?.metadata[GOAL_KEY] === "discuss";
  return <AgentChat agentId={agentId} composer={!agent ? false : discussing ? { controls: "none", placeholder: "Ask a question, or say what should change" } : undefined} />;
}

function ChatTab({ theme, card, chat, selected, onPress }: { theme: Theme; card: BoardCard; chat: AgentRef; selected: boolean; onPress(): void }) {
  const agent = useAgent(chat);
  if (!agent) return null;
  const [status, color] = statusOf(theme, agent);
  const goal = agent.metadata[GOAL_KEY];
  const title = goal === "discuss" ? "Chat" : goal === "build" ? "Build" : (agent.title ?? "Untitled chat");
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
