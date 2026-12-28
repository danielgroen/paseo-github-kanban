// No imports: the tests run this file directly under Node's type stripping.

export const SORTS = [
  { id: "priority", label: "Priority" },
  { id: "updated", label: "Last updated" },
  { id: "created", label: "Newest" },
  { id: "repo", label: "Repo" },
] as const;
export type SortId = (typeof SORTS)[number]["id"];

// Each list holds the picked values; empty means "show all".
export type Filters = { repos: string[]; types: string[]; priorities: string[]; labels: string[] };
export type FilterId = keyof Filters;
export const NO_FILTERS: Filters = { repos: [], types: [], priorities: [], labels: [] };

// The value that stands for "no type" or "no priority" in a filter.
export const NONE = "";

type Filterable = {
  repo: { nameWithOwner: string };
  type: { name: string } | null;
  priority: { name: string; rank: number } | null;
  labels: readonly { name: string }[];
  createdAt: string;
  updatedAt: string;
};

const allows = (picked: readonly string[], value: string) => picked.length === 0 || picked.includes(value);

// Values within one filter widen the result, separate filters narrow it.
export function matches(card: Filterable, filters: Filters): boolean {
  return (
    allows(filters.repos, card.repo.nameWithOwner) &&
    allows(filters.types, card.type?.name ?? NONE) &&
    allows(filters.priorities, card.priority?.name ?? NONE) &&
    (filters.labels.length === 0 || card.labels.some((label) => filters.labels.includes(label.name)))
  );
}

export function compareCards(sort: SortId): (a: Filterable, b: Filterable) => number {
  const updated = (a: Filterable, b: Filterable) => b.updatedAt.localeCompare(a.updatedAt);
  // Cards without a priority go last.
  const rank = (card: Filterable) => card.priority?.rank ?? Number.MAX_SAFE_INTEGER;
  const priority = (a: Filterable, b: Filterable) => rank(a) - rank(b) || updated(a, b);
  if (sort === "priority") return priority;
  if (sort === "created") return (a, b) => b.createdAt.localeCompare(a.createdAt);
  if (sort === "repo") return (a, b) => a.repo.nameWithOwner.localeCompare(b.repo.nameWithOwner) || priority(a, b);
  return updated;
}
