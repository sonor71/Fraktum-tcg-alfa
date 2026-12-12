import { expect, readSave, seedSave, test } from "./fixtures";
import { getPackById } from "../src/data/packs";

const season = [
  "coins:100","coins:200","premium:25","card:rare","coins:500","premium:50","card:epic","coins:750","premium:75","card:mythic",
  "pack:normal","chest","coins:300","pack:ice","card:epic","premium:100","chest","pack:flame","coins:500","pack:electric",
  "chest","pack:void","card:legendary","coins:750","chest","pack:egypt","premium:125","pack:normal","chest","card:mythic",
];
const rarityTitle: Record<string,string> = { rare:"Редкая карта", epic:"Эпическая карта", mythic:"Мифическая карта", legendary:"Легендарная карта" };
for (const [index, reward] of season.entries()) {
  const level = index + 1;
  test(`PASS level ${level}: ${reward}, XP boundary, single claim and persistence${level === 11 ? " @smoke" : ""}`, async ({ page }) => {
    const xp = index * 100;
    await seedSave(page, { battlePassXp: xp });
    await page.goto("/#/pass", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".fpLevel strong")).toHaveText("УРОВЕНЬ " + level);
    const nodes = page.locator(".fpRewardNode");
    await expect(nodes).toHaveCount(30);
    if (level < 30) {
      await nodes.nth(level).click();
      await expect(page.getByRole("button", { name: "Награда пока закрыта" })).toBeDisabled();
    }
    const [kind, value] = reward.split(":");
    const name = kind === "coins" ? value + " монет" : kind === "premium" ? value + " premium" :
      kind === "pack" ? getPackById(value).title : kind === "card" ? rarityTitle[value] : "Сундук наград";
    await expect(nodes.nth(index)).toHaveAccessibleName(`Уровень ${level}: ${name}. Доступно`);
    await nodes.nth(index).click();
    await page.getByRole("button", { name: "Получить: " + name }).click();
    await expect(page.getByRole("dialog", { name: "Награда получена" })).toBeVisible();
    const after = await readSave(page);
    expect(after.claimedBattlePassRewards).toEqual([level]);
    if (kind === "coins") expect(after.coins).toBe(Number(value));
    if (kind === "premium") expect(after.premium).toBe(Number(value));
    if (kind === "pack") expect(Object.values(after.pendingPackPurchases).map(p => p.packId)).toEqual([value]);
    if (kind === "card") expect(after.ownedCards.map(c => c.rarity)).toEqual([value]);
    if (kind === "chest") expect(after.battlePassChestDrops[level]).toBeDefined();
    await page.reload({ waitUntil: "domcontentloaded" });
    await nodes.nth(index).click();
    await expect(page.getByRole("button", { name: "Награда уже получена" })).toBeDisabled();
    expect(await readSave(page)).toEqual(after);
  });
}

for (const [kind, roll] of [["coins", 0.1], ["card", 0.5], ["disc", 0.9]] as const) {
  test(`chest visibly reveals ${kind} and restores it in inventory`, async ({ page }) => {
    await seedSave(page, { battlePassXp: 1100 });
    await page.goto("/#/pass", { waitUntil: "domcontentloaded" });
    await page.locator(".fpRewardNode").nth(11).click();
    await page.evaluate(n => { Math.random = () => n; }, roll);
    await page.getByRole("button", { name: "Получить: Сундук наград" }).click();
    await expect(page.locator(".fpChestLootBody")).toBeVisible();
    await expect(page.locator(".fpChestLootItem")).toBeVisible();
    const drop = (await readSave(page)).battlePassChestDrops[12];
    expect(drop.kind).toBe(kind);
    const prize = page.locator(".fpChestLootItem");
    if (drop.kind === "coins") await expect(prize).toContainText("+" + drop.amount);
    if (drop.kind === "card") await expect(prize.getByAltText(drop.cardTitle)).toBeVisible();
    if (drop.kind === "disc") await expect(prize).toContainText("DISC " + String(drop.discId).padStart(2,"0"));
    await page.goto("/#/inventory", { waitUntil: "domcontentloaded" });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByText("ОБЩИЙ ИНВЕНТАРЬ", { exact: true }).click();
    await expect(page.locator(".frItemTile--chest")).toContainText("Уровень 12");
    if (drop.kind === "disc") {
      await page.getByRole("tab", { name: "МУЗЫКА" }).click();
      await expect(page.locator(".frCollectedDisc")).toContainText("Пластинка " + String(drop.discId).padStart(2,"0"));
    }
    expect((await readSave(page)).battlePassChestDrops[12]).toEqual(drop);
  });
}

test("rail notch centres, fill groove, unframed sprites and horizontal controls @smoke", async ({ page }) => {
  await seedSave(page, { battlePassXp: 250 });
  await page.goto("/#/pass", { waitUntil: "domcontentloaded" });
  const scroll = page.locator(".fpTrackScroll");
  await page.getByRole("button", { name: "Следующие уровни" }).click();
  await expect.poll(() => scroll.evaluate(el => el.scrollLeft)).toBeGreaterThan(300);
  await page.getByRole("button", { name: "Предыдущие уровни" }).click();
  await expect.poll(() => scroll.evaluate(el => el.scrollLeft)).toBe(0);
  const track = await page.locator(".fpTrackFlow").evaluate(el => {
    const rect = (selector: string) => el.querySelector(selector)!.getBoundingClientRect();
    const rail = rect(".fpTrackImage"), fill = rect(".fpTrackFill");
    return { fillOffset: fill.top-rail.top, fillWidth: fill.width, fillHeight: fill.height,
      centres: [...el.querySelectorAll(".fpNotch")].map(node => {
        const r = node.getBoundingClientRect(); return r.left + r.width / 2 - rail.left;
      }),
    };
  });
  expect(track.fillOffset).toBeCloseTo(32, 0);
  expect(track.fillHeight).toBeCloseTo(24, 0);
  expect(track.fillWidth).toBeCloseTo((162 + 234), 0);
  const notches = [46,110,162,234];
  for (let i=0; i < 30; i++) {
    const segment = Math.floor(i/4);
    const offset = segment === 0 ? 0 : 504 + (segment-1)*512;
    expect(track.centres[i]).toBeCloseTo(offset + 2*notches[i%4], 0);
  }
  await expect(page.locator(".fpRewardNode").first()).toHaveCSS("border-top-width","0px");
  await expect(page.locator(".fpNotch").first()).toHaveCSS("image-rendering","pixelated");
});
