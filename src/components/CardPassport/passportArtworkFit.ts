import type { CSSProperties } from "react";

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

