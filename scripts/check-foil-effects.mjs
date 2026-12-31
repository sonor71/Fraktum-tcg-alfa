import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(process.env.SCENE_RUNNER_DIR
  ? resolve(process.env.SCENE_RUNNER_DIR, "package.json") : import.meta.url);
const { chromium } = require("playwright");
const base = process.env.FOIL_DEV_URL ?? "http://127.0.0.1:4176";
const evidence = process.env.VISUAL_QA_EVIDENCE ?? "ui-scene-evidence/pack-opening";
const sizes = [["common", 26, 17], ["rare", 39, 16], ...[
  "epic", "mythic", "legendary", "chromatic", "exotic", "divine", "forgotten", "foil",
].map(name => [name, 22, 16])];
const groups = [sizes.slice(0, 5), sizes.slice(5, 9)];
await mkdir(evidence, { recursive: true });

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
  page.on("pageerror", error => console.error(error));
  await page.route(base + "/__foil_fixture?*", route => route.fulfill({ contentType: "text/html",
    body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div><script type="module">import RefreshRuntime from "/@react-refresh"; RefreshRuntime.injectIntoGlobalHook(window); window.$RefreshReg$=()=>{}; window.$RefreshSig$=()=>type=>type; window.__vite_plugin_react_preamble_installed__=true; await import("/scripts/foil-visual-fixture.tsx");</script>' }));
  await page.goto(base + "/__foil_fixture?contour");
  for (const [name, source, visible, width = 128, height = 128] of [
    ...sizes, ["shimmer", 22, 16, 116, 160],
  ]) {
    const file = name === "shimmer" ? "foil_shimmer" : name + "_reveal";
    const measured = await page.evaluate(async ({ file, source, width, height }) => {
      const image = new Image();
      image.src = "/ui/fraktum/vfx/pack-opening/" + file + ".png";
      await image.decode();
      const canvas = new OffscreenCanvas(image.width, image.height);
      const ctx = canvas.getContext("2d");
      ctx.drawImage(image, 0, 0);
      return [image.width, image.height, ...Array.from({ length: source }, (_, index) =>
        ctx.getImageData(index * width, 0, width, height).data.some((value, i) => i % 4 === 3 && value > 0))];
    }, { file, source, width, height });
    assert.deepEqual(measured, [source * width, height, ...Array.from({length: source}, (_, index) => index < visible)], file);
  }
  console.log("PASS alpha and frame boundaries of all 11 original sheets");

  for (const index of [0, 1, 2, 3]) {
    const card = page.locator('[data-mask-case="' + index + '"]');
    const strip = card.locator("[data-strip]");
    await strip.waitFor();
    await strip.evaluate(async el => {
      const image = new Image();
      image.src = getComputedStyle(el).backgroundImage.slice(5, -2);
      await image.decode();
      const animation = el.getAnimations()[0];
      animation.pause();
      animation.currentTime = 0;
    });
    const first = await strip.evaluate(el => getComputedStyle(el).backgroundPositionX);
    await strip.evaluate(el => {
      const animation = el.getAnimations()[0];
      animation.currentTime = animation.effect.getTiming().duration - 1;
    });
    assert.equal(first, "0%");
    assert(Math.abs(parseFloat(await strip.evaluate(el => getComputedStyle(el).backgroundPositionX)) - 100 * 15 / 21) < 0.001);
    await strip.evaluate(el => {
      const animation = el.getAnimations()[0];
      animation.currentTime = animation.effect.getTiming().duration + 1;
    });
    assert.equal(await strip.evaluate(el => getComputedStyle(el).backgroundPositionX), first);
    const mask = card.locator(".frFoilMask");
    await mask.evaluate(el => { el.style.display = "none"; });
    const without = (await card.screenshot()).toString("base64");
    await mask.evaluate(el => { el.style.display = ""; });
    let differencesInside = 0;
    for (const time of [0, 420, 1332]) {
      await strip.evaluate((el, t) => { el.getAnimations()[0].currentTime = t; }, time);
      const withFoil = (await card.screenshot()).toString("base64");
      const [inside, outside] = await page.evaluate(async ({ without, withFoil, index }) => {
        async function rgba(src, target, artwork = false) {
          const image = new Image();
          image.src = src;
          await image.decode();
          const canvas = new OffscreenCanvas(target?.width || image.width, target?.height || image.height);
          const ctx = canvas.getContext("2d");
          ctx.imageSmoothingEnabled = false;
          if (artwork) {
            const scale = index === 3 ? Math.max(canvas.width / image.width, canvas.height / image.height)
              : Math.min(canvas.width / image.width, canvas.height / image.height);
            ctx.drawImage(image, (canvas.width - image.width * scale) / 2, (canvas.height - image.height * scale) / 2,
              image.width * scale, image.height * scale);
          } else ctx.drawImage(image, 0, 0);
          return ctx.getImageData(0, 0, canvas.width, canvas.height);
        }
        const original = await rgba("data:image/png;base64," + without);
        const effected = await rgba("data:image/png;base64," + withFoil);
        const source = document.querySelector('[data-mask-case="' + index + '"] img').src;
        const alpha = await rgba(source, original, true);
        let inside = 0;
        let outside = 0;
        for (let i = 0; i < original.data.length; i += 4) {
          if (original.data[i] === effected.data[i] && original.data[i+1] === effected.data[i+1] && original.data[i+2] === effected.data[i+2]) continue;
          if (alpha.data[i + 3] > 0) inside++;
          else outside++;
        }
        return [inside, outside];
      }, { without, withFoil, index });
      assert.equal(outside, 0, "pixels outside alpha for size " + index + " and time " + time);
      differencesInside += inside;
    }
    assert(differencesInside > 0, "the visible effect must actually produce pixels");
  }
  await page.screenshot({ path: resolve(evidence, "foil-contours.png") });
  console.log("PASS Chromium pixel comparison at 58×80, 116×160, 232×320 and crop-to-fit; first, middle and last frames");

  await page.goto(base + "/__foil_fixture?many");
  const foils = page.locator('[data-strip="foil_shimmer.png"]');
  await foils.first().waitFor();
  await page.waitForFunction(() => document.querySelectorAll("[data-strip-away]").length > 70);
  assert.equal(await foils.first().evaluate(el => getComputedStyle(el).animationPlayState), "running");
  assert.equal(await foils.last().evaluate(el => getComputedStyle(el).animationPlayState), "paused");
  await foils.last().evaluate(el => el.parentElement.parentElement.scrollIntoView());
  await page.waitForFunction(() => !Array.from(document.querySelectorAll("[data-strip]")).at(-1)?.hasAttribute("data-strip-away"));
  assert.equal(await foils.last().evaluate(el => getComputedStyle(el).animationPlayState), "running");
  console.log("PASS 120 Foil cards, off-screen pause and resume");

  for (const [group, rarityGroup] of groups.entries()) {
    await page.goto(base + "/__foil_fixture?group=" + (group + 1));
    await page.getByRole("button", { name: /Открыть бустер/ }).press("Enter");
    for (const [index, [rarity]] of rarityGroup.entries()) {
      await page.getByRole("button", { name: "Раскрыть карту " + (index + 1) }).click();
      const stage = page.locator(".hpo-cardRevealScene.phase-reveal");
      const strip = stage.locator('[data-strip="' + rarity + '_reveal.png"]');
      await strip.waitFor();
      assert.equal(await strip.evaluate(el => getComputedStyle(el).animationIterationCount), "infinite");
      const firstVisibleFrame = await strip.evaluate(el => {
        const animation = el.getAnimations()[0];
        const time = animation.currentTime;
        const delay = animation.effect.getTiming().delay;
        animation.currentTime = delay + 1;
        const position = getComputedStyle(el).backgroundPositionX;
        animation.currentTime = time;
        return { delay, position };
      });
      assert.deepEqual(firstVisibleFrame, { delay: 210, position: "0%" });

      const isFoil = rarity === "legendary" || rarity === "forgotten";
      assert.equal(await stage.locator('[data-strip="foil_reveal.png"]').count(), Number(isFoil));
      assert.equal(await stage.locator('.hpo-revealCardFront [data-strip="foil_shimmer.png"]').count(), Number(isFoil));
      assert.equal(await stage.locator('.hpo-revealCardBack [data-strip]').count(), 0);
      const next = stage.locator("button");
      if (isFoil) {
        await stage.locator(".hpo-revealCardFront img").evaluate(img => img.decode());
        const flip = stage.locator(".hpo-revealCardInner");
        await flip.evaluate(el => {
          const a = el.getAnimations()[0];
          a.pause();
          a.currentTime = 105;
        });
        // Pause the card, heading and outer sprite reveal on the same initial timeline.
        await page.evaluate(() => {
          document.querySelectorAll(".hpo-revealStrips,.hpo-rarityTitleBlock,.hpo-revealMeta").forEach(el => {
            const a = el.getAnimations()[0];
            a.pause();
            a.currentTime = 105;
          });
        });
        await page.screenshot({ path: resolve(evidence, rarity + "-flip.png") });
        if (rarity === "legendary") {
          const previousWidth = await flip.evaluate(el => el.offsetWidth);
          await page.setViewportSize({ width: 390, height: 620 });
          await page.waitForFunction(oldWidth => {
            const face = document.querySelector(".hpo-revealCardFront");
            const img = face?.querySelector("img");
            const mask = face?.querySelector(".frFoilMask");
            const inner = face?.parentElement;
            return img && mask && inner?.offsetWidth !== oldWidth &&
              Math.abs(parseFloat(getComputedStyle(img).width) - parseFloat(getComputedStyle(mask).width)) < 0.5;
          }, previousWidth);
          await page.setViewportSize({ width: 1366, height: 768 });
        }

        await page.evaluate(() => {
          document.querySelectorAll(".hpo-revealCardInner,.hpo-revealStrips,.hpo-rarityTitleBlock,.hpo-revealMeta")
            .forEach(el => { el.getAnimations()[0].play(); });
        });
        await page.waitForTimeout(540);
        await page.screenshot({ path: resolve(evidence, rarity + "-foil.png") });
      }
      await next.click();
    }
    await page.locator(".hpo-root.phase-summary").waitFor();
    await page.keyboard.press("Escape");
    await page.locator(".hpo-root").waitFor({ state: "detached" });
    assert.equal(await page.locator("[data-strip]").count(), 0);
  }
  console.log("PASS nine rarity sequences, two simultaneous Foil reveals, resize during a flip, and cleanup");
} finally {
  await browser.close();
}
