import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(process.env.SCENE_RUNNER_DIR ? process.env.SCENE_RUNNER_DIR + "/package.json" : import.meta.url);
const { chromium, expect } = require("playwright/test");
const base = "http://127.0.0.1:4175";
const browser = await chromium.launch();
const viewportSizes = [[1920, 1080], [1366, 768], [2560, 1440], [390, 844]];

async function verify(width, height) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: width === 390, isMobile: width === 390 });
  try {
    await page.route("**/*", route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    await page.addInitScript(() => {
      if (sessionStorage.getItem("home-pass-seeded")) return;
      sessionStorage.setItem("home-pass-seeded", "1");
      localStorage.setItem("fraktum-game-store", JSON.stringify({ version: 13, state: {
        coins: 300, premium: 0, claimedBattlePassRewards: [], battlePassXp: 1100, settings: { sound: false, music: false },
      } }));
      Math.random = () => 0;
    });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(base);
    const home = page.locator(".coreMenuRoot");
    await expect(home).toBeVisible();
    await expect(page.locator(".coreShellHeader")).toHaveCount(0);
    assert(await home.evaluate(el => el.getBoundingClientRect().top === 0 && el.offsetHeight >= innerHeight));
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

    await page.getByRole("button", { name: "Открыть FRAKTUM PASS" }).click();
    const nav = page.getByRole("navigation", { name: "Основная навигация" });
    await expect(nav).toBeVisible();
    await expect(page.locator(".fpClaimButton")).toHaveCount(0);
    const reward = level => page.getByRole("button", { name: new RegExp(`^Уровень ${level}:`) });
    const dialog = page.getByRole("dialog", { name: "Награда получена" });
    const close = dialog.getByRole("button", { name: "ПРОДОЛЖИТЬ" });
    const save = () => page.evaluate(() => JSON.parse(localStorage.getItem("fraktum-game-store")).state);

    await reward(13).click();
    await expect(dialog).toHaveCount(0);
    assert.deepEqual((await save()).claimedBattlePassRewards, []);
    await reward(1).dblclick();
    await expect(dialog).toBeVisible();
    assert.equal((await save()).coins, 400);
    await close.click();
    await expect(dialog).toHaveCount(0);
    await reward(1).click();
    await expect(dialog).toHaveCount(0);

    await reward(3).click();
    await expect(dialog).toBeVisible();
    assert.equal((await save()).premium, 25);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await reward(4).click();
    await expect(dialog).toBeVisible();
    assert.equal((await save()).ownedCards.length, 1);
    await close.click();
    await reward(11).click();
    await expect(dialog.getByRole("button", { name: "МОИ ПАКИ В ИНВЕНТАРЕ" })).toBeVisible();
    assert.equal(Object.keys((await save()).pendingPackPurchases).length, 1);
    await close.click();

    await reward(12).click();
    await expect(dialog).toBeVisible();
    const loot = dialog.locator(".fpChestLootItem");
    await expect(loot).toContainText("+150");
    await expect(loot).toHaveCount(0);
    await expect(loot).toContainText("+150");
    assert.equal((await save()).coins, 550);
    await close.click();
    await expect(dialog).toHaveCount(0);

    await page.reload();
    await reward(12).click();
    await expect(dialog).toHaveCount(0);
    const restored = await save();
    assert.deepEqual(restored.claimedBattlePassRewards, [1, 3, 4, 11, 12]);
    assert.deepEqual(restored.battlePassChestDrops[12], { kind: "coins", amount: 150 });
    assert.equal(restored.coins, 550);
    await nav.getByRole("button", { name: "Главная" }).click();
    await expect(home).toBeVisible();
    await expect(page.locator(".coreShellHeader")).toHaveCount(0);
    assert.deepEqual(errors, []);
    console.log(`PASS ${width}×${height}: home layout, navigation, direct rewards, chest loop and persistence`);
  } finally { await page.close(); }
}

try {
  for (const [width, height] of viewportSizes) await verify(width, height);
} finally { await browser.close(); }
