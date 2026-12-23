// What the extension does when a session has died or no Autodarts tab is open,
// against the fake Autodarts of fixtures.ts.
import { SESSION_KEY } from "../../src/autodarts.ts";
import { ALICE, BOB, expect, expectPlayer, test } from "./fixtures.ts";

test("a remembered password signs an account back in when its parked session has died", async ({
  autodarts,
  display,
}) => {
  const page = await display.openAutodarts();
  const popup = await display.saveAccounts(page, [ALICE, BOB]);

  await popup.manage();
  const alice = popup.tile(ALICE);
  await alice.locator(".toggle-remember").click();
  await alice.locator(".cred-username").fill(ALICE.username);
  await alice.locator(".cred-password").fill(ALICE.password);
  await alice.locator(".remember [type=submit]").click();
  await popup.ready();
  await expect(popup.tile(ALICE).locator(".toggle-remember")).toHaveText(
    display.t("forgetPassword"),
  );
  await popup.manage();
  // Remembering signed Alice in once to check the password; she keeps that session.
  expect(autodarts.count("login", ALICE)).toBe(2);
  expect(autodarts.sessionsOf(ALICE)).toBe(1);

  autodarts.end(ALICE);
  await popup.tap(ALICE);
  await expectPlayer(page, ALICE);
  await popup.expectAccounts([ALICE, BOB], ALICE);
  expect(autodarts.count("login", ALICE)).toBe(3);
});

test("Remember password refuses a wrong password and the sign-in of another account at once", async ({
  autodarts,
  display,
}) => {
  const page = await display.openAutodarts();
  const popup = await display.saveAccounts(page, [ALICE, BOB]);

  await popup.manage();
  await popup.tile(ALICE).locator(".toggle-remember").click();
  const form = popup.tile(ALICE).locator(".remember");
  await form.locator(".cred-username").fill(ALICE.username);
  await form.locator(".cred-password").fill(`${ALICE.password}-typo`);
  await form.locator("[type=submit]").click();
  await popup.expectStatus(display.t("rememberRefused"), true);
  // The form opens again with the username, so only the password is typed anew.
  await expect(popup.tile(ALICE).locator(".remember")).toBeVisible();
  await expect(form.locator(".cred-username")).toHaveValue(ALICE.username);
  await expect(form.locator(".cred-password")).toHaveValue("");
  await expect(form.locator(".cred-password")).toBeFocused();

  await form.locator(".cred-username").fill(BOB.username);
  await form.locator(".cred-password").fill(BOB.password);
  await form.locator("[type=submit]").click();
  await popup.expectStatus(display.t("rememberOtherAccount", ALICE.name), true);
  await expect(popup.tile(ALICE).locator(".toggle-remember")).toHaveText(
    display.t("rememberPassword"),
  );
  // The session of Bob's sign-in ended at once; Bob plays on the page as before.
  expect(autodarts.sessionsOf(BOB)).toBe(1);
  await popup.manage();
  await popup.expectAccounts([ALICE, BOB], BOB);
  await expectPlayer(page, BOB);
});

test("the form of Remember password shows the password on a tap, asks for what is missing and forgets what was typed as it closes", async ({
  autodarts,
  display,
}) => {
  const page = await display.openAutodarts();
  const popup = await display.saveAccounts(page, [ALICE]);
  const signIns = autodarts.count("login", ALICE);

  await popup.manage();
  const tile = popup.tile(ALICE);
  const toggle = tile.locator(".toggle-remember");
  const form = tile.locator(".remember");
  const username = form.locator(".cred-username");
  const password = form.locator(".cred-password");
  const show = form.locator(".show-password");
  const save = form.locator("[type=submit]");
  await toggle.click();

  // The form has the username of the tile, so only the password is left to type.
  await expect(username).toHaveValue(ALICE.username);
  await expect(password).toBeFocused();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  // Nothing is sent while a field is empty: the focus goes to the one that is missing. A
  // username of blanks is an empty one.
  await save.click();
  await expect(password).toBeFocused();
  await username.fill("   ");
  await password.fill(ALICE.password);
  await save.click();
  await expect(username).toBeFocused();
  expect(autodarts.count("login", ALICE)).toBe(signIns);

  // The field hides what is typed until a tap shows it, and a second tap hides it again.
  await password.fill(ALICE.password);
  await expect(password).toHaveAttribute("type", "password");
  await expect(show).toHaveText(display.t("showPassword"));
  await expect(show).toHaveAttribute("aria-pressed", "false");
  await show.click();
  await expect(password).toHaveAttribute("type", "text");
  await expect(password).toHaveValue(ALICE.password);
  await expect(show).toHaveAttribute("aria-pressed", "true");
  await show.click();
  await expect(password).toHaveAttribute("type", "password");

  // Each way to close the form forgets what was typed, for the next person here.
  const manage = popup.page.locator("#manage");
  for (const close of [
    () => form.locator(".cancel-remember").click(),
    () => toggle.click(),
    async () => {
      await manage.click();
      await manage.click();
    },
  ]) {
    await username.fill("someone else");
    await password.fill(ALICE.password);
    if ((await show.getAttribute("aria-pressed")) === "false") {
      await show.click();
    }
    await close();
    await expect(form).toBeHidden();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    await expect(username).toHaveValue(ALICE.username);
    await expect(password).toHaveValue("");
    await expect(password).toHaveAttribute("type", "password");
    await expect(show).toHaveAttribute("aria-pressed", "false");
  }
  expect(autodarts.count("login", ALICE)).toBe(signIns);
});

