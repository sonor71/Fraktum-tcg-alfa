export type PixelStrip = {
  src: string;
  frameWidth: number;
  frameHeight: number;
  sheetFrames: number;
  frames: number;
  fps: number;
};

// The exported PNGs contain a contiguous run of art followed by transparent padding frames.
const strip = (name: string, sheetFrames = 22, frames = 16, fps = 16, frameWidth = 128, frameHeight = 128): PixelStrip => ({
  src: `/ui/fraktum/vfx/pack-opening/${name}.png`, frameWidth, frameHeight, sheetFrames, frames, fps,
});

export const rarityStrips = {
  common: strip("common_reveal", 26, 17, 18),
  rare: strip("rare_reveal", 39, 16, 16),
  epic: strip("epic_reveal", 22, 16, 17),
  mythic: strip("mythic_reveal", 22, 16, 15),
  legendary: strip("legendary_reveal", 22, 16, 15),
  chromatic: strip("chromatic_reveal", 22, 16, 16),
  exotic: strip("exotic_reveal", 22, 16, 16),
  divine: strip("divine_reveal", 22, 16, 14),
  forgotten: strip("forgotten_reveal", 22, 16, 14),
};
export const foilReveal = strip("foil_reveal", 22, 16, 15);
export const foilShimmer = strip("foil_shimmer", 22, 16, 12, 116, 160);

export function lastFramePosition(strip: PixelStrip) {
  return strip.sheetFrames > 1 ? 100 * (strip.frames - 1) / (strip.sheetFrames - 1) : 0;
}

export function isFoilFace(card?: { foil?: unknown; isFoil?: unknown; edition?: unknown }) {
  return card?.foil === true || card?.isFoil === true || card?.edition === "foil_serial";
}

const preloaded = new Set<string>();
export function preloadStrip(strip: PixelStrip) {
  if (preloaded.has(strip.src)) return;
  preloaded.add(strip.src);
  const image = new Image();
  image.src = strip.src;
}
