import { type AgentToolDefinition, defineAgentTool, type PluginHookPayload } from "@getpaseo/plugin/server";
import { z } from "zod";
import { GOAL_KEY, ISSUE_KEY, issueFromUrl, READ_TOOL, UPDATE_TOOL } from "../shared/chats";
import { editFlags, sameText, type Text } from "../shared/edit";
import { gh } from "./gh";
import { readIssueText } from "./board";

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

const asText = ({ title, body }: Text) => `Title: ${title}\n\n${body}`;

const readIssue = defineAgentTool({
  name: READ_TOOL,
  title: "Read the issue",
  description: "Read the title and description of this chat's GitHub issue as they are now. Do this before you update it.",
  input: z.object({}),
  async execute(_input, { agent }) {
    const { repo, number } = issueOf(agent);
    const current = await readIssueText(repo, number);
    seen.set(agent.id, current);
    return { text: asText(current) };
  },
});

const updateIssue = defineAgentTool({
  name: UPDATE_TOOL,
  title: "Update the issue",
  description:
    "Replace the title, the description or both of this chat's GitHub issue. Leave out what stays the same. The description is the complete new Markdown text, not just the part that changes.",
  input: z.object({ title: z.string().trim().min(1).optional(), body: z.string().optional() }),
  async execute({ title, body }, { agent }) {
    const { repo, number } = issueOf(agent);
    const current = await readIssueText(repo, number);
    const known = seen.get(agent.id);
    seen.set(agent.id, current);
    if (!known || !sameText(known, current)) {
      return {
        isError: true,
        text: `Nothing was saved, because the issue is not what you last read. This is how it is now; make your change in this text and try again.\n\n${asText(current)}`,
      };
    }
    const next = { title: title ?? current.title, body: body ?? current.body };
    const flags = editFlags(current, { ...next, from: current });
    if (flags.length === 0) return { text: "The issue already says that." };
    await gh(["issue", "edit", String(number), "--repo", repo, ...flags]);
    seen.set(agent.id, next);
    return { text: "Saved." };
  },
});

// Gives an agent in a discussion its two tools, each time its session opens.
export async function addIssueTools({ request }: PluginHookPayload<"agent.open.before">) {
  if (request.metadata[GOAL_KEY] !== "discuss" || !issueFromUrl(request.metadata[ISSUE_KEY]) || !request.capabilities.tools) return;
  const tools: AgentToolDefinition[] = [...request.tools, readIssue, updateIssue];
  return { ...request, tools };
}
