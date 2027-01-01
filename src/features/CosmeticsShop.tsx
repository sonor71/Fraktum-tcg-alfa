import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { CardBack } from "../components/CardBack";
import { CARD_BACKS, DEFAULT_AVATAR, DEFAULT_BACK } from "./cosmeticAssets";
import { AVATARS, FRAMES, PixelAtlasTile, PlayerPortrait } from "./PlayerIdentity";
import { equipCosmetic, testBuyCosmetic, loadProfileCosmetics, ownsCosmetic, STARTER_FRAME, useProfileCosmetics } from "./profileCosmetics";
import type { CosmeticItem, CosmeticKind } from "./socialApi";
import { formatShopCountdown, useDailyShop } from "./useDailyShop";
import "./daily-social.css";

const cosmeticKinds: {id: CosmeticKind; label: string}[] = [
  { id: "back", label: "РУБАШКИ КАРТ" },
  { id: "avatar", label: "АВАТАРКИ" },
  { id: "frame", label: "РАМКИ" },
];

function portraitTile(item: Pick<CosmeticItem, "id" | "kind">) {
  return (item.kind === "avatar" ? AVATARS : FRAMES).find(entry => entry.id === item.id);
}

const inventoryLink = {view: "items", tab: "cosmetics"};

export function CosmeticArt({ item }: {item: Pick<CosmeticItem, "id" | "kind" | "label">}) {
  if (item.kind === "back") return <span className="dailyBack"><CardBack backId={item.id} alt={item.label} /></span>;
  if (item.id === DEFAULT_AVATAR) return <PlayerPortrait previewAvatar={DEFAULT_AVATAR} />;
  const atlas = portraitTile(item);
  return atlas ? <PixelAtlasTile index={atlas.index} className="dailyCosmeticTile" /> : <span aria-label="Изображение недоступно">—</span>;
}

export function CosmeticPreview({ item, inToday, onClose, confirm, busy }: {
  item: WardrobeItem; inToday: boolean; onClose: () => void; confirm?: () => void; busy?: boolean;
}) {
  const panel = useRef<HTMLDialogElement>(null);
  useEffect(() => { panel.current?.showModal(); }, []);
  return <dialog ref={panel} className="dailyPreview pixel-panel" onClose={onClose} onCancel={event => { if (busy) event.preventDefault(); }} aria-label={item.label}
    onClick={event => { if (!busy && event.target === event.currentTarget) panel.current?.close(); }}>
    <div className="dailyPreviewBody">
      <h2>{item.label}</h2>
      {item.kind === "back" ? <CosmeticArt item={item} /> :
        <PlayerPortrait size="large" previewAvatar={item.kind === "avatar" ? item.id : undefined}
          previewFrame={item.kind === "frame" ? item.id : undefined} />}
      {item.price_kop === null && <p>Цена и наличие уточняются при подключении к TatNet.</p>}
      {item.price_kop !== null && item.price_kop > 0 && <p>{item.price_kop / 100} ₽ · {inToday ? "В сегодняшней витрине" : "Сегодня вне витрины"}</p>}
      {confirm && <>
        <p>Тестовая покупка. Реальные деньги не списываются.</p>
        <button type="button" className="pixel-control" disabled={busy} onClick={confirm}>
          {busy ? "ПРОВЕРЯЕМ…" : "ПОДТВЕРДИТЬ ПОКУПКУ"}
        </button>
      </>}
      <button type="button" className="pixel-control" disabled={busy} onClick={() => panel.current?.close()}>
        {confirm ? "ОТМЕНА" : "ЗАКРЫТЬ"}
      </button>
    </div>
  </dialog>;
}

type WardrobeItem = Omit<CosmeticItem, "price_kop"> & { price_kop: number | null };

function statusFor(item: WardrobeItem, state: ReturnType<typeof useProfileCosmetics.getState>) {
  return state[item.kind] === item.id ? "ЭКИПИРОВАНО" : ownsCosmetic(state, item.id) ? "В КОЛЛЕКЦИИ" : "";
}

