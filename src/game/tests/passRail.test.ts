import { describe, expect, it } from "vitest";
import { passFillWidth, passNotch, TRACK_INSET, TRACK_LENGTH } from "../../screens/passRail";

describe("pass rail source geometry", () => {
  it("uses alternating inset channels at every reward", () => {
    const channels = Array.from({ length: 30 }, (_, index) => passNotch(index + 1));
    expect(channels[0]).toMatchObject({ left: 88, width: 8, y: 16, height: 16 });
    expect(channels[1]).toMatchObject({ left: 216, width: 8, y: 56, height: 16 });
    channels.forEach(({ left, width, top }, index) => {
      expect(top).toBe(index % 2 === 0);
      expect(left + width).toBeLessThan(TRACK_LENGTH - TRACK_INSET);
      expect(passFillWidth(index + 1, 0, 30) + TRACK_INSET).toBeGreaterThanOrEqual(left + width);
    });
  });
  it("clips the moving edge on a source pixel and covers the groove through the final cap", () => {
    const fills = Array.from({ length: 101 }, (_, index) => passFillWidth(1, index / 100, 30));
    expect(fills).toEqual([...fills].sort((a, b) => a - b));
    expect(fills.every(value => value % 2 === 0)).toBe(true);
    expect(fills.at(-1)).toBe(passFillWidth(2, 0, 30));
    expect(passFillWidth(30, 0, 30)).toBe(TRACK_LENGTH - 2 * TRACK_INSET);
  });
});
