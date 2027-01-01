import { useLayoutRoot } from "../features/homeLayout/surface";
import { useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { PACKS, type PackMeta } from "../data/packs";
import { useGameStore } from "../useGameStore";
import CosmeticsShop from "../features/CosmeticsShop";
import "./shop.css";

function PackCard({ pack, onBuy }: { pack: PackMeta; onBuy: (pack: PackMeta, save?: boolean) => void }) {
  const [artSrc, setArtSrc] = useState(pack.artSrc);

  return (
    <div className="shopCard packCard" data-ui-key={`shop-pack-${pack.id}`} data-ui-label={pack.title}>
      <div className="packLeft">
        <div className="packArt">
          <img
            className="packArtImg" data-ui-label="Изображение пака"
            src={artSrc}
            alt={pack.title}
            draggable={false}
            onError={() => setArtSrc(pack.fallbackArtSrc)}
          />
        </div>

        <div className="packNameWrap">
          <div className="packName" data-ui-label="Название товара" title={pack.title}>{pack.title}</div>
        </div>
      </div>

      <div className="packRight">
        <button className="buyBtn" data-ui-key={`buy-${pack.id}`} data-ui-label="Кнопка покупки" onClick={() => onBuy(pack)} type="button"><span data-ui-label="Текст покупки">КУПИТЬ И ОТКРЫТЬ</span></button>
        <button className="buyBtn frSavePack" data-ui-key={`save-${pack.id}`} data-ui-label="Кнопка сохранения" onClick={() => onBuy(pack, true)} type="button"><span data-ui-label="Текст сохранения">СОХРАНИТЬ В ИНВЕНТАРЬ</span></button>
        <div className="packInfoBlock">
          <div className="packInfoText" data-ui-label="Описание товара">{pack.description}</div>
          <div className="packPrice" data-ui-label="Цена товара">{pack.price} монет</div>
        </div>
      </div>
    </div>
  );
}

function CurrencyCard() {
  const addCoins = useGameStore((state) => state.addCoins);
  const addPremium = useGameStore((state) => state.addPremium);

  return (
    <div className="shopCard currencyCard">
      <div className="currencyIconWrap">
        <svg className="hexSvg" viewBox="0 0 100 100" aria-hidden="true">
          <polygon points="50,6 85,26 85,74 50,94 15,74 15,26" />
        </svg>
      </div>

      <div className="currencyBuyWrap">
        <div className="currencyBuyText">тестовая валюта</div>
        <div className="shopCurrencyButtons">
          <button className="buyBtn" onClick={() => addCoins(250)} type="button">+250</button>
          <button className="buyBtn" onClick={() => addPremium(5)} type="button">+5 premium</button>
        </div>
        <div className="line lineLong" />
      </div>
    </div>
  );
}

export default function Shop() {
  const layoutRoot = useLayoutRoot();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const section = params.get("tab") === "cosmetics" ? "cosmetics" : "packs";
  const coins = useGameStore((state) => state.coins);
  const purchasePack = useGameStore((state) => state.purchasePack);
  const openingPurchase = useRef(false);
  const [warning, setWarning] = useState("");

  function selectSection(next: "packs" | "cosmetics") {
    setParams(previous => {
      const updated = new URLSearchParams(previous);
      if (next === "cosmetics") updated.set("tab", next);
      else updated.delete("tab");
      return updated;
    }, { replace: true });
  }

  function handleBuy(pack: PackMeta, save = false) {
    if (openingPurchase.current) return;
    const sessionId = purchasePack(pack.id, pack.price);
    if (!sessionId) {
      setWarning(`Не хватает монет для "${pack.title}". Нужно ${pack.price}, доступно ${coins}.`);
      return;
    }

    if (save) { setWarning("Пак сохранён в общем инвентаре. Открой Инвентарь → Общий инвентарь."); return; }
    openingPurchase.current = true;
    setWarning("");
    nav(`/pack?packId=${pack.id}`, {
      state: { packId: pack.id, packTitle: pack.title, openSessionId: sessionId },
    });
  }

  const [firstPack, secondPack, ...remainingPacks] = PACKS;

  return (
    <div ref={layoutRoot} data-layout-root className="shopRoot">
      <div data-layout-id="header" className="shopHeader">
        <button className="shopBack" onClick={() => nav(-1)} type="button">НАЗАД</button>
        <div className="shopBalance">Баланс: {coins} монет</div>
        <button className="shopBack" type="button" onClick={()=>nav("/inventory")}>МОИ ПАКИ</button>
      </div>

      <nav className="dailyTabs" aria-label="Раздел магазина">
        <button type="button" className="pixel-control" data-layout-safe aria-pressed={section === "packs"}
          onClick={() => selectSection("packs")}>ПАКИ</button>
        <button type="button" className="pixel-control" data-layout-safe aria-pressed={section === "cosmetics"}
          onClick={() => selectSection("cosmetics")}>КОСМЕТИКА</button>
      </nav>
      {section === "cosmetics" ? <CosmeticsShop /> : <>
      {warning ? <div className="shopNotice">{warning}</div> : null}

      <div data-layout-id="packs" className="shopGrid">
        {firstPack ? <PackCard pack={firstPack} onBuy={handleBuy} /> : null}
        {secondPack ? <PackCard pack={secondPack} onBuy={handleBuy} /> : null}
        <CurrencyCard />
        {remainingPacks.map((pack) => <PackCard key={pack.id} pack={pack} onBuy={handleBuy} />)}
      </div></>}
    </div>
  );
}
