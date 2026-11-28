import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("../../services/supabaseClient", () => ({ requireSupabase: () => ({ rpc }) }));

import { buyServerPack, refreshServerEconomy, setEconomyUser } from "../../services/serverEconomy";
import { useGameStore } from "../../useGameStore";

function response(user: string, revision: number, coins: number, packInstanceId?: string) {
  return {
    error: null,
    data: {
      state: {
        user_id: user, revision, coins, premium: 10, xp: 0, pass_xp: 0, wins: 0,
        cards: [], packs: [], claims: {}, discs: [], opened_packs: 0,
      },
      result: packInstanceId ? { packInstanceId } : undefined,
    },
  };
}

beforeEach(() => {
  setEconomyUser("player-a");
  rpc.mockReset();
});

afterEach(() => {
  setEconomyUser(null);
  vi.unstubAllGlobals();
});

describe("server economy client", () => {
  it("keeps the newest snapshot when requests finish out of order", async () => {
    const older = Promise.withResolvers<ReturnType<typeof response>>();
    rpc.mockReturnValueOnce(older.promise).mockResolvedValueOnce(response("player-a", 2, 220));
    const pending = refreshServerEconomy();
    await refreshServerEconomy();
    older.resolve(response("player-a", 1, 300));
    await pending;
    expect(useGameStore.getState().coins).toBe(220);
  });

  it("ignores an in-flight response from an earlier account", async () => {
    const pendingResponse = Promise.withResolvers<ReturnType<typeof response>>();
    rpc.mockReturnValueOnce(pendingResponse.promise).mockResolvedValueOnce(response("player-b", 0, 300));
    const pending = refreshServerEconomy();
    const rejected = expect(pending).rejects.toThrow("AUTH_CHANGED");
    setEconomyUser("player-b");
    await refreshServerEconomy();
    pendingResponse.resolve(response("player-a", 9, 9999));
    await rejected;
    expect(useGameStore.getState().coins).toBe(300);
  });

  it("reuses the stored purchase UUID after an unknown transport failure", async () => {
    const storage = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    });
    rpc.mockRejectedValueOnce(new TypeError("disconnected")).mockResolvedValueOnce(response("player-a", 1, 220, "pack"));
    await expect(buyServerPack("normal")).rejects.toThrow("disconnected");
    const first = rpc.mock.calls[0][1];
    expect(storage.size).toBe(1);
    expect(await buyServerPack("normal")).toBe("pack");
    expect(rpc.mock.calls[1][1]).toEqual(first);
    expect(storage.size).toBe(0);
  });
});
