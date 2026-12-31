import { describe, expect, it } from "vitest";
import { initialPackOpeningState, packOpeningReducer } from "./packOpeningMachine";
import type { PackOpeningAction } from "./types";

function run(...actions: PackOpeningAction[]) {
  return actions.reduce(packOpeningReducer, initialPackOpeningState);
}
const start = { type: "START_OPENING" } as const;
const opened = { type: "OPENING_COMPLETE" } as const;
const select = (index: number) => ({ type: "SELECT_CARD", totalCards: 2, index } as const);
const next = { type: "NEXT_CARD" } as const;
const tray = { type: "FINISH_TRANSITION", totalCards: 2 } as const;

describe("pack presentation", () => {
  it("only lets the player choose after the pack tears", () => {
    expect(run(opened, select(0))).toBe(initialPackOpeningState);
    expect(run(start, start, select(0))).toMatchObject({ phase: "opening", revealedCardIndexes: [] });
    expect(run(start, opened)).toMatchObject({ phase: "cards", revealedCardIndexes: [] });
  });

  it("accepts out-of-order choices and ignores repeated clicks", () => {
    expect(run(start, opened, select(1), select(0), select(1))).toMatchObject({
      phase: "reveal", currentCardIndex: 1, revealedCardIndexes: [1],
    });
    expect(run(start, opened, select(1), next, tray, select(1))).toMatchObject({
      phase: "cards", revealedCardIndexes: [1],
    });
    expect(run(start, opened, select(1), next, tray, select(0), next, next, select(0))).toMatchObject({
      phase: "transition", revealedCardIndexes: [1, 0],
    });
    expect(run(start, opened, select(1), next, tray, select(0), next, tray, tray)).toMatchObject({
      phase: "summary", revealedCardIndexes: [1, 0],
    });
  });

  it("rejects invalid indices and resets for the next paid pack", () => {
    expect(run(start, opened, select(-1), select(2), select(0.5), select(NaN))).toMatchObject({
      phase: "cards", revealedCardIndexes: [],
    });
    expect(run(start, opened, select(0), { type: "RESET" })).toBe(initialPackOpeningState);
  });
});
