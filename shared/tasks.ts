// No imports: the tests run this file directly under Node's type stripping.

const TASK = /^(\s*)(?:[-*+]|\d+[.)])\s+\[([ xX])\]\s+(.*?)\r?$/;
const FENCE = /^\s*(`{3,}|~{3,})/;

export type BodyPart =
  | { kind: "text"; text: string }
  | { kind: "task"; line: number; indent: number; checked: boolean; text: string };

// Splits an issue body into Markdown and task-list items, so items can be ticked.
// `line` is the item's line in the original body.
export function splitBody(body: string): BodyPart[] {
  const parts: BodyPart[] = [];
  let text: string[] = [];
  let fence: string | null = null;
  const flush = () => {
    const joined = text.join("\n");
    if (joined.trim()) parts.push({ kind: "text", text: joined });
    text = [];
  };
  body.split("\n").forEach((source, line) => {
    const marker = FENCE.exec(source)?.[1];
    if (marker && !fence) fence = marker;
    else if (marker && fence && marker[0] === fence[0] && marker.length >= fence.length) fence = null;
    const task = fence || marker ? null : TASK.exec(source);
    if (!task) {
      text.push(source);
      return;
    }
    flush();
    parts.push({
      kind: "task",
      line,
      indent: Math.floor(task[1].replaceAll("\t", "  ").length / 2),
      checked: task[2] !== " ",
      text: task[3],
    });
  });
  flush();
  return parts;
}

export function taskProgress(body: string): { done: number; total: number } {
  const tasks = splitBody(body).filter((part) => part.kind === "task");
  return { done: tasks.filter((task) => task.checked).length, total: tasks.length };
}

// Ticks or unticks one item. Null when that line no longer holds the same item,
// so an edit made on GitHub in the meantime is never overwritten.
export function setTask(body: string, line: number, text: string, checked: boolean): string | null {
  const lines = body.split("\n");
  const task = TASK.exec(lines[line] ?? "");
  if (!task || task[3] !== text) return null;
  lines[line] = lines[line].replace(/\[[ xX]\]/, checked ? "[x]" : "[ ]");
  return lines.join("\n");
}
