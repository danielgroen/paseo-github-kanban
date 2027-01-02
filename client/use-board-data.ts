import { usePaseo } from "@getpaseo/plugin/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { pickBoard } from "../shared/projects";
import type { BuildState } from "./controls";
import { useAskingBuilds, useBuilding } from "./issue-chats";
import { type BoardCard, useBoards, useGitHubBoards } from "./use-boards";
import type { usePrefs } from "./use-prefs";

// ponytail: one gh round trip per repo per refresh, so the board polls every
// 5 min instead of every minute; move to a single GraphQL query if that bites.
const REFRESH = 300_000;

// The chosen GitHub project and every repo's cards, for the board and for the
// count in the sidebar. They share one cache, so only one of them has to poll.
export function useBoardData({ prefs, ready }: Pick<ReturnType<typeof usePrefs>, "prefs" | "ready">, { poll, focus }: { poll: boolean; focus: boolean }) {
  const paseo = usePaseo();
  const queryClient = useQueryClient();
  const projects = useQuery({
    queryKey: ["projects"],
    queryFn: async () =>
      (await paseo.projects.list()).projects.filter((p) => p.projectKind === "git"),
  });
  useEffect(
    () => paseo.projects.subscribe(() => queryClient.invalidateQueries({ queryKey: ["projects"] })),
    [paseo, queryClient],
  );

  const gitHubBoards = useGitHubBoards();
  // Undefined until it's known. It stays unknown when loading the projects
  // fails: falling back to labels would show the wrong columns.
  const boardId = ready && gitHubBoards.data ? pickBoard(gitHubBoards.data.boards, prefs.board) : undefined;
  const loaded = useBoards(projects.data ?? [], boardId, { refetchInterval: poll ? REFRESH : false, refetchOnWindowFocus: focus });

  // A card a builder works on is in progress, also with a pull request that waits for review.
  const building = useBuilding();
  const asking = useAskingBuilds();
  // Builds on their way, by the link of the issue: Paseo doesn't know those agents yet.
  const [starting, setStarting] = useState<readonly string[]>([]);
  const whileStarting = async <T>(url: string, start: () => Promise<T>): Promise<T> => {
    const arrived = () => setStarting((urls) => urls.filter((other) => other !== url));
    setStarting((urls) => [...urls, url]);
    try {
      const result = await start();
      // By then Paseo knows the agent is at work.
      setTimeout(arrived, 3_000);
      return result;
    } catch (error) {
      arrived();
      throw error;
    }
  };
  const buildState = (url: string): BuildState | undefined =>
    asking.has(url) ? "asking" : building.has(url) ? "building" : starting.includes(url) ? "starting" : undefined;
  const busy = (url: string) => building.has(url) || starting.includes(url);
  const cards = loaded.cards.map((card): BoardCard =>
    busy(card.url) && (card.column === "todo" || card.column === "in-review") ? { ...card, column: "in-progress", behind: card.column } : card,
  );

  // Once a builder stops, the issue may have changed or got a pull request.
  const was = useRef(building);
  const urls = [...building.keys()].sort().join();
  useEffect(() => {
    const stopped = loaded.cards.filter(({ url }) => was.current.has(url) && !building.has(url));
    was.current = building;
    if (!poll) return;
    for (const root of new Set(stopped.map(({ project }) => project.projectRootPath))) void queryClient.invalidateQueries({ queryKey: ["board", root] });
  }, [urls]);

  return { projects, gitHubBoards, boardId, boards: { ...loaded, cards }, building, starting, whileStarting, buildState };
}
