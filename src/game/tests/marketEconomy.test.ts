import { afterEach, describe, expect, it, vi } from "vitest";
import {
  advanceMarketEconomy, EMPTY_MARKET_ECONOMY, getAuctionNetProceeds, getDailyMarketChange,
  getMarketCardPrice, getMarketCoefficient, getMarketPriceHistory, getOwnedMarketValue,
  getSerialMultiplier, getSerialOrdinal, MARKET_DAY_MS, type MarketEvent,
} from "../marketEconomy";
import { CARDS, getMarketOfferPrice, useGameStore } from "../../useGameStore";

const day = Date.UTC(2026, 10, 28);
const card = { baseId: "ice", rarity: "common", edition: "serial" } as const;

function purchase(id: string, fields: Partial<MarketEvent> = {}): MarketEvent {
  return { ...card, at: day, accountId: "buyer", ...fields, id, kind: "purchase" };
}

function listing(id: string, fields: Partial<MarketEvent> = {}): MarketEvent {
  return { ...card, at: day, accountId: "seller", ...fields, id, kind: "listing" };
}

afterEach(() => {
  vi.restoreAllMocks();
  useGameStore.getState().resetProgress();
});

describe("market pricing", () => {
  it.each([
    ["common", 10, 23], ["rare", 35, 84], ["epic", 120, 300], ["mythic", 420, 1092],
    ["legendary", 1200, 3360], ["exotic", 4200, 12600], ["chromatic", 2600, 8580],
    ["divine", 9000, 32400], ["forgotten", 22000, 88000], ["archaic", 60000, 270000],
  ] as const)("keeps the %s base price and applies the Foil premium", (rarity, base, firstFoil) => {
    expect(getMarketCardPrice(rarity)).toBe(base);
    expect(getMarketCardPrice(rarity, "foil_serial", 1)).toBe(firstFoil);
  });

  it.each([[1, 2], [2, 1.707107], [10, 1.316228], [100, 1.1], [1000, 1.031623]])(
    "prices serial %s by 1 + 1/sqrt(n)", (ordinal, multiplier) => {
      expect(getSerialOrdinal(`ICE-049-${String(ordinal).padStart(6, "0")}`)).toBe(ordinal);
      expect(getSerialMultiplier(ordinal)).toBeCloseTo(multiplier, 6);
    },
  );

  it("applies a neutral serial multiplier for missing or invalid numbers", () => {
    expect(getSerialOrdinal("legacy-id")).toBeUndefined();
    expect(getSerialOrdinal("ICE-049-000000")).toBeUndefined();
    expect(getSerialMultiplier(-1)).toBe(1);
    expect(getSerialMultiplier(2.5)).toBe(1);
  });

  it("charges 5% rounded up in whole Premium", () => {
    expect(getAuctionNetProceeds(100)).toEqual({ gross: 100, fee: 5, net: 95 });
    expect(getAuctionNetProceeds(21)).toEqual({ gross: 21, fee: 2, net: 19 });
    expect(getAuctionNetProceeds(0)).toEqual({ gross: 0, fee: 0, net: 0 });
  });
});

describe("daily market", () => {
  const initial = advanceMarketEconomy(EMPTY_MARKET_ECONOMY, day);

  it("uses the imbalance formula with zero activity and four percent limits", () => {
    expect(getDailyMarketChange(0, 0)).toBe(0);
    expect(getDailyMarketChange(3, 2)).toBeCloseTo(0.016);
    expect(getDailyMarketChange(9, 1)).toBe(0.04);
    expect(getDailyMarketChange(1, 9)).toBe(-0.04);
  });

  it("closes each complete day once and keeps editions separate", () => {
    const input = { ...initial, pending: [purchase("p"), listing("l", { edition: "foil_serial" })] };
    expect(advanceMarketEconomy(input, day + MARKET_DAY_MS - 1)).toBe(input);
    const next = advanceMarketEconomy(input, day + MARKET_DAY_MS);
    expect(getMarketCoefficient(next, "ice", "serial")).toBe(1.04);
    expect(getMarketCoefficient(next, "ice", "foil_serial")).toBe(0.96);
    expect(advanceMarketEconomy(next, day + MARKET_DAY_MS)).toBe(next);
    expect(getMarketCoefficient(next, "fire", "serial")).toBe(1);
  });

  it("counts three purchases and three listings per account across cards and editions", () => {
    const accountId = "same-account";
    const pending = [
      purchase("0", { accountId, baseId: "fire" }), purchase("1", { accountId, edition: "foil_serial" }),
      purchase("2", { accountId }), purchase("3", { accountId }),
      listing("0", { accountId, baseId: "fire" }), listing("1", { accountId, edition: "foil_serial" }),
      listing("2", { accountId }), listing("3", { accountId, baseId: "other" }),
    ];
    const next = advanceMarketEconomy({ ...initial, pending }, day + MARKET_DAY_MS);
    expect(getMarketCoefficient(next, "ice", "serial")).toBe(1);
    expect(getMarketCoefficient(next, "other", "serial")).toBe(1);
  });

  it("deduplicates events and excludes self trades, flagged deals and repeated pairs", () => {
    const one = purchase("valid", { sellerId: "seller" });
    const pending = [
      one, one, listing("l"),
      purchase("self", { sellerId: "buyer" }),
      purchase("flagged", { sellerId: "flagged", suspicious: true }),
      purchase("pair-a", { sellerId: "recurring" }),
      purchase("pair-b", { accountId: "recurring", sellerId: "buyer" }),
    ];
    const next = advanceMarketEconomy({ ...initial, pending }, day + MARKET_DAY_MS);
    expect(getMarketCoefficient(next, "ice", "serial")).toBe(1);
  });

  it("retains 30 days and clamps absolute coefficients after sustained pressure", () => {
    const pending = Array.from({ length: 40 }, (_, index) => [
      purchase(`p${index}`, { at: day + index * MARKET_DAY_MS }),
      listing(`l${index}`, { at: day + index * MARKET_DAY_MS, edition: "foil_serial" }),
    ]).flat();
    const next = advanceMarketEconomy({ ...initial, pending }, day + 40 * MARKET_DAY_MS);
    expect(getMarketCoefficient(next, "ice", "serial")).toBe(2);
    expect(getMarketCoefficient(next, "ice", "foil_serial")).toBe(0.5);
    expect(getMarketPriceHistory(next, card, 1)).toHaveLength(2);
    expect(getMarketPriceHistory(next, card, 7)).toHaveLength(8);
    expect(getMarketPriceHistory(next, card, 30)).toHaveLength(31);
    expect(getMarketPriceHistory(next, card, 1).at(-1)?.price).toBe(20);
  });
});

