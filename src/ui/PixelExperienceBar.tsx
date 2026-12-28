import type { CSSProperties } from "react";
import "./pixel-experience.css";

export function PixelProgressFill({ className = "", style }: { className?: string; style?: CSSProperties }) {
  return <span aria-hidden="true" className={`pixelProgressFill ${className}`} style={style} />;
}

export function PixelExperienceBar({ value, max, label = "Опыт игрока", concealed = false }: {
  value?: number; max: number; label?: string; concealed?: boolean;
}) {
  const progress = Math.max(0, Math.min(value ?? 0, max));
  const style = { "--xp-fill": (max > 0 ? 100 * progress / max : 0) + "%" } as CSSProperties;
  if (concealed) return <div className="pixelExperienceBar is-concealed" role="img"
    aria-label={`${label}: скрыто`} />;
  return <div className="pixelExperienceBar" role="progressbar" aria-label={label}
    aria-valuemin={0} aria-valuemax={max} aria-valuenow={progress} style={style}>
    <PixelProgressFill className="pixelExperienceFill" />
  </div>;
}
