import type { Locator, Page } from "@playwright/test";
import { expect, seedSave, test } from "./fixtures";

const start = new Date("2026-11-28T12:00:00Z").getTime();
const serialLabel = (ordinal: number) => `ICE-049-${String(ordinal).padStart(6, "0")}`;

function ice(ordinal: number, foil = false) {
  return {
    baseId: "ice",
    instanceId: serialLabel(ordinal),
    edition: foil ? "foil_serial" : "serial",
    isFoil: foil,
    obtainedAt: start - ordinal,
  };
}

function listing(ordinal: number) {
  return {
    id: `qa-listing-${ordinal}`,
    card: ice(ordinal),
    sellerId: "player",
    sellerName: "QA",
    listedAt: start,
    endsAt: start + 3_600_000,
    startingPrice: 101,
    status: "active",
    bidCount: 0,
    currentBid: 0,
  };
}

const buyPanel = (page: Page) => page.locator(".marketPurchasePanel");
const sellables = (page: Page) => page.locator(".marketCardGrid button");
const offers = (page: Page) => page.locator(".marketCatalogPanel .marketCardGrid button");
const balance = (page: Page) => page.locator(".marketStats > div").filter({ hasText: "Premium баланс" }).locator("strong");
const valueFor = (parent: Locator, label: string) => parent.getByText(label, { exact: true }).locator("..").locator("strong");

function premium(text: string) {
  const match = /^([\d\s]+)\s*P$/u.exec(text.trim());
  if (!match) throw new Error(`Invalid Premium quote: ${text}`);
  return Number(match[1].replace(/\s/g, ""));
}

async function sell(page: Page, ordinal: number) {
  await page.getByRole("button", { name: "Продать карту", exact: true }).click();
  await page.getByPlaceholder("Название, serial или коллекция").fill(serialLabel(ordinal));
  await sellables(page).filter({ hasText: serialLabel(ordinal) }).click();
}

async function expectReturnedOnce(page: Page, ordinal: number) {
  await page.getByRole("button", { name: "Продать карту", exact: true }).click();
  await page.getByPlaceholder("Название, serial или коллекция").fill(serialLabel(ordinal));
  await expect(sellables(page)).toHaveCount(1);
  await expect(sellables(page).getByText(serialLabel(ordinal), { exact: true })).toBeVisible();
}

test("market catalog searches titles in both languages and filters by rarity and edition @smoke", async ({ page }) => {
  await seedSave(page, { premium: 1000 });
  await page.goto("/#/market", { waitUntil: "domcontentloaded" });
  const search = page.getByPlaceholder("Название или коллекция");
  const editions = page.locator(".marketFilters select").filter({ has: page.locator('option[value="foil_serial"]') });
  const rarities = page.locator(".marketFilters select").filter({ has: page.locator('option[value="common"]') });
  for (const query of ["Омега", "OmeGa"]) {
    await search.fill(query);
    await expect(offers(page)).toHaveCount(1);
    await expect(offers(page).getByText("Омега", { exact: true })).toBeVisible();
  }
  await rarities.selectOption("rare");
  await expect(offers(page)).toHaveCount(0);
  await expect(page.getByText("Под эти фильтры нет доступных карт.")).toBeVisible();
  await rarities.selectOption("common");
  await editions.selectOption("all");
  await expect(offers(page)).toHaveCount(2);
  await editions.selectOption("foil_serial");
  await expect(offers(page)).toHaveCount(1);
  await expect(offers(page).getByText("FOIL", { exact: true })).toBeVisible();

  const image = offers(page).getByRole("img", { name: "Omega" });
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
  await expect(image).toHaveCSS("object-fit", "contain");
  await expect(image).toHaveCSS("transform", "none");
  await expect(image).toHaveCSS("image-rendering", "pixelated");
  await expect(offers(page).locator(".tiltCardScene, canvas")).toHaveCount(0);
});

