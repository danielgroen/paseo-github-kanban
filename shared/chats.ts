// No imports: the test runs this file directly under Node's type stripping.

// Marks an agent with the issue it was started on.
export const ISSUE_KEY = "paseo-github-kanban.issue";

// "build" goes straight to a pull request; "discuss" talks the issue through first.
export type AgentGoal = "build" | "discuss";
export const GOAL_KEY = "paseo-github-kanban.goal";

// What an agent in a discussion can do besides reading files.
export const READ_TOOL = "kanban_read_issue";
export const UPDATE_TOOL = "kanban_update_issue";

// The issue behind a GitHub link, or null for anything else.
export function issueFromUrl(url: unknown): { repo: string; number: number } | null {
  const match = typeof url === "string" ? /^https?:\/\/[^/]+\/([^/]+\/[^/]+)\/issues\/(\d+)$/.exec(url) : null;
  return match && { repo: match[1], number: Number(match[2]) };
}

type Workspace = { projectId: string | null; branch: string | null; title: string | null; name: string };

// Whether a workspace is about an issue: the board named it "#12 …", or it is on
// the branch of a pull request that closes the issue.
export function isIssueWorkspace(
  workspace: Workspace,
  issue: { number: number; projectId: string; branches: readonly string[] },
): boolean {
  if (workspace.projectId !== issue.projectId) return false;
  if (workspace.branch && issue.branches.includes(workspace.branch)) return true;
  return new RegExp(`^#${issue.number}(?!\\d)`).test(workspace.title ?? workspace.name);
}
