import CARDS from "../src/data/cards.json" with { type: "json" };
import { createUniqueCardId } from "../src/game/cardIdentity";
import { getDeckCardKind } from "../src/game/deckRules";

export function copy(baseId: string, n = 1, isFoil = false) {
  return { baseId, instanceId: createUniqueCardId(baseId,n), obtainedAt: 1, isFoil,
    edition: isFoil ? "foil_serial" : "serial" };
}

export function battleDeck() {
  const ownedCards = CARDS.filter(c => getDeckCardKind(c.type) === "main").slice(0, 20).map(c => copy(c.id));
  return { ownedCards, deckIds: ownedCards.map(c => c.instanceId) };
}
