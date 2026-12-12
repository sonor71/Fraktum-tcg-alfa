import { battleDeck } from "./deck-data";
import { expect, readSave, seedSave, test } from "./fixtures";

test("the arena requires a complete deck for both offline modes", async ({ page }) => {
  await seedSave(page);
  await page.goto("/#/play", { waitUntil: "domcontentloaded" });
  for (const name of ["ИГРАТЬ", "ИГРАТЬ 1×1×1"]) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect(page.locator(".deckRoot")).toBeVisible();
    await page.goBack({ waitUntil: "domcontentloaded" });
  }
});

test("duel dice, turn timer, defeat rewards and pass XP persist once", async ({ page }) => {
  await seedSave(page, { ...battleDeck(), coins: 200, battlePassXp: 99, settings: { sound:false, music:false } });
  const launch = 1795900000022;
  await page.clock.install({ time: launch - 1000 });
  await page.clock.pauseAt(launch);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/#/play", { waitUntil: "domcontentloaded" });
  await page.getByRole("checkbox", { name:"ОБУЧЕНИЕ" }).uncheck();
  await page.getByRole("button", { name:"ИГРАТЬ", exact:true }).click();
  const clock = page.getByTestId("battle-clock");
  await expect(clock).toBeAttached();
  const start = await clock.textContent();
  await page.clock.runFor(4200);
  await expect.poll(() => clock.textContent()).not.toBe(start);
  await expect(page.locator(".enemyHandFan .enemyCardBack").first()).toBeAttached();
  const dice = page.getByRole("button", { name:"Roll D20" });
  await expect(dice).toBeEnabled({ timeout:12000 });
  // Preserve the seed from navigation while advancing application timers.
  await dice.press("Enter");
  await page.clock.runFor(1800);
  await expect(page.locator(".fraktumD20Readout")).toHaveText("15");
  const roulette = page.locator(".fateRouletteOverlay");
  await expect(roulette).toHaveAttribute("data-stage","awaitingSpin");
  await page.getByRole("button",{name:"КРУТИТЬ РУЛЕТКУ"}).press("Enter");
  await expect(roulette).toHaveAttribute("data-stage","spinning");
  await page.clock.runFor(550);
  await expect(roulette).toHaveAttribute("data-stage","result");
  await page.clock.runFor(16000);
  const confirm = roulette.getByRole("button",{name:"ПРОДОЛЖИТЬ",exact:true});
  if (await confirm.count()) await confirm.press("Enter");
  await expect(roulette).toHaveCount(0);
  await page.getByRole("button", { name:"Concede", exact:true }).press("Enter");
  await expect(page.getByLabel("Match rewards")).toContainText("Defeat rewards");
  const saved = await readSave(page);
  expect(saved.matchHistory).toHaveLength(1);
  expect(saved.battlePassXp).toBe(99 + saved.xp);
  expect(saved.coins).toBeGreaterThan(200);
  await page.goto("/#/pass", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".fpLevel strong")).toHaveText("УРОВЕНЬ 2");
  await page.reload({ waitUntil: "domcontentloaded" });
  expect(await readSave(page)).toMatchObject({ xp:saved.xp, coins:saved.coins, battlePassXp:saved.battlePassXp, matchHistory:saved.matchHistory });
});

test("triad starts with three players, charges will in a selected lane and passes initiative", async ({ page }) => {
  await seedSave(page,{ ...battleDeck(), playerName:"QA Pilot" });
  await page.clock.setFixedTime(1795900000012);
  await page.goto("/#/play", { waitUntil: "domcontentloaded" });
  await page.getByRole("button",{ name:"ИГРАТЬ 1×1×1" }).click();
  await expect(page.locator(".triad-player-title")).toHaveCount(3);
  await expect(page.locator(".triad-center-device b")).toHaveText("ХОД: QA Pilot");
  await expect(page.locator(".triad-rival-hand img").first()).toBeVisible();
  await page.getByRole("button",{ name:"БРОСИТЬ D20" }).click();
  await expect(page.locator(".triad-center-device small").first()).toHaveText(/D20: (?:[1-9]|1[0-9]|20)$/);
  const awakening = page.getByRole("button",{ name:/ПРОБУЖДЕНИЕ/ });
  if (await awakening.count()) await awakening.click();
  const will = page.locator(".triad-controls").getByText(/ВОЛЯ/);
  const initial = parseWill(await will.textContent());
  let placed = false;
  for (const card of await page.locator(".triad-hand-card:enabled").all()) {
    await card.click();
    const target = page.locator(".triad-bottom-field .triad-slot:enabled").first();
    if (await target.count()) {
      await target.click();
      placed = true;
      break;
    }
  }
  expect(placed, "Seeded hand can target at least one legal lane").toBe(true);
  await expect.poll(async () => parseWill(await will.textContent())).toBeLessThan(initial);
  await page.getByRole("button",{ name:"ЗАКОНЧИТЬ ХОД" }).click();
  await expect(page.locator(".triad-center-device b")).toHaveText("ХОД: Бот II");
});

function parseWill(text: string | null) {
  return Number(/ВОЛЯ (\d+)\//.exec(text ?? "")?.[1]);
}
