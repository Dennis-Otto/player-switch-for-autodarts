// The line at the board (decision 0423): the players line up with a tap on each tile, in
// the switcher on the page, and one tap brings the next one on, against the fake Autodarts
// of fixtures.ts, which fails every test that sends a refresh token a second time.
import { ALICE, BOB, CAROL, expect, expectPlayer, test } from "./fixtures.ts";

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
