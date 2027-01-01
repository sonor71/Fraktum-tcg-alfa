import { useEffect, useRef, useState } from "react";
import { FRAKTUM_MAIN_DECK_SIZE, FRAKTUM_MAX_BONUS_CARDS, getDeckCardKind, sanitizeDeckIds, splitDeckSelection } from "../game/deckRules";
import { refreshServerDeck, saveServerDeck, useServerDeck } from "./activeDeck";
import "./server-deck.css";

export function ServerDeckEditor() {
  const {user, available, active, cards, selected, error} = useServerDeck();
  const dialog = useRef<HTMLDialogElement>(null);
  const [ids, setIds] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => { dialog.current?.close(); setIds([]); setMessage(""); }, [user]);
  if (!user || (!available && !error)) return null;
  const deck = splitDeckSelection(cards, ids);
  const canSave = deck.mainDeck.length === FRAKTUM_MAIN_DECK_SIZE && deck.allCards.length === ids.length;
  const visible = cards.filter(card => (card.title + " " + card.serialLabel).toLowerCase().includes(query.trim().toLowerCase()));
  const labels = {main:"Основная", character:"Персонаж", bonus:"Бонус"};
  async function save(next: string[]) {
    if (busy || !user) return;
    setBusy(true);
    setMessage("");
    try {
      await saveServerDeck(user, next);
      dialog.current?.close();
    } catch (failure) {
      setMessage(failure instanceof Error ? failure.message : "Не удалось сохранить колоду.");
    } finally { setBusy(false); }
  }
  return <>
    <button className="deckBtn" type="button" onClick={() => {
      setIds(sanitizeDeckIds(cards,selected)); setQuery(""); setMessage(""); dialog.current?.showModal();
    }}>{active ? "ИГРАЕТ СЕРВЕРНАЯ КОЛОДА" : "КОЛОДА ДЛЯ РЕЙТИНГА"}</button>
    <dialog ref={dialog} className="serverDeckEditor pixel-panel" aria-label="Серверная колода"
      onCancel={event => { if (busy) event.preventDefault(); }}>
      <h2>СЕРВЕРНАЯ КОЛОДА</h2>
      <p>Эта колода используется в матчах и рейтинге редкости. Локальная колода сохраняется отдельно.</p>
      {error ? <><p role="status">{error}</p><button className="pixel-control" onClick={() => void refreshServerDeck(user)}>ПОВТОРИТЬ</button></> : <>
        {!active && selected.length > 0 && <p role="status">Состав изменился. Выберите недостающие карты.</p>}
        <p>Основные: {deck.mainDeck.length}/{FRAKTUM_MAIN_DECK_SIZE} · Персонаж: {deck.character ? 1 : 0}/1 · Бонусы: {deck.bonusCards.length}/{FRAKTUM_MAX_BONUS_CARDS}</p>
        <input className="pixel-control" value={query} onChange={event => setQuery(event.target.value)} placeholder="Название или серийный номер" aria-label="Поиск карт" />
        <div className="serverDeckList">
          {!visible.length && <p>{cards.length ? "Нет совпадений." : "Нет подтверждённых сервером карт."}</p>}
          {visible.map(card => {
            const checked = ids.includes(card.instanceId);
            const next = checked ? ids.filter(id => id !== card.instanceId) : [...ids, card.instanceId];
            return <label key={card.instanceId}>
              <input type="checkbox" checked={checked} disabled={busy || (!checked && sanitizeDeckIds(cards,next).length !== next.length)}
                onChange={() => setIds(next)} />
              <span>{card.title} · {labels[getDeckCardKind(card.type)]} · {card.serialLabel}{card.isFoil ? " · Foil" : ""}</span>
            </label>;
          })}
        </div>
        {message && <p role="status">{message}</p>}
        <button className="pixel-control" disabled={!canSave || busy} onClick={() => void save(ids)}>СОХРАНИТЬ И ВЫБРАТЬ</button>
        {selected.length > 0 && <button className="pixel-control" disabled={busy} onClick={() => void save([])}>ВЕРНУТЬ ЛОКАЛЬНУЮ КОЛОДУ</button>}
      </>}
      <button className="pixel-control" disabled={busy} onClick={() => dialog.current?.close()}>ЗАКРЫТЬ</button>
    </dialog>
  </>;
}
