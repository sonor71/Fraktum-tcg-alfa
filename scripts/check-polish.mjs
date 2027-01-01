import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { qaDeck } from "./scene-qa-fixtures.mjs";

const require = createRequire(process.env.SCENE_RUNNER_DIR
  ? resolve(process.env.SCENE_RUNNER_DIR, "package.json") : import.meta.url);
const { chromium, expect } = require("playwright/test");
const base = process.env.VISUAL_QA_URL ?? "http://127.0.0.1:4175";
const before = process.env.POLISH_BEFORE === "1";
const evidence = resolve(process.env.VISUAL_QA_EVIDENCE ?? "ui-scene-evidence/polish");
await mkdir(evidence, { recursive: true });

const browser = await chromium.launch();
const screens = [
  ["", ".coreMenuHeading h1", "home"], ["play", ".playRoot h1", "arena"],
  ["inventory", ".invV2Header h1", "inventory"], ["deck", ".deckBtn", "deck"],
  ["collection", ".page-head h1", "collection"], ["profile", ".frProfileHeading h1", "profile"],
  ["shop", ".packName", "shop"], ["market", ".marketHero h1", "market"],
  ["clubs", ".frClubsHero h1", "clubs"], ["settings", ".page-head h1", "settings"],
  ["pass", ".fpHeader h1", "pass"],
];
const scales = [1, 1.25, 1.5];
let fontChecks = 0;
const capture = (page, name) => page.screenshot({path:resolve(evidence, name + ".png"), animations:"disabled"});

