import { test as base, expect, type Page } from "@playwright/test";
import type { useGameStore } from "../src/useGameStore";

export { expect };
type Save = ReturnType<typeof useGameStore.getState>;
const key = "fraktum-game-store";
export async function seedSave(page: Page, state: Record<string, unknown> = {}, seed = 71) {
  await page.addInitScript(({ state, key, seed }) => {
    if (location.origin !== "http://127.0.0.1:4175") return;
    if (!sessionStorage.getItem("qa-initialized")) {
      localStorage.setItem(key, JSON.stringify({ version: 13, state: {
        settings: { sound: false, music: false },
        coins: 0, premium: 0, ownedCards: [], deckIds: [], pendingPackPurchases: {},
        claimedBattlePassRewards: [], openedPacksCount: 0, battlePassChestDrops: {},
        ownedMusicDiscs: [], battlePassXp: 0, ...state,
      } }));
      sessionStorage.setItem("qa-initialized", "1");
    }
    let value = seed;
    Math.random = () => {
      value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
      return value / 4294967296;
    };
  }, { state, key, seed });
}

export function readSave(page: Page): Promise<Save> {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key)!).state, key);
}

export const test = base.extend<{ diagnostics: string[] }>({
  diagnostics: [async ({ context, baseURL }, use, info) => {
    const messages: string[] = [];
    const faults: string[] = [];
    const origin = new URL(baseURL!).origin;
    const clean = (url: string) => { const u = new URL(url); return u.origin + u.pathname; };
    await context.route(/^https?:/, route => {
      const url = new URL(route.request().url());
      if (url.href === "https://fonts.googleapis.com/css2?family=Press+Start+2P&display=swap")
        return route.fulfill({ contentType: "text/css", body:
          "@font-face{font-family:'Press Start 2P';font-style:normal;font-weight:400;font-display:swap;src:url('" + origin + "/__qa/font.ttf') format('truetype')}" });
      if (url.origin === origin && url.pathname === "/__qa/font.ttf")
        return route.fulfill({ path: "e2e/assets/PressStart2P-Regular.ttf", contentType: "font/ttf" });
      if (new URL(route.request().url()).origin === origin) return route.continue();
      faults.push("External HTTP " + clean(route.request().url()));
      return route.abort("blockedbyclient");
    });
    await context.routeWebSocket(/.*/, socket => {
      faults.push("Unexpected WebSocket " + clean(socket.url()));
      socket.close();
    });
    context.on("console", message => {
      messages.push(message.type() + " " + message.text());
      if (message.type() === "error") faults.push(message.text());
    });
    context.on("weberror", event => faults.push(event.error().stack ?? event.error().message));
    context.on("requestfailed", request => {
      const error = request.failure()?.errorText ?? "unknown";
      const detail = clean(request.url()) + " " + error;
      messages.push("requestfailed " + detail);
      // Browsers cancel pending transfers when switching React routes or reloading.
      if (!/ERR_ABORTED|NS_BINDING_ABORTED|cancelled|canceled|frame was detached/i.test(error)) faults.push(detail);
    });
    context.on("response", response => {
      const type = response.request().resourceType();
      const detail = response.status() + " " + clean(response.url());
      if (response.status() >= 400 || (["image", "font", "stylesheet", "script", "media"].includes(type) &&
          response.headers()["content-type"]?.includes("text/html"))) faults.push(detail);
    });
    await use(faults);
    if (faults.length || info.status !== info.expectedStatus)
      await info.attach("browser.log", { body: [...messages, ...faults].join("\n"), contentType: "text/plain" });
    expect([...new Set(faults)], "Unexpected browser or resource errors").toEqual([]);
  }, { auto: true }],
});

