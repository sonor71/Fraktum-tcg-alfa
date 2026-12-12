import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CARDS, RARITY_CHANCE } from "../cards";
import { createUniqueCardId } from "../cardIdentity";
import { PACKS } from "../../data/packs";
import { BATTLE_PASS_REWARDS, FOIL_SERIAL_CHANCE, useGameStore } from "../../useGameStore";
import { applyCloudSaveData } from "../../services/fraktumCloudSync";

const migration = readFileSync(new URL(
  "../../../supabase/migrations/20261128180000_server_authoritative_economy.sql", import.meta.url,
), "utf8");
const seed = JSON.parse(migration.split("$catalog$")[1]);

describe("server catalog and save boundaries", () => {
  it("matches definitions and stable serial prefixes", () => {
    expect(seed.cards).toEqual(CARDS.map((card) => ({
      id: card.id, title: card.title, rarity: card.rarity, prefix: createUniqueCardId(card.id, 1).slice(0, -7),
    })));
  });

  it("matches prices, pools, rarity weights, Foil odds and the entire pass track", () => {
    expect(seed.packs).toEqual(PACKS.map(({ id, price, cardPool }) => ({ id, price, pool: cardPool })));
    expect(seed.rarities).toEqual(Object.entries(RARITY_CHANCE).map(([rarity, weight]) => ({
      rarity, weight, foil: Math.round(FOIL_SERIAL_CHANCE[rarity as keyof typeof FOIL_SERIAL_CHANCE] * 10000),
    })));
    expect(seed.rewards).toEqual(Object.entries(BATTLE_PASS_REWARDS).map(([level, reward]) => ({ level: +level, reward })));
  });

  it("applies legacy preferences without applying economic fields from the same blob", () => {
    const previous = useGameStore.getState();
    try {
      applyCloudSaveData({ state: {
        playerName: "Test", coins: 9999, premium: 9999, xp: 9999, battlePassXp: 9999,
        ownedCards: [{}], ownedMusicDiscs: [10], battlePassChestDrops: { 12: {} }, pendingPackPurchases: { fake: {} },
      } });
      const current = useGameStore.getState();
      expect(current.playerName).toBe("Test");
      for (const field of [
        "coins", "premium", "xp", "battlePassXp", "ownedCards", "ownedMusicDiscs",
        "battlePassChestDrops", "pendingPackPurchases",
      ] as const) expect(current[field]).toBe(previous[field]);
    } finally {
      useGameStore.setState(previous);
    }
  });
});
