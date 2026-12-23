// Switching players, from the popup and from the switcher in the page, against the
// fake Autodarts of fixtures.ts, which fails every test that sends a refresh token
// a second time.
import type { Frame, Page } from "@playwright/test";
import {
  SESSION_KEY,
  SIGN_IN_ORIGIN,
  SIGN_IN_PATH,
} from "../../src/autodarts.ts";
import { PLAY_URL } from "../../src/tabs.ts";
import { ALICE, BOB, CAROL, expect, expectPlayer, test } from "./fixtures.ts";

const SIGN_IN_PAGE = `${SIGN_IN_ORIGIN}${SIGN_IN_PATH}`;

test("a tap switches A to B and back, with the session of each kept fresh", async ({
  autodarts,
  display,
}) => {
  const page = await display.openAutodarts();
  const popup = await display.saveAccounts(page, [ALICE, BOB]);

  const renewals = autodarts.count("refresh", ALICE);
  await popup.tap(ALICE);
  await popup.expectAccounts([ALICE, BOB], ALICE);
  await expectPlayer(page, ALICE);
  // The extension renewed Alice's parked session, and the page renewed it again as it
  // started with it: each token went to Autodarts once.
  expect(autodarts.count("refresh", ALICE)).toBe(renewals + 2);

  await popup.tap(BOB);
  await popup.expectAccounts([ALICE, BOB], BOB);
  await expectPlayer(page, BOB);

  await popup.tap(ALICE);
  await expectPlayer(page, ALICE);
  // Every player still has one session, the parked one and the one in the page.
  expect(autodarts.sessionsOf(ALICE)).toBe(1);
  expect(autodarts.sessionsOf(BOB)).toBe(1);
});

test("a session signed in right in the page goes to the tile of its own account at the next tap", async ({
  display,
}) => {
  const page = await display.openAutodarts();
  const popup = await display.saveAccounts(page, [ALICE, BOB, CAROL]);

  // Carol plays. In the page itself, someone signs out and signs in as Alice, and the
  // extension hears nothing of it.
  await page.evaluate(
    (key) => window.localStorage.removeItem(key),
    SESSION_KEY,
  );
  await page.reload();
  await display.signIn(page, ALICE);

  await popup.tap(BOB);
  await expectPlayer(page, BOB);
  await popup.expectAccounts([ALICE, BOB, CAROL], BOB);
  // Carol's tile says the truth: her session left with the sign-out in the page.
  await expect(popup.tile(CAROL).locator(".chip")).toHaveText(
    display.t("needsSignIn"),
  );

  // Alice's tile plays Alice, with the session from the page.
  await popup.tap(ALICE);
  await expectPlayer(page, ALICE);
  await popup.expectAccounts([ALICE, BOB, CAROL], ALICE);
});

test("a saved player who signs in right on the page while nobody plays keeps that session at the next tap", async ({
  autodarts,
  display,
}) => {
  const page = await display.openAutodarts();
  const popup = await display.saveAccounts(page, [ALICE, BOB]);
  // Bob signs out on the page, so nobody plays, and signs in there again himself.
  await page.evaluate(
    (key) => window.localStorage.removeItem(key),
    SESSION_KEY,
  );
  await page.reload();
  await expectPlayer(page, null);
  await popup.reopen();
  await expect(popup.tile(BOB).locator(".chip")).toHaveText(
    display.t("needsSignIn"),
  );
  await display.signIn(page, BOB);

  await popup.tap(ALICE);
  await expectPlayer(page, ALICE);
  await popup.expectAccounts([ALICE, BOB], ALICE);
  await expect(popup.tile(BOB).locator(".chip")).toBeHidden();
  await popup.tap(BOB);
  await expectPlayer(page, BOB);
  expect(autodarts.sessionsOf(ALICE)).toBe(1);
});

test("a player who signed out on the page while the popup was open has to sign in again after the next tap", async ({
  display,
}) => {
  const page = await display.openAutodarts();
  const popup = await display.saveAccounts(page, [ALICE, BOB]);
  await page.evaluate(
    (key) => window.localStorage.removeItem(key),
    SESSION_KEY,
  );
  await page.reload();
  await expectPlayer(page, null);

  await popup.tap(ALICE);
  await expectPlayer(page, ALICE);
  // Without a session and a password, Bob's tile would only fail at the next tap.
  await expect(popup.tile(BOB).locator(".chip")).toHaveText(
    display.t("needsSignIn"),
  );
});

test("a switch reloads every other Autodarts tab with the new player", async ({
  display,
}) => {
  const first = await display.openAutodarts();
  const popup = await display.saveAccounts(first, [ALICE, BOB]);
  const second = await display.openAutodarts();
  await expectPlayer(second, BOB);

  await popup.tap(ALICE);
  await expectPlayer(first, ALICE);
  await expectPlayer(second, ALICE);
});

test("a double tap switches once", async ({ autodarts, display }) => {
  const page = await display.openAutodarts();
  const popup = await display.saveAccounts(page, [ALICE, BOB]);
  const renewals = autodarts.count("refresh", ALICE);

  await popup.tile(ALICE).locator(".tile").dblclick();
  await popup.ready();
  await expectPlayer(page, ALICE);
  expect(autodarts.count("refresh", ALICE)).toBe(renewals + 2);
});

