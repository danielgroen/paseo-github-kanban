// No imports: the test runs this file directly under Node's type stripping.

type Named = { name: string };
export type DraftFields = { types: readonly Named[]; priorities: readonly Named[]; labels: readonly Named[] };
export type TextFile = { name: string; text: string };
export type Draft = { title: string; body: string; type: string | null; priority: string | null; labels: string[] };

const TITLE_LENGTH = 80;

// The issue as it is saved right away: your first line is the title, and the
// description has whatever the title leaves out.
export function noteToIssue(text: string): { title: string; body: string } {
  const note = text.trim();
  const line = note.split("\n", 1)[0].trim();
  if (line.length <= TITLE_LENGTH) return { title: line, body: note === line ? "" : note };
  const cut = line.slice(0, TITLE_LENGTH);
  const space = cut.lastIndexOf(" ");
  return { title: `${(space > TITLE_LENGTH / 2 ? cut.slice(0, space) : cut).trimEnd()}…`, body: note };
}

// Attached text files as they go into the description, each in a fence longer
// than any run of backticks inside it.
export function filesSection(files: readonly TextFile[]): string {
  return files
    .map(({ name, text }) => {
      const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map((run) => run.length));
      const fence = "`".repeat(longest + 1);
      return `**${name}**\n\n${fence}\n${text.trimEnd()}\n${fence}`;
    })
    .join("\n\n");
}

export const joinSections = (...sections: string[]) => sections.filter(Boolean).join("\n\n");

const names = (options: readonly Named[]) => options.map((option) => JSON.stringify(option.name)).join(", ");

export function draftPrompt({
  repo,
  note,
  fields,
  images,
}: {
  repo: string;
  // What you typed, with the attached text files.
  note: string;
  fields: DraftFields;
  images: number;
}): string {
  return `Write up a GitHub issue for ${repo} from the note below. The issue already exists; the Kanban board saves your answer to it.

You can only read: don't change files, run commands or start on the work. Look at the code the note is about, briefly, so the issue names the right places.

- Write in the language of the note.
- Keep everything the note asks for and don't add wishes of your own.
- title: short and specific, without a type or number in front.
- body: Markdown. Say what is wanted and why, then a task list ("- [ ] ...") if there are separate steps. Keep it as short as the note allows.
- If something is unclear, don't ask: list it under a heading for open questions at the end of the body.
- Follow the project's own rules for type, priority and labels, if it has any.${
    images > 0 ? "\n- The attached images can't be put in the issue, so describe in the body what matters in them." : ""
  }

Answer with only this JSON object:
{"title": string, "body": string, "type": string or null, "priority": string or null, "labels": string[]}

type is one of: ${names(fields.types) || "null"}
priority is one of: ${names(fields.priorities) || "null"}
labels come from: ${names(fields.labels) || "none, use []"}

The note:

${note}`;
}

// Reads the agent's answer. Anything the repo doesn't have is left out, so a
// made-up label can't fail the whole issue. Throws when there is no usable answer.
export function parseDraft(message: string, fields: DraftFields): Draft {
  const start = message.indexOf("{");
  const end = message.lastIndexOf("}");
  let answer: unknown = null;
  if (start >= 0 && end > start) {
    try {
      answer = JSON.parse(message.slice(start, end + 1));
    } catch {
      // Reported below, the same as no answer at all.
    }
  }
  const { title, body, type, priority, labels } = (answer ?? {}) as Record<string, unknown>;
  if (typeof title !== "string" || !title.trim() || typeof body !== "string") {
    throw new Error("The agent didn't answer with an issue.");
  }
  const known = (options: readonly Named[], value: unknown) =>
    typeof value === "string" ? (options.find((o) => o.name.toLowerCase() === value.toLowerCase())?.name ?? null) : null;
  return {
    title: title.replace(/\s+/g, " ").trim(),
    body: body.trim(),
    type: known(fields.types, type),
    priority: known(fields.priorities, priority),
    labels: [...new Set((Array.isArray(labels) ? labels : []).flatMap((label) => known(fields.labels, label) ?? []))],
  };
}
