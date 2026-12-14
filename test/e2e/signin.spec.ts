// "Fill in sign-in": a click on the icon of the extension on the sign-in page of
// Autodarts, such as when darts-caller asks to be linked with a code, lets a tap fill
// in and send its form with a remembered password (decision 0384), against the fake
// Autodarts of fixtures.ts.
import { ALICE, BOB, expect, test } from "./fixtures.ts";

test.use({ iconClicks: true });

/** Where darts-caller sends a person to link it with the code of its device. */
const LINK = "/login?next=%2Flink%3Fuser_code%3DBCDF-GHJK";

test("a click on the icon on the sign-in page of Autodarts lets a tap fill it in with a remembered password", async ({
  autodarts,
  display,
}) => {
  const page = await display.openAutodarts();
  const popup = await display.saveAccounts(page, [ALICE, BOB]);
  await popup.manage();
  const bob = popup.tile(BOB);
  await bob.locator(".toggle-remember").click();
  await bob.locator(".cred-username").fill(BOB.username);
  await bob.locator(".cred-password").fill(BOB.password);
  await bob.locator(".remember [type=submit]").click();
  await popup.ready();
  await expect(popup.tile(BOB).locator(".toggle-remember")).toHaveText(
    display.t("forgetPassword"),
  );
  await popup.manage();
  const logins = autodarts.count("login", BOB);

  const signIn = await display.openSignIn(LINK);
  // Without a click on its icon, the extension can't see what the tab in front shows.
  await popup.reopen();
  await expect(
    popup.page.locator("#profiles .fill").filter({ visible: true }),
  ).toHaveCount(0);

  await display.clickIcon(signIn);
  await popup.reopen();
  // Only Bob, who plays on the page, has a remembered password.
  await expect(popup.tile(ALICE).locator(".fill")).toBeHidden();
  const fill = popup.tile(BOB).locator(".fill");
  await expect(fill).toHaveText(display.t("fillSignIn"));
  await expect(fill).toHaveAccessibleName(display.t("fillSignInAs", BOB.name));
  await expect(popup.page.locator("#fill-hint")).toBeHidden();

  await fill.click();
  // The popup closes after the fill, as it does over the page.
  await expect.poll(() => popup.page.isClosed()).toBe(true);

  // The page took Bob's sign-in from its form and went on to the link of the device,
  // which the person confirms there.
  await expect(signIn.locator("body")).toHaveAttribute("data-state", "linking");
  await expect(signIn.locator("#who")).toHaveText(BOB.name);
  await expect(signIn.locator("#code")).toHaveText("BCDF-GHJK");
  expect(autodarts.count("login", BOB)).toBe(logins + 1);
  // Autodarts Play plays on with Bob as it was, and so do the saved accounts.
  await expect(page.locator("#who")).toHaveText(BOB.name);
  const after = await display.popup();
  await after.expectAccounts([ALICE, BOB], BOB);
});

test("on the sign-in page, the popup says to remember a password first when no player has one", async ({
  display,
}) => {
  const page = await display.openAutodarts();
  const popup = await display.saveAccounts(page, [ALICE, BOB]);

  const signIn = await display.openSignIn(LINK);
  await display.clickIcon(signIn);
  await popup.reopen();

  await expect(popup.page.locator("#fill-hint")).toHaveText(
    display.t("fillNeedsPassword"),
  );
  await expect(popup.page.locator("#fill-hint")).toBeVisible();
  await expect(
    popup.page.locator("#profiles .fill").filter({ visible: true }),
  ).toHaveCount(0);
  await expect(signIn.locator("body")).toHaveAttribute("data-state", "sign-in");
});
