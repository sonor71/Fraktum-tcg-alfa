import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { qaDeck } from "./scene-qa-fixtures.mjs";

const require = createRequire(process.env.SCENE_RUNNER_DIR ? process.env.SCENE_RUNNER_DIR + "/package.json" : import.meta.url);
const { chromium, expect } = require("playwright/test");
const base = process.env.VISUAL_QA_URL ?? "http://127.0.0.1:4175";
const remote = "https://16c0d51e8c6d8e76fa515c676ad928de.supa.tatnet.cloud";
const evidence = process.env.VISUAL_QA_EVIDENCE ?? "ui-scene-evidence/daily-social";
const players = [
  {id:"11111111-1111-4111-8111-111111111111",nickname:"Северный Лис",rank_id:"owner",avatar_id:"pixel-avatar-01",
    frame_id:"pixel-frame-02",back_id:"crimson-dragon",texture:/Crimson%20Dragon/},
  {id:"22222222-2222-4222-8222-222222222222",nickname:"Маяк",rank_id:"pro",avatar_id:"pixel-avatar-02",
    frame_id:"pixel-frame-03",back_id:"black-sun",texture:/Black%20Sun/},
];
const roomId = "33333333-3333-4333-8333-333333333333";
let room;
const errors = [];
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
await mkdir(evidence,{recursive:true});

async function client(player) {
  const page = await browser.newPage({viewport:{width:1600,height:1000},reducedMotion:"reduce"});
  page.setDefaultTimeout(10_000);
  page.on("pageerror",error=>errors.push(error.message));
  // Match events are outside the cosmetic test. No websocket reaches live TatNet.
  await page.routeWebSocket(/^wss:/, socket => { void socket.close(); });
  await page.addInitScript(({ id, remote, deck }) => {
    window.fraktumGameAuth = {protocol:1,getConnection:async () => ({
      userId:id,accessToken:"qa.test.session",expiresAt:Math.floor(Date.now()/1000)+3600,url:remote,publishableKey:"sb_publishable_qa",
    })};
    if (!localStorage.getItem("fraktum-game-store")) localStorage.setItem("fraktum-game-store", JSON.stringify({
      version:13,state:{ownedCards:deck,deckIds:deck.map(card=>card.instanceId),settings:{sound:false,music:false}},
    }));
  },{id:player.id,remote,deck:qaDeck});
  await page.route(/^https?:/, async route => {
    const url = new URL(route.request().url());
    if (url.origin===base) return route.continue();
    if (url.origin!==remote) return route.abort();
    const name = url.pathname.split("/").at(-1);
    const json = data=>route.fulfill({json:data});
    if (name==="profiles") return json([{id:player.id,display_name:player.nickname}]);
    if (name==="fraktum_profile_cosmetics") return json([{user_id:player.id,rank_id:player.rank_id,frame_id:player.frame_id}]);
    if (name==="fraktum_profile_frames") return json([{frame_id:player.frame_id}]);
    if (name==="fraktum_social") {
      const arg=route.request().postDataJSON();
      assert.equal(arg.p_expected_user,player.id);
      if (arg.p_action==="cosmetics") return json({owned:[player.avatar_id,player.back_id],back_id:player.back_id,
        avatar_id:player.avatar_id,bio:""});
      if (arg.p_action==="player") {
        const peer=players.find(item=>item.id===arg.p_target);
        return json({...peer,bio:"",stats:null,showcase:[]});
      }
      return json([]);
    }
    if (name==="create_friend_match" || name==="join_friend_match") {
      const input=route.request().postDataJSON();
      assert.equal(input.player_snapshot.userId,player.id);
      assert.equal(input.player_snapshot.deck.length,20);
      const snapshot={...input.player_snapshot,cardBackId:player.back_id,cosmeticFrameId:player.frame_id,
        cosmeticAvatarId:player.avatar_id,cosmeticRankId:player.rank_id};
      if (name==="create_friend_match") {
        assert.equal(player.id,players[0].id);
        room={id:roomId,seed:1234,status:"waiting",invite_code:"QATEST",player_a_snapshot:snapshot,
          player_a_user_id:player.id,player_a_ready:true};
      } else {
        assert.equal(input.invite_code,room.invite_code);
        assert.equal(player.id,players[1].id);
        room={...room,status:"ready",player_b_snapshot:snapshot,player_b_user_id:player.id,player_b_ready:true};
      }
      return json(room);
    }
    if (name==="online_match_rooms") return json([room]);
    return json(name.endsWith("_current") ? null : []);
  });
  await page.goto(base+"/#/match/online");
  return page;
}

try {
  const [host,peer]=await Promise.all(players.map(client));
  await host.getByRole("button",{name:"СОЗДАТЬ КОМНАТУ"}).click();
  await expect(host.getByText("QATEST",{exact:true})).toBeVisible();
  await peer.getByRole("textbox",{name:"Код комнаты друга"}).fill("QATEST");
  await peer.getByRole("button",{name:"ПОДКЛЮЧИТЬСЯ"}).click();
  for (const [index,page] of [host,peer].entries()) {
    const own=players[index], opposite=players[1-index];
    await expect(page.locator(".matchPile.is-deck.is-player img")).toHaveAttribute("src",own.texture);
    await expect(page.locator(".matchPile.is-deck.is-enemy img")).toHaveAttribute("src",opposite.texture);
    const hidden=page.locator(".enemyHandCard");
    await expect(hidden.first().locator("img")).toHaveAttribute("src",opposite.texture);
    assert.equal(await hidden.locator("[data-strip],[data-card-base-id],[data-card-id]").count(),0);
    const location=page.url();
    await page.locator(".matchEnemyZone").getByRole("button",{name:new RegExp(opposite.nickname)}).click({button:"right"});
    const dialog=page.getByRole("dialog",{name:"Профиль соперника"});
    await expect(dialog.getByRole("heading",{name:opposite.nickname})).toBeVisible();
    await expect(dialog.getByRole("img",{name:"Активная рубашка игрока"})).toHaveAttribute("src",opposite.texture);
    await dialog.getByRole("button",{name:/НАЗАД/}).click();
    await expect(dialog).toHaveCount(0);
    assert.equal(page.url(),location);
    await expect(page.locator(".matchPile.is-deck.is-enemy img")).toHaveAttribute("src",opposite.texture);
  }
  await host.screenshot({path:evidence+"/duel-backs.png",fullPage:true});
  assert.deepEqual(errors,[]);
  console.log("PASS two isolated TatNet clients saw each other's equipped backs without exposing hidden cards; profile preserved the match");
} finally {
  await browser.close();
}