export default function CosmeticsShop() {
  const state = useProfileCosmetics();
  const { shop, remaining, error, refresh } = useDailyShop();
  const [preview, setPreview] = useState<CosmeticItem>();
  const [notice, setNotice] = useState("");
  const [checkout, setCheckout] = useState<CosmeticItem>();
  const [busy, setBusy] = useState(false);
  const [received, setReceived] = useState(false);
  const offers = shop && remaining > 0 ? shop.offers : [];
  const allowed = state.status === "ready" && state.testBuy && !state.ownershipError;
  const activeOffer = offers.find(item => item.id === checkout?.id && item.kind === checkout?.kind
    && item.price_kop === checkout?.price_kop);
  const incomplete = shop && remaining > 0 && cosmeticKinds.some(({id}) =>
    offers.filter(item => item.kind === id).length !== 2);
  async function buy() {
    if (!activeOffer || !allowed || busy) return;
    setBusy(true);
    setReceived(false);
    try {
      const granted = await testBuyCosmetic(activeOffer);
      setReceived(true);
      setNotice(granted ? "Получено: " + activeOffer.label : "Этот предмет уже в инвентаре.");
    } catch (failure) {
      setNotice(failure instanceof Error ? failure.message : "Покупка не подтверждена.");
      refresh();
    } finally {
      setCheckout(undefined);
      setBusy(false);
    }
  }

  return <section id="daily-cosmetics" className="dailyCosmetics" data-layout-id="ui-cosmetics-shop" aria-label="Ежедневная витрина">
    <header className="dailyHeader pixel-panel">
      <h2>ЕЖЕДНЕВНАЯ ВИТРИНА</h2>
      {shop && remaining > 0 && <p>Обновление через <time>{formatShopCountdown(remaining)}</time></p>}
      {!shop && !error && <p role="status">Загружаем витрину…</p>}
      {incomplete && <p role="status">Витрина неполная. Доступны только предложения сервера.</p>}
      {error && <p role="status">{error}</p>}
      {state.ownershipError && <p role="status">{state.ownershipError}</p>}
      {(error || incomplete || state.ownershipError) && <button type="button" className="pixel-control" onClick={() => {
        refresh();
        if (state.userId) void loadProfileCosmetics(state.userId);
      }}>ПОВТОРИТЬ</button>}
      {received && <Link className="pixel-control" to="/inventory" state={inventoryLink}>В ИНВЕНТАРЬ</Link>}
      {notice && <p role="status">{notice}</p>}
    </header>
    {offers.length > 0 && <div className="dailyCategories">
      {cosmeticKinds.map(kind => <section key={kind.id}>
        <h3>{kind.label}</h3>
        <div className="dailyShopGrid">
          {offers.filter(item => item.kind === kind.id).map(item => {
            const status = statusFor(item, state);
            const available = allowed && (item.kind === "back" ? CARD_BACKS.some(([id]) => id === item.id) : !!portraitTile(item));
            return <article className="dailyShopItem pixel-panel" key={item.id} data-cosmetic-id={item.id}>
              <CosmeticArt item={item} />
              <h4>{item.label}</h4>
              <p>{item.price_kop / 100} ₽</p>
              <button type="button" className="pixel-control" onClick={() => setPreview(item)}>ПРЕДПРОСМОТР</button>
              {status ? <Link className="pixel-control" to="/inventory" state={inventoryLink}>
                ПОЛУЧЕНО{status === "ЭКИПИРОВАНО" ? " · ЭКИПИРОВАНО" : ""}
              </Link> : <button type="button" className="pixel-control" disabled={busy || !available}
                onClick={() => { setNotice(""); setCheckout(item); }}>
                {available ? "КУПИТЬ" : "ПОКУПКА НЕДОСТУПНА"}
              </button>}
            </article>;
          })}
        </div>
      </section>)}
    </div>}
    {checkout && <CosmeticPreview item={checkout} inToday={!!activeOffer} busy={busy}
      confirm={activeOffer && allowed ? () => void buy() : undefined} onClose={() => setCheckout(undefined)} />}
    {preview && <CosmeticPreview item={preview} inToday={Boolean(shop && remaining > 0 && shop.offers.some(item => item.id === preview.id))}
      onClose={() => setPreview(undefined)} />}
  </section>;
}

