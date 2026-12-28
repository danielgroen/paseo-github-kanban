import assert from "node:assert/strict";
import { test } from "node:test";
import { compareCards, matches, NO_FILTERS } from "../shared/filters.ts";

const card = (name: string, extra: object = {}) => ({
  name,
  repo: { nameWithOwner: "octo/api" },
  type: null,
  priority: null,
  labels: [],
  createdAt: "2026-01-01",
  updatedAt: "2026-01-01",
  ...extra,
});

test("matches widens within a filter and narrows across filters", () => {
  const bug = card("bug", { type: { name: "Bug" }, labels: [{ name: "ci" }] });
  assert.equal(matches(bug, NO_FILTERS), true);
  assert.equal(matches(bug, { ...NO_FILTERS, types: ["Bug", "Task"] }), true);
  assert.equal(matches(bug, { ...NO_FILTERS, types: ["Bug"], labels: ["docs"] }), false);
  assert.equal(matches(bug, { ...NO_FILTERS, repos: ["octo/web"] }), false);
  assert.equal(matches(bug, { ...NO_FILTERS, priorities: [""] }), true);
  assert.equal(matches(bug, { ...NO_FILTERS, types: [""] }), false);
});

test("compareCards sorts by priority, then by last update, with no priority last", () => {
  const cards = [
    card("none", { updatedAt: "2026-09-09" }),
    card("low", { priority: { name: "Low", rank: 3 } }),
    card("old high", { priority: { name: "High", rank: 1 }, updatedAt: "2026-02-01" }),
    card("new high", { priority: { name: "High", rank: 1 }, updatedAt: "2026-03-01" }),
  ];
  assert.deepEqual(cards.sort(compareCards("priority")).map((c) => c.name), ["new high", "old high", "low", "none"]);
  assert.equal(cards.sort(compareCards("updated"))[0].name, "none");
});
