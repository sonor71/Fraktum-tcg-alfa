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

async function checkSummaryContour(showcase) {
  const img = showcase.locator(".hpo-cardFaceArtwork");
  const mask = showcase.locator(".frFoilMask");
  const strip = mask.locator(".frPixelStrip");
  await img.evaluate(el => el.decode());
  await showcase.evaluate(el => { el.style.background = "#000"; });
  await showcase.locator(".hpo-revealStrips").evaluate(el => { el.style.visibility = "hidden"; });
  await mask.evaluate(el => { el.style.display = "none"; });
  const clean = (await showcase.screenshot()).toString("base64");
  // Render the actual image's alpha in white over black as an independent reference.
  await img.evaluate(el => { el.style.filter = "brightness(0) invert(1)"; });
  const contour = (await showcase.screenshot()).toString("base64");
  await img.evaluate(el => { el.style.filter = ""; });
  await mask.evaluate(el => { el.style.removeProperty("display"); });
  for (const time of [0, 420, 1332]) {
    await strip.evaluate((el, frame) => {
      const animation = el.getAnimations()[0];
      animation.pause();
      animation.currentTime = frame;
    }, time);
    const effect = (await showcase.screenshot()).toString("base64");
    const counts = await showcase.page().evaluate(async ([clean, contour, effect]) => {
      async function rgba(source) {
        const image = new Image();
        image.src = "data:image/png;base64," + source;
        await image.decode();
        const canvas = new OffscreenCanvas(image.width, image.height);
        const context = canvas.getContext("2d");
        context.drawImage(image, 0, 0);
        return context.getImageData(0, 0, image.width, image.height).data;
      }
      const [before, alpha, after] = await Promise.all([clean, contour, effect].map(rgba));
      let inside = 0;
      let outside = 0;
      for (let i = 0; i < before.length; i += 4) {
        if (before[i] === after[i] && before[i + 1] === after[i + 1] && before[i + 2] === after[i + 2]) continue;
        if (alpha[i] > 0) inside++;
        else outside++;
      }
      return { inside, outside };
    }, [clean, contour, effect]);
    assert.equal(counts.outside, 0, "Foil escaped the actual reward artwork at " + time + "ms");
    assert(counts.inside > 0, "summary Foil must have visible pixels at " + time + "ms");
  }
}

