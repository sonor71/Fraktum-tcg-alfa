import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import "./ui/styles.css";
import "./ui/mobile.css";
import "./ui/gameplay-v2.css";
import "./ui/match-mobile-final.css";
import "./ui/fraktum-unified.css";
import "./ui/fraktum-reforged.css";
import "./ui/fraktum-reforged-v2.css";
import "./ui/fraktum-battle-vfx.css";
import "./ui/fraktum-authentic-pixel.css";
import "./ui/fraktum-player-world.css";
import "./ui/fraktum-arcane-pixel-v4.css";
import "./ui/fraktum-pixel-texture-pass.css";
import "./ui/fraktum-profile-assets.css";
import "./ui/fraktum-menu-home-v2.css";
import "./ui/fraktum-menu-home-v3.css";
import "./ui/fraktum-menu-texture-v4.css";
import "./ui/fraktum-pass-preview.css";
import "./ui/fraktum-artwork-only.css";
import "./ui/fraktum-shared-scene.css";

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
