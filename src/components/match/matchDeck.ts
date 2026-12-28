import type { CardDefinition, StartMatchPayload } from "../../game/core/types";
import { FRAKTUM_MAIN_DECK_SIZE, splitDeckSelection } from "../../game/deckRules";
import { getWillCostByRarity } from "../../game/rarityWillCost";
import type { OnlinePlayerSnapshot } from "../../services/onlineMatchmaking";
import type { OwnedCard, WillMatchStats } from "../../useGameStore";

function safeNumber(value: unknown, fallback = 0) {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function readOwnedCardText(card: OwnedCard, keys: string[], fallback = "") {
  const record = card as unknown as Record<string, unknown>;

  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim().length > 0) return value;
  }

  return fallback;
}

function normalizeMatchCardType(value: unknown) {
  const raw = String(value ?? "effect").trim().toLowerCase();

  if (raw === "hero" || raw === "character" || raw === "персонаж") return "character";
  if (raw === "bonus" || raw === "upgrade" || raw === "бонус" || raw === "улучшение") return "bonus";
  if (raw === "event" || raw === "событие") return "event";
  if (raw === "tactic" || raw === "тактика") return "tactic";
  if (raw === "effect" || raw === "эффект") return "effect";

  return raw || "effect";
}

function ownedCardToMatchDefinition(card: OwnedCard): CardDefinition {
  const record = card as unknown as Record<string, unknown>;
  const baseId = readOwnedCardText(card, ["baseId", "id"], card.instanceId);
  const title = readOwnedCardText(card, ["title", "ruTitle", "name"], baseId);
  const image = readOwnedCardText(card, ["frontSrc", "image", "imageUrl", "src", "path"], "/cards/card-back.png");
  const type = normalizeMatchCardType(record.type);
  const rarity = readOwnedCardText(card, ["rarity"], "common");
  const cost = getWillCostByRarity(rarity);
  const attack = Math.max(0, Math.floor(safeNumber(record.attack, 0)));
  const health = Math.max(0, Math.floor(safeNumber(record.health, 0)));

  return {
    id: baseId,
    title,
    ruTitle: title,
    name: title,
    type,
    rarity,
    cost,
    willCost: cost,
    attack,
    health,
    image,
    imageUrl: image,
    src: image,
    path: image,
    description: readOwnedCardText(card, ["description", "text", "effectText"], ""),
    effectKey: readOwnedCardText(card, ["effectKey"], ""),
    effects: Array.isArray(record.effects) ? record.effects : undefined,
    collection: readOwnedCardText(card, ["collection"], ""),
    inventoryInstanceId: card.instanceId,
    edition: record.edition,
    isFoil: record.isFoil,
    foilColor: record.foilColor,
  } as unknown as CardDefinition;
}

type MatchDeckLoadout = {
  mainDeck: CardDefinition[];
  hero?: CardDefinition;
  bonusCards: CardDefinition[];
  mainDeckCount: number;
  isReady: boolean;
};

export function buildPlayerLoadoutForMatch(
  ownedCards: OwnedCard[],
  deckIds: string[],
): MatchDeckLoadout {
  const selection = splitDeckSelection(ownedCards, deckIds);
  const mainDeck = selection.mainDeck.map(ownedCardToMatchDefinition);
  const hero = selection.character
    ? ownedCardToMatchDefinition(selection.character)
    : undefined;
  const bonusCards = selection.bonusCards.map(ownedCardToMatchDefinition);

  return {
    mainDeck,
    hero,
    bonusCards,
    mainDeckCount: mainDeck.length,
    isReady: mainDeck.length === FRAKTUM_MAIN_DECK_SIZE,
  };
}

export function buildMatchPayloadFromDeck(
  ownedCards: OwnedCard[],
  deckIds: string[],
  willStats: WillMatchStats,
  seed = Date.now(),
): StartMatchPayload {
  const loadout = buildPlayerLoadoutForMatch(ownedCards, deckIds);

  if (!loadout.isReady) {
    return {
      seed,
      playerWillStats: willStats,
      deckError: `A FRAKTUM match requires exactly ${FRAKTUM_MAIN_DECK_SIZE} unique main-deck cards.`,
    };
  }

  return {
    seed,
    playerDeck: loadout.mainDeck,
    playerHero: loadout.hero,
    playerBonusCards: loadout.bonusCards,
    playerWillStats: willStats,
  };
}

export function buildOnlinePlayerSnapshot(
  playerName: string,
  ownedCards: OwnedCard[],
  deckIds: string[],
  willStats: WillMatchStats,
  level: number,
  avatar?: string,
): OnlinePlayerSnapshot {
  const loadout = buildPlayerLoadoutForMatch(ownedCards, deckIds);

  return {
    playerName: playerName || "FRAKTUM Player",
    avatar,
    level,
    deck: loadout.mainDeck,
    deckSize: loadout.mainDeckCount,
    hero: loadout.hero,
    bonusCards: loadout.bonusCards,
    willStats,
    createdAt: new Date().toISOString(),
  };
}
