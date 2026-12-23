// The line at the board (decision 0423): the players line up with a tap on each tile, in
// the switcher on the page, and one tap brings the next one on, against the fake Autodarts
// of fixtures.ts, which fails every test that sends a refresh token a second time.
import type { Frame, Page } from "@playwright/test";
import { type Account, FakeAutodarts } from "./fake/autodarts.ts";
import {
  ALICE,
  BOB,
  test as base,
  buttonCorner,
  CAROL,
  type Display,
  expect,
  expectPlayer,
} from "./fixtures.ts";

const DAVE: Account = {
  id: "dave-id",
  username: "dave",
  name: "Dave",
  password: "dave-password",
};

const test = base.extend({
  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads the fixtures that a fixture needs from its first argument.
  autodarts: async ({}, use) => {
    const autodarts = new FakeAutodarts([ALICE, BOB, CAROL, DAVE]);
    await use(autodarts);
    expect(
      autodarts.reused,
      "refresh tokens that reached Autodarts a second time",
    ).toEqual([]);
  },
});

/** Lines players up in the popup or the switcher, one after the other. */
async function lineUp(players: Page | Frame, ...accounts: Account[]) {
  await players.locator("#line").click();
  for (const [index, { name }] of accounts.entries()) {
    await players.locator("#profiles .tile").filter({ hasText: name }).click();
    await expect(players.locator(".profile.in-line .chip.line")).toHaveCount(
      index + 1,
    );
  }
  await players.locator("#line-done").click();
}

/** Expects this player to be next, with these behind them, in order. */
async function expectNext(
  players: Page | Frame,
  display: Display,
  next: Account,
  behind: string,
) {
  await expect(players.locator("#next-name")).toHaveText(next.name);
  await expect(players.locator("#next-behind")).toHaveText(
    display.t("nextBehind", behind),
  );
}

test("the players line up in the switcher, and the line goes round with each turn", async ({
  display,
}) => {
  const page = await display.openAutodarts();
  const popup = await display.saveAccounts(page, [ALICE, BOB, CAROL]);
  await popup.page.close();
  await expectPlayer(page, CAROL);

  const switcher = await display.openSwitcher(page);
  const tileOf = (name: string) =>
    switcher.locator("#profiles .tile").filter({ hasText: name });
  await switcher.locator("#line").click();
  await tileOf(BOB.name).click();
  await expect(switcher.locator("#status")).toHaveText(
    display.t("lineWaits", BOB.name, "1"),
  );
  await tileOf(ALICE.name).click();
  await expect(tileOf(ALICE.name).locator(".chip")).toHaveText(
    display.t("linePlace", "2"),
  );
  // A tap while the players line up switches nobody.
  await switcher.locator("#line-done").click();
  await expectPlayer(page, CAROL);
  await expect(switcher.locator("#next-name")).toHaveText(BOB.name);

  // Bob plays, which reloads the page; Carol, who played, waits behind Alice now.
  await switcher.locator("#play-next").click();
  await expectPlayer(page, BOB);
  const next = await display.popup();
  await expect(next.page.locator("#next-name")).toHaveText(ALICE.name);
  await expect(next.page.locator("#next-behind")).toHaveText(
    display.t("nextBehind", CAROL.name),
  );

  // Alice taps her own tile instead: that is her turn just the same.
  await next.tap(ALICE);
  await expectPlayer(page, ALICE);
  await expect(next.page.locator("#next-name")).toHaveText(CAROL.name);
  await expect(next.page.locator("#next-behind")).toHaveText(
    display.t("nextBehind", BOB.name),
  );
});

