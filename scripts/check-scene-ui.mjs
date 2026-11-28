import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
const require = createRequire(process.env.SCENE_RUNNER_DIR ? process.env.SCENE_RUNNER_DIR + "/package.json" : import.meta.url);
const { chromium } = require("playwright");

const base = "http://127.0.0.1:4175";
const evidence = "ui-scene-evidence";
await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ headless: true });
const failures = [];
const ready = async page => {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].filter(img => img.loading !== "lazy")
      .map(img => img.decode().catch(() => undefined)));
  });
};
const shot = async (page, name, fullPage = false) => {
  await ready(page);
  await page.screenshot({path: evidence + "/" + name + ".png", fullPage, animations:"disabled", timeout: 20_000});
};
const go = async (page, path, selector) => {
  await page.evaluate(route => { location.hash = route; }, path);
  await page.locator(selector).first().waitFor({state:"visible"});
};
const transparent = async locator => locator.evaluate(el => {
  const s = getComputedStyle(el);
  return s.backgroundColor === "rgba(0, 0, 0, 0)" && s.backgroundImage === "none";
});
const checkScene = async page => {
  assert(await transparent(page.locator(".coreShell")), "legacy shell background covers shared art");
  assert(await transparent(page.locator(".coreShellContent")), "content background covers shared art");
  assert(await page.locator(".fraktumSceneBackground").isVisible(), "shared backdrop is hidden");
  const img = page.locator(".fraktumSceneBackground .frSceneImage.is-visible");
  assert.equal(await img.count(), 1);
  await img.evaluate(el=>el.decode());
  assert(await img.evaluate(el=>el.naturalWidth>0 && getComputedStyle(el).objectFit==="cover"), "shared image failed to load or fit");
};
const active = page => page.locator(".fraktumSceneBackground").getAttribute("data-active-background");

