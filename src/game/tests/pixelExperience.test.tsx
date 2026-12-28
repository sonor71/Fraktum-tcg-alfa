import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PixelExperienceBar } from "../../ui/PixelExperienceBar";
import { getLevelProgressFromTotalXp } from "../../useGameStore";

describe("pixel profile experience", () => {
  it.each([0, 1, 10, 25, 50, 75, 99, 100].map(value => [value, value]))("shows %i XP as %i%%", (xp, percent) => {
    const markup = renderToStaticMarkup(<PixelExperienceBar value={xp} max={100} />);
    expect(markup).toContain(`--xp-fill:${percent}%`);
    expect(markup).toContain(`aria-valuenow="${xp}"`);
  });

  it("does not render a fill or a current value for hidden Will", () => {
    const markup = renderToStaticMarkup(<PixelExperienceBar value={3} max={5} label="Воля соперника" concealed />);
    expect(markup).not.toContain("aria-valuenow");
    expect(markup).not.toContain("pixelProgressFill");
    expect(markup).toContain("Воля соперника: скрыто");
  });

  it("uses the new level’s experience denominator when the game levels up", () => {
    const progress = getLevelProgressFromTotalXp(100);
    expect(progress.level).toBe(2);
    const markup = renderToStaticMarkup(<PixelExperienceBar value={progress.xpIntoLevel} max={progress.xpForNext} />);
    expect(markup).toContain('aria-valuenow="0"');
    expect(markup).toContain(`aria-valuemax="${progress.xpForNext}"`);
  });
});
