import { useState, type CSSProperties, type SyntheticEvent } from "react";

import { fitVisibleArtwork } from "./passportArtworkFit";

const cache = new Map<string, CSSProperties>();

function getFit(image: HTMLImageElement): CSSProperties {
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  if (!width || !height) return {};
  try {
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 384 / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return {};
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let left = canvas.width, top = canvas.height, right = -1, bottom = -1;
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        if (pixels[(y * canvas.width + x) * 4 + 3] === 0) continue;
        left = Math.min(left, x); right = Math.max(right, x);
        top = Math.min(top, y); bottom = Math.max(bottom, y);
      }
    }
    if (right < left || bottom < top) return {};
    return fitVisibleArtwork(canvas.width, canvas.height, {
      left, top, width: right - left + 1, height: bottom - top + 1,
    });
  } catch {
    // Cross-origin artwork without CORS must still remain visible as an ordinary image.
    return {};
  }
}

export default function PassportArtwork({ src, alt, foil = false, className = "fraktumPassport__artwork" }: { src: string; alt: string; foil?: boolean; className?: string }) {
  const [fit, setFit] = useState<{ src: string; style: CSSProperties } | null>(null);
  const style = fit?.src === src ? fit.style : cache.get(src);
  const handleLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    const style = cache.get(src) ?? getFit(event.currentTarget);
    cache.set(src, style);
    setFit({ src, style });
  };
  return <>
    <img className={className} src={src} alt={alt} draggable={false} onLoad={handleLoad} style={style} />
    {foil && <span className="fraktumPassport__foil" aria-hidden="true"
      style={{ ...style, maskImage: `url("${src}")`, WebkitMaskImage: `url("${src}")` }} />}
  </>;
}
