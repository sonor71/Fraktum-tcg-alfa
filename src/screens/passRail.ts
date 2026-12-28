// The three atlas segments share the same 44-pixel-high cutout. The left
// and right caps close its groove 8 pixels inside their respective edges.
export const TRACK_SCALE = 2;
export const TRACK_SEGMENTS = [
  { x: 0, width: 252 },
  ...Array.from({ length: 6 }, () => ({ x: 256, width: 256 })),
  { x: 512, width: 252 },
];
const segmentStarts = TRACK_SEGMENTS.map((_, index) =>
  TRACK_SEGMENTS.slice(0, index).reduce((sum, segment) => sum + segment.width, 0) * TRACK_SCALE);
export const TRACK_LENGTH = TRACK_SEGMENTS.reduce((sum, segment) => sum + segment.width, 0) * TRACK_SCALE;
export const TRACK_INSET = 8 * TRACK_SCALE;
export const TRACK_GROOVE_TOP = 16 * TRACK_SCALE;
export const TRACK_GROOVE_HEIGHT = 12 * TRACK_SCALE;

// These are centres of the transparent four-pixel-wide channels, not
// positions of separate sprites. The border remains visible around them.
const NOTCH_X = [46, 110, 162, 234];
const NOTCH_HALF_WIDTH = 2 * TRACK_SCALE;

export function passNotch(level: number) {
  const slot = level - 1;
  const local = slot % NOTCH_X.length;
  const top = local % 2 === 0;
  const center = segmentStarts[Math.floor(slot / NOTCH_X.length)] + NOTCH_X[local] * TRACK_SCALE;
  return { center, left: center - NOTCH_HALF_WIDTH, top, y: (top ? 8 : 28) * TRACK_SCALE,
    width: 2 * NOTCH_HALF_WIDTH, height: 8 * TRACK_SCALE };
}

export function passFillWidth(level: number, fraction: number, maxLevel: number) {
  if (level >= maxLevel) return TRACK_LENGTH - 2 * TRACK_INSET;
  const start = passNotch(level).center;
  const stop = passNotch(level + 1).center;
  const progress = start + Math.max(0, Math.min(1, fraction)) * (stop - start);
  return Math.round(progress / TRACK_SCALE) * TRACK_SCALE + NOTCH_HALF_WIDTH - TRACK_INSET;
}
