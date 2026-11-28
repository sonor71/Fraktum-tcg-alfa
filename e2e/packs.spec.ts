import { PACKS } from "../src/data/packs";
import { expect, readSave, seedSave, test } from "./fixtures";

const expectedPrices = { egypt: 100, ice: 100, void: 120, electric: 100, flame: 100, normal: 80 };
for (const pack of PACKS) {
  const price = expectedPrices[pack.id];
  test(`${pack.id}: both purchasing paths refuse an insufficient balance`, async ({ page }) => {
    await seedSave(page, { coins: price - 1 });
    await page.goto("/#/shop", { waitUntil: "domcontentloaded" });
    const offer = page.locator(".packCard").filter({ has: page.getByAltText(pack.title) });
    await expect(offer.locator(".packPrice")).toHaveText(price + " монет");
    for (const name of ["КУПИТЬ И ОТКРЫТЬ", "СОХРАНИТЬ В ИНВЕНТАРЬ"]) {
      await offer.getByRole("button", { name }).click();
      await expect(page.locator(".shopNotice")).toContainText("Не хватает монет");
      expect(await readSave(page)).toMatchObject({ coins: price - 1, ownedCards: [], pendingPackPurchases: {} });
    }
  });

  test(`${pack.id}: buy, store, open all five cards and replay after reload${pack.id === "normal" ? " @smoke" : ""}`, async ({ page }) => {
    await seedSave(page, { coins: price });
    await page.clock.install();
    await page.goto("/#/shop", { waitUntil: "domcontentloaded" });
    const offer = page.locator(".packCard").filter({ has: page.getByAltText(pack.title) });
    await expect(offer.locator("img")).toHaveAttribute("src", pack.artSrc);
    await expect(offer.locator("img")).toHaveCSS("object-fit", "contain");
    await offer.getByText("СОХРАНИТЬ В ИНВЕНТАРЬ").click();
    await expect(page.locator(".shopBalance")).toContainText("0 монет");
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "МОИ ПАКИ" }).click();
    await page.getByRole("button", { name: "ОБЩИЙ ИНВЕНТАРЬ" }).click();
    await page.getByRole("tab", { name: "ПАКИ", exact: true }).click();
    const pending = page.locator(".frItemTile--pack");
    await expect(pending).toHaveCount(1);
    await expect(pending).toContainText(pack.title);
    await pending.getByRole("button", { name: "ОТКРЫТЬ ПАК" }).click();
    await expect(page.locator(".phase-sealed.hpo-root")).toBeVisible();
    const issued = (await readSave(page)).ownedCards;
    expect(issued).toHaveLength(5);
    expect(new Set(issued.map(c => c.instanceId)).size).toBe(5);
    for (const card of issued) expect(pack.cardPool).toContain(card.baseId);
    await page.reload({ waitUntil: "domcontentloaded" }); // interrupted reveal reuses the same receipt
    await page.getByRole("button", { name: /Открыть бустер/ }).press("Enter");
    await expect(page.locator(".hpo-root.phase-opening")).toBeVisible();
    await page.clock.fastForward(1700);
    for (let i = 0; i < 5; i++) {
      const scene = page.locator(".hpo-cardRevealScene.phase-reveal");
      await expect(scene).toContainText(`КАРТА ${i + 1} / 5`);
      await expect(scene.locator(".hpo-revealCardFront img")).toHaveCSS("object-fit", "contain");
      await expect(scene.locator("canvas,.tiltCardScene")).toHaveCount(0);
      await page.clock.fastForward(3500);
      await expect(page.locator(".hpo-root")).toHaveClass(/is-ready-to-advance/);
      await page.keyboard.press("Enter");
      if (i < 4) await page.clock.fastForward(450);
    }
    const receipts = page.locator(".hpo-summaryCard");
    await expect(receipts).toHaveCount(5);
    for (const card of issued) await expect(receipts.filter({ hasText: card.instanceId })).toHaveCount(1);
    await page.getByRole("button", { name: "ИНВЕНТАРЬ", exact: true }).last().click();
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator(".invCardV2")).toHaveCount(5);
    const restored = await readSave(page);
    expect(restored.ownedCards.map(c => c.instanceId).sort()).toEqual(issued.map(c => c.instanceId).sort());
    expect(restored).toMatchObject({ coins: 0, openedPacksCount: 1, pendingPackPurchases: {} });
  });
}
test("paid immediate opening and unpaid direct link", async ({ page }) => {
  await seedSave(page, { coins: 80 });
  await page.goto("/#/pack?packId=normal", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Открытие пака недоступно")).toBeVisible();
  await page.getByText("Вернуться в магазин").click();
  await page.locator(".packCard").filter({ hasText: "Обычный пак" }).getByText("КУПИТЬ И ОТКРЫТЬ").click();
  await expect(page.locator(".hpo-root.phase-sealed")).toBeVisible();
  expect(await readSave(page)).toMatchObject({ openedPacksCount: 1, coins: 0 });
});
