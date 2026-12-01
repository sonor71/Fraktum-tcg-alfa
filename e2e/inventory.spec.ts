import { expect, readSave, seedSave, test } from "./fixtures";
import { battleDeck, copy } from "./deck-data";

test("inventory searches, filters, inspects Foil serial and restores the deck @smoke", async ({ page }) => {
  const cards = [copy("ice", 2, true), copy("energy_sword"), copy("omega")];
  await seedSave(page, { ownedCards: cards });
  await page.goto("/#/inventory", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".invCardV2")).toHaveCount(3);
  await page.locator(".invRarityFilter select").selectOption("rare");
  await expect(page.locator(".invCardV2")).toHaveCount(1);
  await expect(page.locator(".invCardV2")).toContainText("Energy Sword");
  await page.locator(".invRarityFilter select").selectOption("all");
  await page.getByPlaceholder("Название карты").fill(cards[0].instanceId);
  await expect(page.locator(".invCardV2")).toHaveCount(1);
  await page.locator(".invCardV2.hasFoil").click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toContainText(cards[0].instanceId);
  await expect(sheet).toContainText("FOIL");
  await sheet.getByText("ДОБАВИТЬ В КОЛОДУ").click();
  await page.reload({ waitUntil: "domcontentloaded" });
  expect((await readSave(page)).deckIds).toEqual([cards[0].instanceId]);
  await page.locator(".invDeckBtn").filter({ hasText: "КОЛОДА" }).click();
  await expect(page.locator(".deckPlaced")).toContainText(cards[0].instanceId);
  await page.locator(".deckPlaced .deckRemoveBtn").click();
  expect((await readSave(page)).deckIds).toEqual([]);
});

test("build and save a complete 20-card deck", async ({ page }) => {
  const { ownedCards } = battleDeck();
  await seedSave(page, { ownedCards });
  await page.goto("/#/deck", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: /СОБРАТЬ ИЗ/ }).click();
  await expect(page.locator(".deckMainSlot .deckPlaced")).toHaveCount(20);
  const alert = page.waitForEvent("dialog").then(async d => { const text=d.message(); await d.accept(); return text; });
  await page.getByRole("button", { name: "СОХРАНИТЬ" }).click();
  expect(await alert).toContain("20 основных карт");
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.locator(".deckMainSlot .deckPlaced")).toHaveCount(20);
});

for (const foil of [false,true]) {
  test(`craft ten ${foil ? "Foil" : "standard"} common copies without consuming the other edition`, async ({ page }) => {
    const copies = Array.from({length:10}, (_,i) => copy("omega",i+1,foil));
    const other = copy("omega",11,!foil);
    await seedSave(page,{ ownedCards:[...copies,other] });
    await page.goto("/#/inventory", { waitUntil: "domcontentloaded" });
    await page.getByText("КРАФТ",{ exact:true }).click();
    const row = page.locator(".invCraftRowV2").first();
    await expect(row.getByRole("button",{ name:foil ? /SERIAL/ : /FOIL/ })).toBeDisabled();
    await row.getByRole("button",{ name:foil ? /FOIL/ : /SERIAL/ }).click();
    await expect(page.locator(".invCraftMessage")).toContainText("Готово");
    await page.reload({ waitUntil: "domcontentloaded" });
    const { ownedCards } = await readSave(page);
    expect(ownedCards).toHaveLength(2);
    expect(ownedCards).toEqual(expect.arrayContaining([expect.objectContaining({instanceId:other.instanceId}),
      expect.objectContaining({rarity:"rare",isFoil:foil})]));
  });
}

test("collection exposes sorting by rarity and market value", async ({ page }) => {
  await seedSave(page, { ownedCards: [copy("energy_sword"),copy("omega"),copy("ice",1,true)] });
  await page.goto("/#/inventory", { waitUntil: "domcontentloaded" });
  const sort = page.getByRole("combobox", { name: /сортиров/i });
  await expect(sort, "Collection needs a sorting control").toBeVisible();
  for (const field of ["Редкость","Стоимость"]) {
    await sort.selectOption({label:field});
    const titles = await page.locator(".invCardTitleV2").allTextContents();
    const state = await readSave(page);
    const values = titles.map(t => state.ownedCards.find(c => c.title===t)!);
    const ranks = ["common","rare","epic","mythic","legendary","exotic","chromatic","divine","forgotten","archaic"];
    const numbers = values.map(c => field==="Стоимость" ? c.marketValue : ranks.indexOf(c.rarity));
    expect(numbers).toEqual([...numbers].sort((a,b)=>b-a));
  }
});

test("inventory title stays clear of season and deck buttons @smoke", async ({ page }) => {
  await seedSave(page);
  await page.goto("/#/inventory", { waitUntil: "domcontentloaded" });
  const header = page.locator(".invV2Header");
  await expect(header.getByRole("heading")).toBeVisible();
  const covering = await header.evaluate(async element => {
    await document.fonts.ready;
    const heading = element.querySelector("h1")!;
    const range = document.createRange();
    range.selectNodeContents(heading);
    return [...range.getClientRects()].flatMap(text =>
      [...element.querySelectorAll("button")].filter(button => {
        const box = button.getBoundingClientRect();
        return Math.min(box.right,text.right)-Math.max(box.left,text.left)>1 &&
          Math.min(box.bottom,text.bottom)-Math.max(box.top,text.top)>1;
      }).map(button => button.textContent?.trim()));
  });
  expect(covering, "Buttons must not cover the inventory heading").toEqual([]);
});
