import { refreshServerDeck } from "./activeDeck";
import { socialRequest, type PublicFace } from "./socialApi";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import PassportArtwork from "../components/CardPassport/PassportArtwork";
import { CARDS_BY_ID } from "../game/cards";
import { requireSupabase } from "../services/supabaseClient";

type Card = { id: string; base_id: string; title: string; serial: string; foil: boolean };
type Listing = Omit<Card, "id"> & { id: string; seller: string; nickname: string; price: number };
type Offer = {
  id: string; sender: string; recipient: string; status: string;
  sender_name: string; recipient_name: string;
  offered_title: string; offered_serial: string; wanted_title: string; wanted_serial: string;
};
type MarketState = { premium: number; cards: Card[]; listings: Listing[] };
type MailState = { visible: boolean; offers: Offer[] };

async function trading<T>(user: string, action: string, args: Record<string, string | number> = {}): Promise<T> {
  const { data, error } = await requireSupabase().rpc("fraktum_player_trading", {
    p_action: action, p_expected_user: user, ...args,
  });
  if (error) throw error;
  return data as T;
}

const amount = (price: number) => price.toLocaleString("ru-RU") + " P";
const label = (card: Card) => `${card.title} · ${card.serial}${card.foil ? " · Foil" : ""}`;
const tradingError = (error: unknown) => {
  const { message: msg, code } = (error as { message?: string; code?: string } | null) ?? {};
  if (code === "PGRST202" || code === "42883") return "Серверная торговля ещё не подключена.";
  if (msg === "TRADE_COLLECTION_PRIVATE") return "Игрок ещё не открыл коллекцию для обмена.";
  if (msg === "INSUFFICIENT_PREMIUM") return "Недостаточно Premium.";
  if (msg === "LISTING_NOT_AVAILABLE" || msg === "CARD_NOT_AVAILABLE") return "Лот или карта больше недоступны.";
  if (msg === "ECONOMY_DISABLED" || msg === "PLAYER_ACCOUNT_NOT_READY") return "Серверная торговля для аккаунта ещё недоступна.";
  return "Операция недоступна. Обнови данные и попробуй снова.";
};

function PlayerCard({ card, backId }: { card: Card; backId?: string }) {
  const info = CARDS_BY_ID[card.base_id];
  if (!info) return null;
  return <span className="cardArtViewport" data-card-id={card.serial} data-card-base-id={card.base_id} data-card-foil={card.foil} data-card-back-id={backId}>
    <PassportArtwork foil={card.foil} src={info.frontSrc || info.image} alt={card.title} className="cardArtImage" />
  </span>;
}

export function PlayerMarket({ user }: { user: string }) {
  const [state, setState] = useState<MarketState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [card, setCard] = useState("");
  const [price, setPrice] = useState("");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const selected = state?.listings.find(entry => entry.id === selectedId);

  const [backs, setBacks] = useState<Record<string, string | null>>({});
  useEffect(() => {
    let current = true;
    const sellers = [...new Set(state?.listings.map(item => item.seller) ?? [])];
    for (let i=0; i<sellers.length; i+=120) {
      void socialRequest<PublicFace[]>(user,"faces",{p_ids:sellers.slice(i,i+120)})
        .then(rows => { if (current) setBacks(old => ({...old, ...Object.fromEntries(rows.map(row => [row.id, row.back_id]))})); })
        .catch(() => undefined);
    }
    return () => { current = false; };
  },[user,state]);
  const refresh = useCallback(async () => {
    const next = await trading<MarketState>(user, "market");
    setState(next);
  }, [user]);

  useEffect(() => {
    void refresh().catch(error => setNotice(tradingError(error))).finally(() => setLoading(false));
  }, [refresh]);

  async function act(action: string, args: Record<string, string | number>) {
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      await trading(user, action, args);
      if (action === "buy") void refreshServerDeck(user);
      setNotice(action === "buy" ? "Карта получена в серверную коллекцию." : action === "list" ? "Лот выставлен." : "Лот снят.");
      setSelectedId("");
      if (action === "list") setCard("");
      await refresh();
    } catch (error) { setNotice(tradingError(error)); }
    finally { setBusy(false); }
  }

  if (loading) return <p role="status">Проверяем серверный маркет…</p>;
  if (!state) return <p role="status">{notice}</p>;
  const offers = state.listings.filter(offer => `${offer.title} ${offer.serial} ${offer.nickname}`.toLowerCase().includes(search.trim().toLowerCase()));
  return <>
    <div className="marketSellLayout marketBuyLayout">
      <section className="marketInventoryPanel">
        <div className="marketPanelHead"><h2>Лоты игроков</h2><strong>{offers.length}</strong></div>
        <div className="marketFilters"><input aria-label="Поиск лота" value={search} onChange={event => setSearch(event.target.value)} />
          <button type="button" className="pixel-control" onClick={() => void refresh().catch(error => setNotice(tradingError(error)))}>Обновить</button>
        </div>
        {offers.length ? <div className="marketCardGrid">{offers.map(offer => <button type="button" key={offer.id}
          className={`marketInventoryCard${selectedId === offer.id ? " is-selected" : ""}`} onClick={() => setSelectedId(offer.id)}>
          <div className="marketInventoryArt"><PlayerCard card={offer} backId={offer.seller === user ? undefined : backs[offer.seller] ?? "default-back"} /></div>
          <strong>{offer.title}</strong><span>{offer.serial}{offer.foil ? " · Foil" : ""}</span><small>{offer.nickname} · {amount(offer.price)}</small>
        </button>)}</div> : <p className="marketEmpty">Нет подходящих лотов.</p>}
      </section>
      <aside className="marketCreatePanel">
        <p>Серверный Premium: {amount(state.premium)}</p>
        {selected ? <>
          <h2>{selected.title}</h2><p>{selected.serial} · {selected.nickname}</p>
          {selected.seller === user ? <button type="button" className="pixel-control" disabled={busy}
            onClick={() => void act("cancel_listing", { p_id: selected.id })}>Снять с продажи</button>
            : <button type="button" className="pixel-control" disabled={busy || state.premium < selected.price}
              onClick={() => void act("buy", { p_id: selected.id, p_price: selected.price })}>Купить за {amount(selected.price)}</button>}
        </> : <p>Выбери лот.</p>}
        <form onSubmit={event => { event.preventDefault(); void act("list", { p_card: card, p_price: Number(price) }); }}>
          <h2>Выставить карту</h2>
          <label className="marketField">Экземпляр<select value={card} onChange={event => setCard(event.target.value)} required>
            <option value="">Выбрать карту</option>{state.cards.map(entry => <option value={entry.id} key={entry.id}>{label(entry)}</option>)}
          </select></label>
          <label className="marketField">Цена в Premium<input value={price} onChange={event => setPrice(event.target.value)} type="number" min="1" max="100000000" required /></label>
          <button type="submit" className="pixel-control" disabled={busy || !card}>Выставить</button>
        </form>
      </aside>
    </div>
    {notice && <p className="marketNotice" role="status">{notice}</p>}
  </>;
}

