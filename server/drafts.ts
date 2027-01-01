import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import type { createCardRpc, DraftStatus, listDraftsRpc } from "../shared/board";
import { draftPrompt, filesSection, joinSections, noteToIssue, parseDraft } from "../shared/draft";
import { createCard, saveDraft } from "./board";

type PaseoApi = PluginHandlerContext["paseo"];
type Input = RpcInput<typeof createCardRpc>;

const TIMEOUT = 10 * 60_000;
// Long enough to notice on the card; the issue itself is fine.
const SHOW_ERROR = 30 * 60_000;

// ponytail: in memory, so a restart in the middle leaves the issue as you typed it.
const drafts = new Map<string, DraftStatus>();

export function listDrafts(): RpcOutput<typeof listDraftsRpc> {
  return { drafts: [...drafts.values()] };
}

// Saves the note as an issue first, so it can't get lost, and answers. The
// agent writes it up after that.
export async function createIssue(
  input: Input,
  { paseo }: { paseo: PaseoApi },
): Promise<RpcOutput<typeof createCardRpc>> {
  const { repo, boardId, type, priority, labels } = input;
  const files = filesSection(input.files);
  const issue = noteToIssue(input.text);
  const from = { title: issue.title, body: joinSections(issue.body, files) };
  const card = await createCard({ repo, boardId, type, priority, labels, ...from });
  if (input.config) {
    const status = { repo, number: card.number, error: null };
    const key = `${repo}#${card.number}`;
    drafts.set(key, status);
    void writeUp(paseo, input, files)
      .then((draft) => saveDraft({ repo, number: card.number, from, draft }))
      .then(
        () => drafts.delete(key),
        (error) => {
          drafts.set(key, { ...status, error: error instanceof Error ? error.message : String(error) });
          setTimeout(() => drafts.delete(key), SHOW_ERROR).unref();
        },
      );
  }
  return card;
}

// Your usual mode may approve everything, and then the tool policy is never asked.
const READ_ONLY: Record<string, { modeId: string; options?: Record<string, string> }> = {
  claude: { modeId: "default" },
  codex: { modeId: "auto", options: { sandbox_mode: "read-only" } },
  opencode: { modeId: "plan" },
};

// Runs the agent in the project's own checkout, hidden and only reading: writing
// an issue needs the code, not a worktree.
async function writeUp(paseo: PaseoApi, { repo, text, images, fields, project, config }: Input, files: string) {
  const agentConfig = config as { provider: string; modeId?: string };
  const workspace = await paseo.workspaces.create({
    title: "New issue",
    background: true,
    source: { kind: "directory", path: project.projectRootPath, projectId: project.projectId },
  });
  try {
    const agent = await workspace.agents.create({
      background: true,
      config: {
        ...agentConfig,
        ...READ_ONLY[agentConfig.provider.split("/")[0]],
        toolPolicy: {
          preapproved: ["Read", "Grep", "Glob"].map((name) => ({ kind: "tool" as const, name })),
          unmatched: "deny",
          denyMessage: "You can only read files here. Answer with the JSON object.",
        },
      },
      prompt: draftPrompt({ repo, note: joinSections(text, files), fields, images: images.length }),
      images,
    });
    const result = await agent.waitForFinish(TIMEOUT);
    if (result.status !== "idle") {
      throw new Error(result.error ?? (result.status === "timeout" ? "The agent took too long." : "The agent stopped before it was done."));
    }
    const draft = parseDraft(result.lastMessage ?? "", fields);
    return { ...draft, body: joinSections(draft.body, files) };
  } finally {
    // Only this hidden workspace; the checkout is yours and stays.
    await workspace.archive().catch(() => {});
  }
}
