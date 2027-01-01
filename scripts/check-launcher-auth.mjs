import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(process.env.SCENE_RUNNER_DIR
  ? process.env.SCENE_RUNNER_DIR + "/package.json" : import.meta.url);
const { chromium } = require("playwright");
const base = "http://127.0.0.1:4175";
const tatnet = "https://16c0d51e8c6d8e76fa515c676ad928de.supa.tatnet.cloud";
const a = "11111111-1111-4111-8111-111111111111";
const b = "22222222-2222-4222-8222-222222222222";
const storage = "fraktum-game-store";
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
const avatar = tatnet + "/storage/v1/object/public/avatars/qa-account-a.svg";
const makeCredential = userId => ({
  userId, accessToken: "qa.account.signature", expiresAt: Math.floor(Date.now() / 1000) + 3600,
  publishableKey: "sb_publishable_qa", url: tatnet,
});
const layoutReads = new Map([
  ["/rest/v1/rpc/fraktum_home_can_edit", false],
  ["/rest/v1/rpc/fraktum_home_current", null],
  ["/rest/v1/rpc/fraktum_ui_current", null],
]);

async function profilePage(credential, response, suffix = "") {
  const page = await browser.newPage();
  const errors = [];
  const requests = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.context().route(/^https?:/, async route => {
    const url = new URL(route.request().url());
    if (url.origin === base) return route.continue();
    if (url.origin === tatnet) {
      const row = { path: url.pathname, userId: url.searchParams.get("id") ?? url.searchParams.get("user_id"), method: route.request().method(),
        authorization: route.request().headers().authorization };
      requests.push(row);
      if (row.path.endsWith("/qa-account-a.svg")) return route.fulfill({ path: "public/vite.svg", contentType: "image/svg+xml" });
      if (row.path === "/rest/v1/rpc/fraktum_daily_shop") return route.fulfill({status:404,json:{message:"Fixture without migration"}});
      if (row.path === "/rest/v1/rpc/fraktum_social") return route.fulfill({status:404,json:{message:"Fixture without migration"}});
      if (layoutReads.has(row.path)) return route.fulfill({ json: layoutReads.get(row.path) });
      if (row.path === "/rest/v1/fraktum_profile_frames") {
        return route.fulfill({ json: response.frames ?? [] });
      }
      if (row.path === "/rest/v1/fraktum_profile_cosmetics") {
        return route.fulfill({ json: response.cosmetics ? [response.cosmetics] : [] });
      }
      if (row.path === "/rest/v1/rpc/fraktum_equip_profile_frame") {
        const requested = route.request().postDataJSON().requested_frame;
        assert.equal(requested, "pixel-frame-05");
        response.cosmetics.frame_id = requested;
        return route.fulfill({ json: requested });
      }
      return route.fulfill({ json: response.profile, status: response.status ?? 200,
        headers: { "Access-Control-Allow-Origin": base } });
    }
    return route.abort("blockedbyclient");
  });
  await page.addInitScript(({ credential, storage }) => {
    if (credential) window.fraktumGameAuth = { protocol: 1, getConnection: async () => credential };
    if (!localStorage.getItem(storage)) localStorage.setItem(storage, JSON.stringify({
      version: 13, state: { playerName: "Локальное имя", coins: 731, premium: 17, xp: 201,
        battlePassXp: 76, ownedCards: [{ baseId: "warlock", instanceId: "WRL-046-000001", obtainedAt: 1 }],
        settings: { sound: false, music: false } }
    }));
  }, { credential, storage });
  await page.goto(base + "/" + suffix + "#/profile", { waitUntil: "domcontentloaded" });
  return { page, errors, requests };
}