describe("market store integration", () => {
  it("uses the next serial for quote and debit without rewriting owned cards", () => {
    vi.spyOn(Date, "now").mockReturnValue(day);
    useGameStore.setState({ premium: 100 });
    const definition = CARDS.find((entry) => entry.id === "ice")!;
    const before = useGameStore.getState();
    const original = before.grantCards([{ baseId: "ice", isFoil: false }])[0];
    const quote = getMarketOfferPrice(useGameStore.getState(), definition, "foil_serial");
    const stale = before.purchaseMarketCard("ice", "foil_serial", quote - 1);
    expect(stale.ok).toBe(false);
    const result = before.purchaseMarketCard("ice", "foil_serial", quote);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(getSerialOrdinal(result.card.instanceId)).toBe(2);
    expect(result.price).toBe(quote);
    expect(useGameStore.getState().premium).toBe(100 - quote);
    expect(useGameStore.getState().ownedCards[1].instanceId).toBe(original.instanceId);
    expect(getOwnedMarketValue(useGameStore.getState().marketEconomy, original)).toBe(20);
  });

  it("records only three successful local purchases and three listings irrespective of asking price", () => {
    vi.spyOn(Date, "now").mockReturnValue(day);
    useGameStore.setState({ premium: 1000 });
    const { purchaseMarketCard, createAuctionListing, processAuctionMarket } = useGameStore.getState();
    for (let index = 0; index < 4; index++) {
      const result = purchaseMarketCard("ice");
      if (!result.ok) throw new Error("Expected a successful purchase");
      createAuctionListing(result.card.instanceId, 100_000 * (index + 1), 60);
    }
    const { pending } = useGameStore.getState().marketEconomy;
    expect(pending.filter(({ kind }) => kind === "listing")).toHaveLength(3);
    expect(pending.filter(({ kind }) => kind === "purchase")).toHaveLength(3);
    processAuctionMarket(day + MARKET_DAY_MS);
    expect(getMarketCoefficient(useGameStore.getState().marketEconomy, "ice", "serial")).toBe(1);
  });

  it("keeps older active lots and reserves no bot bids", () => {
    vi.spyOn(Date, "now").mockReturnValue(day);
    const { grantCards, createAuctionListing, cancelAuctionListing, processAuctionMarket } = useGameStore.getState();
    const cards = grantCards(Array.from({ length: 61 }, () => ({ baseId: "ice", isFoil: false })));
    const lots = cards.map((entry) => createAuctionListing(entry.instanceId, 100, 60));
    processAuctionMarket(day + 1000);
    expect(useGameStore.getState().auctionListings).toHaveLength(61);
    expect(useGameStore.getState().auctionListings.every((lot) => lot.bidCount === 0)).toBe(true);
    expect(cancelAuctionListing(lots[0]!)).toBe(true);
    expect(useGameStore.getState().ownedCards[0].instanceId).toBe(cards[0].instanceId);
  });
});

it("hydrates a pre-v2 save without changing serials, ownership or wallet balances", async () => {
  const serial = "ICE-049-000042";
  const state = {
    coins: 300, premium: 72, cardSerials: { ice: 42 }, deckIds: [serial],
    ownedCards: [{ instanceId: serial, baseId: "ice", isFoil: true, obtainedAt: day, marketValue: 80 }],
  };
  vi.stubGlobal("localStorage", {
    getItem: () => JSON.stringify({ state, version: 13 }),
    setItem: vi.fn(),
    removeItem: vi.fn(),
  });
  try {
    vi.resetModules();
    const { useGameStore: rehydratedStore } = await import("../../useGameStore");
    const rehydrated = rehydratedStore.getState();
    expect(rehydrated).toMatchObject({
      coins: 300, premium: 72, cardSerials: { ice: 42 }, deckIds: [serial],
      ownedCards: [{ instanceId: serial, edition: "foil_serial", marketValue: 13 }],
    });
    expect(getMarketCoefficient(rehydrated.marketEconomy, "ice", "foil_serial")).toBe(1);
  } finally {
    vi.unstubAllGlobals();
  }
});
