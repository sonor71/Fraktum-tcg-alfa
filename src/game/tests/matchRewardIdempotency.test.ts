import { afterEach, expect, it } from "vitest";
import { useGameStore } from "../../useGameStore";

afterEach(() => useGameStore.getState().resetProgress());

it.each(["win", "loss", "draw"] as const)("applies a %s to player and Pass XP exactly once per match ID", result => {
  const before = useGameStore.getState();
  const match = { id:"qa-match", result, winner:result === "win" ? "player" : result === "loss" ? "enemy" : "draw",
    xp: 120, coins: 100, finishedAt: 1795900000012 } as const;
  expect(before.applyMatchResultToProgress(match)).toBeTruthy();
  expect(useGameStore.getState().applyMatchResultToProgress({ ...match, finishedAt: match.finishedAt + 2000 })).toBeNull();
  const after = useGameStore.getState();
  expect(after.xp - before.xp).toBe(120);
  expect(after.battlePassXp - before.battlePassXp).toBe(120);
  expect(after.coins - before.coins).toBe(100);
  expect(after.wins - before.wins).toBe(Number(result === "win"));
  expect(after.matchHistory.map(row => row.id)).toEqual(["qa-match"]);
});
