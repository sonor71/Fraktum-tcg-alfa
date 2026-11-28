export const SCENE_BACKGROUNDS = [
  "/ui/fraktum/menu/backgrounds/phon1.png",
  "/ui/fraktum/menu/backgrounds/phon2.png",
  "/ui/fraktum/menu/backgrounds/phon3.png",
] as const;
export const SCENE_BACKGROUND_INTERVAL_MS = 60_000;
export type SceneCycle = { order: number[]; index: number };

/** Fisher–Yates permutation; swap only at a cycle boundary to avoid adjacent repeats. */
export function startSceneCycle(previous?: number, random = Math.random): SceneCycle {
  const order = SCENE_BACKGROUNDS.map((_, index) => index);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  if (order[0] === previous) {
    const j = 1 + Math.floor(random() * (order.length - 1));
    [order[0], order[j]] = [order[j], order[0]];
  }
  return { order, index: 0 };
}
export function advanceSceneCycle(cycle: SceneCycle, random = Math.random): SceneCycle {
  return cycle.index + 1 < cycle.order.length
    ? { ...cycle, index: cycle.index + 1 }
    : startSceneCycle(cycle.order[cycle.index], random);
}
