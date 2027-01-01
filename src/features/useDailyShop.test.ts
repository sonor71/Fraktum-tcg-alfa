import { describe, expect, it } from "vitest";
import { CARD_BACKS, cardBackSource, STANDARD_BACK_SOURCE } from "./cosmeticAssets";
import { formatShopCountdown, remainingShopTime } from "./useDailyShop";

describe("daily shop clock", () => {
  it("uses elapsed monotonic time and the server deadline only", () => {
    const clock = {readAt: 30,shop: {
      server_now:"2027-01-03T20:59:58.950Z", ends_at:"2027-01-03T21:00:00Z",
      starts_at:"2027-01-02T21:00:00Z", offers:[],catalog:[],
    }};
    expect(remainingShopTime(clock, 80)).toBe(1000);
    expect(formatShopCountdown(remainingShopTime(clock,1031))).toBe("00:00:01");
    expect(formatShopCountdown(remainingShopTime(clock,1081))).toBe("00:00:00");
    expect(formatShopCountdown(3_725_000)).toBe("01:02:05");
  });
});

describe("cosmetic back URLs", () => {
  it("uses the asset allowlist and falls back for unknown IDs or an arbitrary path", () => {
    expect(CARD_BACKS).toHaveLength(10);
    expect(cardBackSource("black-sun")).toBe("/cards/backs/card-back%20Black%20Sun.png");
    expect(cardBackSource("https://example.invalid/card.png")).toBe(STANDARD_BACK_SOURCE);
    expect(cardBackSource("default-back")).toBe(STANDARD_BACK_SOURCE);
  });
});