const localWardrobe: WardrobeItem[] = [
  {id: DEFAULT_AVATAR, kind: "avatar", label: "Аватар лаунчера", price_kop: 0},
  {id: STARTER_FRAME, kind: "frame", label: "Рамка 01", price_kop: 0},
  {id: DEFAULT_BACK, kind: "back", label: "Стандартная рубашка", price_kop: 0},
  ...CARD_BACKS.map(([id,,label]) => ({ id, label, kind: "back" as const, price_kop: null })),
  ...AVATARS.map(({id,label}) => ({ id, label, kind: "avatar" as const, price_kop: null })),
  ...FRAMES.slice(1).map(({id,label}) => ({ id, label, kind: "frame" as const, price_kop: null })),
];

export function InventoryCosmetics() {
  return <CosmeticWardrobe inventory />;
}

export function CosmeticWardrobe({ inventory = false }: {inventory?: boolean}) {
  const state = useProfileCosmetics();
  const { shop, remaining } = useDailyShop();
  const [kind, setKind] = useState<CosmeticKind>("avatar");
  const [preview, setPreview] = useState<WardrobeItem>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const items = (shop?.catalog ?? localWardrobe).filter(item => item.kind === kind && (!inventory || ownsCosmetic(state, item.id)));
  async function equip(item: WardrobeItem) {
    setBusy(true);
    try {
      await equipCosmetic(item.id, item.kind);
      setPreview(undefined);
      setNotice("Оформление сохранено.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Не удалось изменить оформление.");
    } finally { setBusy(false); }
  }
  return <section data-layout-id={inventory ? "inventory-cosmetics" : "appearance"}
    className={inventory ? "frItemsSection dailyInventory" : "frFantasyPanel frAppearancePanel pixel-panel"}>
    <h2>{inventory ? "КОСМЕТИКА" : "ВНЕШНИЙ ВИД"}</h2>
    {!inventory && <div className="frAppearancePreview"><PlayerPortrait size="large" /><span>ТЕКУЩЕЕ ОФОРМЛЕНИЕ</span></div>}
    {state.ownershipError && <p role="status">{state.ownershipError}</p>}
    <div className="frAppearanceTabs dailyTabs" role="tablist" aria-label="Категории внешнего вида">
      {[cosmeticKinds[1], cosmeticKinds[2], cosmeticKinds[0]].map(group =>
        <button type="button" role="tab" className="pixel-control" key={group.id} aria-selected={group.id === kind}
          onClick={() => setKind(group.id)}>{group.label}</button>)}
    </div>
    <div className="frAppearanceGrid dailyWardrobe">
      {items.map(item => {
        const status = statusFor(item,state);
        return <div key={item.id} data-locked={!status}>
          <button type="button" className="pixel-control" onClick={() => setPreview(item)} aria-label={item.label}
            aria-pressed={status === "ЭКИПИРОВАНО"}>
            <CosmeticArt item={item} />
            <small>{item.label}</small>
            {inventory && <small>{cosmeticKinds.find(group => group.id === kind)?.label} · ПОЛУЧЕНО</small>}
            <small>{status || (item.price_kop === null ? "ЗАБЛОКИРОВАНО" : `${item.price_kop / 100} ₽`)}</small>
            {!status && <span className="frFrameLock" aria-label="Предмет заблокирован" />}
          </button>
          {inventory && <button type="button" className="pixel-control" onClick={() => setPreview(item)}>ПРЕДПРОСМОТР</button>}
          {status === "В КОЛЛЕКЦИИ" && <button className="pixel-control" disabled={busy || !state.userId || state.status !== "ready"} type="button"
            onClick={() => void equip(item)}>ЭКИПИРОВАТЬ</button>}
        </div>;
      })}
    </div>
    {!shop && <p>Полный каталог доступен при подключении к TatNet.</p>}
    <Link className="pixel-control" to="/shop?section=cosmetics">В МАГАЗИН</Link>
    {notice && <p role="status">{notice}</p>}
    {preview && <CosmeticPreview item={preview} inToday={Boolean(remaining > 0 && shop?.offers.some(item => item.id === preview.id))}
      onClose={() => setPreview(undefined)} />}
  </section>;
}
