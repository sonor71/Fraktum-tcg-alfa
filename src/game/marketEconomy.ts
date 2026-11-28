import type { CardEdition, CardRarity, OwnedCard } from "./types";

const BASE_PRICE: Record<CardRarity, number> = {
  common: 10, rare: 35, epic: 120, mythic: 420, legendary: 1200,
  chromatic: 2600, exotic: 4200, divine: 9000, forgotten: 22000, archaic: 60000,
};

const FOIL_MULTIPLIER: Record<CardRarity, number> = {
  common: 1.15, rare: 1.2, epic: 1.25, mythic: 1.3, legendary: 1.4,
  exotic: 1.5, chromatic: 1.65, divine: 1.8, forgotten: 2, archaic: 2.25,
};

const AUCTION_HOUSE_FEE_PERCENT = 5;
export const AUCTION_HOUSE_FEE_RATE = AUCTION_HOUSE_FEE_PERCENT / 100;
export const MARKET_DAY_MS = 86_400_000;
const DAILY_EVENT_LIMIT = 3;
const HISTORY_DAYS = 30;

export type MarketEvent = {
  id: string;
  accountId: string;
  baseId: string;
  edition: CardEdition;
  at: number;
} & (
  | { kind: "listing" }
  | { kind: "purchase"; sellerId?: string; suspicious?: boolean }
);

type MarketSnapshot = {
  day: number;
  coefficients: Record<string, number>;
};

export type MarketEconomy = {
  snapshots: MarketSnapshot[];
  pending: MarketEvent[];
};

export const EMPTY_MARKET_ECONOMY: MarketEconomy = { snapshots: [], pending: [] };

const marketKey = (baseId: string, edition: CardEdition) => JSON.stringify([baseId, edition]);
const marketDay = (time: number) => Math.floor(time / MARKET_DAY_MS);
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function getSerialOrdinal(instanceId: string) {
  const serial = /^[A-Z0-9]{3}-\d{3}-(\d+)$/.exec(instanceId)?.[1];
  const ordinal = Number(serial);
  return Number.isSafeInteger(ordinal) && ordinal > 0 ? ordinal : undefined;
}

export function getSerialMultiplier(ordinal?: number) {
  return ordinal !== undefined && Number.isSafeInteger(ordinal) && ordinal > 0
    ? 1 + 1 / Math.sqrt(ordinal)
    : 1;
}

export function getMarketCardPrice(
  rarity: CardRarity,
  edition: CardEdition = "serial",
  ordinal?: number,
  marketCoefficient = 1,
) {
  const foil = edition === "foil_serial" ? FOIL_MULTIPLIER[rarity] : 1;
  return Math.round(BASE_PRICE[rarity] * foil * getSerialMultiplier(ordinal) *
    clamp(Number.isFinite(marketCoefficient) ? marketCoefficient : 1, 0.5, 2));
}

export function getAuctionNetProceeds(gross: number) {
  const amount = Number.isFinite(gross) ? Math.max(0, Math.floor(gross)) : 0;
  const fee = Math.ceil(amount * AUCTION_HOUSE_FEE_PERCENT / 100);
  return { gross: amount, fee, net: amount - fee };
}

export function getDailyMarketChange(purchases: number, listings: number) {
  const total = purchases + listings;
  return total > 0 ? clamp(0.08 * (purchases - listings) / total, -0.04, 0.04) : 0;
}

function pairKey(event: MarketEvent) {
  return event.kind === "purchase" && event.sellerId
    ? JSON.stringify([event.accountId, event.sellerId].sort())
    : undefined;
}

function summarizeDay(events: readonly MarketEvent[]) {
  const unique = new Map<string, MarketEvent>();
  for (const event of events) {
    const key = JSON.stringify([event.kind, event.id]);
    if (!unique.has(key)) unique.set(key, event);
  }
  const ordered = [...unique.values()].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id, "en"));
  const pairCounts = new Map<string, number>();
  for (const event of ordered) {
    const pair = pairKey(event);
    if (pair) pairCounts.set(pair, (pairCounts.get(pair) ?? 0) + 1);
  }

  const accountCounts = new Map<string, number>();
  const totals = new Map<string, { purchases: number; listings: number }>();
  for (const event of ordered) {
    const pair = pairKey(event);
    if (event.kind === "purchase" &&
      (event.suspicious || event.accountId === event.sellerId || (pair && (pairCounts.get(pair) ?? 0) > 1))) continue;
    const account = JSON.stringify([event.accountId, event.kind]);
    const count = accountCounts.get(account) ?? 0;
    if (count >= DAILY_EVENT_LIMIT) continue;
    accountCounts.set(account, count + 1);

    const key = marketKey(event.baseId, event.edition);
    const total = totals.get(key) ?? { purchases: 0, listings: 0 };
    if (event.kind === "purchase") total.purchases++;
    else total.listings++;
    totals.set(key, total);
  }
  return totals;
}

