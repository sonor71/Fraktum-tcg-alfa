import { useEffect, useRef, type CSSProperties } from "react";
import { lastFramePosition, type PixelStrip as Strip } from "./sprites";
import "./card-effects.css";

let observer: IntersectionObserver | undefined;

export function PixelStrip({ strip, className = "", playing = true, loop = true, opacity = 1,
  scale = 1 }: { strip: Strip; className?: string; playing?: boolean; loop?: boolean; opacity?: number; scale?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    observer ??= new IntersectionObserver(entries => {
      for (const entry of entries) entry.target.toggleAttribute("data-strip-away", !entry.isIntersecting);
    });
    observer.observe(element);
    return () => observer?.unobserve(element);
  }, []);
  return <span ref={ref} aria-hidden="true" data-strip={strip.src.split("/").at(-1)}
    data-strip-stopped={!playing || undefined} className={`frPixelStrip ${className}`} style={{
      backgroundImage: `url("${strip.src}")`, backgroundSize: `${strip.sheetFrames * 100}% 100%`,
      "--strip-last": `${lastFramePosition(strip)}%`, "--strip-frames": strip.frames,
      "--strip-time": `${strip.frames / strip.fps}s`, "--strip-loop": loop ? "infinite" : "1",
      aspectRatio: `${strip.frameWidth}/${strip.frameHeight}`, opacity, scale,
    } as CSSProperties} />;
}