for (const edition of ["serial", "foil_serial"] as const) {
  test(`market debits the displayed Premium price and persists the new ${edition} number`, async ({ page }) => {
    const initialPremium = 1000;
    await seedSave(page, { premium: initialPremium });
    await page.goto("/#/market", { waitUntil: "domcontentloaded" });
    await page.getByPlaceholder("Название или коллекция").fill("Омега");
    await page.locator(".marketFilters select").filter({ has: page.locator('option[value="foil_serial"]') }).selectOption(edition);
    await offers(page).click();
    const priceText = await valueFor(buyPanel(page), "Цена").innerText();
    await expect(offers(page).locator("small")).toContainText(priceText);
    await expect(buyPanel(page).getByRole("button", { name: /Купить за/ })).toContainText(priceText);
    const quote = premium(priceText);
    expect(quote).toBeGreaterThan(0);
    await buyPanel(page).getByRole("button", { name: /Купить за/ }).click();
    await expect.poll(async () => premium(await balance(page).innerText())).toBe(initialPremium - quote);
    const notice = page.locator(".marketNotice");
    await expect(notice).toContainText(/Получен экземпляр OMG-058-\d{6}/);
    const serial = (await notice.innerText()).match(/OMG-058-\d{6}/)![0];
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Продать карту", exact: true }).click();
    await page.getByPlaceholder("Название, serial или коллекция").fill(serial);
    await expect(sellables(page)).toHaveCount(1);
    await expect(sellables(page).getByText(serial, { exact: true })).toBeVisible();
    await expect(sellables(page).getByText("FOIL", { exact: true })).toHaveCount(edition === "foil_serial" ? 1 : 0);
    expect(premium(await balance(page).innerText())).toBe(initialPremium - quote);
  });
}

test("market disables an unaffordable offer without issuing a card", async ({ page }) => {
  await seedSave(page, { premium: 0 });
  await page.goto("/#/market", { waitUntil: "domcontentloaded" });
  await page.getByPlaceholder("Название или коллекция").fill("Омега");
  await offers(page).click();
  await expect(buyPanel(page).getByRole("button", { name: /Не хватает/ })).toBeDisabled();
  await expect(balance(page)).toHaveText("0 P");
  await page.getByRole("button", { name: "Продать карту", exact: true }).click();
  await expect(sellables(page)).toHaveCount(0);
});