const offerStatus: Record<string,string> = {
  pending: "Ожидает ответа", accepted: "Обмен завершён", rejected: "Отклонено", cancelled: "Отозвано", unavailable: "Карты недоступны",
};

export function TradeMail({ user }: { user: string }) {
  const [state, setState] = useState<MailState | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const refresh = useCallback(() => trading<MailState>(user, "mail").then(setState).catch(error => setNotice(tradingError(error))), [user]);
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 6000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  async function act(action: string, id?: string) {
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      const result = await trading<{ok: boolean}>(user, action, id ? { p_id: id } : {});
      if (result.ok && action === "accept") void refreshServerDeck(user);
      if (!result.ok) setNotice("Обмен недоступен. Один из экземпляров уже выставлен или сменил владельца.");
      await refresh();
    } catch (error) { setNotice(tradingError(error)); }
    finally { setBusy(false); }
  }

  return <section aria-label="Обмены карт">
    <h2>Обмены карт</h2>
    {notice && <p role="status">{notice}</p>}
    {state && <>
      <label><input type="checkbox" checked={state.visible} disabled={busy}
        onChange={event => void act(event.target.checked ? "share" : "hide")} /> Показывать мои доступные карты другим игрокам для обмена</label>
      {state.offers.length ? <ul>{state.offers.map(offer => <li key={offer.id}>
        <strong>{offer.sender_name} → {offer.recipient_name}</strong>
        <span>{offer.offered_title} · {offer.offered_serial} → {offer.wanted_title} · {offer.wanted_serial}</span>
        <span>{offerStatus[offer.status]}</span>
        {offer.status === "pending" && <div className="frMailActions">
          {offer.recipient === user ? <>
            <button type="button" className="pixel-control" disabled={busy} onClick={() => void act("accept",offer.id)}>Принять обмен</button>
            <button type="button" className="pixel-control" disabled={busy} onClick={() => void act("reject",offer.id)}>Отклонить обмен</button>
          </> : <button type="button" className="pixel-control" disabled={busy} onClick={() => void act("cancel_offer",offer.id)}>Отозвать обмен</button>}
        </div>}
      </li>)}</ul> : <p>Предложений обмена нет.</p>}
    </>}
  </section>;
}

export function TradeCompose({ user, peer }: { user: string; peer: string }) {
  const [lists, setLists] = useState<{mine: Card[]; peer: Card[]} | null>(null);
  const [offered, setOffered] = useState("");
  const [wanted, setWanted] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    void trading<{mine: Card[]; peer: Card[]}>(user,"peer",{p_peer:peer}).then(setLists)
      .catch(error => setNotice(tradingError(error)));
  }, [user,peer]);

  async function send() {
    if (busy || !offered || !wanted) return;
    setBusy(true);
    try {
      await trading(user,"offer",{p_peer:peer,p_card:offered,p_wanted:wanted});
      setNotice("Предложение отправлено в почту игрока.");
      setOffered(""); setWanted("");
    } catch (error) { setNotice(tradingError(error)); }
    finally { setBusy(false); }
  }

  return <section aria-label="Предложение обмена">
    <h2>Предложить обмен</h2>
    {notice && <p role="status">{notice}</p>}
    {lists && <form onSubmit={event => { event.preventDefault(); void send(); }}>
      <label className="marketField">Твоя карта<select required value={offered} onChange={event => {setOffered(event.target.value); setWanted("");}}>
        <option value="">Выбрать карту</option>{lists.mine.map(card => <option key={card.id} value={card.id}>{label(card)}</option>)}
      </select></label>
      <label className="marketField">Карта игрока<select required value={wanted} disabled={!offered} onChange={event => setWanted(event.target.value)}>
        <option value="">Выбрать карту</option>{lists.peer.map(card => <option key={card.id} value={card.id}>{label(card)}</option>)}
      </select></label>
      <button className="pixel-control" type="submit" disabled={busy || !offered || !wanted}>Отправить предложение</button>
    </form>}
    <Link to="/mail">К входящим</Link>
  </section>;
}
