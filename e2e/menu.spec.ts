import { expect, seedSave, test } from "./fixtures";

const sections = [
  ["АРЕНА", "/play", ".playRoot"], ["ИНВЕНТАРЬ", "/inventory", ".invRoot"],
  ["МАРКЕТ", "/market", ".marketFilters"], ["МАГАЗИН", "/shop", ".shopRoot"],
  ["КЛУБЫ", "/clubs", ".coreShellContent h1"], ["ПРОФИЛЬ", "/profile", ".frProfilePage"],
  ["НАСТРОЙКИ", "/settings", ".page-head"], ["Открыть FRAKTUM PASS", "/pass", ".fpRoot"],
];
test("home buttons open all eight destinations and Back restores the menu @smoke", async ({ page }) => {
  await seedSave(page);
  await page.goto("/", { waitUntil: "domcontentloaded" });
  for (const [title, path, content] of sections) {
    await page.locator(".coreMenuRoot").getByRole("button", { name: new RegExp(title) }).click();
    await expect(page).toHaveURL(new RegExp("#" + path + "$"));
    await expect(page.locator(content).first()).toBeVisible();
    await page.goBack({ waitUntil: "domcontentloaded" });
    await expect(page.locator(".coreMenuRoot")).toBeVisible();
  }
});

test("news arrows, dots, idle timer, pause and background cycle", async ({ page }) => {
  await page.clock.install();
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const current = page.locator(".coreMenuNewsDot[aria-current=true]");
  await expect(current).toHaveAccessibleName("Новость 1");
  await page.getByRole("button", { name: "Предыдущая новость" }).click();
  await expect(current).toHaveAccessibleName("Новость 3");
  await page.getByRole("button", { name: "Следующая новость" }).click();
  await page.clock.fastForward(900);
  await expect(current).toHaveAccessibleName("Новость 1");
  await page.getByRole("button", { name: "Новость 2", exact: true }).click();
  await page.clock.fastForward(7100);
  await expect(current).toHaveAccessibleName("Новость 2");
  await page.locator(".coreMenuHeading h1").click();
  await page.mouse.move(0, 0);
  await page.clock.fastForward(7100);
  await expect(current).toHaveAccessibleName("Новость 3");
  const bg = page.locator(".coreMenuBgImage.is-visible");
  for (const n of [1, 2, 3, 1]) {
    await expect(bg).toHaveAttribute("src", new RegExp("phon" + n + "\\.png$"));
    await page.clock.fastForward(60000);
  }
});

test("menu resources, button hit targets, readable layout and startup budget @smoke", async ({ page }) => {
  const start = Date.now();
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("button", { name: "Открыть FRAKTUM PASS" })).toBeVisible();
  expect(Date.now() - start, "time until interactive menu").toBeLessThan(12000);
  const layout = await page.locator(".coreMenuRoot").evaluate(async menu => {
    await document.fonts.ready;
    const errors = [];
    for (const img of menu.querySelectorAll("img")) {
      try { await img.decode(); } catch { errors.push(img.src); }
      if (!img.naturalWidth || !img.naturalHeight) errors.push(img.src);
    }
    const buttons = [...menu.querySelectorAll<HTMLElement>(".coreMenuAction,.coreMenuSettings,.coreMenuPassOpenArea")];
    for (const [index, a] of buttons.entries()) {
      const r = a.getBoundingClientRect();
      for (const b of buttons.slice(index + 1)) {
        const s = b.getBoundingClientRect();
        if (Math.min(r.right,s.right) - Math.max(r.left,s.left) > 1 &&
            Math.min(r.bottom,s.bottom) - Math.max(r.top,s.top) > 1) errors.push("overlap " + a.textContent + " / " + b.textContent);
      }
      if (r.width < 1 || r.height < 1 || r.right > innerWidth + 1 || r.left < -1) errors.push("clipped " + a.textContent);
    }
    if (document.documentElement.scrollWidth > innerWidth + 1) errors.push("horizontal page overflow");
    return errors;
  });
  expect(layout).toEqual([]);
});


test("profile rank sprite is served as an image", async ({ page }, info) => {
  await page.goto("/#/profile", { waitUntil: "domcontentloaded" });
  const badge = page.locator(".frRankBadge").first();
  await expect(badge).toBeVisible();
  const loaded = await badge.evaluate(async img => {
    try { await (img as HTMLImageElement).decode(); return true; }
    catch { return false; }
  });
  if (!loaded) await info.attach("missing-rank-sprite", {
    body: await page.locator(".frRankPreview").screenshot(), contentType: "image/png",
  });
  expect(loaded).toBe(true);
});
