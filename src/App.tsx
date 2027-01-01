import { clearServerDeck, refreshServerDeck } from "./features/activeDeck";
import { PublicPlayerPage, RankingPanel } from "./features/SocialPanels";
import { socialRequest } from "./features/socialApi";
import { lazy, Suspense, useEffect, useState } from "react";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import BackgroundMusic from "./components/BackgroundMusic";
import SceneBackground from "./components/SceneBackground";
import { CardPassportHost } from "./components/CardPassport";
import MatchPage from "./components/match/MatchPage";
import TriadMatchPage from "./components/match/TriadMatchPage";
import Collection from "./screens/Collection";
import Clubs from "./screens/Clubs";
import Deck from "./screens/Deck";
import Inventory from "./screens/Inventory";
import Mail from "./screens/Mail";
import Market from "./screens/Market";
import PublishedScreen from "./features/homeLayout/PublishedScreen";
import "./features/homeLayout/editor.css";
import FraktumPass from "./screens/FraktumPass";
import PackOpen from "./screens/PackOpen";
import PlayModes from "./screens/PlayModes";
import Profile from "./screens/Profile";
import Settings from "./screens/Settings";
import Shop from "./screens/Shop";
import SeasonCardsPreview from "./screens/SeasonCardsPreview";
import { initializeLauncherConnection, isSupabaseConfigured, subscribeLauncherAuth } from "./services/supabaseClient";
import { syncUnifiedFraktumIdentityToGame } from "./services/fraktumCloudSync";
import Shell from "./ui/shell";
import { clearProfileCosmetics, loadProfileCosmetics, useProfileCosmetics } from "./features/profileCosmetics";

const HomeLayoutEditor = lazy(() => import("./features/homeLayout/Editor"));

let bootPromise: Promise<void> | null = null;
function boot() {
  bootPromise ??= (async () => {
    if (await initializeLauncherConnection()) {
      const identity = await syncUnifiedFraktumIdentityToGame();
      if (identity) {
        void loadProfileCosmetics(identity.userId);
        await refreshServerDeck(identity.userId);
      }
    }
  })().catch(error => { bootPromise = null; throw error; });
  return bootPromise;
}

export default function App() {
  return <HashRouter><LauncherStartup /></HashRouter>;
}

function LauncherStartup() {
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    void boot().then(() => { if (active) setStatus("ready"); })
      .catch(() => { if (active) setStatus("error"); });
    return () => { active = false; };
  }, [attempt]);

  useEffect(() => {
    if (status !== "ready" || !isSupabaseConfigured()) return;
    const refresh = () => {
      void syncUnifiedFraktumIdentityToGame().then(identity => {
        if (identity) return Promise.all([loadProfileCosmetics(identity.userId),refreshServerDeck(identity.userId)]);
      }).catch(() => undefined);
    };
    const unsubscribe = subscribeLauncherAuth(user => { if (!user) { clearProfileCosmetics(); clearServerDeck(); } });
    window.addEventListener("focus", refresh);
    return () => { unsubscribe(); window.removeEventListener("focus", refresh); };
  }, [status]);

  const socialUser = useProfileCosmetics(state => state.userId);
  useEffect(() => {
    if (status !== "ready" || !socialUser) return;
    const heartbeat = () => {
      if (!document.hidden) void socialRequest(socialUser, "presence").catch(() => undefined);
    };
    heartbeat();
    const timer = window.setInterval(heartbeat, 45_000);
    document.addEventListener("visibilitychange", heartbeat);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", heartbeat); };
  }, [status, socialUser]);

  if (status !== "ready") return (
    <main className="matchPage onlineMatchmakingPage">
      <SceneBackground />
      <section className="onlineMatchmakingCard" role="status">
        <h1>{status === "loading" ? "Подключение к аккаунту FRAKTUM…" : "Не удалось подключить аккаунт"}</h1>
        {status === "error" && <>
          <p>Проверьте интернет и авторизацию в Fraktum Launcher. Если ошибка повторится, перезапустите игру.</p>
          <button type="button" className="matchGoldButton" onClick={() => { setStatus("loading"); setAttempt(n => n + 1); }}>ПОВТОРИТЬ</button>
        </>}
      </section>
    </main>
  );

  return (
    <>
      <SceneBackground />
      <BackgroundMusic />
      <CardPassportHost />

      <Shell>
        <Routes>
          <Route path="/" element={<PublishedScreen screen="home" />} />
          <Route path="/home-editor" element={
            <Suspense fallback={<p role="status">Загрузка редактора…</p>}><HomeLayoutEditor /></Suspense>
          } />
          <Route path="/pass" element={<PublishedScreen screen="pass"><FraktumPass /></PublishedScreen>} />
          <Route path="/play" element={<PublishedScreen screen="arena"><PlayModes /></PublishedScreen>} />
          <Route path="/inventory" element={<PublishedScreen screen="inventory"><Inventory /></PublishedScreen>} />
          <Route path="/season-preview" element={<SeasonCardsPreview />} />
          <Route path="/collection" element={<PublishedScreen screen="collection"><Collection /></PublishedScreen>} />
          <Route path="/deck" element={<PublishedScreen screen="deck"><Deck /></PublishedScreen>} />
          <Route path="/deck-builder" element={<Navigate to="/deck" replace />} />
          <Route path="/mail" element={<Mail />} />
          <Route path="/market" element={<PublishedScreen screen="market"><Market /></PublishedScreen>} />
          <Route path="/shop" element={<PublishedScreen screen="shop"><Shop /></PublishedScreen>} />
          <Route path="/clubs" element={<Clubs />} />
          <Route path="/pack" element={<PublishedScreen screen="pack"><PackOpen /></PublishedScreen>} />
          <Route path="/ranking" element={<RankingPanel full />} />
          <Route path="/player/:playerId" element={<PublicPlayerPage />} />
          <Route path="/profile" element={<PublishedScreen screen="profile"><Profile /></PublishedScreen>} />
          <Route path="/settings" element={<PublishedScreen screen="settings"><Settings /></PublishedScreen>} />
          <Route path="/match/triad/:mode" element={<TriadMatchPage />} />
          <Route path="/match/ai" element={<MatchPage />} />
          <Route path="/match/online" element={<MatchPage />} />
          <Route path="/match/:mode" element={<MatchPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Shell>
    </>
  );
}
