import { qaDeck } from "./scene-qa-fixtures.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(process.env.SCENE_RUNNER_DIR
  ? resolve(process.env.SCENE_RUNNER_DIR, "package.json") : import.meta.url);
const { chromium } = require("playwright");
const base = process.env.VISUAL_QA_URL ?? "http://127.0.0.1:4175";
const evidence = process.env.VISUAL_QA_EVIDENCE ?? "ui-scene-evidence/global";
const viewports = [[2560,1440],[1920,1080],[1600,900],[1366,768],[1280,720],[1024,768],[844,390],[390,844]];
await mkdir(evidence, { recursive: true });

const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
const failures = [];
let passed = 0;
const routes = [
  ["", ".coreMenuRoot", "home"], ["play", ".playRoot", "arena"],
  ["inventory", ".invRoot", "inventory"], ["collection", ".demo-page [data-layout-id=filters]", "collection"],
  ["deck", ".deckRoot", "deck"], ["pass", ".fpRoot", "pass"], ["profile", ".frProfilePage", "profile"],
  ["market", ".marketRoot", "market"], ["shop", ".shopRoot", "shop"], ["clubs", ".frClubsPage", "clubs"],
  ["settings", ".demo-page", "settings"],
];
const themeArt = (locator, name) => locator.evaluate((element, expected) =>
  getComputedStyle(element).borderImageSource.includes(expected), name);
const containedBy = (parent, child) => parent.evaluate((element, selector) => {
  const box = element.getBoundingClientRect();
  return [...element.querySelectorAll(selector)].every(node => {
    const rect = node.getBoundingClientRect();
    return rect.width && rect.height && rect.left >= box.left - 1 && rect.right <= box.right + 1
      && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1;
  });
}, child);