test("an account whose session has died and that remembers no password has to sign in again", async ({
  autodarts,
  display,
}) => {
  const page = await display.openAutodarts();
  const popup = await display.saveAccounts(page, [ALICE, BOB]);

  autodarts.end(ALICE);
  await popup.tap(ALICE);
  await popup.expectStatus(display.t("switchSignIn", ALICE.name), true);
  await expect(popup.tile(ALICE).locator(".chip")).toHaveText(
    display.t("needsSignIn"),
  );
  // Bob plays on.
  await popup.expectAccounts([ALICE, BOB], BOB);
  await expectPlayer(page, BOB);

  // "Sign in now" below her tile signs the page out, and her sign-in is saved by itself.
  await expect(popup.tile(BOB).locator(".sign-in")).toBeHidden();
  await popup.tile(ALICE).locator(".sign-in").click();
  await popup.ready();
  await popup.expectStatus(display.t("signInWaiting", ALICE.name));
  await expectPlayer(page, null);
  // The notice still says who signs in once the popup closed and opened again.
  await popup.reopen();
  await expect(popup.page.locator("#adding p")).toHaveText(
    display.t("addingFor", ALICE.name),
  );
  await display.signIn(page, ALICE);
  await popup.reopen();
  await popup.expectAccounts([ALICE, BOB], ALICE);
  await expect(popup.tile(ALICE).locator(".sign-in")).toBeHidden();
  // Bob's session was parked meanwhile, so a tap brings him back.
  await popup.tap(BOB);
  await expectPlayer(page, BOB);
  expect(autodarts.sessionsOf(BOB)).toBe(1);
});

test("an account that remembers its password and signs out on the page stays ready, and a tap signs it in", async ({
  autodarts,
  display,
}) => {
  const page = await display.openAutodarts();
  const popup = await display.saveAccounts(page, [ALICE, BOB]);

  // Bob plays and remembers his password.
  await popup.manage();
  const bob = popup.tile(BOB);
  await bob.locator(".toggle-remember").click();
  await bob.locator(".cred-username").fill(BOB.username);
  await bob.locator(".cred-password").fill(BOB.password);
  await bob.locator(".remember [type=submit]").click();
  await popup.ready();
  await popup.manage();
  // Remembering signed Bob in once to check the password; he plays, so the page keeps
  // its own session.
  expect(autodarts.count("login", BOB)).toBe(2);

  // In the page itself, someone signs out.
  await page.evaluate(
    (key) => window.localStorage.removeItem(key),
    SESSION_KEY,
  );
  await page.reload();
  await popup.reopen();

  // Nothing tried his password yet, so his tile doesn't ask for a sign-in.
  await popup.expectAccounts([ALICE, BOB], null);
  await expect(popup.tile(BOB).locator(".chip")).toBeHidden();
  await popup.tap(BOB);
  await expectPlayer(page, BOB);
  await popup.expectAccounts([ALICE, BOB], BOB);
  // The tap signed him in with his remembered password.
  expect(autodarts.count("login", BOB)).toBe(3);
});

test("with no Autodarts tab, Open Autodarts opens one", async ({ display }) => {
  const page = await display.openAutodarts();
  const popup = await display.saveAccounts(page, [ALICE]);
  await page.close();

  await popup.reopen();
  const open = popup.page.getByRole("button", { name: display.t("openPage") });
  await expect(open).toBeVisible();
  await open.click();
  await expectPlayer(await display.openedAutodarts(), ALICE);
  await popup.ready();
  await expect(open).toBeHidden();
});

test("with no Autodarts tab, a tap opens Autodarts and switches there", async ({
  display,
}) => {
  const page = await display.openAutodarts();
  const popup = await display.saveAccounts(page, [ALICE, BOB]);
  await page.close();

  await popup.reopen();
  // The tap waits until the page that the extension opened has started.
  await popup.tap(ALICE, 20_000);
  await expectPlayer(await display.openedAutodarts(), ALICE);
  await popup.expectAccounts([ALICE, BOB], ALICE);
});