async function testViewport(width,height) {
  const context = await browser.newContext({viewport:{width,height}, deviceScaleFactor:1,
    hasTouch: width===390, isMobile:width===390, locale:"ru-RU"});
  const errors = [];
  context.on("weberror", event => errors.push(event.error().message));
  await context.route(/^https?:/, route => {
    const url = new URL(route.request().url());
    return url.origin === base || /^(fonts\.googleapis\.com|fonts\.gstatic\.com)$/.test(url.hostname)
      ? route.continue() : route.abort("blockedbyclient");
  });
  await context.addInitScript(() => {
    if (location.origin !== "http://127.0.0.1:4175" || sessionStorage.getItem("scene-qa-seeded")) return;
    const copies = [false,true].map((foil,i) => ({
      baseId:"warlock", instanceId:"WRL-046-00000"+(i+1), obtainedAt:i+1,
      isFoil:foil, edition:foil?"foil_serial":"serial"
    }));
    const deck = [["energy_sword","ENS-031-000001"],["sandstorm","SND-015-000001"],["shadow_sword","SHS-021-000001"],["magician","MAG-026-000001"],["elven_sword","EFS-027-000001"],["hunter","HNT-028-000001"],["spherical_lightning","LBL-035-000001"],["valkyrie","VLK-040-000001"],["thunderer","THD-041-000001"],["thunderbolts","THN-044-000001"],["excalibur","EXC-047-000001"],["fire","FIR-048-000001"],["ice","ICE-049-000001"],["hand_of_god","HOG-034-000001"],["seventy_one","SVN-071-000001"],["time_of_reckoning","TOR-019-000001"],["dragon_eye","DRE-012-000001"],["wood_vines","WLV-013-000001"],["tree_of_life","TOL-018-000001"],["caduceus","CAD-031-000001"]].map(([baseId,instanceId])=>({baseId,instanceId,obtainedAt:1,edition:"serial",isFoil:false}));
    localStorage.setItem("fraktum-game-store", JSON.stringify({version:13,state:{
      coins:1000,premium:1000,ownedCards:[...copies,...deck],deckIds:deck.map(card=>card.instanceId),settings:{sound:false,music:false},
      battlePassXp:0,claimedBattlePassRewards:[],pendingPackPurchases:{}
    }}));
    sessionStorage.setItem("scene-qa-seeded","1");
  });
  const page = await context.newPage();
  const tag = width + "x" + height;
  let section = "initial";
  try {
    await page.goto(base + "/#/inventory");
    await page.locator(".invCardV2[data-card-base-id='warlock'][data-card-foil='false']").waitFor();
    section = "passport";
    for (const foil of [false,true]) {
      const tile = page.locator(".invCardV2[data-card-base-id='warlock'][data-card-foil='"+foil+"']");
      await tile.locator("img").dispatchEvent("contextmenu", {button:2, bubbles:true});
      const dialog=page.locator(".fraktumPassport");
      await dialog.waitFor();
      const stage=dialog.locator(".fraktumPassport__cardStage");
      const front=dialog.locator(".fraktumPassport__face--front");
      const back=dialog.locator(".fraktumPassport__face--back");
      for (const face of [front,back]) {
        assert(await transparent(face),"face has an opaque shell");
        assert(await transparent(face.locator("img")),"image has an opaque shell");
        assert.equal(await face.evaluate(el=>getComputedStyle(el).boxShadow),"none");
        assert.equal(await face.locator("img").evaluate(el=>getComputedStyle(el).objectFit),"contain");
        assert.equal(await face.locator("img").evaluate(el=>getComputedStyle(el).imageRendering),"pixelated");
      }
      assert.equal(await front.locator(".fraktumPassport__foil").count(),foil?1:0);
      if(foil) assert.notEqual(await front.locator(".fraktumPassport__foil").evaluate(el=>getComputedStyle(el).maskImage),"none");
      const box=await stage.boundingBox(), zone=await dialog.locator(".fraktumPassport__cardZone").boundingBox();
      assert(box && zone && box.height > zone.height*.70, "card does not fill the card zone");
      assert(Math.abs(box.width/box.height-29/40)<.03, "card stage aspect ratio changed");
      await page.waitForTimeout(700);
      if (foil) {
        await front.locator(".fraktumPassport__foil").evaluate(el=>{
          for(const animation of el.getAnimations()){animation.pause();animation.currentTime=2250;}
        });
        await ready(page);
        await page.screenshot({path:evidence+"/"+tag+"-passport-foil-front.png",animations:"allow"});
      } else await shot(page,tag+"-passport-standard-front");
      await stage.click();
      await page.waitForTimeout(700);
      assert.match(await dialog.locator(".fraktumPassport__card3d").getAttribute("style"),/rotateY\(180deg\)/);
      if(!foil) await shot(page,tag+"-passport-back");
      const dragBox=await stage.boundingBox();
      await page.mouse.move(dragBox.x+dragBox.width*.5,dragBox.y+dragBox.height*.5);
      await page.mouse.down();
      await page.mouse.move(dragBox.x+dragBox.width*.75,dragBox.y+dragBox.height*.60,{steps:8});
      assert.match(await stage.getAttribute("class"),/is-dragging/);
      assert.doesNotMatch(await dialog.locator(".fraktumPassport__card3d").getAttribute("style"),/rotateX\(0deg\) rotateY\(180deg\)/);
      await page.mouse.up();
      await dialog.getByRole("button",{name:"Закрыть паспорт карты"}).click();
      await dialog.waitFor({state:"detached"});
    }
    section="profile";
    await go(page,"/profile",".frAppearancePanel");
    const panel=page.locator(".frAppearancePanel");
    const avatar=panel.getByRole("button",{name:"Аватар 03",exact:true});
    await avatar.click();
    assert.equal(await avatar.getAttribute("aria-pressed"),"true");
    const avatarPosition=await panel.locator(".frPortraitAvatarArt").getAttribute("style");
    assert.equal(await panel.locator(".frAppearanceGrid").count(),1);
    await panel.getByRole("tab",{name:"РАМКИ"}).click();
    assert.equal(await panel.getByRole("button",{name:"Аватар 03",exact:true}).count(),0);
    const frame=panel.getByRole("button",{name:"Рамка 05",exact:true});
    await frame.click();
    assert.equal(await frame.getAttribute("aria-pressed"),"true");
    assert.equal(await panel.locator(".frPlayerPortrait").getAttribute("data-frame"),"pixel-frame-05");
    assert.equal(await panel.locator(".frPortraitAvatarArt").getAttribute("style"),avatarPosition);
    await panel.scrollIntoViewIfNeeded();
    await shot(page,tag+"-profile-frames",width===390);
    await page.reload();
    await panel.waitFor();
    assert.equal(await avatar.getAttribute("aria-pressed"),"true");
    assert.equal(await panel.locator(".frPlayerPortrait").getAttribute("data-frame"),"pixel-frame-05");
    await shot(page,tag+"-profile-avatars",width===390);
    assert.equal(await page.locator(".frProfileBannerSettings").count(),1);
    const image=await page.evaluate(()=>{const c=document.createElement("canvas");c.width=c.height=64;
      const ctx=c.getContext("2d");ctx.fillStyle="#ce8241";ctx.fillRect(0,0,64,64);return c.toDataURL("image/png");});
    await panel.locator("input[type=file]").setInputFiles({name:"qa-avatar.png",mimeType:"image/png",buffer:Buffer.from(image.split(",")[1],"base64")});
    await panel.locator(".frPlayerPortrait > img").waitFor();
    await page.reload();
    await panel.locator(".frPlayerPortrait > img").waitFor();
    assert.equal(await panel.locator(".frPlayerPortrait").getAttribute("data-frame"),"pixel-frame-05");
    section="shared-background";
    await page.clock.install();
    await page.reload();
    await page.locator(".fraktumSceneBackground").waitFor();
    const start=await active(page);
    await page.clock.fastForward(30_000);
    await go(page,"/shop",".shopRoot");
    assert.equal(await active(page),start,"navigation changed the background");
    assert(await transparent(page.locator(".shopRoot")));
    await checkScene(page);
    await page.clock.fastForward(30_000);
    await page.waitForFunction(previous=>document.querySelector(".fraktumSceneBackground")?.dataset.activeBackground!==previous,start);
    const second=await active(page);
    assert.notEqual(second,start,"route switch reset the timer");
    await page.waitForTimeout(1900);
    await shot(page,tag+"-background-shop");
    await go(page,"/market",".marketRoot");
    assert.equal(await active(page),second);
    assert(await transparent(page.locator(".marketRoot")));
    await checkScene(page);
    await page.clock.fastForward(60_000);
    await page.waitForFunction(previous=>document.querySelector(".fraktumSceneBackground")?.dataset.activeBackground!==previous,second);
    const third=await active(page);
    assert.equal(new Set([start,second,third]).size,3);
    await page.waitForTimeout(1900);
    await shot(page,tag+"-background-market");
    await go(page,"/pass",".fpRoot");
    assert.equal(await page.locator(".fraktumSceneBackground").getAttribute("data-pass"),"true");
    assert.equal(await page.locator(".fraktumSceneBackground").evaluate(el=>getComputedStyle(el).visibility),"hidden");
    assert.equal(await page.locator(".fpBackdrop").count(),1);
    await shot(page,tag+"-pass-own-background",width===390);
    await page.clock.fastForward(60_000);
    await page.waitForFunction(previous=>document.querySelector(".fraktumSceneBackground")?.dataset.activeBackground!==previous,third);
    const fourth=await active(page);
    assert.notEqual(fourth,third,"adjacent cycle repeated the same background");
    for (const [route,selector] of [["/play",".playRoot"],["/inventory",".invRoot"],["/clubs",".frClubsPage"],["/settings",".demo-page"],["/profile",".frProfilePage"]]) {
      await go(page,route,selector);
      assert.equal(await active(page),fourth,route+" restarted the cycle");
      assert(await transparent(page.locator(selector).first()),route+" has a solid scene background");
      await checkScene(page);
    }
    await go(page,"/match/ai",".coreShell--match");
    if (width===390) {
      assert.equal(await page.locator(".coreShellContent--match").evaluate(el=>getComputedStyle(el).visibility),"hidden");
      assert.equal(await active(page),fourth);
      await shot(page,tag+"-match-orientation");
      await page.setViewportSize({width:844,height:390});
    }
    await page.locator(".matchPage").first().waitFor({state:"visible"});
    assert(await transparent(page.locator(".matchPage").first()));
    assert.equal(await active(page),fourth);
    await shot(page,(width===390?"844x390":tag)+"-background-match");
    await go(page,"/match/triad/ai",".triad-page");
    assert(await transparent(page.locator(".triad-page").first()));
    assert.equal(await active(page),fourth);
    await shot(page,(width===390?"844x390":tag)+"-background-triad");
    await go(page,"/",".coreMenuRoot");
    if (width===390) await page.setViewportSize({width,height});
    assert.equal(await active(page),fourth);
    await page.waitForTimeout(1900);
    await checkScene(page);
    await shot(page,tag+"-background-home");
    await go(page,"/shop",".shopRoot");
    const pack=page.locator(".packCard").filter({hasText:"Обычный пак"});
    await pack.getByRole("button",{name:"КУПИТЬ И ОТКРЫТЬ"}).click();
    await page.locator(".hpo-root").waitFor();
    assert(await transparent(page.locator(".hpo-root")));
    assert(await transparent(page.locator(".hpo-background")));
    assert.equal(await page.locator(".coreShell").evaluate(el=>getComputedStyle(el).visibility),"hidden");
    await shot(page,tag+"-background-pack-opening");
    assert.deepEqual(errors,[],"uncaught browser errors");
    console.log("PASS",tag, "passport front/back/drag and foil; profile tabs, upload and persistence; all scene routes and cycle");
  } catch(error) {
    failures.push(tag+" / "+section+": "+String(error.stack??error));
    await page.screenshot({path:evidence+"/"+tag+"-failure.png",fullPage:true}).catch(()=>undefined);
  } finally { await context.close(); }
}
try {
  for (const [width,height] of [[1920,1080],[390,844]]) await testViewport(width,height);
} finally { await browser.close(); }
if (failures.length) {
  console.error(failures.join("\n\n"));
  process.exitCode = 1;
}
