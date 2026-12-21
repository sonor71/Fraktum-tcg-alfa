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
import Market from "./screens/Market";
import HomePage from "./features/homeLayout/HomePage";
import "./features/homeLayout/editor.css";
import FraktumPass from "./screens/FraktumPass";
import PackOpen from "./screens/PackOpen";
import PlayModes from "./screens/PlayModes";
import Profile from "./screens/Profile";
import Settings from "./screens/Settings";
import Shop from "./screens/Shop";
import SeasonCardsPreview from "./screens/SeasonCardsPreview";
import { initializeLauncherConnection } from "./services/supabaseClient";
import { syncUnifiedFraktumIdentityToGame } from "./services/fraktumCloudSync";
import Shell from "./ui/shell";

const HomeLayoutEditor = lazy(() => import("./features/homeLayout/Editor"));

let bootPromise: Promise<void> | null = null;
function boot() {
  bootPromise ??= (async () => {
    if (await initializeLauncherConnection()) await syncUnifiedFraktumIdentityToGame();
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
          <Route path="/" element={<HomePage />} />
          <Route path="/home-editor" element={
            <Suspense fallback={<p role="status">Загрузка редактора…</p>}><HomeLayoutEditor /></Suspense>
          } />
          <Route path="/pass" element={<FraktumPass />} />
          <Route path="/play" element={<PlayModes />} />
          <Route path="/inventory" element={<Inventory />} />
          <Route path="/season-preview" element={<SeasonCardsPreview />} />
          <Route path="/collection" element={<Collection />} />
          <Route path="/deck" element={<Deck />} />
          <Route path="/deck-builder" element={<Navigate to="/deck" replace />} />
          <Route path="/market" element={<Market />} />
          <Route path="/shop" element={<Shop />} />
          <Route path="/clubs" element={<Clubs />} />
          <Route path="/pack" element={<PackOpen />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/settings" element={<Settings />} />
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
