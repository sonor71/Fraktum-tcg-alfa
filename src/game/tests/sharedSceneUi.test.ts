import { describe, expect, it } from "vitest";
import { startSceneCycle, advanceSceneCycle, SCENE_BACKGROUND_INTERVAL_MS, SCENE_BACKGROUNDS } from "../../components/sceneBackgroundCycle";
import { fitVisibleArtwork } from "../../components/CardPassport/passportArtworkFit";
import { buildPassportData } from "../../components/CardPassport/cardPassportModel";
import { useGameStore, CARDS } from "../../useGameStore";

describe("shared scene background and passport", () => {
  it("preserves the original 60-second interval and three backgrounds", () => {
    expect(SCENE_BACKGROUND_INTERVAL_MS).toBe(60_000);
    expect(SCENE_BACKGROUNDS).toHaveLength(3);
  });
  it("allows all three images to be the first background", () => {
    const first = new Set([0, .34, .99].map(value => startSceneCycle(undefined, () => value).order[0]));
    expect(first.size).toBe(3);
  });
  it("visits every image exactly once and never repeats at a cycle boundary", () => {
    let seed = 71;
    const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2**32; };
    let cycle = startSceneCycle(undefined, random);
    let last = -1;
    for (let i=0; i<100; i++) {
      const current: number[] = [];
      for (let j=0; j<3; j++) {
        const image = cycle.order[cycle.index];
        expect(image).not.toBe(last);
        current.push(image); last = image;
        cycle = advanceSceneCycle(cycle, random);
      }
      expect([...current].sort()).toEqual([0,1,2]);
    }
  });
  it("fits transparent padding without stretching any source pixels", () => {
    const fit = fitVisibleArtwork(1024, 1024, { left: 224, top: 64, width: 592, height: 864 });
    const relativeWidth = parseFloat(String(fit.width))/100*29;
    const relativeHeight = parseFloat(String(fit.height))/100*40;
    expect(relativeWidth/relativeHeight).toBeCloseTo(1,8);
    expect(relativeHeight*864/1024).toBeCloseTo(40,8);
    expect(parseFloat(String(fit.top))/100*40+relativeHeight*64/1024).toBeCloseTo(0,8);
  });
  it("resolves two copies of Warlock without confusing standard and foil", () => {
    const definition = CARDS.find(card => card.id === "warlock")!;
    expect(definition).toBeDefined();
    useGameStore.getState().resetProgress();
    try {
      const [standard, foil] = useGameStore.getState().addOwnedCards([
        {baseId: "warlock", edition: "serial"},
        {baseId: "warlock", edition: "foil_serial"},
      ]);
      expect(buildPassportData(definition, [foil, standard], { instanceId: standard.instanceId }).isFoil).toBe(false);
      expect(buildPassportData(definition, [standard, foil], { instanceId: foil.instanceId }).isFoil).toBe(true);
      expect(buildPassportData(definition, [foil], { isFoil: false }).isFoil).toBe(false);
    } finally { useGameStore.getState().resetProgress(); }
  });
});
