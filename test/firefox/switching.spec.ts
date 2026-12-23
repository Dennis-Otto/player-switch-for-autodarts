// The extension in a real Firefox: installed as a temporary add-on, it has its access
// to the Autodarts sites, saves two accounts and switches between them, from the popup
// and from the switcher in the page, against the fake Autodarts of the end-to-end
// tests (display.ts). It skips without a Firefox on this computer, other than in the
// CI.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { Page } from "puppeteer-core";
import { type Account, ALICE, BOB, CAROL } from "../e2e/fake/autodarts.ts";
import {
  buttonCorner,
  buttonShows,
  expectPlayer,
  inFirefox,
  skip,
  until,
} from "./display.ts";

/** The manifest of the extension: its version and the Autodarts sites that it asks for. */
const MANIFEST = JSON.parse(
  readFileSync(
    new URL("../../extension/manifest.json", import.meta.url),
    "utf8",
  ),
) as { version: string; host_permissions: string[] };

/** The Autodarts sites that the manifest asks access to: the page and its API. */
const SITES = MANIFEST.host_permissions;

/**
 * Presses Enter until the page plays this account: the first press may come before
 * the switcher has drawn its tiles and focused the first one.
 */
async function switchWithEnter(page: Page, account: Account): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    await page.keyboard.press("Enter");
    try {
      await expectPlayer(page, account, 2_000);
      return;
    } catch (error) {
      if (attempt === 5) {
        throw error;
      }
    }
  }
}

test(
  "the install grants the access to the Autodarts sites, with nothing to allow",
  { skip },
  inFirefox(async (display) => {
    // Firefox lists this access on the add-on's page in about:addons, under
    // Permissions and data, as switches that a person can turn off; without it, the
    // page gets no button and no sign-in is saved. As about:debugging loads the
    // add-on, Firefox turns them on by itself, as the README says.
    const popup = await display.popup();
    const granted = await popup.page.evaluate(() =>
      chrome.permissions.getAll(),
    );
    assert.deepEqual([...(granted.origins ?? [])].sort(), [...SITES].sort());
  }),
);

test(
  "the popup shows which version runs, from the manifest as Firefox reads it",
  { skip },
  inFirefox(async (display) => {
    // The switcher in the page shows it the same way, from the same code; its frame
    // is out of WebDriver BiDi's reach in Firefox (display.ts).
    const popup = await display.popup();
    const shown = await popup.page.evaluate(
      () => document.querySelector("footer #version")?.textContent,
    );
    assert.equal(shown, `Player Switch ${MANIFEST.version}`);
  }),
);

test(
  "a tap in the popup switches A to B and back, with the session of each kept fresh",
  { skip },
  inFirefox(async (display, autodarts) => {
    const page = await display.openAutodarts();
    const popup = await display.saveAccounts(page, [ALICE, BOB]);

    const renewals = autodarts.count("refresh", ALICE);
    await popup.tap(ALICE);
    await popup.expectAccounts([ALICE, BOB], ALICE);
    await expectPlayer(page, ALICE);
    // The extension renewed Alice's parked session, and the page renewed it again as
    // it started with it: each token went to Autodarts once.
    assert.equal(autodarts.count("refresh", ALICE), renewals + 2);

    await popup.tap(BOB);
    await popup.expectAccounts([ALICE, BOB], BOB);
    await expectPlayer(page, BOB);
    assert.equal(autodarts.sessionsOf(ALICE), 1);
    assert.equal(autodarts.sessionsOf(BOB), 1);
  }),
);

test(
  "the players line up for the board, and Play now brings the next one on",
  { skip },
  inFirefox(async (display) => {
    const page = await display.openAutodarts();
    const popup = await display.saveAccounts(page, [ALICE, BOB, CAROL]);
    const tap = (selector: string) =>
      popup.page.evaluate((wanted) => {
        document.querySelector<HTMLElement>(wanted)?.click();
      }, selector);
    const next = () =>
      popup.page.evaluate(() =>
        document.querySelector("#next")?.checkVisibility()
          ? document.querySelector("#next-who strong")?.textContent
          : null,
      );
    await tap("#line");
    for (const { id } of [ALICE, BOB]) {
      await tap(`[data-id="${id}"] .tile`);
      await until(
        () =>
          popup.page.evaluate(
            (wanted) =>
              document.querySelector(`[data-id="${wanted}"].in-line`) !== null,
            id,
          ),
        `${id} waits`,
      );
    }
    await tap("#line-done");
    assert.equal(await next(), ALICE.name);
    await tap("#play-next");
    await expectPlayer(page, ALICE);
    await until(async () => (await next()) === BOB.name, "Bob is next");
  }),
);

test(
  "the switcher in the page switches players on a display without a toolbar",
  { skip },
  inFirefox(async (display) => {
    const page = await display.openAutodarts();
    const popup = await display.saveAccounts(page, [ALICE, BOB]);
    await popup.page.close();

    // The button sits in the bottom right corner, in a closed shadow root that no
    // selector reaches, so the test taps where it shows, as a finger does.
    await until(() => buttonShows(page), "the page shows its button", 15_000);
    await page.mouse.click(buttonCorner.x, buttonCorner.y);

    // The switcher is an extension page in a frame, which WebDriver BiDi doesn't
    // reach in Firefox (display.ts). It gives the first tile, Alice's, the focus once
    // the tiles are there, so the test switches with the keyboard, as a keyboard
    // player does: Enter on that tile.
    await page.waitForFunction(
      () => document.activeElement?.localName === "player-switch-ui",
      { timeout: 15_000 },
    );
    await switchWithEnter(page, ALICE);
  }),
);
