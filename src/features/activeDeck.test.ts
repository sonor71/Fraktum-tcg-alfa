import sql from "../../supabase/migrations/20270102101000_collection_rating.sql?raw";
import { describe, expect, it, vi } from "vitest";
import { CARDS, RARITY_ORDER } from "../game/cards";
import { FRAKTUM_MAIN_DECK_SIZE, FRAKTUM_MAX_BONUS_CARDS, FRAKTUM_MAX_CHARACTER_CARDS, getDeckCardKind } from "../game/deckRules";
import { clearServerDeck, refreshServerDeck, saveServerDeck, useServerDeck } from "./activeDeck";
import { socialRequest } from "./socialApi";

vi.mock("./socialApi", async importOriginal => ({
  ...await importOriginal<typeof import("./socialApi")>(), socialRequest: vi.fn(),
}));

const user = "11111111-1111-4111-8111-111111111111";
const cards = CARDS.filter(card => getDeckCardKind(card.type)==="main").slice(0,FRAKTUM_MAIN_DECK_SIZE)
  .map((card,i) => ({id:"aaaaaaaa-1111-4111-8111-"+String(i).padStart(12,"0"), base_id:card.id, foil:i===0, serial:"QA-"+i}));
const selected = cards.map(card => card.id);

describe("server deck contract", () => {
  it("keeps the release snapshot in sync with the real deck, definitions and rarity scale", () => {
    const [,limits,snapshot] = sql.match(/values \((.*?), \$definitions\$([\s\S]*?)\$definitions\$/)!;
    expect(limits.split(",").map(Number)).toEqual([FRAKTUM_MAIN_DECK_SIZE,FRAKTUM_MAX_CHARACTER_CARDS,FRAKTUM_MAX_BONUS_CARDS]);
    expect(JSON.parse(snapshot)).toEqual(Object.fromEntries(CARDS.map(card => [card.id,[getDeckCardKind(card.type),card.rarity]])));
    expect(JSON.parse(sql.match(/values \(1,'(\{.*?\})'/)![1])).toEqual(RARITY_ORDER);
  });
  it("uses only the confirmed selection and sends no client-side weights", async () => {
    vi.mocked(socialRequest).mockResolvedValueOnce({available:true,cards,selected:[],valid:false});
    await refreshServerDeck(user);
    vi.mocked(socialRequest).mockResolvedValueOnce({valid:true}).mockResolvedValueOnce({available:true,cards,selected,valid:true});
    await saveServerDeck(user,selected);
    expect(socialRequest).toHaveBeenCalledWith(user,"save_deck",{p_ids:selected});
    expect(useServerDeck.getState().active).toBe(true);
    expect(useServerDeck.getState().cards[0].isFoil).toBe(true);
    vi.mocked(socialRequest).mockResolvedValueOnce({available:true,cards:cards.slice(1),selected,valid:false});
    await refreshServerDeck(user);
    expect(useServerDeck.getState().active).toBe(false);
  });
  it("drops responses arriving after account logout", async () => {
    vi.mocked(socialRequest).mockResolvedValueOnce({available:true,cards,selected,valid:true});
    const pending = refreshServerDeck(user);
    clearServerDeck();
    await pending;
    expect(useServerDeck.getState().cards).toEqual([]);
  });
});
