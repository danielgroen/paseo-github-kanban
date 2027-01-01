import assert from "node:assert/strict";
import { test } from "node:test";
import { draftPrompt, filesSection, noteToIssue, parseDraft } from "../shared/draft.ts";

const fields = {
  types: [{ name: "Bug" }, { name: "Feature" }],
  priorities: [{ name: "High" }, { name: "Low" }],
  labels: [{ name: "ci" }, { name: "content" }],
};

test("noteToIssue makes the first line the title and loses nothing", () => {
  assert.deepEqual(noteToIssue("  Dark mode \n"), { title: "Dark mode", body: "" });
  assert.deepEqual(noteToIssue("Dark mode\nalso on phones"), { title: "Dark mode", body: "Dark mode\nalso on phones" });
  const long = "word ".repeat(40).trim();
  const issue = noteToIssue(long);
  assert.ok(issue.title.length <= 81 && issue.title.endsWith("word…"));
  assert.equal(issue.body, long);
});

test("filesSection fences files that have fences of their own", () => {
  assert.equal(filesSection([]), "");
  assert.equal(filesSection([{ name: "a.md", text: "```\nx\n```\n" }]), "**a.md**\n\n````\n```\nx\n```\n````");
});

test("parseDraft reads JSON with text or a fence around it", () => {
  const answer = { title: "A  title", body: "Use `{}`\n", type: "bug", priority: "High", labels: ["CI", "ci", "nope"] };
  assert.deepEqual(parseDraft(`Here it is:\n\`\`\`json\n${JSON.stringify(answer)}\n\`\`\``, fields), {
    title: "A title",
    body: "Use `{}`",
    type: "Bug",
    priority: "High",
    labels: ["ci"],
  });
});

test("parseDraft drops what the repo doesn't have and refuses a useless answer", () => {
  const draft = parseDraft('{"title":"T","body":"","type":"Epic","priority":null}', fields);
  assert.deepEqual(draft, { title: "T", body: "", type: null, priority: null, labels: [] });
  for (const message of ["", "I can't do that", '{"title":"","body":"x"}', '{"title":"x"', "{}"]) {
    assert.throws(() => parseDraft(message, fields), /didn't answer/);
  }
});

test("draftPrompt names the repo's own options and mentions images only when there are some", () => {
  const prompt = draftPrompt({ repo: "me/app", note: "Dark mode", fields, images: 0 });
  assert.match(prompt, /"Bug", "Feature"/);
  assert.doesNotMatch(prompt, /attached images/);
  assert.match(draftPrompt({ repo: "me/app", note: "x", fields, images: 1 }), /attached images/);
});