/** Close complete UTC days. A snapshot becomes effective at the next UTC midnight. */
export function advanceMarketEconomy(economy: MarketEconomy, now: number): MarketEconomy {
  if (!Number.isFinite(now)) return economy;
  const today = marketDay(now);
  const latest = economy.snapshots.at(-1);
  if (latest && latest.day >= today) return economy;
  const snapshots = [...economy.snapshots];
  let coefficients = latest?.coefficients ?? {};
  const firstDay = latest?.day ?? economy.pending.reduce(
    (day, event) => Math.min(day, marketDay(event.at)), today);
  const eventsByDay = new Map<number, MarketEvent[]>();
  for (const event of economy.pending) {
    const day = marketDay(event.at);
    if (day < firstDay || day >= today) continue;
    const events = eventsByDay.get(day) ?? [];
    events.push(event);
    eventsByDay.set(day, events);
  }

  // Apply old days with activity, but only materialize snapshots inside the retention window.
  const days = new Set(eventsByDay.keys());
  for (let day = Math.max(firstDay, today - HISTORY_DAYS - 1); day < today; day++) days.add(day);
  for (const day of [...days].sort((a, b) => a - b)) {
    if (eventsByDay.has(day)) {
      coefficients = { ...coefficients };
      for (const [key, counts] of summarizeDay(eventsByDay.get(day) ?? [])) {
        coefficients[key] = clamp((coefficients[key] ?? 1) *
          (1 + getDailyMarketChange(counts.purchases, counts.listings)), 0.5, 2);
      }
    }
    if (day + 1 >= today - HISTORY_DAYS) snapshots.push({ day: day + 1, coefficients });
  }
  if (!snapshots.length) snapshots.push({ day: today, coefficients });
  return {
    snapshots: snapshots.filter((snapshot) => snapshot.day >= today - HISTORY_DAYS),
    pending: economy.pending.filter((event) => marketDay(event.at) >= today),
  };
}

export function recordLocalMarketEvent(economy: MarketEconomy, event: Omit<MarketEvent, "accountId">) {
  const accountId = "local";
  const day = marketDay(event.at);
  if ((economy.snapshots.at(-1)?.day ?? day) > day) return economy;
  const pending = economy.pending.filter((entry) =>
    entry.accountId === accountId && entry.kind === event.kind && marketDay(entry.at) === day);
  if (pending.length >= DAILY_EVENT_LIMIT || pending.some((entry) => entry.id === event.id)) return economy;
  return { ...economy, pending: [...economy.pending, { ...event, accountId }] };
}

export function getMarketCoefficient(economy: MarketEconomy, baseId: string, edition: CardEdition) {
  return economy.snapshots.at(-1)?.coefficients[marketKey(baseId, edition)] ?? 1;
}

export function getOwnedMarketValue(economy: MarketEconomy, card: Pick<OwnedCard, "baseId" | "rarity" | "edition" | "isFoil" | "instanceId">) {
  const edition = card.isFoil || card.edition === "foil_serial" ? "foil_serial" : "serial";
  return getMarketCardPrice(card.rarity, edition, getSerialOrdinal(card.instanceId),
    getMarketCoefficient(economy, card.baseId, edition));
}

export function getMarketPriceHistory(
  economy: MarketEconomy,
  card: { baseId: string; rarity: CardRarity; edition: CardEdition; ordinal?: number },
  days: 1 | 7 | 30,
) {
  const currentDay = economy.snapshots.at(-1)?.day ?? 0;
  const key = marketKey(card.baseId, card.edition);
  return economy.snapshots.filter((snapshot) => snapshot.day >= currentDay - days).map((snapshot) => ({
    at: snapshot.day * MARKET_DAY_MS,
    price: getMarketCardPrice(card.rarity, card.edition, card.ordinal, snapshot.coefficients[key] ?? 1),
  }));
}
