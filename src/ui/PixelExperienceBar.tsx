import type { CSSProperties } from "react";
import "./pixel-experience.css";

export function PixelExperienceBar({ value, max }: { value: number; max: number }) {
  const progress = Math.max(0, Math.min(value, max));
  return <div className="pixelExperienceBar" role="progressbar" aria-label="Опыт игрока"
    aria-valuemin={0} aria-valuemax={max} aria-valuenow={progress}
    style={{ "--xp-fill": (max > 0 ? 100 * progress / max : 0) + "%" } as CSSProperties}>
    <span className="pixelExperienceFill" />
  </div>;
}
