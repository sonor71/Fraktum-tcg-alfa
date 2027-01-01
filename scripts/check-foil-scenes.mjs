import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { qaDeck } from "./scene-qa-fixtures.mjs";

const require = createRequire(process.env.SCENE_RUNNER_DIR
  ? resolve(process.env.SCENE_RUNNER_DIR, "package.json") : import.meta.url);
const { chromium, expect } = require("playwright/test");
const base = process.env.VISUAL_QA_URL ?? "http://127.0.0.1:4175";
const evidence = process.env.VISUAL_QA_EVIDENCE ?? "ui-scene-evidence/pack-opening";
const foil = '[data-strip="foil_shimmer.png"]';
await mkdir(evidence, { recursive: true });

const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
  await page.route(/^https?:/, route => new URL(route.request().url()).origin === base
    ? route.continue() : route.abort("blockedbyclient"));
  await page.addInitScript(deck => {
    if (localStorage.getItem("fraktum-game-store")) return;
    const standard = { baseId: "warlock", instanceId: "WRL-046-000001", obtainedAt: 1 };
    const foilCard = { ...standard, instanceId: "WRL-046-000002", obtainedAt: 2, isFoil: true, edition: "foil_serial" };
    const ownedCards = [standard, foilCard, ...deck.map(card => ({ ...card, isFoil: true, edition: "foil_serial" }))];
    ownedCards.push(...Array.from({ length: 10 }, (_, index) => ({
      baseId: "shadow_sword", instanceId: "SHS-021-" + String(index + 900).padStart(6, "0"),
      isFoil: true, edition: "foil_serial", obtainedAt: index + 10,
    })));

    localStorage.setItem("fraktum-game-store", JSON.stringify({ version: 13, state: {
      ownedCards, battlePassXp: 1200, showcaseCardIds: [foilCard.instanceId, standard.instanceId], deckIds: deck.slice(0, 20).map(card => card.instanceId),
      settings: { sound: false, music: false },
    } }));
  }, qaDeck);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const open = route => page.goto(base + "/#/" + route);
  const shot = name => page.screenshot({ path: resolve(evidence, name + ".png") });
  await open("inventory");
  const warlocks = page.locator('.invCardV2[data-card-base-id="warlock"]');
  await expect(warlocks).toHaveCount(2);
  const foilCard = warlocks.filter({ has: page.locator(foil) });
  await expect(foilCard.locator(foil)).toBeVisible();
  await shot("inventory-foil");
  await foilCard.locator("img").first().dispatchEvent("contextmenu", {button: 2, bubbles: true});
  const passport = page.locator(".fraktumPassport");
  const front = passport.locator(".fraktumPassport__face--front");
  await expect(front.locator(foil)).toBeVisible();
  await expect(passport.locator(".fraktumPassport__face--back " + foil)).toHaveCount(0);
  const rotation = passport.locator(".fraktumPassport__card3d");
  const cardStage = passport.locator(".fraktumPassport__cardStage");
  await shot("passport-front-foil");
  const box = await cardStage.boundingBox();
  await page.mouse.move(box.x + 150, box.y + 120);
  await page.mouse.down();
  await page.mouse.move(box.x + 205, box.y + 138, { steps: 3 });
  await expect(rotation).not.toHaveAttribute("style", /rotateY\(0deg\)/);
  await shot("passport-tilted-foil");
  await page.mouse.up();
  await page.keyboard.press("Escape");
  await foilCard.locator("img").first().dispatchEvent("contextmenu", {button: 2, bubbles: true});
  await cardStage.click();
  await expect(rotation).toHaveAttribute("style", /rotateY\(180deg\)/);
  await page.waitForTimeout(500);
  await shot("passport-back");
  await page.keyboard.press("Escape");

  await open("collection");
  const collectionFoil = page.locator(".demo-page " + foil).first();
  await expect(collectionFoil).toBeVisible();
  await shot("collection-foil");

  await open("profile");
  await page.getByRole("tab", { name: "ВИТРИНА КАРТ" }).click();
  const showcase = page.locator(".frShowcaseGrid");
  await expect(showcase.locator(foil)).toHaveCount(1);
  await expect(showcase.locator(foil)).toBeVisible();
  await shot("profile-foil");
  await open("deck");
  await expect(page.locator(".deckRoot " + foil).first()).toBeVisible();

  await open("pass");
  for (const [level, chest] of [[4, false], [12, true]]) {
    const reward = page.locator('[data-ui-key="pass-level-' + level + '"] button');
    await reward.waitFor();
    await reward.evaluate((button, isChest) => {
      const random = Math.random;
      let roll = 0;
      try {
        Math.random = () => isChest && roll++ === 0 ? 0.55 : 0;
        button.click();
      } finally { Math.random = random; }
    }, chest);
    const dialog = page.locator("dialog[open]");
    await expect(dialog.locator(foil)).toBeVisible();
    await expect(dialog.locator('[data-strip="foil_reveal.png"]')).toHaveCount(0);
    await shot(chest ? "pass-chest-foil" : "pass-reward-foil");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }

  await open("match/ai");
  await expect(page.locator(".matchPresentationOverlay")).toBeHidden({ timeout: 8000 });
  const matchFoil = page.locator(".matchCardView.is-hand").filter({ has: page.locator(foil) }).first();
  await expect(matchFoil.locator(foil)).toBeVisible();
  await expect(page.locator(".matchCardView.is-face-down " + foil)).toHaveCount(0);
  await shot("duel-foil");
  await matchFoil.locator("img").dispatchEvent("contextmenu", {button: 2, bubbles: true});
  await expect(page.locator(".fraktumPassport__face--front " + foil)).toBeVisible();
  await shot("duel-passport-foil");
  await page.keyboard.press("Escape");
  // The tutorial fixes the first roll, allowing the actual board drop to be exercised.
  await page.setViewportSize({ width: 1600, height: 900 });
  await open("play");
  await open("match/ai?tutorial=1");
  await page.locator(".tutorialTooltip").waitFor();
  await page.getByRole("button", { name: "Выйти", exact: true }).click();
  await page.getByRole("button", { name: "Roll D20" }).click();
  await expect(page.getByRole("button", { name: "End Turn" })).toBeEnabled({ timeout: 15000 });
  const slot = page.locator('[data-slot-side="player"][data-slot-index="0"]');
  const playable = page.locator(".matchCardView.is-hand.is-type-attack:not(:disabled):not(.has-play-blocker)").first();
  const origin = await playable.boundingBox();
  const target = await slot.boundingBox();
  assert(origin && target);
  await page.mouse.move(origin.x + origin.width / 2, origin.y + origin.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 10 });
  await page.mouse.up();
  await expect(slot.locator(foil)).toBeVisible();
  await shot("duel-board-foil");

  await open("inventory");
  await page.getByRole("button", { name: "КРАФТ", exact: true }).click();
  await page.locator('[data-ui-key="craft-common"]').getByRole("button", { name: /^FOIL/ }).click();
  await expect(page.locator(".invCraftMessage")).toContainText("Готово");
  const crafted = await page.evaluate(() => JSON.parse(localStorage.getItem("fraktum-game-store")).state.ownedCards.find(card => card.packId === "foil-craft"));
  assert.equal(crafted.edition, "foil_serial");
  await page.reload();
  await expect(page.locator('.invCardV2[data-card-id="' + crafted.instanceId + '"] ' + foil)).toBeVisible();

  assert.deepEqual(errors, []);
  console.log("PASS inventory, matching standard and Foil copies, passport front/tilt/back, collection, profile, deck, pass reward/chest, duel hand/board/zoom, and Foil crafting");
} finally {
  await browser.close();
}