async function ready(page, path, selector) {
  await page.goto(base + "/#/" + path);
  await page.locator(selector).first().waitFor();
  await page.evaluate(() => document.fonts.ready);
}
async function measureFont(page, cdp, selector) {
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", {nodeId: root.nodeId, selector});
  const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", {nodeId});
  assert(fonts.some(f => f.isCustomFont && f.familyName.includes("Press Start 2P")), JSON.stringify({selector,fonts}));
  assert.equal(await page.locator(selector).first().evaluate(el => getComputedStyle(el).fontSynthesis), "none");
  fontChecks++;
}
async function checkRail(page, reached, tag) {
  const rail = page.locator(".fpTrackImage");
  await page.locator(".fpTrackScroll").scrollIntoViewIfNeeded();
  assert.equal(await rail.locator(".fpTrackBranch").count(), reached);
  assert.equal(await page.locator(".fpNotch").count(), 0);
  const clip = await page.locator(".fpTrackScroll").boundingBox();
  const geometry = await rail.evaluate(node => {
    const origin = node.getBoundingClientRect();
    const groove = node.querySelector(".fpTrackFill").getBoundingClientRect();
    const branches = [...node.querySelectorAll(".fpTrackBranch")].map(el => el.getBoundingClientRect().toJSON());
    return { top: origin.top, groove: groove.toJSON(), branches };
  });
  const image = await page.screenshot({clip:{x: Math.ceil(clip.x), y:Math.floor(geometry.top),
    width: Math.floor(clip.width)-2, height: 88}, scale:"css"});
  const result = await page.evaluate(async ({png, left, top, groove, branches}) => {
    const bitmap = await createImageBitmap(await fetch("data:image/png;base64," + png).then(r => r.blob()));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d");
    context.drawImage(bitmap, 0, 0);
    const pixels = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
    const green = (x,y) => {
      const i = (y * bitmap.width + x) * 4;
      return pixels[i+1] > pixels[i]*1.35 && pixels[i+1] > pixels[i+2]*1.35 && pixels[i+1] > 28;
    };
    let checked = 0, holes = 0;
    for (const rect of [groove,...branches]) {
      for (let x = Math.max(0,Math.ceil(rect.left-left)+1); x < Math.min(bitmap.width,Math.floor(rect.right-left)-1); x++) {
        for (let y = Math.ceil(rect.top-top)+1; y < Math.floor(rect.bottom-top)-1; y++) {
          checked++;
          if (!green(x,y)) holes++;
        }
      }
    }
    return { checked, holes };
  }, {png:image.toString("base64"), left:Math.ceil(clip.x), top:Math.floor(geometry.top),
    groove:geometry.groove, branches:geometry.branches});
  assert(result.checked > 500 && result.holes === 0, `rail ${tag} ${JSON.stringify(result)}`);
  await page.screenshot({path:resolve(evidence, tag + "-rail.png"), clip:{
    x:Math.ceil(clip.x),y:Math.floor(geometry.top),width:Math.floor(clip.width)-2,height:88},scale:"css"});
}
try {
  for (const scale of scales) {
    const width = Math.floor(1920 / scale), height = Math.floor(1080 / scale);
    const context = await browser.newContext({viewport:{width,height},deviceScaleFactor:scale,reducedMotion:"reduce"});
    await context.route(/^https?:/, route => new URL(route.request().url()).origin === base
      ? route.continue() : route.abort("blockedbyclient"));
    await context.addInitScript(deck => {
      if (localStorage.getItem("fraktum-game-store")) return;
      Math.random = () => .18;
      localStorage.setItem("fraktum-game-store", JSON.stringify({version:13,state:{
        coins:4000, premium:100, xp:25, battlePassXp:175,
        ownedCards:deck.map(card => ({...card, isNew: true})), deckIds:deck.map(card => card.instanceId),
        settings:{sound:false,music:false,reducedMotion:true},
      }}));
    },qaDeck);
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    for (const [path, selector, name] of screens) {
      await ready(page,path,selector);
      if (!before) await measureFont(page,cdp,selector);
      await capture(page,`${scale}-${name}`);
    }
    const railScreenshot=(name)=>page.locator(".fpTrackScroll").screenshot({path:resolve(evidence,`${scale}-${name}.png`)});
    if (before) await railScreenshot("rail");
    else {
      await checkRail(page, 2, `${scale}-center`);
      await page.getByRole("button",{name:"Следующие уровни"}).click();
      assert(await page.locator(".fpTrackScroll").evaluate(el=>el.scrollLeft>0));
      for (const [xp,reached] of [[0,1],[450,5],[2900,30]]) {
        await page.evaluate(xp => {
          const key="fraktum-game-store";
          const snapshot=JSON.parse(localStorage.getItem(key));
          snapshot.state.battlePassXp=xp;
          localStorage.setItem(key,JSON.stringify(snapshot));
        },xp);
        await page.reload();
        await page.locator(".fpTrackImage").waitFor();
        if (reached === 30) await page.locator(".fpTrackScroll").evaluate(el=>{el.scrollLeft=el.scrollWidth});
        await checkRail(page,reached,`${scale}-level-${reached}`);
      }
    }
    await ready(page,"inventory",".invV2Header");
    await page.getByRole("textbox",{name:"ПОИСК"}).fill("Energy Sword");
    assert(await page.locator(".invCardV2").count() > 0);
    if (!before) {
      const tile = page.locator(".invCardV2").first();
      const art = () => tile.evaluate(el=>getComputedStyle(el).borderImageSource);
      assert.match(await art(), /panel2\.png/);
      await tile.hover();
      assert.match(await art(), /panel2\.png/);
      assert.equal(await page.locator(".invSearch").evaluate(el=>getComputedStyle(el).borderImageSource),"none");
    }
    await page.getByRole("button",{name:"КРАФТ",exact:true}).click();
    await page.locator(".invCraftRowV2").first().waitFor();
    await capture(page,`${scale}-craft`);
    await page.getByRole("button",{name:"ОБЩИЙ ИНВЕНТАРЬ"}).click();
    await page.locator(".frItemsPage").waitFor();
    await capture(page,`${scale}-items`);
    await ready(page,"profile",".frProfileHero");
    if (!before) {
      assert.equal(await page.getByRole("combobox",{name:"ЗВАНИЕ ИГРОКА"}).count(),0);
      assert.equal(await page.getByRole("region",{name:"Фон профиля"}).count(),0);
      const lockedAvatar = page.getByRole("button",{name:"Аватар 03",exact:true});
      await expect(lockedAvatar).toHaveAttribute("aria-pressed","false");
      await expect(lockedAvatar.locator("..")).toHaveAttribute("data-locked","true");
      await expect(lockedAvatar.locator("..").getByRole("button",{name:"ЭКИПИРОВАТЬ"})).toHaveCount(0);
      await lockedAvatar.click();
      const cosmeticPreview = page.getByRole("dialog",{name:"Аватар 03"});
      await expect(cosmeticPreview).toBeVisible();
      await cosmeticPreview.getByRole("button",{name:"ЗАКРЫТЬ"}).click();
      await expect(page.locator(".frProfileHero .frPlayerPortrait")).toHaveAttribute("data-avatar","launcher-avatar");
      await ready(page,"",".frMenuIdentity");
      await expect(page.getByRole("region",{name:"Общий чат"})).toContainText("Fraktum Launcher");
    }
    await ready(page,"match/ai",".matchArenaShell");
    await page.locator(".matchPresentationOverlay").waitFor({state:"hidden"});
    if (!before) {
      const status = await page.locator(".matchStatusColumn").boundingBox();
      const actions = await page.locator(".matchControlActions").boundingBox();
      const intersection = status.x < actions.x + actions.width - 1 && actions.x < status.x + status.width - 1 &&
        status.y < actions.y + actions.height - 1 && actions.y < status.y + status.height - 1;
      assert(!intersection,"the information and the actions overlap");
      assert.equal(await page.locator(".matchEnemyZone .pixelExperienceBar[aria-valuenow]").count(),0);
    }
    await capture(page,`${scale}-duel`);
    if (!before && scale === 1) {
      // The existing tutorial uses a fixed first roll. Exercise the normal
      // action button after dismissing its overlay to avoid random branches.
      await ready(page,"play",".playRoot");
      await ready(page,"match/ai?tutorial=1",".tutorialTooltip");
      await page.getByRole("button",{name:"Выйти",exact:true}).click();
      const field = page.locator(".matchArenaShell");
      const dice = page.getByRole("button",{name:"Roll D20"});
      await dice.click();
      await expect(dice).not.toHaveAttribute("data-result", "none");
      const endTurn=page.getByRole("button",{name:"End Turn"});
      await expect(endTurn).toBeEnabled({timeout:15000});
      await capture(page,"1-duel-after-d20");
      await endTurn.click();
      await expect(field).not.toHaveAttribute("data-active-player","player");
      await page.getByRole("button",{name:"Concede"}).click();
      await expect(field).not.toHaveAttribute("data-winner","none");
      await capture(page,"1-duel-finish");
    }
    await ready(page,"match/triad/ai",".triad-arena");
    if (!before) assert.equal(await page.locator(".triadWillStatus [aria-valuenow]").count(),1);
    await capture(page,`${scale}-triad`);
    await context.close();
    console.log("Polish checks passed", { scale, width, height, before });
  }
} finally { await browser.close(); }
console.log("Directly inspected pixel font nodes:", fontChecks);
