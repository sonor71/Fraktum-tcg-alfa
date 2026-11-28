import { useState, type CSSProperties, type SyntheticEvent } from "react";

/** Place the non-transparent pixels inside a 29:40 card viewport.
 * Preserve all authored pixels and the source aspect ratio, including unusual
 * card formats; only the invisible padding is allowed outside the viewport.
 */
export function fitVisibleArtwork(width: number, height: number, bounds: { left: number; top: number; width: number; height: number }): CSSProperties {
  const scale = Math.min(29 / bounds.width, 40 / bounds.height);
  return {
    width: (width * scale / 29 * 100) + "%",
    height: (height * scale / 40 * 100) + "%",
    left: (((29 - bounds.width * scale) / 2 - bounds.left * scale) / 29 * 100) + "%",
    top: (((40 - bounds.height * scale) / 2 - bounds.top * scale) / 40 * 100) + "%",
  };
}

function getFit(image: HTMLImageElement): CSSProperties {
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  if (!width || !height) return {};
  try {
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 2048 / Math.max(width, height));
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

export default function PassportArtwork({ src, alt, foil = false }: { src: string; alt: string; foil?: boolean }) {
  const [fit, setFit] = useState<{ src: string; style: CSSProperties } | null>(null);
  const style = fit?.src === src ? fit.style : undefined;
  const handleLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    setFit({ src, style: getFit(event.currentTarget) });
  };
  return <>
    <img className="fraktumPassport__artwork" src={src} alt={alt} draggable={false} onLoad={handleLoad} style={style} />
    {foil && <span className="fraktumPassport__foil" aria-hidden="true"
      style={{ ...style, maskImage: `url("${src}")`, WebkitMaskImage: `url("${src}")` }} />}
  </>;
}
