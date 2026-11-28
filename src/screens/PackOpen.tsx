import { LOCAL_ECONOMY_ENABLED, SERVER_ECONOMY_ENABLED } from "../game/economyMode";
import { buyServerPack, economyErrorMessage, openServerPack } from "../services/serverEconomy";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  PackOpeningOverlay,
  type PackOpeningPackData,
} from "../components/PackOpening";
import { getPackById } from "../data/packs";
import { getRandomCardIdsFromPool } from "../game/cards";
import type { OwnedCard } from "../game/types";
import { useGameStore } from "../useGameStore";

const PACK_SIZE = 5;

type PackRouteState = {
  packId?: string;
  packTitle?: string;
  openSessionId?: string;
};

export default function PackOpen() {
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = location.state as PackRouteState | null;
  const search = new URLSearchParams(location.search);
  const packIdFromRoute = routeState?.packId ?? search.get("packId");
  const pack = useMemo(() => getPackById(packIdFromRoute), [packIdFromRoute]);

  const coins = useGameStore((state) => state.coins);
  const purchasePack = useGameStore((state) => state.purchasePack);
  const openPurchasedPack = useGameStore((state) => state.openPurchasedPack);

  const sessionId = search.get("session") ?? routeState?.openSessionId ?? "";
  const economyReady = useGameStore((state) => state.serverEconomyReady);
  const [attempt, setAttempt] = useState(0);
  const economyUser = useGameStore((state) => state.serverEconomyUserId);
  const [opened, setOpened] = useState<{ sessionId: string; user: string | null; cards: OwnedCard[] }>();
  const cards = opened?.sessionId === sessionId && opened.user === economyUser ? opened.cards : [];
  const [notice, setNotice] = useState("");
  const purchaseInFlight = useRef(false);

  useEffect(() => {
    if (SERVER_ECONOMY_ENABLED && !economyReady) return;
    let cancelled = false;
    void Promise.resolve().then(async () => {
      if (cancelled) return;
      if (!sessionId) throw new Error("PACK_NOT_AVAILABLE");
      const issued = SERVER_ECONOMY_ENABLED
        ? await openServerPack(sessionId)
        : openPurchasedPack(sessionId, pack.id, getRandomCardIdsFromPool(pack.cardPool, PACK_SIZE));
      if (!issued) throw new Error("PACK_NOT_AVAILABLE");
      if (!cancelled) {
        setOpened({ sessionId, user: economyUser, cards: issued });
        setNotice("");
      }
    }).catch((error: unknown) => {
      if (!cancelled) setNotice(economyErrorMessage(error));
    });
    return () => { cancelled = true; };
  }, [attempt, economyReady, economyUser, openPurchasedPack, pack, sessionId]);

  const packData: PackOpeningPackData = {
    packId: pack.id,
    title: routeState?.packTitle || pack.title,
    artSrc: pack.artSrc,
    fallbackArtSrc: pack.fallbackArtSrc,
  };

  async function openAnother() {
    if (purchaseInFlight.current) return;
    purchaseInFlight.current = true;
    try {
      const nextSessionId = SERVER_ECONOMY_ENABLED ? await buyServerPack(pack.id) : purchasePack(pack.id, pack.price);
      if (!nextSessionId) {
        setNotice(`Не хватает монет. Нужно ${pack.price}, доступно ${coins}.`);
        return;
      }
      setOpened(undefined);
      setNotice("");
      navigate(`/pack?packId=${pack.id}&session=${encodeURIComponent(nextSessionId)}`, { replace: true });
    } catch (error) {
      setNotice(economyErrorMessage(error));
    } finally {
      purchaseInFlight.current = false;
    }
  }

  if ((!SERVER_ECONOMY_ENABLED && !LOCAL_ECONOMY_ENABLED) || (SERVER_ECONOMY_ENABLED && !economyReady)) {
    return <div className="pack-open-notice">
      <p>Открытие требует подключения к серверной экономике. Проверь вход в аккаунт и соединение.</p>
      <button type="button" onClick={() => navigate("/profile")}>Профиль FRAKTUM</button>
    </div>;
  }

  if (notice) {
    return (
      <div
        className="pack-open-notice"
        style={{
          minHeight: "100%",
          display: "grid",
          placeItems: "center",
          padding: 24,
        }}
      >
        <div style={{ maxWidth: 560, textAlign: "center" }}>
          <h2>Открытие пака недоступно</h2>
          <p>{notice}</p>
          {sessionId && <button type="button" onClick={() => { setNotice(""); setAttempt((value) => value + 1); }}>
            Повторить открытие
          </button>}
          <button type="button" onClick={() => navigate("/shop")}>
            Вернуться в магазин
          </button>
        </div>
      </div>
    );
  }

  if (!cards.length) {
    return (
      <div style={{ minHeight: "100%", display: "grid", placeItems: "center" }}>
        Подготовка бустера…
      </div>
    );
  }

  return (
    <PackOpeningOverlay
      key={sessionId}
      cards={cards}
      packData={packData}
      onClose={() => navigate("/inventory")}
      onBackToShop={() => navigate("/shop")}
      onBuyAnother={openAnother}
    />
  );
}