test("listing reserves one Foil and cancellation restores that serial", async ({ page }) => {
  await seedSave(page, { ownedCards: [ice(42, true)] });
  await page.goto("/#/market", { waitUntil: "domcontentloaded" });
  await sell(page, 42);
  await page.getByLabel("Стартовая Premium-ставка").fill("101");
  await page.getByLabel(/Мгновенная покупка/).fill("100");
  await page.getByRole("button", { name: "Выставить на аукцион" }).click();
  await expect(page.locator(".marketNotice")).toContainText("выше стартовой ставки");

  await page.getByLabel(/Мгновенная покупка/).fill("200");
  const estimate = page.locator(".marketEstimate");
  const feeRate = Number.parseInt(await valueFor(estimate, "Комиссия при продаже").innerText(), 10);
  expect(premium(await valueFor(estimate, "При продаже по старту").innerText())).toBe(101 - Math.ceil(101 * feeRate / 100));
  await page.getByRole("button", { name: "Выставить на аукцион" }).click();
  const row = page.locator(".auctionRow").filter({ hasText: serialLabel(42) });
  await expect(row.getByText("FOIL", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Продать карту", exact: true }).click();
  await expect(sellables(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Мои аукционы" }).click();
  await row.getByRole("button", { name: "Снять лот" }).click();
  await expect(row.getByText("Отменено")).toBeVisible();
  await page.reload({ waitUntil: "domcontentloaded" });
  await expectReturnedOnce(page, 42);
  await expect(sellables(page).getByText("FOIL", { exact: true })).toBeVisible();
});

test("timed-out listing returns its card exactly once with no Premium movement", async ({ page }) => {
  await page.clock.install({ time: start });
  await seedSave(page, { ownedCards: [ice(3)], premium: 42 });
  await page.goto("/#/market", { waitUntil: "domcontentloaded" });
  await sell(page, 3);
  await page.getByLabel("Длительность").selectOption("1");
  await page.getByRole("button", { name: "Выставить на аукцион" }).click();
  const row = page.locator(".auctionRow").filter({ hasText: serialLabel(3) });
  await expect(row.getByText("Ожидает ставку")).toBeVisible();
  await page.clock.fastForward(61_000);
  await expect(row.getByText("Не продано")).toBeVisible();
  await row.getByRole("button", { name: "Вернуть карту" }).click();
  await expect(row.getByText("Карта возвращена")).toBeVisible();
  await expect(row.getByRole("button", { name: "Вернуть карту" })).toHaveCount(0);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expectReturnedOnce(page, 3);
  await expect(balance(page)).toHaveText("42 P");
});

test("a previously sold lot pays its displayed net proceeds once", async ({ page }) => {
  const gross = 101;
  await seedSave(page, {
    premium: 7,
    auctionListings: [{ ...listing(1), status: "sold", bidCount: 1, currentBid: gross, salePrice: gross }],
  });
  await page.goto("/#/market", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Мои аукционы" }).click();
  const row = page.locator(".auctionRow").filter({ hasText: serialLabel(1) });
  const line = row.locator(".auctionPayoutLine");
  const net = premium(await line.locator("strong").innerText());
  const fee = Number((await line.innerText()).match(/комиссия (\d+) P/u)![1]);
  expect(fee).toBeGreaterThan(0);
  expect(net + fee).toBe(gross);
  await row.getByRole("button", { name: "Получить Premium" }).click();
  await expect(row.getByText("Выплачено")).toBeVisible();
  expect(premium(await balance(page).innerText())).toBe(7 + net);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Мои аукционы" }).click();
  await expect(row.getByRole("button", { name: "Получить Premium" })).toHaveCount(0);
  expect(premium(await balance(page).innerText())).toBe(7 + net);
});

test("creating the 61st listing keeps the oldest unclaimed card recoverable", async ({ page }) => {
  await page.clock.install({ time: start });
  await seedSave(page, {
    ownedCards: [ice(61)],
    auctionListings: Array.from({ length: 60 }, (_, index) => listing(60 - index)),
  });
  await page.goto("/#/market", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Мои аукционы" }).click();
  await expect(page.locator(".auctionRow")).toHaveCount(60);
  await expect(page.locator(".auctionRow").filter({ hasText: serialLabel(1) })).toHaveCount(1);
  await sell(page, 61);
  await page.getByRole("button", { name: "Выставить на аукцион" }).click();
  await page.getByRole("button", { name: "Мои аукционы" }).click();
  const oldest = page.locator(".auctionRow").filter({ hasText: serialLabel(1) });
  // A capacity limit may reject the new listing or return the oldest card automatically.
  if (await oldest.count()) await oldest.getByRole("button", { name: "Снять лот" }).click();
  await expectReturnedOnce(page, 1);
});

test("listing respects the maximum price advertised by its form before reserving a card", async ({ page }) => {
  await seedSave(page, { ownedCards: [ice(4)] });
  await page.goto("/#/market", { waitUntil: "domcontentloaded" });
  await sell(page, 4);
  const input = page.getByLabel("Стартовая Premium-ставка");
  const maximum = Number(await input.getAttribute("max"));
  expect(maximum).toBeGreaterThan(0);
  await input.fill(String(maximum + 1));
  await page.getByLabel(/Мгновенная покупка/).fill("");
  // Controls may clamp the value visibly on blur. Otherwise the invalid offer must be rejected.
  if (Number(await input.inputValue()) <= maximum) {
    await expect(input).toHaveValue(String(maximum));
    return;
  }
  const submit = page.getByRole("button", { name: "Выставить на аукцион" });
  if (await submit.isEnabled()) await submit.click();
  await page.getByRole("button", { name: "Мои аукционы" }).click();
  await expect(page.locator(".auctionRow").filter({ hasText: serialLabel(4) })).toHaveCount(0);
  await expectReturnedOnce(page, 4);
});
