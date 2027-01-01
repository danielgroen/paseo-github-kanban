import { type AgentToolDefinition, defineAgentTool, type PluginHookPayload } from "@getpaseo/plugin/server";
import { z } from "zod";
import type { Card } from "../shared/board";
import { GOAL_KEY, ISSUE_KEY, issueFromUrl, READ_TOOL, UPDATE_TOOL } from "../shared/chats";
import { joinSections } from "../shared/draft";
import { sameText, type Text } from "../shared/edit";
import { readCard, updateCard } from "./board";
import { draftFiles, endDraft } from "./drafts";
import { gh } from "./gh";

// What each agent last saw of its issue. An update based on anything older is
// refused, so a change you made on the board or on GitHub is never overwritten.
// ponytail: in memory; after a restart the agent just has to read the issue again.
const seen = new Map<string, Text>();
export const forgetAgent = (agentId: string) => void seen.delete(agentId);

// Only ever the issue the chat is about, whatever the agent asks for.
function issueOf(agent: { metadata: Record<string, unknown> }) {
  const issue = issueFromUrl(agent.metadata[ISSUE_KEY]);
  if (!issue) throw new Error("This chat isn't about an issue.");
  return issue;
}

const asText = ({ title, body, type, priority, labels }: Card) =>
  `Title: ${title}\nType: ${type?.name ?? "none"}\nPriority: ${priority?.name ?? "none"}\nLabels: ${labels.map((label) => label.name).join(", ") || "none"}\n\n${body}`;

const readIssue = defineAgentTool({
  name: READ_TOOL,
  title: "Read the issue",
  description: "Read this chat's GitHub issue as it is now: title, type, priority, labels and description. Do this before you update it.",
  input: z.object({}),
  async execute(_input, { agent }) {
    const { repo, number } = issueOf(agent);
    const current = await readCard(repo, number, null);
    seen.set(agent.id, current);
    return { text: asText(current) };
  },
});

const updateIssue = defineAgentTool({
  name: UPDATE_TOOL,
  title: "Update the issue",
  description:
    "Change this chat's GitHub issue. Leave out what stays the same. `body` is the complete new Markdown description, not just the part that changes. `addLabels` only adds.",
  input: z.object({
    title: z.string().trim().min(1).optional(),
    body: z.string().optional(),
    type: z.string().optional(),
    priority: z.string().optional(),
    addLabels: z.array(z.string()).optional(),
  }),
  async execute({ title, body, type, priority, addLabels = [] }, { agent }) {
    const { repo, number } = issueOf(agent);
    const current = await readCard(repo, number, null);
    const known = seen.get(agent.id);
    seen.set(agent.id, current);
    if (!known || !sameText(known, current)) {
      return {
        isError: true,
        text: `Nothing was saved, because the issue is not what you last read. This is how it is now; make your change in this text and try again.\n\n${asText(current)}`,
      };
    }
    // Set while the issue is being written up for the first time. What you chose stays.
    const files = draftFiles(repo, number);
    const fresh = files !== undefined;
    const next = { title: title ?? current.title, body: body === undefined ? current.body : fresh ? joinSections(body, files) : body };
    const saved = await updateCard({
      repo,
      boardId: null,
      number,
      edit: { ...next, from: { title: current.title, body: current.body } },
      ...(type && !(fresh && current.type) ? { type } : {}),
      ...(priority && !(fresh && current.priority) ? { priority } : {}),
    });
    seen.set(agent.id, saved);
    if (title !== undefined || body !== undefined) endDraft(repo, number);
    const labels = fresh && current.labels.length > 0 ? [] : addLabels.filter((label) => !label.startsWith("kanban:"));
    if (labels.length > 0) await gh(["issue", "edit", String(number), "--repo", repo, ...labels.map((label) => `--add-label=${label}`)]);
    return { text: "Saved." };
  },
});

// Gives an agent in a discussion its two tools, each time its session opens.
export async function addIssueTools({ request }: PluginHookPayload<"agent.open.before">) {
  if (request.metadata[GOAL_KEY] !== "discuss" || !issueFromUrl(request.metadata[ISSUE_KEY]) || !request.capabilities.tools) return;
  const tools: AgentToolDefinition[] = [...request.tools, readIssue, updateIssue];
  return { ...request, tools };
}
