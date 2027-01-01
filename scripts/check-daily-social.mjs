import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { qaDeck } from "./scene-qa-fixtures.mjs";

const require = createRequire(process.env.SCENE_RUNNER_DIR ? process.env.SCENE_RUNNER_DIR + "/package.json" : import.meta.url);
const { chromium, expect } = require("playwright/test");
const base = process.env.VISUAL_QA_URL ?? "http://127.0.0.1:4175";
const remote = "https://16c0d51e8c6d8e76fa515c676ad928de.supa.tatnet.cloud";
const evidence = process.env.VISUAL_QA_EVIDENCE ?? "ui-scene-evidence/daily-social";
const me = "11111111-1111-4111-8111-111111111111";
const partner = "22222222-2222-4222-8222-222222222222";
const third = "33333333-3333-4333-8333-333333333333";
const requestId = "44444444-4444-4444-8444-444444444444";
const avatarUrl = remote + "/storage/v1/object/public/avatars/example.png";
const faces = [
  {id:me,nickname:"Северный Лис",rank_id:"owner",avatar_url:avatarUrl,avatar_id:null,frame_id:"pixel-frame-02",back_id:"crimson-dragon"},
  {id:partner,nickname:"Маяк",rank_id:"pro",avatar_url:null,avatar_id:"pixel-avatar-01",frame_id:"pixel-frame-03",back_id:"black-sun"},
  {id:third,nickname:"Искра",rank_id:"player",avatar_url:null,avatar_id:"pixel-avatar-02",frame_id:null,back_id:null},
];
const catalog = [
  ["black-sun","back",10000,"Чёрное солнце"],["crimson-dragon","back",10000,"Багровый дракон"],
  ["pixel-avatar-01","avatar",5000,"Аватар 01"],["pixel-avatar-02","avatar",5000,"Аватар 02"],
  ["pixel-frame-02","frame",5000,"Рамка 02"],["pixel-frame-03","frame",5000,"Рамка 03"],
  ["launcher-avatar","avatar",0,"Аватар лаунчера"],["default-back","back",0,"Стандартная рубашка"],
  ["pixel-frame-01","frame",0,"Рамка 01"],["energy-core","back",10000,"Энергетическое ядро"],
].map(([id,kind,price_kop,label]) => ({id,kind,price_kop,label}));
const stats = [{player:partner,wins:4,losses:1,games:5,place:1},{player:me,wins:2,losses:1,games:3,place:2},{player:third,wins:0,losses:0,games:0,place:3}];
const actions = [];
let relation = "friend";
let changedDay = false;
let testBoundary = false;
let shopReads = 0;
let published = false;
let offline = false;
let tester = false;
let blocked = true;
let purchases = 0;
let selected = [];
const owned = ["crimson-dragon","pixel-avatar-01","pixel-frame-02"];
const serverCards = qaDeck.map((card,n)=>({id:"00000000-0000-4000-8000-"+String(n).padStart(12,"0"),base_id:card.baseId,foil:n===0,serial:"QA-"+n}));
const errors = [];
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
const viewport = {width:1920,height:1080};
await mkdir(evidence,{recursive:true});
try {
  const page = await browser.newPage({ viewport, reducedMotion:"reduce" });
  page.setDefaultTimeout(10_000);
  page.on("pageerror", error => errors.push(error.message));
  page.on("response", response => {
    if (response.url().startsWith(base) && response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
  });
  await page.addInitScript(({ me, remote, deck }) => {
    window.fraktumGameAuth = { protocol:1, getConnection:async () => ({
      userId:me, accessToken:"qa.test.session", expiresAt:Math.floor(Date.now()/1000)+3600, url:remote, publishableKey:"sb_publishable_qa",
    }) };
    if (!localStorage.getItem("fraktum-game-store")) localStorage.setItem("fraktum-game-store", JSON.stringify({
      version:13,state:{ownedCards:deck,deckIds:deck.map(card=>card.instanceId),settings:{sound:false,music:false}},
    }));
  },{me,remote,deck:qaDeck});
  await page.route(/^https?:/, async route => {
    const url = new URL(route.request().url());
    if (url.origin === base) return route.continue();
    if (url.origin !== remote) return route.abort();
    const name = url.pathname.split("/").at(-1);
    const ownFace = faces[0];
    const json = data => route.fulfill({ json:data });
    if (name === "example.png") return route.fulfill({path:"public/ui/fraktum/menu/news/info2.png",contentType:"image/png"});
    if (name === "profiles") return json([{id:me,display_name:ownFace.nickname,avatar_url:avatarUrl}]);
    if (name === "fraktum_home_current") {
      const legacy = {x:-3000,y:-3000,width:400,height:250,layer:0,opacity:100,rotation:45};
      return json({version:1,layout:{schema:1,desktop:{news:legacy,pass:legacy,"ui-news-v2":legacy,"ui-social-ranking":legacy},compact:{news:legacy,pass:legacy,"ui-social-friends":legacy}}});
    }
    if (name === "fraktum_profile_cosmetics") return json([{user_id:me,frame_id:ownFace.frame_id,rank_id:ownFace.rank_id}]);
    if (name === "fraktum_profile_frames") return json(owned.filter(id=>id.startsWith("pixel-frame")).map(frame_id=>({frame_id})));
    if (name === "fraktum_equip_profile_frame") {
      const {requested_frame} = route.request().postDataJSON();
      assert(owned.includes(requested_frame) || requested_frame==="pixel-frame-01");
      ownFace.frame_id = requested_frame;
      return json(requested_frame);
    }
    if (name === "fraktum_test_buy_cosmetic") {
      const arg = route.request().postDataJSON();
      assert.deepEqual(Object.keys(arg),["p_item_id"]);
      purchases++;
      if (blocked) return route.fulfill({status:403,json:{code:"42501",message:"TEST_PURCHASE_DISABLED"}});
      const item = catalog.find(row=>row.id === arg.p_item_id);
      assert(!owned.includes(item.id));
      owned.push(item.id);
      return json({...item,user_id:me,granted:true});
    }
    if (name === "fraktum_daily_shop") {
      shopReads++;
      if (offline) return route.fulfill({status:503,json:{code:"PGRST002",message:"QA outage"}});
      const end = Date.parse(changedDay ? "2027-01-04T21:00:00Z" : "2027-01-03T21:00:00Z");
      const timeLeft = testBoundary && !changedDay ? 1000 : 3_620_000;
      const offers = changedDay ? [catalog[1],catalog[9],...catalog.slice(2,6)] : catalog.slice(0,6);
      return json({server_now:new Date(end-timeLeft).toISOString(),ends_at:new Date(end).toISOString(),offers,catalog});
    }
    if (name === "fraktum_lobby_history") return json([
      {id:"1",sender:partner,nickname:"Маяк",rank_id:"pro",avatar_url:null,recipient:null,kind:"message",body:"Всем привет [emote:0]"},
      {id:"2",sender:third,nickname:"Искра",rank_id:"player",avatar_url:null,recipient:null,kind:"message",body:"Кто сыграет дуэль?"},
    ]);
    if (name === "fraktum_social") {
      const arg = route.request().postDataJSON();
      assert.equal(arg.p_expected_user,me);
      const action = arg.p_action;
      actions.push(action);
      if (action === "cosmetics") return json({owned,test_buy:tester,frame_id:ownFace.frame_id,avatar_id:ownFace.avatar_id,back_id:ownFace.back_id,bio:""});
      if (action === "deck_choices") return json({available:true,cards:serverCards,selected,valid:selected.length===20});
      if (action === "save_deck") {
        assert.deepEqual(arg.p_ids, arg.p_ids.length ? serverCards.map(card=>card.id) : []);
        selected = arg.p_ids;
        return json({valid:selected.length>0,score:null});
      }
      if (action === "faces") return json(faces.filter(face=>arg.p_ids.includes(face.id)));
      if (action === "friends" && offline) return route.fulfill({status:401,json:{code:"PGRST301"}});
      if (action === "friends") return json(relation ? [{...faces[1],relation,presence:"online",request_id:requestId}] : []);
      if (action === "leaderboard") return json(arg.p_text === "power" ? {status:published ? "ready" : "awaiting_formula",
        total:stats.length,me:{...stats[1],score:0,valid_deck:false},rows:stats.map((item,index)=>({...faces[index],...item,
          valid_deck:index===0,score:index===0 ? (published ? 5.6789 : null) : 0}))} : {
        status:"ready",total:stats.length,me:stats[1],rows:stats.map(item=>({...faces.find(face=>face.id===item.player),...item})),
      });
      if (action === "player") return json({...faces.find(face=>face.id===arg.p_target),bio:"Коллекционер и участник дуэлей.",
        stats:stats.find(item=>item.player===arg.p_target),showcase:[{base_id:"ray_of_creation",serial:"RAY-QA-000001",foil:true}]});
      if (action === "search") return json(faces.filter(face=>face.nickname.toLowerCase().includes(arg.p_text.toLowerCase())&&face.id!==me));
      if (action === "remove" || action === "cancel" || action === "reject") relation = null;
      if (action === "request") relation = "outgoing";
      if (action === "accept") relation = "friend";
      if (action === "equip") {
        assert(["default-back","crimson-dragon","pixel-avatar-01","pixel-avatar-02","black-sun","launcher-avatar"].includes(arg.p_text));
        if (arg.p_text.startsWith("pixel-avatar") || arg.p_text==="launcher-avatar") ownFace.avatar_id=arg.p_text==="launcher-avatar" ? null : arg.p_text;
        else ownFace.back_id=arg.p_text === "default-back" ? null : arg.p_text;
        return json(arg.p_text);
      }
      return json(true);
    }
    if (name==="friends") return json(relation==="friend" ? [{friend_id:partner}] : []);
    return json(name.endsWith("_can_edit") ? false : name.endsWith("_current") ? null : []);
  });
  await page.goto(base);
  const title = page.locator(".frMenuIdentity");
  await expect(title.getByText("Северный Лис")).toBeVisible();
  const assets = await page.evaluate(async () => Promise.all([
    "Black Sun","Crimson Dragon","Curse of the Abyss","Energy Core","Eternal Frost",
    "Fracture of Creation","Heart of the Volcano","Pharaohs Seal","Royal Relic","Tree of Eternity","return skin",
  ].map(async name => {
    const img = new Image();
    img.src = "/cards/backs/" + encodeURIComponent("card-back " + name + ".png");
    await img.decode();
    return [img.naturalWidth,img.naturalHeight];
  })));
  assert.deepEqual(assets,Array.from({length:11},()=>[256,256]));
  const ranking = page.getByRole("region",{name:"Рейтинг игроков"});
  const friends = page.getByRole("region",{name:"Друзья",exact:true});
  await expect(ranking.getByRole("link",{name:/Маяк/})).toBeVisible();
  await expect(friends.getByTitle("В сети")).toBeVisible();
  const viewports = [[1920,1080],[2560,1440],[3840,2160],[1366,768],[1280,720],[390,844]];
  for (const [width,height] of viewports) {
    await page.setViewportSize({width,height});
    await expect.poll(() => page.evaluate(() => {
      const box = document.querySelector(".coreMenuNewsSlide img").getBoundingClientRect();
      return Math.abs(box.width / box.height - 16/9);
    })).toBeLessThan(0.01);
    const geometry = await page.evaluate(() => {
      const box = selector => document.querySelector(selector).getBoundingClientRect();
      const [chat,pass,news,rank,friends] = [".serverLobby",".coreMenuPassPreview",".coreMenuNews",
        "[data-home-id=ui-social-ranking]","[data-home-id=ui-social-friends]"].map(box);
      const gap = pass.left - chat.right;
      return [chat.top-pass.top, chat.bottom-pass.bottom, news.top-rank.top,news.top-friends.top,
        news.bottom-rank.bottom,news.bottom-friends.bottom,chat.left-news.left,pass.right-friends.right,
        rank.left-news.right-gap,friends.left-rank.right-gap,news.top-chat.bottom-gap];
    });
    if (width>=1280) assert(geometry.every(n=>Math.abs(n)<1), "Panel alignment at "+width+": "+geometry);
    const overflow = await page.evaluate(()=>[...document.querySelectorAll(".coreMenuAction")].filter(el=>el.scrollHeight>el.clientHeight+1 || el.scrollWidth>el.clientWidth+1).map(el=>[el.innerText,el.clientWidth,el.clientHeight,el.scrollWidth,el.scrollHeight]));
    if (width>=1280) assert.deepEqual(overflow,[], "navigation overflow at "+width);
    await page.screenshot({path:evidence+"/menu-"+width+".png",fullPage:true});
    const panels = [".coreMenuPanel",".coreMenuLobbyRow",".coreMenuNews",".dailySocialPanel"];
    const bounds = await page.locator(panels.join(",")).evaluateAll(nodes=>nodes.map(node=>{
      const {x,y,width,height}=node.getBoundingClientRect();return {x,y,width,height};
    }));
    for (const [i,a] of bounds.entries()) {
      assert(a.x >= -1 && a.x+a.width <= width+1,`Menu panel ${i} must fit ${width}×${height}`);
      for (const b of bounds.slice(i+1)) {
        const overlapX=Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x);
        const overlapY=Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y);
        assert(overlapX<=1||overlapY<=1,`Menu panels overlap at ${width}×${height}`);
      }
    }
    assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1),`horizontal overflow at ${width}`);
  }
  await page.screenshot({path:evidence+"/menu-mobile.png",fullPage:true});
  await page.setViewportSize(viewport);
  for (const slide of [2,3,1]) {
    await page.getByRole("button",{name:"Новость "+slide,exact:true}).click();
    const img = page.getByRole("img",{name:"Новость FRAKTUM TCG "+slide});
    await expect.poll(()=>img.evaluate(el=>[el.naturalWidth,el.naturalHeight])).toEqual([256,144]);
  }
  await page.screenshot({path:evidence+"/menu.png",fullPage:true});
  await friends.getByRole("link",{name:/Маяк/}).click({button:"right"});
  await expect(page.getByRole("heading",{name:"Маяк"})).toBeVisible();
  await page.getByRole("button",{name:/НАЗАД/}).click();
  await expect(title.getByText("Северный Лис")).toBeVisible();

  await ranking.getByRole("button",{name:"РЕДКОСТЬ КОЛОДЫ"}).click();
  await expect(ranking.getByText("Коэффициенты редкости ожидают утверждения.")).toBeVisible();
  await expect(ranking.getByRole("link",{name:/Искра/})).toBeVisible();
  await ranking.getByRole("link",{name:"ВЕСЬ РЕЙТИНГ"}).click();
  published = true;
  await page.getByRole("button",{name:"РЕДКОСТЬ КОЛОДЫ"}).click();
  await expect(page.getByText("5,68",{exact:true})).toBeVisible();
  await page.getByRole("link",{name:/Искра/}).click({button:"right"});
  await expect(page.getByText("0%",{exact:true})).toBeVisible();
  await expect(page.getByText(/Редкость колоды: 0/)).toBeVisible();
  await page.getByRole("button",{name:/НАЗАД/}).click();
  await expect(page.getByText("Ваше место: 2 · победы: 2")).toBeVisible();
  await expect(page.getByRole("button",{name:"ДАЛЬШЕ"})).toBeDisabled();
  await page.getByRole("link",{name:/Маяк/}).click({button:"right"});
  await expect(page).toHaveURL(new RegExp("/player/"+partner+"$"));
  await expect(page.getByRole("heading",{name:"Маяк"})).toBeVisible();
  await expect(page.getByRole("img",{name:"Активная рубашка игрока"})).toHaveAttribute("src",/Black%20Sun/);
  await expect(page.locator(".dailyPublicShowcase [data-strip='foil_shimmer.png']")).toBeVisible();
  await page.locator(".dailyPublicCard").click({button:"right"});
  const passport = page.getByRole("dialog",{name:/Паспорт карты/});
  await expect(passport.getByRole("img",{name:"Рубашка карты"})).toHaveAttribute("src",/Black%20Sun/);
  await passport.locator(".fraktumPassport__cardStage").click();
  await expect(passport.locator(".fraktumPassport__card3d")).toHaveAttribute("style",/rotateY\(180deg\)/);
  await passport.getByRole("button",{name:"Закрыть паспорт карты"}).click();
  await page.screenshot({path:evidence+"/public-profile.png",fullPage:true});
  await page.getByRole("button",{name:"УДАЛИТЬ ИЗ ДРУЗЕЙ"}).click();
  await expect(page.getByRole("button",{name:"ПОДТВЕРДИТЬ УДАЛЕНИЕ"})).toBeVisible();
  assert(!actions.includes("remove"));
  await page.getByRole("button",{name:"ПОДТВЕРДИТЬ УДАЛЕНИЕ"}).click();
  await page.getByRole("button",{name:"ДОБАВИТЬ",exact:true}).click();
  await page.getByRole("button",{name:"ОТМЕНИТЬ ЗАЯВКУ"}).click();
  await expect(page.getByRole("button",{name:"ДОБАВИТЬ",exact:true})).toBeVisible();

  await page.goto(base);
  await friends.getByRole("button",{name:"ДОБАВИТЬ ДРУГА"}).click();
  await friends.getByRole("textbox",{name:"Ник игрока"}).fill("Иск");
  await friends.getByRole("button",{name:"НАЙТИ"}).click();
  await expect(friends.getByRole("link",{name:/Искра/})).toBeVisible();
  await page.getByRole("region",{name:"Общий чат"}).getByRole("button",{name:"Маяк",exact:true}).click({button:"right"});
  await expect(page.getByRole("heading",{name:"Маяк"})).toBeVisible();
  relation = "incoming";
  await page.reload();
  await page.getByRole("button",{name:"ОТКЛОНИТЬ"}).click();
  await expect(page.getByRole("button",{name:"ДОБАВИТЬ",exact:true})).toBeVisible();
  relation = "incoming";
  await page.reload();
  await page.getByRole("button",{name:"ПРИНЯТЬ",exact:true}).click();
  await expect(page.getByRole("button",{name:"УДАЛИТЬ ИЗ ДРУЗЕЙ"})).toBeVisible();

  await page.goto(base+"/#/shop?tab=cosmetics");
  const display = page.getByRole("region",{name:"Ежедневная витрина"});
  const items = display.locator(".dailyShopItem");
  await expect(items).toHaveCount(6);
  await expect(display.locator("time")).toHaveText(/^01:00:(1\d|20)$/);
  await expect(items.getByText("100 ₽",{exact:true})).toHaveCount(2);
  await expect(items.getByText("50 ₽",{exact:true})).toHaveCount(4);
  for (const [width,height] of viewports) {
    await page.setViewportSize({width,height});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1),`Shop overflow at ${width}`);
    const tiles = await display.locator(".frPixelAtlasTile").evaluateAll(nodes=>nodes.map(el=>{
      const style = getComputedStyle(el);
      return el.clientWidth>0 && el.clientHeight>0 && style.backgroundImage.includes("portrait-atlas.png");
    }));
    assert.deepEqual(tiles,[true,true,true,true], "visible atlas tiles at "+width);
    await display.screenshot({path:evidence+"/shop-"+width+".png"});
  }
  await page.setViewportSize(viewport);
  await page.screenshot({path:evidence+"/shop.png",fullPage:true});
  const blackSun = items.filter({hasText:"Чёрное солнце"});
  await blackSun.getByRole("button",{name:"ПРЕДПРОСМОТР"}).click();
  const preview = page.getByRole("dialog",{name:"Чёрное солнце"});
  await expect(preview.getByRole("img")).toBeVisible();
  await expect.poll(()=>preview.getByRole("img").evaluate(el=>[el.naturalWidth,el.naturalHeight])).toEqual([256,256]);
  await page.screenshot({path:evidence+"/preview.png",fullPage:true});
  await page.keyboard.press("Escape");
  await expect(preview).toHaveCount(0);
  const buy = blackSun.getByRole("button",{name:"ПОКУПКА НЕДОСТУПНА"});
  await expect(buy).toBeDisabled();
  await expect(page.locator(".shopGrid")).toBeVisible();
  assert(!actions.includes("equip"));
  testBoundary = true;
  await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
  await expect(display.locator("time")).toHaveText("00:00:01");
  const oldReads = shopReads;
  changedDay = true;
  await page.evaluate(()=>{ Date.now=()=>Date.parse("2032-01-01"); });
  await expect.poll(()=>shopReads).toBeGreaterThan(oldReads);
  await expect(items.getByText("Энергетическое ядро")).toBeVisible();
  await expect(display.locator("time")).toHaveText(/^01:00:/);

  await page.goto(base+"/#/profile");
  await page.getByRole("tab",{name:"РУБАШКИ КАРТ"}).click();
  const wardrobe = page.locator(".dailyWardrobe");
  await expect(wardrobe.getByRole("button",{name:"Багровый дракон"})).toHaveAttribute("aria-pressed","true");
  await expect(wardrobe.getByRole("button",{name:"Чёрное солнце"})).toHaveAttribute("aria-pressed","false");
  assert.equal(await wardrobe.locator("[data-locked='true']").getByRole("button",{name:"ЭКИПИРОВАТЬ"}).count(),0);
  await page.screenshot({path:evidence+"/wardrobe.png",fullPage:true});
  await wardrobe.locator("div").filter({has:page.getByRole("button",{name:"Стандартная рубашка",exact:true})})
    .getByRole("button",{name:"ЭКИПИРОВАТЬ"}).click();
  await expect(page.getByText("Оформление сохранено.")).toBeVisible();
  await page.reload();
  await page.getByRole("tab",{name:"РУБАШКИ КАРТ"}).click();
  await expect(wardrobe.getByRole("button",{name:"Стандартная рубашка"})).toHaveAttribute("aria-pressed","true");
  assert(actions.includes("equip"));
  tester = true;
  changedDay = false;
  testBoundary = false;
  await page.goto(base+"/#/shop?section=cosmetics");
  await page.reload();
  await expect(items).toHaveCount(6);
  await expect(display.getByRole("button",{name:"КУПИТЬ",exact:true})).toHaveCount(3);
  const openBuy = async name => {
    await items.filter({hasText:name}).getByRole("button",{name:"КУПИТЬ",exact:true}).click();
    const modal = page.getByRole("dialog",{name});
    await expect(modal.getByText(/Реальные деньги не списываются/)).toBeVisible();
    return modal;
  };
  await (await openBuy("Чёрное солнце")).getByRole("button",{name:"ОТМЕНА"}).click();
  assert.equal(purchases,0);
  await (await openBuy("Чёрное солнце")).getByRole("button",{name:"ПОДТВЕРДИТЬ ПОКУПКУ"}).click();
  await expect(display.getByText(/для этого аккаунта отключены/)).toBeVisible();
  assert(!owned.includes("black-sun"));
  blocked = false;
  for (const name of ["Чёрное солнце","Аватар 02","Рамка 03"]) {
    await (await openBuy(name)).getByRole("button",{name:"ПОДТВЕРДИТЬ ПОКУПКУ"}).click();
    await expect(items.filter({hasText:name}).getByRole("link",{name:/ПОЛУЧЕНО/})).toBeVisible();
  }
  assert.equal(purchases,4);
  await display.getByRole("link",{name:"В ИНВЕНТАРЬ"}).click();
  const inventory = page.locator(".dailyInventory");
  const equip = async (category,name) => {
    await inventory.getByRole("tab",{name:category}).click();
    const tile = inventory.locator(".dailyWardrobe > div").filter({has:page.getByRole("button",{name,exact:true})});
    await tile.getByRole("button",{name:"ЭКИПИРОВАТЬ"}).click();
    await expect(tile.getByRole("button",{name,exact:true})).toHaveAttribute("aria-pressed","true");
  };
  await equip("АВАТАРКИ","Аватар 02");
  await equip("РАМКИ","Рамка 03");
  await equip("РУБАШКИ КАРТ","Чёрное солнце");
  await page.screenshot({path:evidence+"/inventory.png",fullPage:true});
  await page.reload();
  await page.goto(base);
  await expect(title.locator("[data-avatar=pixel-avatar-02][data-frame=pixel-frame-03]")).toBeVisible();
  await page.goto(base+"/#/deck");
  await page.getByRole("button",{name:"КОЛОДА ДЛЯ РЕЙТИНГА"}).click();
  const editor = page.getByRole("dialog",{name:"Серверная колода"});
  await expect(editor.getByRole("button",{name:"СОХРАНИТЬ И ВЫБРАТЬ"})).toBeDisabled();
  for (const checkbox of await editor.getByRole("checkbox").all()) await checkbox.check();
  await editor.getByRole("button",{name:"СОХРАНИТЬ И ВЫБРАТЬ"}).click();
  await page.reload();
  await page.getByRole("button",{name:"ИГРАЕТ СЕРВЕРНАЯ КОЛОДА"}).click();
  await expect(editor.locator("input:checked")).toHaveCount(20);
  await editor.getByRole("button",{name:"ВЕРНУТЬ ЛОКАЛЬНУЮ КОЛОДУ"}).click();
  await expect(page.getByRole("button",{name:"КОЛОДА ДЛЯ РЕЙТИНГА"})).toBeVisible();
  console.log("PASS denied, cancelled and confirmed checkout, inventory, equip, reload and server deck selection");
  offline = true;
  await page.goto(base+"/#/shop");
  await expect(display.getByText(/Ошибка сервера TatNet/)).toBeVisible();
  await expect(items).toHaveCount(0);
  offline = false;
  await display.getByRole("button",{name:"ПОВТОРИТЬ"}).click();
  await expect(items).toHaveCount(6);
  offline = true;
  await page.goto(base);
  await expect(friends.getByText(/Проверьте вход/)).toBeVisible();
  offline = false;
  relation = null;
  await friends.getByRole("button",{name:"ПОВТОРИТЬ"}).click();
  await expect(friends.getByText("У вас пока нет друзей.")).toBeVisible();
  console.log("PASS outages, retry and empty friends");
  assert.deepEqual(errors,[]);
  console.log("PASS six menu and shop viewports, original news proportions, profile links, ranking, search and friendship lifecycle");
  console.log("PASS daily prices, in-app preview, disabled checkout, server clock after local clock change, wardrobe and reload");
} finally {
  await browser.close();
}
