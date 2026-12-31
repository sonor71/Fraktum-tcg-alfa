import { describe, expect, it } from "vitest";
import { createInitialMatchState } from "../engine/MatchEngine";
import { createMatchDebugStateSummary, diffMatchStates, findAppendedLogLines, makeDebugSession, sanitizeDebugValue, serializeDebugSession } from "../../components/match/debug/matchDebugUtils";

describe("match debug utilities", () => {
  it("summarizes safe public match state without enemy hand contents", () => {
    const state = createInitialMatchState({ seed: 1 });
    const summary = createMatchDebugStateSummary(state);
    expect(summary.matchId).toBe(state.id);
    expect(summary.player.handCount).toBe(state.player.hand.length);
    expect(summary.enemy.handCount).toBe(state.enemy.hand.length);
    expect(summary.enemy.slots).toHaveLength(state.board.enemySlots.length);
    expect(JSON.stringify(summary)).not.toContain(state.enemy.hand[0]?.instanceId ?? "__missing__");
  });

  it("diffs HP, turn, and board changes", () => {
    const before = createInitialMatchState({ seed: 2 });
    const card = before.player.hand[0];
    const after = {
      ...before,
      turn: before.turn + 1,
      enemy: { ...before.enemy, hp: before.enemy.hp - 3 },
      board: { ...before.board, playerSlots: [card, ...before.board.playerSlots.slice(1)] },
    };
    const changes = diffMatchStates(before, after, "PLAY_CARD", ["Player played a card."]);
    expect(changes.some((change) => change.message.includes("Turn"))).toBe(true);
    expect(changes.some((change) => change.message.includes("Enemy HP"))).toBe(true);
    expect(changes.some((change) => change.message.includes("Player slot 1"))).toBe(true);
  });


  it("finds appended entries after the bounded engine log drops old lines", () => {
    const previous = ["line-1", "line-2", "line-3", "line-4"];
    const next = ["line-3", "line-4", "line-5", "line-6"];

    expect(findAppendedLogLines(previous, next)).toEqual(["line-5", "line-6"]);
  });

  it("exports every retained event and preserves structured card snapshots", () => {
    const state = createInitialMatchState({ seed: 1 });
    const before = createMatchDebugStateSummary(state);
    const after = createMatchDebugStateSummary({ ...state, battleNumber: 2, seriesScore: { player: 1, enemy: 0 } });
    const event = {
      id: "roll", sequence: 1, timestamp: 100, elapsedMs: 100, matchId: state.id,
      source: "online_remote", category: "roll", level: "info", message: "D20",
      before, after, metadata: { accessToken: "secret" },
    } as const;
    const session = makeDebugSession({ matchId: state.id, mode: "online", startTime: 0,
      playerNames: { player: "A", enemy: "B" }, ignoredOnlineDeliveries: 1986,
      events: Array.from({ length: 120 }, (_, index) => ({ ...event, sequence: index + 1 })), finalState: after });
    const parsed = JSON.parse(serializeDebugSession(session));
    expect(parsed.events).toHaveLength(120);
    expect(parsed.events[119].before).toEqual(before);
    expect(parsed.events[119].after).toEqual(after);
    expect(parsed.ignoredOnlineDeliveries).toBe(1986);
    expect(parsed.events[0].metadata.accessToken).toBe("[REDACTED]");
  });

  it("redacts secret-like keys", () => {
    const sanitized = sanitizeDebugValue({ accessToken: "secret", nested: { anonKey: "secret" } });
    expect(JSON.stringify(sanitized)).not.toContain("secret");
  });
});
