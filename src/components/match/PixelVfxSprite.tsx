import { useEffect, useState, type CSSProperties } from "react";
import type { PixelVfxKind } from "./pixelVfxKinds";

type SpriteInfo = { frames: number; startRow: number; frameMs: number; extra?: boolean };
const TOTAL_ROWS = 34;
const EXTRA_ROWS = 61;
const SHEETS: Record<PixelVfxKind, SpriteInfo> = {
  slash: { frames: 10, startRow: 0, frameMs: 50 },
  fire: { frames: 14, startRow: 2, frameMs: 50 },
  ice: { frames: 13, startRow: 5, frameMs: 50 },
  lightning: { frames: 14, startRow: 8, frameMs: 50 },
  heal: { frames: 14, startRow: 11, frameMs: 50 },
  shield: { frames: 16, startRow: 14, frameMs: 50 },
  void: { frames: 14, startRow: 18, frameMs: 50 },
  summon: { frames: 16, startRow: 21, frameMs: 50 },
  destroy: { frames: 15, startRow: 25, frameMs: 50 },
  arcane: { frames: 12, startRow: 28, frameMs: 50 },
  poison: { frames: 14, startRow: 31, frameMs: 50 },
  fire_nova: { frames: 10, startRow: 0, frameMs: 120, extra: true },
  meteor: { frames: 13, startRow: 2, frameMs: 120, extra: true },
  flamethrower: { frames: 8, startRow: 5, frameMs: 120, extra: true },
  ice_wall: { frames: 11, startRow: 7, frameMs: 140, extra: true },
  blizzard: { frames: 8, startRow: 10, frameMs: 140, extra: true },
  freeze: { frames: 10, startRow: 12, frameMs: 140, extra: true },
  ice_spike: { frames: 13, startRow: 14, frameMs: 140, extra: true },
  chain_lightning: { frames: 7, startRow: 17, frameMs: 140, extra: true },
  electric_burst: { frames: 7, startRow: 19, frameMs: 120, extra: true },
  shield_break: { frames: 9, startRow: 21, frameMs: 120, extra: true },
  regen: { frames: 8, startRow: 23, frameMs: 160, extra: true },
  holy: { frames: 10, startRow: 25, frameMs: 140, extra: true },
  crit: { frames: 6, startRow: 27, frameMs: 140, extra: true },
  smash: { frames: 8, startRow: 29, frameMs: 120, extra: true },
  arrow: { frames: 9, startRow: 31, frameMs: 120, extra: true },
  earth_spike: { frames: 11, startRow: 33, frameMs: 140, extra: true },
  vines: { frames: 10, startRow: 36, frameMs: 140, extra: true },
  curse: { frames: 14, startRow: 38, frameMs: 160, extra: true },
  soul_drain: { frames: 12, startRow: 41, frameMs: 130, extra: true },
  smoke: { frames: 11, startRow: 44, frameMs: 140, extra: true },
  stun: { frames: 8, startRow: 47, frameMs: 150, extra: true },
  water: { frames: 10, startRow: 49, frameMs: 140, extra: true },
  wind_blade: { frames: 8, startRow: 51, frameMs: 120, extra: true },
  fate: { frames: 10, startRow: 53, frameMs: 160, extra: true },
  teleport: { frames: 10, startRow: 55, frameMs: 120, extra: true },
  burning: { frames: 6, startRow: 57, frameMs: 150, extra: true },
  poisoned: { frames: 9, startRow: 59, frameMs: 160, extra: true },
};


/** Art direction only; game balance and actual effect execution are unchanged.
 * Mapping reflects card IDs, title hints and defined elements in cards.json. */
type Props = { kind: PixelVfxKind; style?: CSSProperties; className?: string };
/** Renders authentic one-shot sprite animation without altering game state. */
export function PixelVfxSprite({ kind, style, className = "" }: Props) {
  const spec = SHEETS[kind];
  const [frame, setFrame] = useState(0);
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      const timer = window.setTimeout(() => setFrame(Math.floor(spec.frames / 2)), 0);
      return () => window.clearTimeout(timer);
    }
    let raf = 0;
    let hide = 0;
    const begin = performance.now();
    const advance = (now: number) => {
      const next = Math.min(spec.frames - 1, Math.floor((now - begin) / spec.frameMs));
      setFrame((current) => current === next ? current : next);
      if (next < spec.frames - 1) {
        raf = window.requestAnimationFrame(advance);
      } else {
        hide = window.setTimeout(() => setFinished(true), spec.frameMs);
      }
    };
    raf = window.requestAnimationFrame(advance);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(hide);
    };
  }, [spec]);

  const col = frame % 5;
  const row = spec.startRow + Math.floor(frame / 5);
  const spriteStyle: CSSProperties = {
    ...style,
    backgroundImage: spec.extra
      ? 'url("/ui/fraktum/vfx/battle_vfx_extra.png")'
      : 'url("/ui/fraktum/vfx/battle_vfx_atlas.png")',
    backgroundSize: '500% ' + ((spec.extra ? EXTRA_ROWS : TOTAL_ROWS) * 100) + '%',
    backgroundPosition: (col * 25) + '% ' +
      (row / ((spec.extra ? EXTRA_ROWS : TOTAL_ROWS) - 1) * 100) + '%',
  };
  return finished ? null : <span className={"fraktumPixelVfx is-" + kind + " " + className} style={spriteStyle} aria-hidden="true" />;
}