try {
  const guest = await profilePage(null, {}, "?fraktumSession=qa-legacy-url-value");
  await guest.page.locator(".frProfilePage").waitFor();
  assert.equal(new URL(guest.page.url()).search, "");
  assert.equal(await guest.page.locator('input[type="email"],input[type="password"]').count(), 0);
  assert.deepEqual(guest.requests, []);
  await guest.page.evaluate(() => { location.hash = "/play"; });
  await guest.page.getByRole("button", { name: "НАЙТИ ИГРОКА" }).click();
  await guest.page.getByText("Запусти игру из Fraktum Launcher").waitFor();
  await guest.page.evaluate(() => { location.hash = "/play"; });
  await guest.page.getByRole("button", { name: "КОМНАТА ПО КОДУ" }).click();
  await guest.page.getByText("Войдите в Fraktum Launcher и запустите игру из лаунчера.").waitFor();
  assert.deepEqual(guest.errors, []);
  await guest.page.close();

  const profile = {
    profile: [{ id: a, display_name: "Тестовый игрок A", username: "qa_a", avatar_url: avatar }],
    frames: [{ frame_id: "pixel-frame-05" }],
    cosmetics: { frame_id: null, rank_id: "pro" },
  };
  const authorized = await profilePage(makeCredential(a), profile, "?fraktumMode=tatnet");
  const { page, requests, errors } = authorized;
  const name = page.getByRole("textbox", { name: "НИКНЕЙМ" });
  await page.locator('.frProfilePage img[src="' + avatar + '"]').first().waitFor();
  assert.equal(await name.inputValue(), "Тестовый игрок A");
  assert.equal(await name.getAttribute("readonly"), "");
  assert.equal(await page.locator('input[type="email"],input[type="password"]').count(), 0);
  const save = await page.evaluate(key => JSON.parse(localStorage.getItem(key)).state, storage);
  assert.deepEqual([save.coins, save.premium, save.xp, save.battlePassXp], [731, 17, 201, 76]);
  assert.equal(save.ownedCards[0].instanceId, "WRL-046-000001");
  await page.locator(".frProfileHero .frRankBadge[alt='Про']").waitFor();
  await page.getByRole("tab", { name: "РАМКИ" }).click();
  await page.locator(".dailyWardrobe > div").filter({has:page.getByRole("button", { name: "Рамка 05", exact: true })})
    .getByRole("button",{name:"ЭКИПИРОВАТЬ"}).click();
  await page.locator(".frProfileHero .frPlayerPortrait[data-frame='pixel-frame-05']").waitFor();
  assert.equal(await page.getByRole("button", { name: "Рамка 06", exact: true }).evaluate(el => el.parentElement.dataset.locked), "true");
  assert.equal(await page.getByRole("region", { name: "Ранг аккаунта" }).getByRole("img").count(), 1);
  profile.cosmetics.rank_id = "ruby";
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.locator(".frProfileHero .frRankBadge[alt='Рубин']").waitFor();
  profile.profile[0].display_name = "Обновлённое имя";
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator(".frProfilePage").waitFor();
  assert.equal(await name.inputValue(), "Обновлённое имя");
  await page.locator(".frProfileHero .frPlayerPortrait[data-frame='pixel-frame-05']").waitFor();
  assert(requests.filter(row => row.path === "/rest/v1/profiles").length >= 2);
  assert(requests.filter(row => !row.path.endsWith("/qa-account-a.svg")).every(row => row.authorization === "Bearer qa.account.signature" && (
    (row.path === "/rest/v1/profiles" && row.method === "GET" && row.userId === "eq." + a) ||
    ((layoutReads.has(row.path) || ["/rest/v1/rpc/fraktum_daily_shop","/rest/v1/rpc/fraktum_social"].includes(row.path)) && row.method === "POST") ||
    (["/rest/v1/fraktum_profile_frames", "/rest/v1/fraktum_profile_cosmetics"].includes(row.path) && row.method === "GET" && row.userId === "eq." + a) ||
    (row.path === "/rest/v1/rpc/fraktum_social" && row.method === "POST") ||
    (row.path === "/rest/v1/rpc/fraktum_equip_profile_frame" && row.method === "POST")
  )));
  assert.deepEqual(errors, []);
  await page.close();

  const second = await profilePage(makeCredential(b), { profile: [{ id: b, display_name: "Тестовый игрок B" }] }, "?fraktumMode=tatnet");
  await second.page.locator(".frProfileHero .frPlayerPortrait[data-frame='pixel-frame-01']").waitFor();
  await second.page.locator(".frProfileHero .frRankBadge[alt='Игрок']").waitFor();
  await second.page.getByRole("tab", { name: "РАМКИ" }).click();
  assert.equal(await second.page.getByRole("button", { name: "Рамка 05", exact: true }).evaluate(el => el.parentElement.dataset.locked), "true");
  await second.page.close();

  const mismatch = await profilePage(makeCredential(a), { profile: [{ id: b, display_name: "Другой аккаунт" }] }, "?fraktumMode=tatnet");
  await mismatch.page.getByRole("heading", { name: "Не удалось подключить аккаунт" }).waitFor();
  assert.equal(await mismatch.page.locator(".frProfilePage").count(), 0);
  assert.deepEqual(mismatch.errors, []);
  await mismatch.page.close();

  for (const credential of [null, { ...makeCredential(a), expiresAt: 0 }]) {
    const denied = await profilePage(credential, {}, "?fraktumMode=tatnet");
    await denied.page.getByRole("heading", { name: "Не удалось подключить аккаунт" }).waitFor();
    assert.deepEqual(denied.requests, []);
    assert.deepEqual(denied.errors, []);
    await denied.page.close();
  }
  console.log("PASS TCG guest, TatNet identity, preserved progress, account-scoped frames and rank, mismatch and expired session");
} finally {
  await browser.close();
}