try {
  for (const [width, height] of viewports) {
    const tag = width + "x" + height;
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1,
      hasTouch: width < 500, reducedMotion: "reduce" });
    await context.route(/^https?:/, route => new URL(route.request().url()).origin === base
      ? route.continue() : route.abort("blockedbyclient"));
    await context.addInitScript(deck => {
      if (localStorage.getItem("fraktum-game-store")) return;
      const ownedCards = [false, true].map((isFoil, i) => ({
        baseId: "warlock", instanceId: "WRL-046-00000" + (i + 1), obtainedAt: i + 1,
        isFoil, edition: isFoil ? "foil_serial" : "serial",
      }));
      localStorage.setItem("fraktum-game-store", JSON.stringify({ version: 13, state: {
        coins: 16000, premium: 100, xp: 40, ownedCards: [...ownedCards, ...deck], deckIds: deck.map(card => card.instanceId),
        settings: { sound: false, music: false, reducedMotion: true },
      } }));
      localStorage.setItem("fraktum-identity-v1", JSON.stringify({ version: 0, state: { frame: "pixel-frame-08" } }));
    }, qaDeck);
    const page = await context.newPage();
    const errors = [];
    let loaded = false;
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => {
      if (message.type() === "error" && !message.text().includes("ERR_BLOCKED_BY_CLIENT")) errors.push(message.text());
    });
    page.on("response", response => {
      if (response.status() >= 400 && new URL(response.url()).origin === base)
        errors.push(response.status() + " " + response.url());
    });
    const open = async (path, selector) => {
      if (loaded) await page.evaluate(hash => { location.hash = "/" + hash; }, path);
      else {
        await page.goto(base + "/#/" + path);
        loaded = true;
      }
      await page.locator(selector).first().waitFor({ timeout: 8000 });
      await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise(requestAnimationFrame);
        window.scrollTo(0, 0);
        document.querySelectorAll(".coreShell,.coreShellContent").forEach(element => { element.scrollTop = 0; });
      });
    };
    const screenshot = name => page.screenshot({path: resolve(evidence, tag + "-" + name + ".png"), animations: "disabled"});
    const check = async (name, action) => {
      errors.length = 0;
      try {
        await action();
        const broken = await page.evaluate(async () => {
          const images = [...document.images].filter(img => img.getClientRects().length && img.loading !== "lazy");
          await Promise.all(images.map(img => img.decode().catch(() => undefined)));
          return images.filter(img => !img.naturalWidth).map(img => img.currentSrc || img.src);
        });
        assert.deepEqual(broken, [], "broken image");
        assert.deepEqual(errors, [], "browser errors");
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "page overflows horizontally");
        await screenshot(name);
        passed++;
      } catch (error) {
        const diagnostic = tag + " / " + name + ": " + (errors.length ? errors.join(", ") + " — " : "") + error.message;
        failures.push(diagnostic);
        console.log(diagnostic);
        await screenshot(name + "-failure").catch(() => undefined);
      }
    };
    for (const [path, selector, name] of routes) await check(name, async () => {
      await open(path, selector);
      if (path === "") {
        assert.equal(await page.locator(".coreShellHeader").count(), 0);
        const panel = page.locator(".coreMenuPanel");
        assert(await containedBy(panel, ".coreMenuAction,.frMenuIdentity,.coreMenuSettings"), "menu children escape their panel");
        assert(await themeArt(panel, "panel2.png"));
        assert(await themeArt(page.locator(".coreMenuNewsArrow").first(), "square-slice.png"));
        await page.getByRole("button", { name: "Следующая новость" }).click();
        assert.equal(await page.getByRole("button", { name: "Новость 2" }).getAttribute("aria-current"), "true");
      } else {
        assert(await themeArt(page.locator(".coreShellHeader"), "line-slice.png"));
      }
      if (path === "shop") {
        for (const product of await page.locator(".packCard").all()) {
          assert(await containedBy(product, ".packArt,.packName,.packInfoText,.packPrice,.buyBtn"), "product content escapes the card");
          assert(await themeArt(product, "panel2.png"));
          assert.equal(await product.locator(".packArtImg").evaluate(img => getComputedStyle(img).objectFit), "contain");
        }
      }
      if (path === "profile") {
        const hero = page.locator(".frProfileHero");
        assert.equal(await hero.locator(".frPlayerPortrait").getAttribute("data-frame"), "pixel-frame-01");
        assert(await themeArt(hero, "profile-slice.png"));
        assert(await hero.locator(".frRankBadge").evaluate(img => img.decode().then(() => img.naturalWidth > 0)));
        assert.equal(await page.locator(".pixelExperienceBar").getAttribute("aria-valuenow"), "40");
        await page.getByRole("tab", { name: "РАМКИ" }).click();
        await page.getByRole("button", { name: "Рамка 05", exact: true }).click();
        const preview = page.getByRole("dialog", { name: "Рамка 05" });
        assert.equal(await preview.locator(".frPlayerPortrait").getAttribute("data-frame"), "pixel-frame-05");
        assert.equal(await hero.locator(".frPlayerPortrait").getAttribute("data-frame"), "pixel-frame-01");
        assert(await preview.getByText(/Цена и наличие уточняются/).isVisible());
        await screenshot("profile-locked");
        await preview.getByRole("button", { name: "ЗАКРЫТЬ" }).click();
        await page.locator(".frProfileHero").scrollIntoViewIfNeeded();
      }
      if (path === "pass") {
        const track = page.locator(".fpTrackScroll");
        assert.equal(await track.evaluate(el => getComputedStyle(el).scrollbarWidth), "none");
        await page.getByRole("button", { name: "Следующие уровни" }).click();
        await page.waitForFunction(() => document.querySelector(".fpTrackScroll").scrollLeft > 0);
        const last = track.locator(".fpRewardNode").last();
        await last.scrollIntoViewIfNeeded();
        const node = await last.boundingBox(), viewport = await track.boundingBox();
        assert(node.x + node.width <= viewport.x + viewport.width + 2, "last reward clipped");
        await last.click();
        await track.evaluate(el => { el.scrollLeft = 0; });
        await page.locator(".fpHeader").scrollIntoViewIfNeeded();
      }
      if (path === "clubs") {
        await page.getByRole("textbox", { name: "НАЗВАНИЕ КЛУБА" }).fill("Клуб тестирования");
        await page.getByRole("textbox", { name: "ТЕГ" }).fill("QA");
        await page.getByRole("button", { name: "СОЗДАТЬ ЛОКАЛЬНЫЙ КЛУБ" }).click();
        await page.getByRole("tab", { name: "ЧАТ" }).click();
        await page.getByRole("button", { name: "Добавить эмоцию" }).click();
        for (let n = 0; n < 4; n++) await page.getByRole("button", {name: "Следующая страница эмоций"}).click();
        await page.getByRole("button", { name: "Эмоция 105", exact: true }).click();
        await page.getByRole("button", { name: "ОТПРАВИТЬ" }).click();
        await page.reload();
        await page.getByRole("tab", { name: "ЧАТ" }).click();
        const emote = page.getByRole("log").getByRole("img", { name: "Эмоция 105" });
        await emote.waitFor();
        const atlas = await emote.evaluate(async el => {
          const image = new Image();
          image.src = getComputedStyle(el).backgroundImage.slice(5, -2);
          await image.decode();
          return [image.naturalWidth, image.naturalHeight];
        });
        assert.deepEqual(atlas, [192, 144]);
      }
      if (path === "inventory") {
        assert.equal(await page.getByText(/НОВЫЙ СЕЗОН.*38 КАРТ/).count(), 0);
      }
    });
    await check("passport", async () => {
      await open("inventory", ".invCardV2[data-card-base-id=warlock]");
      await page.locator(".invCardV2[data-card-base-id=warlock] img").first().dispatchEvent("contextmenu", {button:2, bubbles:true});
      const passport = page.locator(".fraktumPassport");
      await passport.waitFor();
      assert(await themeArt(passport, "panel2.png"));
      assert(await themeArt(passport.locator(".fraktumPassport__close"), "square-slice.png"));
      assert(await passport.locator(".fraktumPassport__code").evaluate(el => el.scrollWidth <= el.clientWidth + 1));
      await screenshot("passport-front");
      assert.equal(await passport.locator(".fraktumPassport__face--front img").evaluate(img => getComputedStyle(img).objectFit), "contain");
      await passport.locator(".fraktumPassport__cardStage").click();
      assert.match(await passport.locator(".fraktumPassport__card3d").getAttribute("style"), /rotateY\(180deg\)/);
    });
    await page.keyboard.press("Escape");
    await check("pack", async () => {
      await open("shop", ".packCard");
      await page.locator(".packCard").first().getByRole("button", { name: "КУПИТЬ И ОТКРЫТЬ" }).click();
      await page.locator(".hpo-root").waitFor();
      assert(await themeArt(page.locator(".hpo-brandBlock"), "panel2.png"));
      await screenshot("pack-sealed");
      await page.locator(".hpo-packButton").click();
      await page.getByRole("button", { name: "Раскрыть карту 1" }).click();
      await page.locator(".hpo-revealMeta").waitFor({timeout: 8000});
    });
    if (width > 700) {
      await check("duel", async () => {
        await open("match/ai", ".matchPage");
        await page.locator(".matchPresentationOverlay").waitFor({ state: "hidden", timeout: 8000 });
        await page.locator(".matchArenaShell").waitFor({ timeout: 8000 });
      });
      await check("triad", async () => { await open("match/triad/ai", ".triad-page"); });
    }
    if (width === 1366) {
      await check("live-resize", async () => {
        await open("", ".coreMenuRoot");
        await page.setViewportSize({ width: 390, height: 844 });
        assert(await containedBy(page.locator(".coreMenuPanel"), ".coreMenuAction,.frMenuIdentity,.coreMenuSettings"));
        await page.setViewportSize({ width, height });
        assert(await containedBy(page.locator(".coreMenuPanel"), ".coreMenuAction,.frMenuIdentity,.coreMenuSettings"));
      });
    }
    console.log("Finished", tag);
    await context.close();
  }
} finally {
  await browser.close();
}
console.log("Scene checks passed:", passed);
assert.deepEqual(failures, [], failures.join("\n"));
