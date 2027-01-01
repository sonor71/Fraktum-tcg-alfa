import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const require = createRequire(process.env.SCENE_RUNNER_DIR ? process.env.SCENE_RUNNER_DIR + "/package.json" : import.meta.url);
const { chromium, expect } = require("playwright/test");
const api = new URL(process.env.LAYOUT_QA_API ?? "http://127.0.0.1:54321");
const key = process.env.LAYOUT_QA_KEY;
const database = process.env.LAYOUT_QA_DB_CONTAINER;
const base = "http://127.0.0.1:4175";
const tatnet = "https://16c0d51e8c6d8e76fa515c676ad928de.supa.tatnet.cloud";
assert.equal(api.hostname, "127.0.0.1", "Run against a disposable local Supabase stack");
assert(key && database?.startsWith("supabase_db_"), "Supply LAYOUT_QA_KEY and LAYOUT_QA_DB_CONTAINER");
const sql = input => execFileSync("docker", ["exec", "-i", database, "psql", "-X", "-U", "postgres", "-v", "ON_ERROR_STOP=1"], {
  input, encoding: "utf8",
});
const client = () => createClient(api.href, key, { auth: { persistSession: false, autoRefreshToken: false } });
const uid = randomUUID();
async function signup(kind) {
  const account = client();
  const result = await account.auth.signUp({ email: `${kind}-${uid}@example.com`, password: randomUUID() });
  assert.ifError(result.error);
  assert(result.data.session, "Enable autoconfirm for email on the disposable stack");
  return { client: account, session: result.data.session };
}
const admin = await signup("editor");
const player = await signup("player");
for (const { session } of [admin, player]) assert.match(session.user.id, /^[0-9a-f-]{36}$/);
sql(`
  create table if not exists public.profiles(id uuid primary key, display_name text, username text, avatar_url text);
  grant select(id,display_name,username,avatar_url) on public.profiles to authenticated;
  insert into public.profiles (id, display_name, username) values
    ('${admin.session.user.id}', 'Layout admin', 'qa_admin'), ('${player.session.user.id}', 'Layout player', 'qa_player');
  insert into fraktum_home_private.admins values ('${admin.session.user.id}');
`);
const guest = client();
const snapshot = async () => {
  const result = await guest.rpc("fraktum_home_current");
  assert.ifError(result.error);
  return result.data;
};
let beforeVersion = (await snapshot())?.version ?? 0;
if (beforeVersion) {
  const reset = await admin.client.rpc("fraktum_home_publish", {
    expected_version: beforeVersion, document: { schema: 1, desktop: {}, compact: {} },
  });
  assert.ifError(reset.error);
  beforeVersion = reset.data;
}
const denied = await player.client.rpc("fraktum_home_publish", {
  expected_version: beforeVersion, document: { schema: 1, desktop: {}, compact: {} },
});
assert.equal(denied.error?.code, "42501");
assert.equal((await player.client.rpc("fraktum_home_history")).error?.code, "42501");
assert.equal((await guest.rpc("fraktum_home_can_edit")).error?.code, "42501");
const png = await readFile(new URL("../public/ui/fraktum/menu/backgrounds/phon1.png", import.meta.url));
const bucket = "fraktum-home-layout";
const reserved = randomUUID() + ".png";
assert((await player.client.storage.from(bucket).upload(reserved, png, { contentType: "image/png" })).error);
assert.ifError((await admin.client.storage.from(bucket).upload(reserved, png, { contentType: "image/png" })).error);
assert((await guest.storage.from(bucket).createSignedUrl(reserved, 60)).error, "Guest must not sign a draft image");
assert((await admin.client.storage.from(bucket).upload(reserved, png, { contentType: "image/png", upsert: true })).error,
  "Published files and undo references must be immutable");
const invalid = await admin.client.rpc("fraktum_home_publish", {
  expected_version: beforeVersion, document: { schema: 1, desktop: { made_up: { x: 5 } }, compact: {} },
});
assert.equal(invalid.error?.code, "22023");

