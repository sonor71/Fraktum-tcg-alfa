import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { CardBack } from "../components/CardBack";
import { CARD_BACKS, DEFAULT_AVATAR, DEFAULT_BACK } from "./cosmeticAssets";
import { AVATARS, FRAMES, PixelAtlasTile, PlayerPortrait } from "./PlayerIdentity";
import { equipCosmetic, ownsCosmetic, STARTER_FRAME, useProfileCosmetics } from "./profileCosmetics";
import type { CosmeticItem, CosmeticKind } from "./socialApi";
import { formatShopCountdown, useDailyShop } from "./useDailyShop";
import "./daily-social.css";

const cosmeticKinds: {id: CosmeticKind; label: string}[] = [
  { id: "back", label: "РУБАШКИ КАРТ" },
  { id: "avatar", label: "АВАТАРКИ" },
  { id: "frame", label: "РАМКИ" },
];

export function CosmeticArt({ item }: {item: Pick<CosmeticItem, "id" | "kind" | "label">}) {
  if (item.kind === "back") return <CardBack backId={item.id} alt={item.label} className="dailyBack" />;
  if (item.id === DEFAULT_AVATAR) return <PlayerPortrait />;
  const atlas = (item.kind === "avatar" ? AVATARS : FRAMES).find(entry => entry.id === item.id);
  return atlas ? <PixelAtlasTile index={atlas.index} className="dailyCosmeticTile" /> : <span aria-label="Изображение недоступно">—</span>;
}

export function CosmeticPreview({ item, inToday, onClose }: {
  item: WardrobeItem; inToday: boolean; onClose: () => void;
}) {
  const panel = useRef<HTMLDialogElement>(null);
  useEffect(() => { panel.current?.showModal(); }, []);
  return <dialog ref={panel} className="dailyPreview pixel-panel" onClose={onClose} aria-label={item.label}
    onClick={event => { if (event.target === event.currentTarget) panel.current?.close(); }}>
    <div className="dailyPreviewBody">
      <h2>{item.label}</h2>
      {item.kind === "back" ? <CosmeticArt item={item} /> :
        <PlayerPortrait size="large" previewAvatar={item.kind === "avatar" ? item.id : undefined}
          previewFrame={item.kind === "frame" ? item.id : undefined} />}
      {item.price_kop === null && <p>Цена и наличие уточняются при подключении к TatNet.</p>}
      {item.price_kop !== null && item.price_kop > 0 && <p>{item.price_kop / 100} ₽ · {inToday ? "В сегодняшней витрине" : "Сегодня вне витрины"}</p>}
      <button type="button" className="pixel-control" onClick={() => panel.current?.close()}>ЗАКРЫТЬ</button>
    </div>
  </dialog>;
}

type WardrobeItem = Omit<CosmeticItem, "price_kop"> & { price_kop: number | null };

function statusFor(item: WardrobeItem, state: ReturnType<typeof useProfileCosmetics.getState>) {
  return state[item.kind] === item.id ? "ЭКИПИРОВАНО" : ownsCosmetic(state, item.id) ? "В КОЛЛЕКЦИИ" : "";
}

export default function CosmeticsShop() {
  const state = useProfileCosmetics();
  const { shop, remaining, error } = useDailyShop();
  const [preview, setPreview] = useState<CosmeticItem>();
  const [notice, setNotice] = useState("");
  return <section className="dailyCosmetics" data-layout-id="ui-cosmetics-shop" aria-label="Ежедневная витрина">
    <header className="dailyHeader pixel-panel">
      <h2>ЕЖЕДНЕВНАЯ ВИТРИНА</h2>
      {shop && remaining > 0 && <p>Обновление через <time>{formatShopCountdown(remaining)}</time></p>}
      {!shop && !error && <p role="status">Загружаем витрину…</p>}
      {error && <p role="status">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </header>
    {shop && remaining > 0 && <div className="dailyCategories">
      {cosmeticKinds.map(kind => <section key={kind.id}>
        <h3>{kind.label}</h3>
        <div className="dailyShopGrid">
          {shop.offers.filter(item => item.kind === kind.id).map(item => {
            const status = statusFor(item, state);
            return <article className="dailyShopItem pixel-panel" key={item.id} data-cosmetic-id={item.id}>
              <CosmeticArt item={item} />
              <h4>{item.label}</h4>
              <p>{item.price_kop / 100} ₽</p>
              <button type="button" className="pixel-control" onClick={() => setPreview(item)}>ПРЕДПРОСМОТР</button>
              {status ? <Link className="pixel-control" to="/profile">{status}</Link> :
                <button type="button" className="pixel-control dailyUnavailable" aria-disabled="true"
                  title="Покупка пока недоступна" onClick={() => setNotice("Покупка пока недоступна")}>КУПИТЬ — {item.price_kop / 100} ₽</button>}
            </article>;
          })}
        </div>
      </section>)}
    </div>}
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

export function CosmeticWardrobe() {
  const state = useProfileCosmetics();
  const { shop, remaining } = useDailyShop();
  const [kind, setKind] = useState<CosmeticKind>("avatar");
  const [preview, setPreview] = useState<WardrobeItem>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const items = (shop?.catalog ?? localWardrobe).filter(item => item.kind === kind);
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
  return <section data-layout-id="appearance" className="frFantasyPanel frAppearancePanel pixel-panel">
    <h2>ВНЕШНИЙ ВИД</h2>
    <div className="frAppearancePreview"><PlayerPortrait size="large" /><span>ТЕКУЩЕЕ ОФОРМЛЕНИЕ</span></div>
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
            <small>{status || (item.price_kop === null ? "ЗАБЛОКИРОВАНО" : `${item.price_kop / 100} ₽`)}</small>
            {!status && <span className="frFrameLock" aria-label="Предмет заблокирован" />}
          </button>
          {status === "В КОЛЛЕКЦИИ" && <button className="pixel-control" disabled={busy} type="button"
            onClick={() => void equip(item)}>ЭКИПИРОВАТЬ</button>}
        </div>;
      })}
    </div>
    {!shop && <p>Полный каталог доступен при подключении к TatNet.</p>}
    <Link className="pixel-control" to="/shop?tab=cosmetics">В МАГАЗИН КОСМЕТИКИ</Link>
    {notice && <p role="status">{notice}</p>}
    {preview && <CosmeticPreview item={preview} inToday={Boolean(remaining > 0 && shop?.offers.some(item => item.id === preview.id))}
      onClose={() => setPreview(undefined)} />}
  </section>;
}
