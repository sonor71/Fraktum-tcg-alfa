import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(process.env.SCENE_RUNNER_DIR
  ? resolve(process.env.SCENE_RUNNER_DIR, "package.json") : import.meta.url);
const { chromium } = require("playwright");
const base = process.env.VISUAL_QA_URL ?? "http://127.0.0.1:4175";
const evidence = process.env.VISUAL_QA_EVIDENCE ?? "ui-scene-evidence/pack-opening";
const packs = [["egypt", 100], ["ice", 100], ["void", 120], ["electric", 100], ["flame", 100], ["normal", 80]];
const viewports = [[1920, 1080], [2560, 1440], [1366, 768], [1280, 720], [390, 844], [3840, 2160]];
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem("fraktum-game-store")).state);
await mkdir(evidence, { recursive: true });

const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try {
  for (const [index, [id, price]] of packs.entries()) {
    const [width, height] = viewports[index];
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: width < 500 });
    await context.route(/^https?:/, route => new URL(route.request().url()).origin === base
      ? route.continue() : route.abort("blockedbyclient"));
    await context.addInitScript(() => {
      if (localStorage.getItem("fraktum-game-store")) return;
      localStorage.setItem("fraktum-game-store", JSON.stringify({ version: 13, state: {
        coins: 16000, settings: { sound: false, music: false },
      } }));
    });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("response", response => {
      if (response.status() >= 400 && new URL(response.url()).origin === base)
        errors.push(response.status() + " " + response.url());
    });
    const shot = name => page.screenshot({ path: resolve(evidence, id + "-" + name + ".png") });
    if (id === "normal") {
      // A failure in a decorative atlas must leave every card and control usable.
      await page.route("**/pack-opening/foil_reveal.png", route => route.abort());
    }
    await page.goto(base + "/#/shop");
    const buy = page.locator('[data-ui-key="buy-' + id + '"]');
    await buy.waitFor();
    const before = await saved(page);
    await buy.evaluate(element => { element.click(); element.click(); });
    const seal = page.getByRole("button", { name: /Открыть бустер/ });
    await seal.waitFor();
    await page.waitForFunction(() => {
      const img = document.querySelector(".hpo-packWhole img");
      return img?.complete && img.naturalWidth;
    });
    const paid = await saved(page);
    assert.equal(paid.coins, before.coins - price, id + " price");
    assert.equal(paid.ownedCards.length, (before.ownedCards ?? []).length + 5, id + " issued cards");
    assert(paid.ownedCards.slice(-5).every(card => card.packId === id), id + " receipt pack");
    if (id === "egypt") await shot("01-sealed");
    await seal.evaluate(element => { element.click(); element.click(); });
    if (id === "egypt") {
      await page.locator(".phase-opening.hpo-root").waitFor();
      await page.setViewportSize({ width: 1366, height: 768 });
      assert.equal(await page.locator(".hpo-emergingCards img").count(), 5);
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(320);
      await shot("02-tear");
    }
    await page.locator(".hpo-cardTray").waitFor();
    assert.equal(await page.locator(".hpo-trayCard img[src='/cards/card-back.png']").count(), 5);
    assert.equal(await page.locator("[data-strip]").count(), 0, "no hidden effects");
    if (id === "egypt" || id === "flame") await shot("03-tray");
    if (id === "flame") {
      await page.setViewportSize({ width: 720, height: 390 });
      await page.getByRole("button", { name: "Раскрыть карту 5" }).scrollIntoViewIfNeeded();
      await page.setViewportSize({ width, height });
    }
    const closedCard = page.getByRole("button", { name: "Раскрыть карту 5" });
    assert.equal(await closedCard.evaluate(element => element.dispatchEvent(
      new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 }))), false);
    await closedCard.click({ button: "right" });
    assert.equal(await page.locator(".fraktumPassportOverlay").count(), 0);

    for (const card of [5, 1, 4, 2, 3]) {
      const tile = page.getByRole("button", { name: "Раскрыть карту " + card });
      await tile.click();
      const stage = page.locator(".hpo-cardRevealScene.phase-reveal");
      await stage.waitFor();
      const next = stage.locator("button");
      if (card === 5) {
        const front = stage.locator(".hpo-revealCardFrame");
        const box = await front.boundingBox();
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: "right" });
        assert.equal(await page.locator(".fraktumPassportOverlay").count(), 0);
        await page.locator(".hpo-cardRevealScene.phase-reveal button:enabled").waitFor();
        await front.click({ button: "right" });
        await front.click();
        assert.equal(await page.locator(".fraktumPassportOverlay").count(), 0);
        assert.equal(await stage.count(), 1, "clicking the artwork stays on the card");
      }
      await next.waitFor();
      const rect = await next.boundingBox();
      assert(rect && rect.y >= 0 && rect.y + rect.height <= height, id + " continue inside viewport");
      if (card === 5 && (id === "egypt" || id === "flame")) {
        await page.locator(".hpo-cardRevealScene.phase-reveal button:enabled").waitFor();
        await shot("04-reveal");
      }
      if (card === 5 || card === 3) {
        await page.locator(".hpo-cardRevealScene.phase-reveal button:enabled").waitFor();
        if (width < 500) await page.touchscreen.tap(10, height / 2);
        else await page.mouse.click(10, height / 2);
        await stage.waitFor({ state: "detached" });
        if (card === 5) {
          await page.locator(".hpo-cardTray:not(.is-hidden):not(.is-returning)").waitFor();
          assert.equal(await page.locator(".hpo-trayCard:disabled").count(), 1);
          assert.equal(await page.locator(".hpo-trayCard img[src='/cards/card-back.png']").count(), 4);
        }
      } else {
        await next.click();
      }
    }
    {
      await page.locator(".hpo-root.phase-summary .hpo-summary").waitFor();
      assert.equal(await page.locator(".hpo-summaryCard").count(), 5);
      if (id !== "normal") {
        assert(await page.locator(".hpo-summaryCard [data-strip]").count() >= 5);
      }
      if (id === "egypt" || id === "flame") {
        await page.locator(".hpo-summaryCard").last().evaluate(async el => {
          const motion = el.getAnimations().find(animation => animation.animationName === "hpoSummaryCardIn");
          if (motion) await motion.finished;
        });
        await shot("05-summary");
      }
      if (id === "ice" || id === "void") {
        const shop = id === "ice";
        await page.locator(".hpo-summary").getByRole("button", { name: shop ? "МАГАЗИН" : "ИНВЕНТАРЬ", exact: true }).click();
        await page.waitForURL(shop ? "**/#/shop" : "**/#/inventory");
        await page.locator(".hpo-root").waitFor({ state: "detached" });
        assert.equal(await page.locator(".hpo-root [data-strip]").count(), 0);
        assert.equal((await saved(page)).ownedCards.length, paid.ownedCards.length);
      } else {
        await page.reload();
        await page.locator(".hpo-root.phase-sealed").waitFor();
        let reloaded = await saved(page);
        assert.equal(reloaded.coins, paid.coins);
        assert.deepEqual(reloaded.ownedCards.map(card => card.instanceId), paid.ownedCards.map(card => card.instanceId));
        if (id === "egypt" || id === "normal") {
          await page.locator(".hpo-packButton").click();
          for (const card of [1, 2, 3, 4, 5]) {
            await page.getByRole("button", { name: "Раскрыть карту " + card }).click();
            await page.locator(".hpo-cardRevealScene.phase-reveal button").click();
          }
          await page.getByRole("button", { name: "ОТКРЫТЬ ЕЩЁ" }).evaluate(element => { element.click(); element.click(); });
          await page.locator(".hpo-root.phase-sealed").waitFor();
          reloaded = await saved(page);
          assert.equal(reloaded.coins, paid.coins - price);
          assert.equal(reloaded.ownedCards.length, paid.ownedCards.length + 5);
          if (id === "normal") {
            await page.locator(".hpo-packButton").click();
            await page.locator(".hpo-root.phase-opening").waitFor();
            await page.keyboard.press("Escape");
            await page.waitForURL("**/#/inventory");
            const afterClose = await saved(page);
            assert.equal(afterClose.coins, reloaded.coins);
            assert.deepEqual(afterClose.ownedCards.map(card => card.instanceId), reloaded.ownedCards.map(card => card.instanceId));
          }

        }
      }
    }
    assert.deepEqual(errors, [], id + " browser errors");
    await context.close();
    console.log("PASS", id, width + "x" + height);
  }
} finally {
  await browser.close();
}