async function browserPage(browser, account, viewport = { width: 1440, height: 1000 }) {
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(12_000);
  if (account) {
    await page.addInitScript(connection => {
      window.fraktumGameAuth = { protocol: 1, getConnection: async () => connection };
    }, { userId: account.session.user.id, accessToken: account.session.access_token,
      expiresAt: account.session.expires_at, url: tatnet, publishableKey: key });
  }
  await page.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === base) return route.continue();
    if (url.origin !== tatnet) return route.abort();
    const endpoint = new URL(url.pathname + url.search, api);
    const headers = await request.allHeaders();
    delete headers.host;
    delete headers["content-length"];
    delete headers["accept-encoding"];
    const response = await fetch(endpoint, { method: request.method(), headers, body: request.postDataBuffer() ?? undefined });
    const output = Object.fromEntries(response.headers);
    delete output["content-encoding"];
    delete output["content-length"];
    await route.fulfill({ status: response.status, headers: output, body: Buffer.from(await response.arrayBuffer()) });
  });
  return page;
}

const browser = await chromium.launch();
let page;
try {
  const ordinary = await browserPage(browser, player);
  await ordinary.goto(base + "/#/home-editor");
  await expect(ordinary.getByRole("status")).toContainText("Редактор доступен администраторам");
  await ordinary.close();

  page = await browserPage(browser, admin);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(base);
  await page.getByRole("link", { name: "Редактор главной" }).click();
  await expect(page.getByRole("heading", { name: "Иерархия" })).toBeVisible();
  const play = page.locator('[data-home-id="play"]');
  const inspector = page.locator(".homeEditorInspector");
  const field = name => inspector.getByLabel(name, { exact: true });
  const button = name => page.getByRole("button", { name, exact: true });
  const status = page.locator(".homeEditorToolbar").getByRole("status");

  const rect = await play.boundingBox();
  assert(rect);
  const x = rect.x + rect.width * 0.08;
  const y = rect.y + rect.height * 0.15;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 42, y + 22, { steps: 4 });
  await page.mouse.up();
  await expect(inspector.getByRole("heading", { name: "Арена" })).toBeVisible();
  await expect(field("X")).toHaveValue("64");
  await expect(field("Y")).toHaveValue("32");
  await button("Отмена").click();
  await expect(field("X")).toHaveValue("0");
  await button("Повтор").click();
  await expect(field("X")).toHaveValue("64");

  async function dragHandle(axis, dx, dy) {
    const handle = page.locator(`[data-handle="${axis}"]`);
    await handle.hover();
    const position = await handle.boundingBox();
    assert(position);
    const x = position.x + position.width / 2;
    const y = position.y + position.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 4 });
    await page.mouse.up();
  }
  const widthBefore = Number(await field("Ширина").inputValue());
  const heightBefore = await field("Высота").inputValue();
  await dragHandle("e", 32, 0);
  await expect.poll(async () => Number(await field("Ширина").inputValue())).toBeGreaterThan(widthBefore);
  await expect(field("Высота")).toHaveValue(heightBefore);
  if (process.env.LAYOUT_QA_SCREENSHOT) {
    await page.screenshot({path: process.env.LAYOUT_QA_SCREENSHOT, animations: "disabled"});
  }

  const setField = async (name, value) => {
    await field(name).fill(String(value));
    await field(name).press("Enter");
  };
  await setField("Ширина", 240);
  await setField("Высота", 120);
  await field("Пропорционально").check();
  await setField("Ширина", 300);
  await expect(field("Высота")).toHaveValue("150");
  await dragHandle("se", 20, 10);
  const [scaledWidth, scaledHeight] = await Promise.all([field("Ширина").inputValue(), field("Высота").inputValue()]);
  assert(Number(scaledWidth) > 300 && Math.abs(Number(scaledWidth) - 2 * Number(scaledHeight)) <= 1);
  await setField("Ширина", 300);
  await setField("Слой", 12);
  await setField("Поворот, °", 8);
  await setField("Непрозрачность, %", 80);
  await expect(play).toHaveCSS("opacity", "0.8");
  await expect(play).toHaveCSS("z-index", "12");

  await page.getByLabel("Добавить PNG или WebP").setInputFiles({ name: "wall.png", mimeType: "image/png", buffer: png });
  await expect(status).toHaveText("Изображение загружено");
  const image = page.locator("[data-home-decoration] img");
  await expect(image).toBeVisible();
  assert(await image.evaluate(el => el.decode().then(() => el.naturalWidth > 0)));
  const original = await image.getAttribute("src");
  const webp = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 32;
    canvas.getContext("2d").fillRect(0, 0, 32, 32);
    return canvas.toDataURL("image/webp").split(",")[1];
  });
  await page.getByLabel("Заменить изображение").setInputFiles({ name: "wall.webp", mimeType: "image/webp", buffer: Buffer.from(webp, "base64") });
  await expect(status).toHaveText("Изображение загружено");
  await expect(image).not.toHaveAttribute("src", original);
  await button("Удалить изображение").click();
  await expect(image).toHaveCount(0);
  await button("Отмена").click();
  await expect(image).toBeVisible();

  await button("Сохранить черновик").click();
  await expect(status).toHaveText("Черновик сохранён на этом устройстве");
  await page.reload();
  await expect(image).toBeVisible();
  await button("Предпросмотр").click();
  await expect(inspector).toHaveCount(0);
  await play.click();
  await expect(page).toHaveURL(/#\/play$/);
  await expect(page.locator(".playRoot")).toBeVisible();
  await page.goto(base + "/#/home-editor");
  await expect(inspector).toBeVisible();
  await expect(image).toBeVisible();

  await button("Опубликовать").click();
  await expect(status).toHaveText(`Опубликована версия ${beforeVersion + 1}`);
  const published = await snapshot();
  const imagePath = Object.values(published.layout.desktop).find(item => item.asset)?.asset;
  assert(imagePath?.endsWith(".webp"));
  assert.ifError((await guest.storage.from(bucket).createSignedUrl(imagePath, 60)).error);
  assert.equal(published.layout.desktop.play.x, 64);
  assert.equal(published.layout.desktop.play.width, 300);

  const rival = await admin.client.rpc("fraktum_home_publish", { expected_version: beforeVersion, document: published.layout });
  assert.equal(rival.status, 409, JSON.stringify(rival.error));
  assert.equal(rival.error?.code, "PT409");
  await button("Сбросить вариант").click();
  await expect(image).toHaveCount(0);
  await button("Опубликовать").click();
  await expect(status).toHaveText(`Опубликована версия ${beforeVersion + 2}`);
  assert((await guest.storage.from(bucket).createSignedUrl(imagePath, 60)).error);
  await page.getByRole("combobox", { name: "Версия для восстановления" }).selectOption(String(beforeVersion + 1));
  page.once("dialog", dialog => dialog.accept());
  await button("Восстановить для всех").click();
  await expect(status).toHaveText(`Восстановление опубликовано как версия ${beforeVersion + 3}`);
  await expect(image).toBeVisible();
  assert.deepEqual((await snapshot()).layout, published.layout);

  for (const [account, viewport] of [[undefined, { width: 1440, height: 1000 }], [player, { width: 390, height: 844 }]]) {
    const visitor = await browserPage(browser, account, viewport);
    await visitor.goto(base);
    const action = visitor.locator('[data-home-id="play"]');
    await expect(action).toBeVisible();
    if (viewport.width > 1050) {
      await expect(action).toHaveCSS("translate", "64px 32px");
      await expect(visitor.locator("[data-home-decoration] img")).toBeVisible();
    } else await expect(action).toHaveCSS("translate", "none");
    await action.click();
    await expect(visitor).toHaveURL(/#\/play$/);
    await visitor.close();
  }
  assert.deepEqual(errors, []);
  console.log("PASS home publishing, public layout, assets and restoration");
  const overlapping = await Promise.all([0, 1].map(() => admin.client.rpc("fraktum_home_publish", {
    expected_version: beforeVersion + 3, document: published.layout,
  })));
  assert.equal(overlapping.filter(result => !result.error).length, 1);
  assert.equal(overlapping.find(result => result.error)?.status, 409);
  assert.equal(overlapping.find(result => result.error)?.error?.code, "PT409");
  const sections = [
    ["arena", "/play", "header", ".playRoot"], ["profile", "/profile", "hero", ".frProfilePage"],
    ["inventory", "/inventory", "header", ".invRoot"], ["collection", "/collection", "header", ".demo-page"],
    ["deck", "/deck", "actions", ".deckRoot"], ["pass", "/pass", "progress", ".fpRoot"], ["market", "/market", "header", ".marketRoot"],
    ["shop", "/shop", "header", ".shopRoot"], ["settings", "/settings", "options", ".demo-page"], ["pack", "/pack", "brand", ".hpo-root"],
  ];
  const rpcScreen = (account, operation, screen, args = {}) => account.rpc("fraktum_ui_" + operation, { screen, ...args });
  const doc = { schema: 1, desktop: {}, compact: {} };
  assert.equal((await rpcScreen(player.client, "publish", "arena", { expected_version: 0, document: doc })).error?.code, "42501");
  assert.equal((await rpcScreen(player.client, "history", "arena")).error?.code, "42501");
  assert.equal((await rpcScreen(admin.client, "publish", "arena", {
    expected_version: 0, document: { ...doc, desktop: { hero: { x: 16, y: 0, width: 100, height: 80, layer: 0, opacity: 100, rotation: 0 } } },
  })).error?.code, "22023");
  assert.equal((await rpcScreen(admin.client, "publish", "missing", { expected_version: 0, document: doc })).error?.code, "22023");
  const snapshots = new Map();
  const visitor = await browserPage(browser, player);
  await visitor.addInitScript(() => {
    if (!localStorage.getItem("fraktum-game-store")) {
      localStorage.setItem("fraktum-game-store", JSON.stringify({ version: 13, state: { coins: 10000 } }));
    }
  });
  const standardButton = page.getByRole("button", { name: "Сбросить макет", exact: true });
  const screenPicker = page.getByLabel("Экран", { exact: true });
  const gameBefore = await page.evaluate(() => localStorage.getItem("fraktum-game-store"));

  for (const [screen, path, id, root] of sections) {
    await screenPicker.selectOption(screen);
    await expect(page).toHaveURL(new RegExp("screen=" + screen));
    const node = page.locator(`${root} [data-layout-id="${id}"]`);
    await expect(node).toBeVisible();
    await expect(inspector).toBeVisible();
    await page.locator(`[data-editor-layer="${id}"]`).click();
    await setField("X", 16);
    await expect(node).toHaveCSS("translate", "16px");
    if (screen === "arena") {
      await page.getByLabel("Добавить PNG или WebP").setInputFiles({ name: "arena.png", mimeType: "image/png", buffer: png });
      await expect(status).toHaveText("Изображение загружено");
    }
    if (screen === "shop") {
      const tabs = page.getByRole("navigation", { name: "Раздел магазина" });
      await button("Предпросмотр").click();
      await tabs.getByRole("button", { name: "КОСМЕТИКА" }).click();
      await expect(page).toHaveURL(/[?&]screen=shop(?:&|$)/);
      await expect(page.locator('[data-layout-id="ui-cosmetics-shop"]')).toBeVisible();
      await tabs.getByRole("button", { name: "ПАКИ", exact: true }).click();
      await expect(page.locator('[data-layout-id="packs"]')).toBeVisible();
      await button("Продолжить правки").click();
      const shopIds = [
        "ui-div-shopgrid.shop-pack-egypt", "tx-border-ui-div-shopgrid.shop-pack-egypt",
        "ui-key.shop-pack-egypt.div-packleft.div-packart.img-packartimg",
        "ui-key.shop-pack-egypt.div-packleft.div-packnamewrap.div-packname",
        "ui-key.shop-pack-egypt.div-packright.div-packinfoblock.div-packinfotext",
        "ui-key.shop-pack-egypt.div-packright.div-packinfoblock.div-packprice",
        "ui-key.shop-pack-egypt.div-packright.buy-egypt", "ui-key.buy-egypt.span",
        "tx-border-ui-key.shop-pack-egypt.div-packright.buy-egypt",
        "ui-key.shop-pack-egypt.div-packright.save-egypt", "ui-key.save-egypt.span",
        "tx-border-ui-key.shop-pack-egypt.div-packright.save-egypt",
      ];
      for (const [index, layer] of shopIds.entries()) {
        const row = page.locator(`[data-editor-layer="${layer}"]`);
        await row.evaluate(element => {
          for (let parent = element.parentElement; parent; parent = parent.parentElement) {
            if (parent instanceof HTMLDetailsElement) parent.open = true;
          }
        });
        await row.click();
        await setField("X", index + 2);
      }
      const art = page.locator(`[data-editor-layer="${shopIds[2]}"]`);
      await art.click();
      const pack = page.locator('.packCard').first();
      const original = await pack.locator(".packArtImg").boundingBox();
      assert(original);
      const visual = page.locator(`[data-ui-visual="${shopIds[2]}"]`);
      const checkPosition = async () => {
        await expect.poll(async () => {
          const box = await visual.boundingBox();
          return Boolean(box && Math.abs(box.x - original.x) < 2 && Math.abs(box.y - original.y) < 2);
        }).toBe(true);
      };
      await button("Отсоединить оформление").click();
      await checkPosition();
      await page.getByLabel("Привязка к объекту", { exact: true }).selectOption(shopIds[0]);
      await checkPosition();
      await page.reload();
      await expect(visual).toBeVisible();
      console.log("PASS nested product objects, independent textures, detach/reattach and reload");
    }
    const before = (await rpcScreen(guest, "current", screen)).data?.version ?? 0;
    await button("Опубликовать").click();
    await expect(status).toHaveText(`Опубликована версия ${before + 1}`);
    const value = await rpcScreen(guest, "current", screen);
    assert.ifError(value.error);
    assert.equal(value.data.layout.desktop[id].x, 16);
    snapshots.set(screen, value.data);

    if (screen !== "pack") {
      await visitor.goto(base + "/#" + path);
      await expect(visitor.locator(`${root} [data-layout-id="${id}"]`)).toHaveCSS("translate", "16px");
      if (screen === "arena") {
        const image = visitor.locator("[data-home-decoration] img");
        await expect(image).toBeVisible();
        assert(await image.evaluate(el => el.decode().then(() => el.naturalWidth > 0)));
      }
    }
    console.log("PASS independent editor and publication:", screen);
  }
  assert.equal(await page.evaluate(() => localStorage.getItem("fraktum-game-store")), gameBefore, "Editing must not write game progress");

  await page.getByLabel("Стадия").selectOption("reveal");
  await expect(page.locator('[data-layout-id="card"]')).toBeVisible();
  await page.getByLabel("Стадия").selectOption("summary");
  await expect(page.locator('[data-layout-id="actions"]')).toBeVisible();
  await page.getByLabel("Стадия").selectOption("live");
  await button("Предпросмотр").click();
  await page.getByRole("button", { name: /Открыть бустер/ }).press("Enter");
  await expect(page.locator(".phase-opening[data-layout-embedded]")).toBeVisible();
  await page.getByRole("button", { name: "Раскрыть карту 1" }).click();
  await expect(page.locator(".phase-reveal[data-layout-embedded]")).toBeVisible();
  await button("Продолжить правки").click();
  assert.equal(await page.evaluate(() => localStorage.getItem("fraktum-game-store")), gameBefore);

  await visitor.goto(base + "/#/shop");
  await visitor.getByRole("button", { name: "КУПИТЬ И ОТКРЫТЬ", exact: true }).first().click();
  await expect(visitor.locator("body > .hpo-root")).toBeVisible();
  await expect(visitor.locator('[data-layout-id="brand"]')).toHaveCSS("translate", "16px");
  await visitor.getByRole("button", { name: /Открыть бустер/ }).press("Enter");
  await visitor.getByRole("button", { name: "Раскрыть карту 1" }).click();
  await expect(visitor.locator("body > .hpo-root.phase-reveal")).toBeVisible();

  await screenPicker.selectOption("shop");
  await expect(page.locator(".shopRoot")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  const title = page.locator('.packCard .packName').first();
  const titleLayer = page.locator('[data-editor-layer="ui-key.shop-pack-egypt.div-packleft.div-packnamewrap.div-packname"]');
  await titleLayer.evaluate(element => {
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      if (parent instanceof HTMLDetailsElement) parent.open = true;
    }
  });
  await titleLayer.click();
  await setField("X", 8);
  await expect(title).toHaveCSS("translate", "8px");
  await page.reload();
  await expect(title).toHaveCSS("translate", "8px");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect(title).toHaveCSS("translate", "5px");
  console.log("PASS independent compact product draft");
  await screenPicker.selectOption("arena");
  await expect(page.locator('[data-layout-id="header"]')).toHaveCSS("translate", "16px");
  await page.reload();
  await expect(page.locator('[data-layout-id="header"]')).toHaveCSS("translate", "16px");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('[data-layout-id="header"]')).toHaveCSS("translate", "none");
  await page.locator('[data-editor-layer="header"]').click();
  await setField("X", 8);
  await expect(page.locator('[data-layout-id="header"]')).toHaveCSS("translate", "8px");
  await page.reload();
  await expect(page.locator('[data-layout-id="header"]')).toHaveCSS("translate", "8px");
  await button("Опубликовать").click();
  await expect(status).toHaveText(`Опубликована версия ${snapshots.get("arena").version + 1}`);
  const afterCompact = await rpcScreen(guest, "current", "arena");
  assert.equal(afterCompact.data.layout.compact.header.x, 8);
  assert.equal(afterCompact.data.layout.desktop.header.x, 16);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await standardButton.click();
  await expect(page.locator('[data-layout-id="header"]')).toHaveCSS("translate", "none");
  await button("Опубликовать").click();
  await expect(status).toHaveText(`Опубликована версия ${afterCompact.data.version + 1}`);

  await visitor.goto(base + "/#/play");
  await expect(visitor.locator('[data-layout-id="header"]')).toHaveCSS("translate", "none");
  await expect(visitor.locator("[data-home-decoration]")).toHaveCount(0);
  assert.deepEqual((await rpcScreen(guest, "current", "profile")).data, snapshots.get("profile"));

  await page.getByRole("combobox", { name: "Версия для восстановления" }).selectOption(String(afterCompact.data.version));
  page.once("dialog", dialog => dialog.accept());
  await button("Восстановить для всех").click();
  await expect(status).toHaveText(`Восстановление опубликовано как версия ${afterCompact.data.version + 2}`);
  await visitor.reload();
  await expect(visitor.locator('[data-layout-id="header"]')).toHaveCSS("translate", "16px");
  await expect(visitor.locator("[data-home-decoration] img")).toBeVisible();
  await visitor.close();
  assert.deepEqual(errors, []);
  console.log("PASS wide/compact drafts, reload, public layout, stock reset and restore");
  sql(`delete from fraktum_home_private.admins where user_id = '${admin.session.user.id}';`);
  assert.equal((await admin.client.rpc("fraktum_home_can_edit")).data, false);
  assert.equal((await admin.client.rpc("fraktum_home_restore", { expected_version: beforeVersion + 3, source_version: beforeVersion + 1 })).error?.code, "42501");
  console.log("PASS local TatNet-compatible Auth, Postgres RPC, private Storage and Chromium editor");
} catch (error) {
  if (page) await page.screenshot({ path: process.env.LAYOUT_QA_FAILURE ?? "/tmp/fraktum-home-editor-failure.png" }).catch(() => undefined);
  throw error;
} finally {
  await browser.close();
}