test("the winner stays on for the next match, and whoever has left is out of the line", async ({
  autodarts,
  display,
}) => {
  const page = await display.openAutodarts();
  const popup = await display.saveAccounts(page, [ALICE, BOB, CAROL, DAVE]);
  const origin = new URL(page.url()).origin;
  const players = popup.page;
  await lineUp(players, ALICE, BOB, CAROL);

  // Dave opens a lobby, Alice joins it, and nobody has won yet.
  await page.goto(`${origin}/lobby/${autodarts.openLobby(DAVE)}`);
  await expectPlayer(page, DAVE);
  await popup.reopen();
  await players.locator("#play-next").click();
  await popup.expectStatus(display.t("joinedLobby", ALICE.name));
  await expect(players.locator("#stays")).toBeHidden();

  // The match is over: Alice won, and stays on.
  await page.goto(`${origin}/`);
  await expectPlayer(page, DAVE);
  await popup.reopen();
  const winner = players.getByRole("button", {
    name: display.t("stayAs", ALICE.name),
  });
  await winner.click();
  await popup.expectStatus(display.t("staysOn", ALICE.name));
  await expect(winner).toHaveAttribute("aria-pressed", "true");
  await expectNext(players, display, BOB, CAROL.name);

  // Bob went home, so Carol comes on, and after her the winner is next, before Dave.
  await players.locator("#gone").click();
  await popup.expectStatus(display.t("lineLeft", BOB.name));
  await players.locator("#play-next").click();
  await expectPlayer(page, CAROL);
  await expectNext(players, display, ALICE, DAVE.name);
  const lobby = autodarts.openLobby(CAROL);
  await page.goto(`${origin}/lobby/${lobby}`);
  await expectPlayer(page, CAROL);
  await popup.reopen();
  await players.locator("#play-next").click();
  await popup.expectStatus(display.t("joinedLobby", ALICE.name));
  expect(autodarts.seatsOf(lobby)).toEqual([CAROL.id, ALICE.id]);
  await expect(players.locator("#next-name")).toHaveText(DAVE.name);
});

test("on the lobby of the next singles, the seat of whoever comes after both steps back", async ({
  autodarts,
  display,
}) => {
  const page = await display.openAutodarts();
  const popup = await display.saveAccounts(page, [ALICE, BOB, CAROL, DAVE]);
  const origin = new URL(page.url()).origin;
  const button = popup.page.locator("#play-next");
  const lobby = async () => {
    await page.goto(`${origin}/lobby/${autodarts.openLobby(DAVE)}`);
    await expectPlayer(page, DAVE);
    await popup.reopen();
  };
  await lineUp(popup.page, ALICE, BOB, CAROL);

  // Nobody knows yet how many play: the first lobby offers the seat to each one.
  await lobby();
  await button.click();
  await expectNext(popup.page, display, BOB, CAROL.name);
  await expect(button).toHaveText(display.t("joinLobby"));

  // Two sat in that one, so the next lobby is full with two as well.
  await lobby();
  await expect(button).toHaveText(display.t("joinLobby"));
  await button.click();
  await expect(popup.page.locator("#next-name")).toHaveText(CAROL.name);
  await expect(button).toHaveText(display.t("joinToo"));
  await expect(button).toHaveClass(/quiet/);
});

test("the next player whose session has ended signs in from the line, and has had their turn then", async ({
  autodarts,
  display,
}) => {
  const page = await display.openAutodarts();
  const popup = await display.saveAccounts(page, [ALICE, BOB, CAROL]);
  await lineUp(popup.page, ALICE, BOB);
  autodarts.end(ALICE);
  const playNext = popup.page.locator("#play-next");
  await playNext.click();
  await popup.expectStatus(display.t("switchSignIn", ALICE.name), true);
  await expectPlayer(page, CAROL);
  await expect(popup.page.locator("#next-warning")).toBeVisible();

  await expect(playNext).toHaveText(display.t("signInNow"));
  await playNext.click();
  await popup.expectStatus(display.t("signInWaiting", ALICE.name));
  await display.signIn(page, ALICE);
  await popup.reopen();
  await popup.expectAccounts([ALICE, BOB, CAROL], ALICE);
  await expectNext(popup.page, display, BOB, CAROL.name);

  // Alice has played: after Bob, it is Carol, and Alice waits behind her.
  await playNext.click();
  await expectPlayer(page, BOB);
  await expectNext(popup.page, display, CAROL, ALICE.name);
});

test("the line outlives a restart of the browser, and the page names the next player beside its button", async ({
  context,
  display,
  displayIn,
  launch,
}) => {
  const before = await display.openAutodarts();
  const popup = await display.saveAccounts(before, [ALICE, BOB, CAROL]);
  await lineUp(popup.page, ALICE, BOB);
  await context.close();

  const again = await displayIn(await launch());
  const page = await again.openAutodarts();
  await expectPlayer(page, CAROL);
  await expect.poll(() => buttonCorner(page)).toBe("bottom-right");
  // The name stands to the left of the button, in the same closed shadow root, and a tap
  // on it opens the players as well.
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  await page.mouse.click(width - 16 - 56 - 10 - 30, height - 16 - 28);
  const isSwitcher = (frame: Frame) => frame.url().includes("/switcher.html");
  await expect.poll(() => page.frames().some(isSwitcher)).toBe(true);
  const switcher = page.frames().find(isSwitcher) as Frame;
  await expectNext(switcher, again, ALICE, BOB.name);
});
