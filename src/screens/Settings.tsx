import Decorations from "../features/homeLayout/Decorations";
import { useLayoutRoot } from "../features/homeLayout/surface";
import { useNavigate } from "react-router-dom";
import { isSupabaseConfigured } from "../services/supabaseClient";
import { useGameStore } from "../useGameStore";

export default function Settings() {
  const layoutRoot = useLayoutRoot();
  const nav = useNavigate();
  const settings = useGameStore((state) => state.settings);
  const setSettings = useGameStore((state) => state.setSettings);
  const giveDemoCoins = useGameStore((state) => state.giveDemoCoins);
  const giveStarterCards = useGameStore((state) => state.giveStarterCards);
  const resetProgress = useGameStore((state) => state.resetProgress);

  return (
    <section ref={layoutRoot} data-layout-root className="demo-page">
      <header data-layout-id="header" className="page-head"><div><p>System</p><h1>{isSupabaseConfigured() ? "Settings" : "Settings & Demo Tools"}</h1></div><button onClick={() => nav("/")} type="button">В МЕНЮ</button></header>
      <div data-layout-id="options" className="settings-grid">
        <section className="glass-panel"><h2>Settings</h2><label><input type="checkbox" checked={settings.sound} onChange={(event) => setSettings({ sound: event.target.checked })} /> Sound</label><label><input type="checkbox" checked={settings.music} onChange={(event) => setSettings({ music: event.target.checked })} /> Music</label><label><input type="checkbox" checked={settings.reducedMotion} onChange={(event) => setSettings({ reducedMotion: event.target.checked })} /> Reduced motion</label></section>
        {!isSupabaseConfigured() && <section className="glass-panel"><h2>Demo Seed Data</h2><button onClick={giveDemoCoins} type="button">Give Demo Coins</button><button onClick={giveStarterCards} type="button">Give Starter Cards</button><button className="danger" onClick={resetProgress} type="button">Reset Progress</button></section>}
      </div>
      <Decorations />
    </section>
  );
}
