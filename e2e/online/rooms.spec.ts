import { expect, test, type Browser, type Page } from "@playwright/test";
import { battleDeck } from "../deck-data";
import { seedSave } from "../fixtures";

const server = "http://127.0.0.1:54321";
const app = "http://127.0.0.1:4175";
const runOnline = process.env.QA_ONLINE === "1";
test.skip(!runOnline, "Requires a disposable local Supabase with the game RPCs and three synthetic accounts.");

async function withPlayers(browser: Browser, count: number, run: (players: Page[]) => Promise<void>) {
  const key = process.env.QA_LOCAL_ANON_KEY;
  if (!key) throw new Error("Missing QA_LOCAL_ANON_KEY");
  const players = [];
  const users = new Set<string>();
  const contexts = [];
  try {
    for (let slot = 1; slot <= count; slot++) {
      const email = process.env["QA_PLAYER_" + slot + "_EMAIL"];
      const password = process.env["QA_PLAYER_" + slot + "_PASSWORD"];
      if (!email?.endsWith("@example.test") || !password) throw new Error("Expected synthetic @example.test player " + slot);
      const response = await fetch(server + "/auth/v1/token?grant_type=password", {
        method:"POST", redirect:"error",
        headers:{ apikey:key,"Content-Type":"application/json" }, body:JSON.stringify({ email,password }),
      });
      if (!response.ok) throw new Error("Local sign-in failed for player " + slot + ", HTTP " + response.status);
      const session = await response.json();
      if (!session.user?.id || users.has(session.user.id)) throw new Error("Distinct local users are required");
      users.add(session.user.id);
      const context = await browser.newContext({ serviceWorkers:"block", baseURL:app });
      contexts.push(context);
      await context.route(/^https?:/, route => {
        const origin = new URL(route.request().url()).origin;
        return origin === app || origin === server ? route.continue() : route.abort("blockedbyclient");
      });
      await context.routeWebSocket(/.*/, socket => {
        if (new URL(socket.url()).origin === server.replace("http:", "ws:")) socket.connectToServer();
        else socket.close();
      });
      const page = await context.newPage();
      await seedSave(page, { ...battleDeck(), playerName:"QA " + slot, settings:{sound:false,music:false} });
      await page.addInitScript(({ app, session }) => {
        if (location.origin === app && !localStorage.getItem("fraktum.supabase.auth"))
          localStorage.setItem("fraktum.supabase.auth", JSON.stringify(session));
      }, { app, session });
      players.push(page);
    }
    await run(players);
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
}

test("two authenticated clients join by code, mirror turns and recover after a disconnect", async ({ browser }) => {
  await withPlayers(browser,2,async ([host, guest]) => {
    await Promise.all([host,guest].map(page => page.goto("/#/match/online")));
    await host.getByRole("button",{ name:"СОЗДАТЬ КОМНАТУ" }).click();
    const invite = host.locator(".onlineFriendInvite strong");
    await expect(invite).toHaveText(/[A-Z0-9]{6}/);
    await guest.getByLabel("Код комнаты друга").fill(await invite.innerText());
    await guest.getByRole("button",{ name:"ПОДКЛЮЧИТЬСЯ" }).click();
    for (const page of [host,guest]) await expect(page.locator(".matchHeroPanel.is-player")).toBeVisible({timeout:30000});
    const dice = host.getByRole("button",{name:"Roll D20"});
    await expect(dice).toBeEnabled();
    await guest.context().setOffline(true);
    try {
      await dice.press("Enter");
      await expect(host.locator(".fraktumD20Readout")).toHaveText(/^\d+$/);
    } finally { await guest.context().setOffline(false); }
    await expect.poll(async () => [
      await host.locator(".fraktumD20Readout").innerText(), await guest.locator(".fraktumD20Readout").innerText(),
    ],{timeout:20000}).toEqual([expect.stringMatching(/^\d+$/),expect.stringMatching(/^\d+$/)]);
    await expect(guest.locator(".fraktumD20Readout")).toHaveText(await host.locator(".fraktumD20Readout").innerText());
    const roulette = host.locator(".fateRouletteOverlay");
    if (await roulette.count()) {
      await host.getByRole("button",{name:"КРУТИТЬ РУЛЕТКУ"}).click();
      await expect(guest.locator(".fateRouletteOverlay")).toHaveAttribute("data-stage","result",{timeout:15000});
      await expect(host.locator(".fateRouletteOverlay")).toHaveAttribute("data-stage","result");
      await expect(guest.locator(".fateRouletteResult h3")).toHaveText(await host.locator(".fateRouletteResult h3").innerText());
      await host.getByRole("button",{name:"ПРОДОЛЖИТЬ",exact:true}).click({timeout:25000});
    }
    for (const [a,b] of [[host,guest],[guest,host]]) {
      const hp = await a.locator(".matchHeroPanel.is-player").getAttribute("data-hp");
      await expect(b.locator(".matchHeroPanel.is-enemy")).toHaveAttribute("data-hp",hp!);
      const willCap = /WILL \d+\/(\d+)/.exec(await a.locator(".matchMobileHudSide.is-player b").textContent() ?? "")?.[1];
      expect(willCap).toBeTruthy();
      await expect(b.locator(".matchMobileHudSide.is-enemy small")).toContainText("WILL ?/" + willCap);
      await expect(b.locator(".enemyHandFan img").first()).toHaveAttribute("src","/cards/card-back.png");
    }
    await host.getByRole("button",{name:"Concede"}).click();
    await expect(guest.getByLabel("Match rewards")).toContainText("Victory rewards",{timeout:30000});
  });
});

test("three authenticated clients join one Triad and agree on actions and health", async ({ browser }) => {
  await withPlayers(browser,3,async ([host,guest,third]) => {
    const pages = [host,guest,third];
    await Promise.all(pages.map(page => page.goto("/#/match/triad/private")));
    await host.getByRole("button",{name:"СОЗДАТЬ КОМНАТУ"}).click();
    const invite = host.locator(".triad-lobby h2 strong");
    await expect(invite).toHaveText(/[A-F0-9]{6}/);
    const code = await invite.innerText();
    for (const page of [guest,third]) {
      await page.getByLabel("Код комнаты",{exact:true}).fill(code);
      await page.getByRole("button",{name:"ВОЙТИ",exact:true}).click();
    }
    for (const page of pages) await expect(page.locator(".triad-player-title")).toHaveCount(3,{timeout:30000});
    await guest.context().setOffline(true);
    try {
      await host.getByRole("button",{name:"БРОСИТЬ D20"}).click();
      await expect(host.locator(".triad-center-device small").first()).toHaveText(/D20: \d+/);
    } finally { await guest.context().setOffline(false); }
    const projection = async (page:Page) => {
      const center = await page.locator(".triad-center-device").textContent();
      const hp = await page.locator(".triad-player-title").allTextContents();
      return { center, hp:hp.sort() };
    };
    await expect(host.locator(".triad-center-device small").first()).toHaveText(/D20: \d+/);
    await expect.poll(() => projection(guest),{timeout:20000}).toEqual(await projection(host));
    await expect.poll(() => projection(third),{timeout:20000}).toEqual(await projection(host));
    for (const page of pages) await expect(page.locator(".triad-back img").first()).toHaveAttribute("src","/cards/card-back.png");
    const awakening = host.getByRole("button",{name:/ПРОБУЖДЕНИЕ/});
    if (await awakening.count()) await awakening.first().click();
    await host.getByRole("button",{name:"ЗАКОНЧИТЬ ХОД"}).click();
    await expect(guest.getByRole("button",{name:"БРОСИТЬ D20"})).toBeEnabled({timeout:20000});
    await expect(third.locator(".triad-center-device b")).toHaveText(await guest.locator(".triad-center-device b").innerText());
  });
});
