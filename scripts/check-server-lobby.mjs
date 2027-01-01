import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { qaDeck } from "./scene-qa-fixtures.mjs";
const require = createRequire(process.env.SCENE_RUNNER_DIR ? process.env.SCENE_RUNNER_DIR + "/package.json" : import.meta.url);
const { chromium, expect } = require("playwright/test");
const base = process.env.VISUAL_QA_URL ?? "http://127.0.0.1:4175";
const remote = "https://16c0d51e8c6d8e76fa515c676ad928de.supa.tatnet.cloud";
const me = "11111111-1111-4111-8111-111111111111", other = "22222222-2222-4222-8222-222222222222";
const sent = [];
const ray = { baseId: "ray_of_creation", instanceId: "RAY-001-000001", obtainedAt: 1, edition: "foil_serial", isFoil: true };
const room = { id: "33333333-3333-4333-8333-333333333333", player_a_user_id: me, status: "waiting", invite_code: "QATEST" };
let friends = [];
let incoming = [];
let tradingOnline = false;
let premium = 150;
const tradingCalls = [];
const offeredCard = {id:"own-card",base_id:"energy_sword",title:"Energy Sword",serial:"OWN-001",foil:false};
const wantedCard = {id:"peer-card",base_id:"ray_of_creation",title:"Ray of Creation",serial:"PEER-002",foil:true};
let listings = [{...wantedCard,id:"listing-1",seller:other,nickname:"Соперник",price:100}];
let offers = [];
let messages = [{id:"1",sender:other,nickname:"Соперник",rank_id:"pro",avatar_url:null,recipient:null,kind:"message",body:"Привет [emote:0]"}];
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try {
  const page = await browser.newPage({viewport:{width:1440,height:1000}});
  await page.addInitScript(({ me, remote, deck }) => {
    window.fraktumGameAuth = { protocol: 1, getConnection: async () => ({
      userId:me, accessToken:"qa.test.session", expiresAt:Math.floor(Date.now()/1000)+3600,
      url:remote, publishableKey:"sb_publishable_qa",
    }) };
    const key = "fraktum-game-store";
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ version: 13, state: {
      ownedCards: deck.slice(0, -1), premium: 10000,
      auctionListings: [{ id: "legacy-lot", status: "active", card: deck.at(-1), startingPrice: 100,
        currentBid: 110, bidCount: 1, listedAt: 1, endsAt: 10000 }],
      deckIds: deck.slice(0, 20).map(card => card.instanceId),
      showcaseCardIds: [deck.at(-1).instanceId, deck[0].instanceId], settings: { sound: false, music: false },
    } }));
  }, { me, remote, deck: [...qaDeck, ray] });
  await page.route(/^https?:/, async route => {
    const url = new URL(route.request().url());
    if (url.origin === base) return route.continue();
    if (url.origin !== remote) return route.abort();
    const name = url.pathname.split("/").at(-1);
    const method = route.request().method();
    if (name === "profiles") return route.fulfill({ json:[{ id:me, display_name:"QA" }] });
    if (name === "create_friend_match" || name === "online_match_rooms") return route.fulfill({ json:room });
    if (name === "fraktum_social") {
      const arg = route.request().postDataJSON();
      assert.equal(arg.p_expected_user,me);
      if (arg.p_action === "friends") return route.fulfill({json:friends.map(row=>({id:row.friend_id,relation:"friend",nickname:"Соперник",presence:"online"}))});
      if (arg.p_action === "remove") friends = [];
      if (arg.p_action === "request") sent.push({from_id:me,to_id:arg.p_target,status:"pending"});
      if (arg.p_action === "cosmetics") return route.fulfill({json:{owned:[]}});
      if (arg.p_action === "leaderboard") return route.fulfill({json:{status:"ready",rows:[]}});
      return route.fulfill({json:arg.p_action === "faces" ? [] : true});
    }
    if (name === "fraktum_lobby_history") return route.fulfill({json:messages});
    if (name === "fraktum_player_trading") {
      if (!tradingOnline) return route.fulfill({status:404,json:{code:"PGRST202",message:"Function not available"}});
      const request = route.request().postDataJSON();
      assert.equal(request.p_expected_user, me);
      tradingCalls.push(request);
      if (request.p_action === "market") return route.fulfill({json:{premium,listings,cards:[offeredCard]}});
      if (request.p_action === "mail") return route.fulfill({json:{visible:true,offers}});
      if (request.p_action === "peer") return route.fulfill({json:{mine:[offeredCard],peer:[wantedCard]}});
      if (request.p_action === "offer") offers = [{id:"outgoing",sender:me,sender_name:"QA",recipient:other,recipient_name:"Соперник",
        offered_title:offeredCard.title,offered_serial:offeredCard.serial,wanted_title:wantedCard.title,wanted_serial:wantedCard.serial,status:"pending"}];
      if (request.p_action === "accept") offers = offers.map(offer => offer.id === request.p_id ? {...offer,status:"accepted"} : offer);
      if (request.p_action === "buy") { listings = []; premium = 50; }
      return route.fulfill({json:{ok:true}});
    }
    if (name === "fraktum_lobby_send") {
      const row = route.request().postDataJSON(); sent.push(row);
      return route.fulfill({json:null});
    }
    if (name === "friend_requests" && url.searchParams.has("to_id")) return route.fulfill({ json: incoming });
    if (name === "accept_friend_request") {
      sent.push(route.request().postDataJSON());
      incoming = [];
      friends = [{friend_id:other}];
      return route.fulfill({json:true});
    }
    if (name === "friend_requests" && method === "POST") { sent.push(route.request().postDataJSON()); return route.fulfill({status:201, body:""}); }
    return route.fulfill({json: name.endsWith("_can_edit") ? false : name.endsWith("_current") ? null : []});
  });
  await page.goto(base);
  const chat = page.getByRole("region",{name:"Общий чат"});
  await expect(chat.getByRole("img",{name:"Эмоция 1"})).toBeVisible();
  await expect(chat.getByRole("img",{name:"Про"})).toBeVisible();
  await chat.getByRole("textbox",{name:"Сообщение"}).fill("Всем привет");
  await chat.getByRole("button",{name:"Добавить эмоцию"}).click();
  await chat.getByRole("button",{name:"Эмоция 1",exact:true}).click();
  await chat.getByRole("button",{name:"Отправить",exact:true}).click();
  await expect(chat.getByText("Отправлено",{exact:true})).toBeVisible();
  await chat.getByRole("button",{name:"Соперник",exact:true}).click();
  await chat.getByRole("button",{name:"Добавить в друзья"}).click();
  await expect(chat.getByText("Заявка отправлена в почту игрока.",{exact:true})).toBeVisible();
  assert.deepEqual(sent, [
    {p_body:"Всем привет[emote:0]",p_kind:"message",p_recipient:null},
    {from_id:me,to_id:other,status:"pending"},
  ]);
  incoming = [{id:"request-1",sender:{display_name:"Соперник"}}];
  messages = [...messages,{id:"2",sender:other,nickname:"Соперник",rank_id:"player",recipient:me,kind:"duel",body:"ABC123"}];
  await page.getByRole("link",{name:"ПОЧТА",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Почта",exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Принять",exact:true}).click();
  await expect(page.getByText("Друг добавлен в игре и в лаунчере.")).toBeVisible();
  assert.deepEqual(sent.at(-1), {request_id:"request-1"});
  await expect(page.getByText("Новых заявок нет.")).toBeVisible();
  await page.getByRole("link",{name:"Присоединиться к дуэли"}).click();
  await expect(page.getByRole("textbox",{name:"Код комнаты друга"})).toHaveValue("ABC123");
  await page.goto(base);
  await chat.getByRole("button",{name:"Соперник",exact:true}).first().click();
  await chat.getByRole("button",{name:"Удалить из друзей"}).click();
  await chat.getByRole("button",{name:"Подтвердить удаление"}).click();
  await expect(chat.getByText("Удалено из друзей",{exact:true})).toBeVisible();
  await chat.getByRole("button",{name:"Пригласить 1 на 1"}).click();
  await expect(page).toHaveURL(new RegExp("hostRoom=" + room.id));
  assert.deepEqual(sent.at(-1), {p_body:room.invite_code,p_kind:"duel",p_recipient:other});
  await page.goto(base + "/#/market");
  await expect(page.getByRole("heading",{name:"Маркет игроков"})).toBeVisible();
  await expect(page.getByRole("button",{name:/Купить/})).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Получить Premium"})).toHaveCount(0);
  const legacySerial = await page.locator(".auctionRow [data-card-id]").getAttribute("data-card-id");
  await expect(page.locator('.auctionRow [data-strip="foil_shimmer.png"]')).toBeVisible();
  await page.getByRole("button",{name:"Вернуть карту"}).click();
  await expect(page.getByText(/возвращена в инвентарь/)).toBeVisible();
  await expect(page.getByRole("button",{name:"Вернуть карту"})).toHaveCount(0);
  const save = await page.evaluate(() => JSON.parse(localStorage.getItem("fraktum-game-store")).state);
  assert.equal(save.premium, 10000);
  assert.equal(save.ownedCards.filter(card => card.instanceId === legacySerial).length, 1);
  // Old auction escrow removed the showcase slot when it listed the card.
  await page.evaluate((id) => {
    const save = JSON.parse(localStorage.getItem("fraktum-game-store"));
    save.state.showcaseCardIds = [id, save.state.ownedCards.find(card => card.baseId === "energy_sword").instanceId];
    localStorage.setItem("fraktum-game-store", JSON.stringify(save));
  }, legacySerial);
  const evidence = process.env.VISUAL_QA_EVIDENCE ?? "ui-scene-evidence/server-lobby";
  await mkdir(evidence, { recursive:true });
  await page.screenshot({path:evidence + "/market.png"});
  await page.goto(base + "/#/profile");
  await page.reload();
  await page.getByRole("tab",{name:"ВИТРИНА КАРТ"}).click();
  const showcase = page.locator(".frShowcaseGrid .cardArtViewport");
  await expect(showcase).toHaveCount(2);
  await expect.poll(() => showcase.nth(1).locator("img").evaluate(el=>el.style.width)).not.toBe("");
  assert.equal((await showcase.first().boundingBox()).width, (await showcase.nth(1).boundingBox()).width);
  await page.screenshot({path:evidence + "/showcase.png"});
  await page.goto(base);
  await expect(chat.getByRole("button",{name:"Соперник",exact:true}).first()).toBeVisible();
  for (const viewport of [{width:1440,height:1000}, {width:390,height:844}]) {
    await page.setViewportSize(viewport);
    const pass = page.locator(".coreMenuPassPreview");
    const box = await pass.boundingBox();
    const top = await pass.locator(".coreMenuPassEyebrow").boundingBox();
    const bottom = await pass.locator(".coreMenuPassSoon").boundingBox();
    assert(top.y >= box.y && bottom.y + bottom.height <= box.y + box.height, "Pass copy must fit at " + viewport.width);
  }
  await page.setViewportSize({width:1440,height:1000});
  await page.screenshot({path:evidence + "/chat.png"});
  tradingOnline = true;
  await chat.getByRole("button",{name:"Соперник",exact:true}).first().click();
  await chat.getByRole("link",{name:"Предложить обмен"}).click();
  await expect(page.getByLabel("Карта игрока")).toBeDisabled();
  await page.getByLabel("Твоя карта").selectOption(offeredCard.id);
  await page.getByLabel("Карта игрока").selectOption(wantedCard.id);
  await page.getByRole("button",{name:"Отправить предложение"}).click();
  await expect(page.getByText("Предложение отправлено в почту игрока.")).toBeVisible();
  assert(tradingCalls.some(call => call.p_action === "offer" && call.p_peer === other &&
    call.p_card === offeredCard.id && call.p_wanted === wantedCard.id));
  offers.push({...offers[0],id:"incoming",sender:other,sender_name:"Соперник",recipient:me,recipient_name:"QA"});
  await page.reload();
  await page.getByRole("button",{name:"Принять обмен"}).click();
  await expect(page.getByText("Обмен завершён")).toBeVisible();
  await page.goto(base + "/#/market");
  await page.getByRole("button",{name:/Ray of Creation/}).click();
  const foilListing = page.locator('.marketInventoryArt [data-strip="foil_shimmer.png"]');
  await expect(foilListing.first()).toBeVisible();
  assert.equal(await foilListing.first().evaluate(el => getComputedStyle(el.parentElement).maskImage.includes("Ray%20of%20Creation")), true);
  await page.screenshot({path:evidence + "/market-foil.png"});
  await page.getByRole("button",{name:"Купить за 100 P"}).click();
  await expect(page.getByText("Серверный Premium: 50 P")).toBeVisible();
  assert(tradingCalls.some(call => call.p_action === "buy" && call.p_id === "listing-1" && call.p_price === 100));
  console.log("PASS lobby, emoji, rank, mail, friend request and removal, duel links, legacy auction recovery and showcase");
  console.log("PASS server-backed shop and two-step trade UI with TatNet responses simulated");
} finally { await browser.close(); }
