import { CARDS_BY_ID } from "../game/cards";
import type { OwnedCard } from "../game/types";
import { sanitizeDeckIds } from "../game/deckRules";
import { getLevelProgressFromTotalXp, getMarketCardPrice, useGameStore, type BattlePassChestDrop } from "../useGameStore";
import { requireSupabase } from "./supabaseClient";

type ServerCard = {
  id: string;
  base_id: string;
  serial_label: string;
  foil: boolean;
  origin: string;
  obtained_at: string;
};

type Receipt = {
  packInstanceId?: string;
  cards?: ServerCard[];
  card?: ServerCard;
  chestDrop?: BattlePassChestDrop;
};
type ServerSnapshot = {
  user_id: string;
  revision: number;
  coins: number;
  premium: number;
  xp: number;
  pass_xp: number;
  wins: number;
  cards: ServerCard[];
  packs: { id: string; pack_id: string; obtained_at: string; source: "shop" | "pass" }[];
  claims: Record<string, Receipt>;
  discs: number[];
  opened_packs: number;
};

let activeUser: string | null = null;
let generation = 0;
let appliedRevision = -1;
const pendingBuys = new Map<string, Promise<string>>();

export function setEconomyUser(userId: string | null) {
  if (activeUser === userId) return;
  generation++;
  activeUser = userId;
  appliedRevision = -1;
  useGameStore.setState({
    serverEconomyReady: false, serverEconomyUserId: userId, coins: 0, free: 0, premium: 0, xp: 0, level: 1,
    battlePassXp: 0, wins: 0, ownedCards: [], pendingPackPurchases: {},
    openedPacksCount: 0, claimedBattlePassRewards: [], battlePassChestDrops: {}, ownedMusicDiscs: [],
    deckIds: [], showcaseCardIds: [], willUpgrades: { maxWill: 0, regen: 0 },
  });
}

function projectCard(card: ServerCard): OwnedCard {
  const definition = CARDS_BY_ID[card.base_id];
  if (!definition) throw new Error("ECONOMY_CATALOG_MISMATCH");
  const edition = card.foil ? "foil_serial" : "serial";
  return {
    ...definition, serverId: card.id, instanceId: card.serial_label, baseId: card.base_id,
    frontSrc: definition.frontSrc ?? definition.image,
    obtainedAt: Date.parse(card.obtained_at), packId: card.origin, edition, isFoil: card.foil,
    foilColor: card.foil ? definition.rarity : undefined, marketValue: getMarketCardPrice(definition.rarity, edition),
  };
}

function applySnapshot(snapshot: ServerSnapshot) {
  if (snapshot.revision <= appliedRevision) return;
  const before = useGameStore.getState();
  const cards = snapshot.cards.map(projectCard);
  const cardIds = new Set(cards.map((card) => card.instanceId));
  const previouslyOwned = new Map(before.ownedCards.map((card) => [card.instanceId, card]));
  const ownedCards = cards.map((card) => ({
    ...card, isNew: previouslyOwned.get(card.instanceId)?.isNew ?? (before.serverEconomyReady && !previouslyOwned.has(card.instanceId)),
  }));
  appliedRevision = snapshot.revision;
  useGameStore.setState({
    serverEconomyReady: true,
    coins: snapshot.coins, free: snapshot.coins, premium: snapshot.premium,
    xp: snapshot.xp, level: getLevelProgressFromTotalXp(snapshot.xp).level, wins: snapshot.wins,
    battlePassXp: snapshot.pass_xp, ownedCards, openedPacksCount: snapshot.opened_packs,
    pendingPackPurchases: Object.fromEntries(snapshot.packs.map((pack) => [
      pack.id, { source: pack.source, packId: pack.pack_id, createdAt: Date.parse(pack.obtained_at) },
    ])),
    claimedBattlePassRewards: Object.keys(snapshot.claims).map(Number).sort((a, b) => a - b),
    battlePassChestDrops: Object.fromEntries(Object.entries(snapshot.claims)
      .flatMap(([level, claim]) => claim.chestDrop ? [[level, claim.chestDrop]] : [])),
    ownedMusicDiscs: snapshot.discs,
    deckIds: sanitizeDeckIds(ownedCards, before.deckIds),
    showcaseCardIds: before.showcaseCardIds.filter((id) => cardIds.has(id)),
  });
}

async function economy(action: "state" | "buy_pack" | "open_pack" | "claim_pass", parameters: {
  p_id?: string; p_pack?: string; p_level?: number;
} = {}) {
  const user = activeUser;
  const requestGeneration = generation;
  if (!user) throw new Error("AUTH_REQUIRED");
  const { data, error } = await requireSupabase().rpc("fraktum_economy", { p_action: action, p_expected_user: user, ...parameters });
  if (error) throw new Error(error.message);
  const envelope = data as { state: ServerSnapshot; result?: Receipt };
  if (generation !== requestGeneration || envelope.state.user_id !== user) throw new Error("AUTH_CHANGED");
  applySnapshot(envelope.state);
  return envelope.result;
}

export const refreshServerEconomy = () => economy("state");

export async function buyServerPack(packId: string) {
  const user = activeUser;
  if (!user) throw new Error("AUTH_REQUIRED");
  const key = `fraktum.economy.buy.${user}.${packId}`;
  const existing = pendingBuys.get(key);
  if (existing) return existing;
  const id = localStorage.getItem(key) ?? crypto.randomUUID();
  localStorage.setItem(key, id);
  function releaseRequestKey() {
    if (localStorage.getItem(key) === id) localStorage.removeItem(key);
  }
  const buy = (async () => {
    try {
      const result = await economy("buy_pack", { p_pack: packId, p_id: id });
      if (!result?.packInstanceId) throw new Error("INVALID_PURCHASE_RECEIPT");
      releaseRequestKey();
      return result.packInstanceId;
    } catch (error) {
      if (error instanceof Error &&
        ["UNKNOWN_PACK", "INVALID_ARGUMENTS", "INSUFFICIENT_COINS", "IDEMPOTENCY_CONFLICT"].includes(error.message)) {
        releaseRequestKey();
      }
      throw error;
    } finally {
      pendingBuys.delete(key);
    }
  })();
  pendingBuys.set(key, buy);
  return buy;
}

export async function openServerPack(packId: string) {
  const receipt = await economy("open_pack", { p_id: packId });
  if (!receipt?.cards?.length) throw new Error("INVALID_PACK_RECEIPT");
  return receipt.cards.map(projectCard);
}

export async function claimServerPass(level: number) {
  const receipt = await economy("claim_pass", { p_level: level });
  if (!receipt) throw new Error("INVALID_PASS_RECEIPT");
  return { card: receipt.card ? projectCard(receipt.card) : undefined, chestDrop: receipt.chestDrop };
}

export function economyErrorMessage(error: unknown) {
  const code = error instanceof Error ? error.message : "";
  switch (code) {
    case "ECONOMY_DISABLED": return "Серверная экономика ещё не включена.";
    case "AUTH_REQUIRED": return "Войди в аккаунт FRAKTUM.";
    case "AUTH_CHANGED": return "Аккаунт изменился. Повтори действие.";
    case "INSUFFICIENT_COINS": return "Недостаточно монет.";
    case "PACK_NOT_AVAILABLE": return "Пак недоступен для этого аккаунта.";
    case "PASS_LEVEL_LOCKED": return "Этот уровень пасса ещё закрыт.";
    default: return "Не удалось подтвердить операцию. Повтори попытку.";
  }
}