const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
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
  const foilFrameMargins = await page.evaluate(async () => {
    const image = new Image();
    image.src = "/ui/fraktum/vfx/pack-opening/foil_reveal.png";
    await image.decode();
    const context = new OffscreenCanvas(image.width, image.height).getContext("2d");
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, image.width, image.height).data;
    const frame = image.height;
    let margin = frame;
    for (let y = 0; y < frame; y++) {
      for (let x = 0; x < image.width; x++) {
        if (pixels[(y * image.width + x) * 4 + 3] > 0) {
          const column = x % frame;
          margin = Math.min(margin, column, y, frame - 1 - column, frame - 1 - y);
        }
      }
    }
    return margin;
  });
  assert.equal(foilFrameMargins, 9);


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
      assert(await page.locator(".hpo-cardTray .frFoilMask").evaluateAll(elements =>
        elements.every(element => getComputedStyle(element).visibility === "hidden")),
      "Foil in the hidden rack must not shine through the reveal UI");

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
        if (rarity === "legendary") {
          await page.setViewportSize({ width: 1280, height: 720 });
          const sceneGeometry = await stage.evaluate(el => {
            const fx = el.querySelector(".hpo-revealFoilStrip").getBoundingClientRect();
            const art = el.querySelector(".hpo-revealCardFrame").getBoundingClientRect();
            const meta = el.querySelector(".hpo-revealMeta").getBoundingClientRect();
            return Math.abs(fx.width - fx.height) < 1 &&
              Math.abs(fx.x + fx.width / 2 - art.x - art.width / 2) < 1 &&
              fx.bottom <= meta.top && fx.height > art.height;
          });
          assert(sceneGeometry, "active Foil Reveal must retain its bounds after resizing");
          await page.setViewportSize({ width: 1366, height: 768 });
        }
        await page.screenshot({ path: resolve(evidence, rarity + "-foil.png") });
      }
      await next.click();
    }
    if (group === 1) {
      await page.getByRole("button", { name: "Раскрыть карту 5" }).click();
      await page.locator(".hpo-cardRevealScene.rarity-archaic .hpo-legacyReveal").waitFor();
      await page.locator(".hpo-cardRevealScene.phase-reveal button").click();
    }
    await page.locator(".hpo-root.phase-summary").waitFor();
    await page.keyboard.press("Escape");
    await page.locator(".hpo-root").waitFor({ state: "detached" });
    assert.equal(await page.locator("[data-strip]").count(), 0);
  }
  console.log("PASS nine rarity sequences, two simultaneous Foil reveals, resize during a flip, and cleanup");
  for (const [mode, width, height] of [
    ["common", 1280, 720], ["legendary", 1366, 768], ["mixed", 1920, 1080],
    ["foil", 2560, 1440], ["foil", 3840, 2160], ["foil", 390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto(base + "/__foil_fixture?summary=" + mode);
    const tiles = page.locator(".hpo-summaryCard");
    await tiles.last().waitFor();
    assert.equal(await tiles.count(), 5);
    assert.equal(await tiles.locator(".hpo-revealRarityStrip").count(), 5);
    const foilCount = mode === "foil" ? 5 : mode === "mixed" ? 2 : 0;
    assert.equal(await tiles.locator(".hpo-revealFoilStrip").count(), foilCount);
    assert.equal(await tiles.locator(".frFoilMask .frPixelStrip").count(), foilCount);
    await tiles.evaluateAll(async elements => {
      await document.fonts.ready;
      await Promise.all(elements.map(tile => tile.getAnimations().find(a => a.animationName === "hpoSummaryCardIn")?.finished));
    });
    const violations = await tiles.evaluateAll(elements => elements.flatMap((tile, index) => {
      const area = tile.querySelector(".hpo-summaryShowcase").getBoundingClientRect();
      const art = tile.querySelector(".hpo-summaryCardArt").getBoundingClientRect();
      const meta = tile.querySelector(".hpo-summaryCardMeta").getBoundingClientRect();
      const errors = [];
      if (Math.abs(area.x + area.width / 2 - art.x - art.width / 2) > 1 ||
          Math.abs(area.y + area.height / 2 - art.y - art.height / 2) > 1) errors.push(index + ": off-center");
      for (const strip of tile.querySelectorAll(".hpo-revealStrips > .frPixelStrip")) {
        const fx = strip.getBoundingClientRect();
        if (Math.abs(fx.width - fx.height) > 1 || fx.width <= art.height) errors.push(index + ": distorted or too small");
        if (fx.left < area.left - 1 || fx.right > area.right + 1 || fx.bottom > meta.top + 1)
          errors.push(index + ": overflow into adjacent content");
        if (getComputedStyle(strip).animationIterationCount !== "infinite") errors.push(index + ": not looping");
      }
      return errors;
    }));
    assert.deepEqual(violations, [], mode + " " + width + "x" + height);
    if (width > 540) {
      await page.waitForFunction(() => Array.from(document.querySelectorAll(".hpo-summaryCard [data-strip]"))
        .every(strip => getComputedStyle(strip).animationPlayState === "running"));
    }
    if (width === 1920 || width === 2560 || width === 390) {
      await page.screenshot({path: resolve(evidence, "summary-" + mode + "-" + width + ".png")});
    }
    if (mode === "foil" && (width === 2560 || width === 390)) {
      await checkSummaryContour(tiles.first().locator(".hpo-summaryShowcase"));
      if (width === 2560) {
        const original = await tiles.first().locator(".hpo-summaryShowcase").boundingBox();
        await page.setViewportSize({ width: 1366, height: 768 });
        const resized = await tiles.first().locator(".hpo-summaryShowcase").boundingBox();
        assert(resized.width < original.width && Math.abs(resized.width - resized.height) < 1);
        assert.equal(await tiles.locator(".hpo-revealFoilStrip").count(), 5);
      }

    }
    const back = page.getByRole("button", { name: "ИНВЕНТАРЬ", exact: true });
    await back.click();
    assert.equal(await page.locator(".hpo-root [data-strip]").count(), 0);
    console.log("PASS summary", mode, width + "x" + height);
  }

  assert.deepEqual(errors, [], "browser errors");
} finally {
  await browser.close();
}