test("taps in two popups at once wait for each other and spend no token twice", async ({
  autodarts,
  display,
}) => {
  const page = await display.openAutodarts();
  const popup = await display.saveAccounts(page, [ALICE, BOB]);
  const other = await display.popup();
  const renewals = autodarts.count("refresh", ALICE);

  await Promise.all([popup.tap(ALICE), other.tap(ALICE)]);
  await expectPlayer(page, ALICE);
  await popup.reopen();
  await popup.expectAccounts([ALICE, BOB], ALICE);
  // The second tap found Alice playing and sent nothing.
  expect(autodarts.count("refresh", ALICE)).toBe(renewals + 2);
});

test("a tap on a page that has just started brings the player on, also over a slow network", async ({
  autodarts,
  display,
  server,
}) => {
  const page = await display.openAutodarts();
  const popup = await display.saveAccounts(page, [ALICE, BOB]);
  await page.evaluate(
    (key) => window.localStorage.removeItem(key),
    SESSION_KEY,
  );
  await page.reload({ waitUntil: "commit" });
  // The page after the switch arrives only once the code of this one has started. That one
  // must not find the session of Alice: it would renew it and be gone before it has the
  // answer, and the next page would send the same token again.
  server.pageDelay = 1000;

  await popup.tap(ALICE);
  await expectPlayer(page, ALICE);
  expect(autodarts.sessionsOf(ALICE)).toBe(1);
});

test("a switch during a match asks first and spends no token on a no", async ({
  autodarts,
  display,
}) => {
  const page = await display.openAutodarts();
  const popup = await display.saveAccounts(page, [ALICE, BOB]);
  await page.goto("https://play.autodarts.com/matches/0f6d4c2e");
  await expectPlayer(page, BOB);
  const renewals = autodarts.count("refresh", ALICE);

  const dialog = popup.page.locator("dialog.confirm");
  await popup.tile(ALICE).locator(".tile").click();
  await expect(dialog).toContainText(display.t("matchTitle"));
  await dialog.getByRole("button", { name: display.t("matchCancel") }).click();
  await popup.ready();
  await popup.expectAccounts([ALICE, BOB], BOB);
  expect(autodarts.count("refresh", ALICE)).toBe(renewals);

  await popup.tile(ALICE).locator(".tile").click();
  await dialog.getByRole("button", { name: display.t("matchConfirm") }).click();
  await popup.ready();
  await expectPlayer(page, ALICE);
});

test("the switcher in the page switches players on a display without a toolbar", async ({
  display,
}) => {
  const page = await display.openAutodarts();
  const popup = await display.saveAccounts(page, [ALICE, BOB]);
  await popup.page.close();

  const switcher = await display.openSwitcher(page);
  await expect(switcher.locator("#profiles .profile.active .name")).toHaveText(
    BOB.name,
  );
  await switcher
    .locator("#profiles .profile .tile")
    .filter({ hasText: ALICE.name })
    .click();
  await expectPlayer(page, ALICE);
});

/** The frame of the open switcher, which a change of fullscreen loads anew. */
async function switcherOf(page: Page): Promise<Frame> {
  const find = () =>
    page
      .frames()
      .find(
        (frame) =>
          URL.canParse(frame.url()) &&
          new URL(frame.url()).pathname.endsWith("/switcher.html"),
      );
  await expect.poll(() => find() !== undefined).toBe(true);
  const switcher = find() as Frame;
  await expect(switcher.locator("#profiles .tile").first()).toBeVisible();
  return switcher;
}

test("the open switcher takes taps when the page goes into fullscreen and out of it", async ({
  display,
}) => {
  const page = await display.openAutodarts();
  const popup = await display.saveAccounts(page, [ALICE, BOB]);
  await popup.page.close();
  await page.evaluate(() => {
    const board = document.createElement("section");
    board.id = "board";
    document.body.append(board);
  });
  const board = page.locator("#board");
  await display.openSwitcher(page);
  await expect(board).toHaveJSProperty("inert", true);

  // The page shows an element in fullscreen that the open switcher made inert. Chrome
  // grants it only to the tab in front, which may be another one since the popup closed.
  await page.bringToFront();
  await board.evaluate((element) => element.requestFullscreen());
  await expect(board).toHaveJSProperty("inert", false);
  const manage = (await switcherOf(page)).locator("#manage");
  await manage.click();
  await expect(manage).toHaveAttribute("aria-pressed", "true");

  // Out of fullscreen, the page behind the switcher takes no tap, as before.
  await page.evaluate(() => document.exitFullscreen());
  await expect(board).toHaveJSProperty("inert", true);
  await (await switcherOf(page))
    .locator("#profiles .profile .tile")
    .filter({ hasText: ALICE.name })
    .click();
  await expectPlayer(page, ALICE);
});

test.describe("in a browser that keeps the pages that a person left", () => {
  test.use({ keepsPages: true });

  test("a page that comes back shows the player of now, not the one from before the switch", async ({
    display,
  }) => {
    const page = await display.openAutodarts();
    const popup = await display.saveAccounts(page, [ALICE, BOB]);
    await expectPlayer(page, BOB);

    // The tab goes to another page, and Alice comes on in a new one meanwhile.
    await page.goto(SIGN_IN_PAGE);
    await popup.tap(ALICE);
    await expectPlayer(await display.openedAutodarts(), ALICE);

    // The browser shows the page of Bob again without a load.
    await page.evaluate(() => window.history.back());
    await expect
      .poll(() => new URL(page.url()).host)
      .toBe(new URL(PLAY_URL).host);
    await expectPlayer(page, ALICE);
  });
});
