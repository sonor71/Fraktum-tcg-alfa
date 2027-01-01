import { create } from "zustand";
import { CARDS_BY_ID } from "../game/cards";
import { isMainDeckReady, sanitizeDeckIds } from "../game/deckRules";
import { useGameStore, type OwnedCard } from "../useGameStore";
import { isPlayerId, socialRequest } from "./socialApi";

type Choice = { id: string; base_id: string; foil: boolean; serial: string };
type DeckReply = { available: boolean; valid?: boolean; selected?: string[]; cards?: Choice[] };
type ServerCard = OwnedCard & { serialLabel: string };
type ServerDeck = {
  user: string | null;
  available: boolean;
  error: string;
  cards: ServerCard[];
  selected: string[];
  active: boolean;
};

const empty: ServerDeck = { user: null, available: false, error: "", cards: [], selected: [], active: false };
export const useServerDeck = create<ServerDeck>()(() => empty);
let revision = 0;

export function clearServerDeck() {
  revision++;
  useServerDeck.setState(empty);
}

export async function refreshServerDeck(user: string) {
  const request = ++revision;
  if (useServerDeck.getState().user !== user) useServerDeck.setState({...empty, user});
  try {
    const reply = await socialRequest<DeckReply>(user, "deck_choices");
    if (request !== revision) return;
    if (!reply?.available) {
      useServerDeck.setState({...empty, user});
      return;
    }
    if (!Array.isArray(reply.cards) || !Array.isArray(reply.selected)) throw new Error("Некорректный ответ TatNet.");
    // Match projections only. Never import these UUIDs or placeholder values into the local economy.
    const cards: ServerCard[] = reply.cards.flatMap(row => {
      const definition = CARDS_BY_ID[row.base_id];
      if (!definition || !isPlayerId(row.id) || typeof row.foil !== "boolean") return [];
      return [{...definition, instanceId: row.id, baseId: row.base_id, serialLabel: row.serial,
        frontSrc: definition.frontSrc || definition.image, obtainedAt: 0, marketValue: 0,
        isFoil: row.foil, edition: row.foil ? "foil_serial" : "serial"}];
    });
    const selected = reply.selected;
    const active = reply.valid === true && sanitizeDeckIds(cards, selected).length === selected.length
      && isMainDeckReady(cards, selected);
    useServerDeck.setState({user, cards, selected, active, available: true, error: ""});
  } catch (error) {
    if (request === revision) useServerDeck.setState({...empty, user,
      error: error instanceof Error ? error.message : "Не удалось загрузить колоду."});
  }
}

export async function saveServerDeck(user: string, ids: string[]) {
  if (useServerDeck.getState().user !== user) throw new Error("Сеанс сменился.");
  const reply = await socialRequest<{ valid: boolean }>(user, "save_deck", {p_ids: ids});
  if (useServerDeck.getState().user !== user || reply?.valid !== !!ids.length)
    throw new Error("Сервер не подтвердил выбор колоды.");
  await refreshServerDeck(user);
  const state = useServerDeck.getState();
  if (state.user !== user || state.active !== !!ids.length || state.selected.join() !== ids.join())
    throw new Error("Обновите колоду и проверьте состав.");
}

export function useActiveDeck() {
  const localCards = useGameStore(state => state.ownedCards);
  const localIds = useGameStore(state => state.deckIds);
  const server = useServerDeck();
  return server.active ? {ownedCards:server.cards, deckIds:server.selected} : {ownedCards:localCards, deckIds:localIds};
}

export function activeDeckSnapshot() {
  const server = useServerDeck.getState();
  return server.active ? {ownedCards:server.cards, deckIds:server.selected} : useGameStore.getState();
}
