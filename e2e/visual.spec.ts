import type { Page } from "@playwright/test";
import { copy } from "./deck-data";
import { expect, seedSave, test } from "./fixtures";

async function ready(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].filter(img => img.loading !== "lazy").map(img => img.decode().catch(() => undefined)));
  });
}

async function freezeCss(page: Page, milliseconds: number) {
  await page.evaluate(time => {
    for (const animation of document.getAnimations()) {
      animation.pause();
      animation.currentTime = time;
    }
  }, milliseconds);
}

// Baselines intentionally use the same Chromium revision, browser scaling and font files in QA and CI.
test("home menu and news sprites", async ({ page }) => {
  await seedSave(page);
  await page.clock.setFixedTime(1795900000012);
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".coreMenuNewsDot[aria-current=true]")).toHaveAccessibleName("Новость 1");
  await ready(page);
  await expect(page).toHaveScreenshot("home.png");
});

test("shop, Foil inventory and market catalog", async ({ page }) => {
  await seedSave(page,{ coins:200, premium:100, ownedCards:[copy("ice",42,true),copy("energy_sword")] });
  await page.goto("/#/shop", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".packCard")).toHaveCount(6);
  await ready(page);
  await expect(page).toHaveScreenshot("shop.png");
  await page.getByRole("button",{name:"МОИ ПАКИ"}).click();
  await expect(page.locator(".invCardV2.hasFoil")).toHaveCount(1);
  await ready(page);
  await expect(page).toHaveScreenshot("foil-inventory.png");
  await page.goto("/#/market", { waitUntil: "domcontentloaded" });
  await page.getByPlaceholder("Название или коллекция").fill("Омега");
  await ready(page);
  await expect(page).toHaveScreenshot("market.png");
});

test("pass rail sprites and chest animation before and after loot", async ({ page }) => {
  const epoch = 1795900000012;
  await seedSave(page,{battlePassXp:1175});
  await page.clock.install({time:epoch});
  await page.clock.pauseAt(epoch+1000);
  await page.goto("/#/pass", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".fpTrackFill")).toBeVisible();
  await ready(page);
  await expect(page).toHaveScreenshot("pass.png");
  await page.locator(".fpRewardNode").nth(11).press("Enter");
  await page.evaluate(() => { Math.random = () => 0.9; });
  await page.locator(".fpClaimButton").press("Enter");
  await expect(page.locator(".fpChestLootBody")).toBeVisible();
  await expect(page.locator(".fpChestLootItem")).toHaveCount(0);
  await freezeCss(page,300);
  await expect(page.locator(".fpRevealPanel")).toHaveScreenshot("chest-opening.png",{animations:"allow"});
  await page.clock.runFor(1500);
  await expect(page.locator(".fpChestLootItem")).toBeVisible();
  await freezeCss(page,300);
  await expect(page.locator(".fpRevealPanel")).toHaveScreenshot("chest-loot.png",{animations:"allow"});
});

test("pack appears sealed, split and with the first card revealed", async ({ page }) => {
  const epoch = 1795900000012;
  await seedSave(page,{coins:80,settings:{sound:false,music:false}});
  await page.clock.install({time:epoch});
  await page.clock.pauseAt(epoch+1000);
  await page.goto("/#/shop", { waitUntil: "domcontentloaded" });
  await page.locator(".packCard").filter({hasText:"Обычный пак"}).getByText("КУПИТЬ И ОТКРЫТЬ").press("Enter");
  const pack = page.locator(".hpo-root");
  await expect(pack).toHaveClass(/phase-sealed/);
  await ready(page);
  await freezeCss(page,300);
  await expect(pack).toHaveScreenshot("pack-sealed.png",{animations:"allow"});
  await page.getByRole("button",{name:/Открыть бустер/}).press("Enter");
  await expect(pack).toHaveClass(/phase-opening/);
  await freezeCss(page,800);
  await expect(pack).toHaveScreenshot("pack-split.png",{animations:"allow"});
  await page.clock.runFor(1690);
  await expect(pack).toHaveClass(/phase-reveal/);
  await ready(page);
  await freezeCss(page,1650);
  await expect(pack).toHaveScreenshot("pack-card.png",{animations:"allow"});
});
