// The accessibility of the popup, in a real browser: the popup.html of the extension
// with chrome-stub.js in place of Chrome and its made-up accounts, as the pictures of
// scripts/screenshots.sh show it (capture.py). axe-core checks the list, "Manage
// accounts", the form of a remembered password, the question before a removal, an
// error, the join of a lobby, the line at the board, the fill of the sign-in page of Autodarts, the question
// for a PIN, the own action of the player who plays at a venue display and the options
// page, in every language and both color schemes, the switcher in the Autodarts page
// and the welcome page of the install in every language; the page itself checks that
// every control is a target of 44 by 44 pixels, that no text is smaller than 12 pixels
// and that no button text breaks, and that no text of a tile or of the options page is
// cut off, in the switcher on monitors upright and across at every zoom too. A walk with the
// keyboard alone through every action checks where the focus lands, and the contrast
// themes of the system and reduced motion get a look of their own.
//
// It runs the Chrome or Edge of this computer through playwright-core, which brings no
// browser of its own; CHROME_PATH points it at another one. Without one it skips, other
// than in the CI, where it fails. Every file comes from the repository through a route
// of the browser and every other request fails. Run by scripts/check-project.sh, or
// alone with `npm run test:a11y`, which builds extension/lib/ first.
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { extname, relative, resolve } from "node:path";
import { after, before, suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const ORIGIN = "http://harness.test";
const STUB = fileURLToPath(new URL("chrome-stub.js", import.meta.url));
const AXE = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const TYPES = {
  ".css": "text/css",
  ".html": "text/html",
  ".js": "text/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};
// The rules of WCAG 2.2 up to AA, and the best practices of axe-core.
const RULES = [
  "wcag2a",
  "wcag2aa",
  "wcag21a",
  "wcag21aa",
  "wcag22aa",
  "best-practice",
];

/** Chrome from CHROME_PATH, the one installed, or Edge, which every Windows has. */
async function launch() {
  const choices = process.env.CHROME_PATH
    ? [{ executablePath: process.env.CHROME_PATH }]
    : [{ channel: "chrome" }, { channel: "msedge" }];
  for (const choice of choices) {
    try {
      return await chromium.launch(choice);
    } catch {
      // Not on this computer; the next one, if any.
    }
  }
  if (process.env.CI) {
    throw new Error("No Chrome to test the popup in; set CHROME_PATH to one.");
  }
  return null;
}

// The pages load the code of src/ from extension/lib/, which `npm run build` writes.
if (!existsSync(new URL("../../extension/lib/page.js", import.meta.url))) {
  throw new Error(
    "extension/lib/ is missing: build it first with npm run build.",
  );
}

const browser = await launch();
if (browser === null) {
  console.log(
    "No Chrome or Edge here: the accessibility tests of the popup skip; the CI runs them. CHROME_PATH points them at a Chrome.",
  );
}

/** Answers a request of the browser with a file of the repository, and nothing else. */
async function serve(route) {
  const url = new URL(route.request().url());
  const target = resolve(ROOT, `.${decodeURIComponent(url.pathname)}`);
  const inside = !relative(ROOT, target).startsWith("..");
  if (url.origin !== ORIGIN || !inside) {
    await route.abort();
    return;
  }
  try {
    const body = await readFile(target);
    await route.fulfill({
      status: 200,
      body,
      headers: {
        "Content-Type": TYPES[extname(target)] ?? "application/octet-stream",
      },
    });
  } catch {
    await route.abort();
  }
}

// Every text a tenth wider, as a letter of the interface is some 0.55 em wide: for a
// computer whose font is wider than this one's, and a word that a translation makes longer.
const WIDER = "* { letter-spacing: 0.055em; }";

/** A fresh page of the extension, once it shows its players. */
async function open({
  page = "popup",
  lang = "en",
  scheme = "light",
  forcedColors = "none",
  accounts = 3,
  pins = false,
  manager = false,
  lobby = false,
  group = false,
  line = 0,
  on = 1,
  guests = false,
  signin = false,
  long = false,
  trouble = false,
  by = "",
  zoom = 1,
  clock = false,
  wider = false,
} = {}) {
  const context = await browser.newContext({
    viewport: { width: page === "popup" ? 340 : 1024, height: 720 },
    // The zoom of the page, or the scale of the screen: so many pixels of the screen
    // for each pixel of CSS.
    deviceScaleFactor: zoom,
    colorScheme: scheme,
    forcedColors,
    reducedMotion: "reduce",
    // A folder such as pt_BR is the tag pt-BR.
    locale: lang === "en" ? "en-US" : lang.replace("_", "-"),
    timezoneId: "Europe/Berlin",
  });
  await context.route("**/*", serve);
  await context.addInitScript({ path: STUB });
  const tab = await context.newPage();
  if (clock) {
    // The time of the page passes as the test says, on top of the real one, which a busy
    // computer makes seconds of: a test leaves as much room before a limit.
    await tab.clock.install();
  }
  const errors = [];
  tab.on("pageerror", (error) => errors.push(error));
  await tab.goto(
    `${ORIGIN}/extension/${page}.html?lang=${lang}&accounts=${accounts}${pins ? "&pins=1" : ""}${manager ? "&manager=1" : ""}${lobby ? "&lobby=1" : ""}${group ? `&group=${group === true ? 1 : group}` : ""}${line ? `&line=${line}&on=${on}` : ""}${guests ? "&guests=1" : ""}${signin ? "&signin=1" : ""}${long ? "&long=1" : ""}${trouble ? "&trouble=1" : ""}${by ? `&by=${by}` : ""}`,
  );
  // The options page draws its accounts also while a manager PIN keeps them hidden,
  // and the welcome page has its texts once its script has run, before the load.
  if (page === "options") {
    await tab.waitForSelector("#player-pins li", { state: "attached" });
  } else if (page !== "welcome") {
    await tab.waitForSelector("#profiles .tile");
  }
  if (wider) {
    await tab.addStyleTag({ content: WIDER });
  }
  await settle(tab);
  tab.errors = errors;
  return tab;
}

/** Waits until no request is with the stand-in of the worker and the page is drawn. */
async function settle(page) {
  await page.evaluate(() => window.harness.idle());
}

/** What axe-core finds, one line for each rule with the elements that break it. */
async function violations(page) {
  if (!(await page.evaluate(() => "axe" in window))) {
    await page.addScriptTag({ path: AXE });
  }
  const found = await page.evaluate(
    (tags) =>
      window.axe.run(document, { runOnly: { type: "tag", values: tags } }),
    RULES,
  );
  return found.violations.map(
    (rule) =>
      `${rule.id}: ${rule.help} (${rule.nodes.map((node) => node.target.join(" ")).join(", ")})`,
  );
}

/**
 * What the page finds itself on what shows: controls smaller than 44 by 44 pixels,
 * text smaller than 12 pixels and button texts that break onto a second line.
 */
function measure(page) {
  return page.evaluate(() => {
    const name = (element) =>
      `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ""}.${[...element.classList].join(".")} "${element.textContent.trim().slice(0, 30)}"`;
    const shown = (element) =>
      element.checkVisibility() && element.closest("[inert]") === null;
    const found = [];
    for (const control of document.querySelectorAll(
      "button, a[href], input, select",
    )) {
      // A finger hits a checkbox or a radio button through its label, all of it.
      const target = ["checkbox", "radio"].includes(control.type)
        ? (control.closest("label") ?? control)
        : control;
      const box = target.getBoundingClientRect();
      if (shown(control) && (box.width < 44 || box.height < 44)) {
        found.push(
          `${name(control)} is ${Math.round(box.width)}x${Math.round(box.height)} px, less than 44x44`,
        );
      }
    }
    const texts = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    for (let node = texts.nextNode(); node !== null; node = texts.nextNode()) {
      const element = node.parentElement;
      if (node.textContent.trim() === "" || !shown(element)) {
        continue;
      }
      const size = Number.parseFloat(getComputedStyle(element).fontSize);
      if (size < 12) {
        found.push(`${name(element)} has text of ${size} px, less than 12`);
      }
      const range = document.createRange();
      range.selectNodeContents(node);
      const lines = new Set(
        [...range.getClientRects()].map((rect) => Math.round(rect.top)),
      );
      if (element.closest("button") !== null && lines.size > 1) {
        found.push(`${name(element)} breaks onto ${lines.size} lines`);
      }
    }
    return found;
  });
}

/**
 * The texts that the page cuts off: each piece of text that shows reaches beyond its
 * own element, or beyond an element around it that clips or scrolls what overflows it,
 * such as the card of an account, the panel of the switcher or the page itself, which
 * then scrolls sideways. One line for each, with the box that cuts it.
 */
function cut(page) {
  return page.evaluate(() => {
    const name = (element) =>
      `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ""}${[...element.classList].map((kind) => `.${kind}`).join("")}`;
    const found = new Set();
    const texts = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    for (let node = texts.nextNode(); node !== null; node = texts.nextNode()) {
      const element = node.parentElement;
      if (
        node.textContent.trim() === "" ||
        !element.checkVisibility() ||
        // A text for a screen reader alone, and the choices of a closed list.
        element.closest(".visually-hidden, option") !== null
      ) {
        continue;
      }
      const range = document.createRange();
      range.selectNodeContents(node);
      const text = range.getBoundingClientRect();
      const words = node.textContent.trim().slice(0, 40);
      for (let box = element; box !== null; box = box.parentElement) {
        const clips =
          getComputedStyle(box).overflowX !== "visible" ||
          box === element ||
          box === document.documentElement;
        const edges =
          box === document.documentElement
            ? { left: 0, right: box.clientWidth }
            : box.getBoundingClientRect();
        if (
          clips &&
          (text.left < edges.left - 0.5 || text.right > edges.right + 0.5)
        ) {
          found.add(`"${words}" runs out of ${name(box)}`);
          break;
        }
        // A pixel for the rounding of scrollWidth, which counts whole pixels.
        if (clips && box !== element && box.scrollWidth > box.clientWidth + 1) {
          found.add(`"${words}" is in ${name(box)}, which overflows sideways`);
          break;
        }
      }
    }
    return [...found];
  });
}

/** Checks that the page cuts no text off in a view. */
async function whole(page, view) {
  assert.deepEqual(await cut(page), [], `${view} cuts texts off`);
}

/** Checks a view with axe-core and with the measures of the page. */
async function check(page, view) {
  assert.deepEqual(
    await violations(page),
    [],
    `axe-core finds problems in ${view}`,
  );
  assert.deepEqual(
    await measure(page),
    [],
    `the targets or the texts of ${view} are too small`,
  );
}

/** Presses a key and waits for the answer of any request that it sends. */
async function press(page, key) {
  await page.keyboard.press(key);
  await settle(page);
}

/** Presses Tab, or Shift+Tab backwards, until the focus is on `selector`. */
async function tabTo(page, selector, backwards = false) {
  for (let step = 0; step < 40; step += 1) {
    if (
      await page.evaluate(
        (wanted) => document.activeElement?.matches(wanted) === true,
        selector,
      )
    ) {
      return;
    }
    await page.keyboard.press(backwards ? "Shift+Tab" : "Tab");
  }
  assert.fail(`Tab never reaches ${selector}`);
}

/** The control that has the focus, as a selector of its account and its kind. */
function focused(page) {
  return page.evaluate(() => {
    const element = document.activeElement;
    const account = element.closest(".profile")?.dataset.id;
    const kind = element.id
      ? `#${element.id}`
      : `.${element.classList[element.classList.length - 1]}`;
    return account === undefined ? kind : `${account} ${kind}`;
  });
}

after(() => browser?.close());

const tile = (id) => `[data-id="demo-${id}"] .tile`;
const control = (id, kind) => `[data-id="demo-${id}"] ${kind}`;

// Every language of the extension, so that a long word of a translation that breaks a
// button or a text that a language misses shows here.
const LANGUAGES = readdirSync(
  new URL("../../extension/_locales/", import.meta.url),
).sort();

// The looks of the views of the venue mode: every language in light, for its words, and
// two of them in dark as well, for the colors, which no language changes.
const LOOKS = [
  ...LANGUAGES.map((lang) => [lang, "light"]),
  ["en", "dark"],
  ["de", "dark"],
];

suite("the popup in axe-core", { skip: browser === null }, () => {
  for (const lang of LANGUAGES) {
    for (const scheme of ["light", "dark"]) {
      test(`every view, in ${lang} and ${scheme}`, async () => {
        const page = await open({ lang, scheme });
        // In its own language, not in the English that Chrome falls back to.
        assert.equal(
          await page.getAttribute("html", "lang"),
          lang.replace("_", "-"),
          `the popup shows ${lang} in English: add it to LANGUAGES in test/harness/chrome-stub.js`,
        );
        await check(page, "the list");

        // An error, read out at once: a switch that Autodarts can't take.
        await page.evaluate(() =>
          window.harness.refuse({ ok: false, reason: "unreachable" }),
        );
        await page.click(tile("jonasberg"));
        await settle(page);
        assert.notEqual(await page.textContent("#problem"), "");
        await check(page, "an error");

        // The question before a switch ends the match that runs in the page.
        await page.evaluate(() =>
          window.harness.refuse({ ok: false, reason: "match" }),
        );
        await page.click(tile("jonasberg"));
        await settle(page);
        assert.equal(await page.locator("dialog[open]").count(), 1);
        await check(page, "the question before ending a match");
        await page.click('dialog[open] button[value="cancel"]');
        await settle(page);
        assert.equal(await page.locator("dialog[open]").count(), 0);

        await page.click("#manage");
        await settle(page);
        await check(page, '"Manage accounts"');

        await page.click(control("miakeller", ".toggle-remember"));
        await settle(page);
        await check(page, "the form of a remembered password");

        await page.click(control("lenavogt", ".remove"));
        await settle(page);
        assert.equal(await page.locator("dialog[open]").count(), 1);
        await check(page, "the question before a removal");
        assert.deepEqual(page.errors, []);
        await page.context().close();
      });
    }
  }

  test("the switcher in the Autodarts page", async () => {
    for (const scheme of ["light", "dark"]) {
      const page = await open({ page: "switcher", scheme });
      assert.deepEqual(
        await violations(page),
        [],
        `axe-core finds problems in the switcher, ${scheme}`,
      );
      await page.context().close();
    }
  });

  // A club with twelve regulars: the field above the tiles finds a player, a letter
  // typed in the switcher goes into it, and the keys 1 to 9 count among the tiles that
  // show, so the twelfth player is a key away too.
  test("among many players, the field finds one, and a key picks among those it shows", async () => {
    for (const scheme of ["light", "dark"]) {
      const page = await open({ page: "switcher", accounts: 12, scheme });
      assert.equal(await page.isVisible("#filter"), true);
      await check(page, `the switcher with twelve players, ${scheme}`);
      assert.equal(await page.locator("#profiles .tile").count(), 12);
      assert.equal(
        await page.textContent("#keys"),
        "Type a name to find a player. Keys 1 to 9 pick one of those shown, Esc closes.",
      );
      await press(page, "z");
      await press(page, "o");
      assert.equal(await page.inputValue("#filter"), "zo");
      assert.equal(await page.locator("#profiles .tile").count(), 1);
      assert.equal(
        await page.getAttribute(tile("zoerichter"), "aria-keyshortcuts"),
        "1",
      );
      await check(page, `the switcher with a filter, ${scheme}`);
      await press(page, "x");
      assert.equal(await page.isVisible("#no-match"), true);
      await check(page, `the switcher when no player matches, ${scheme}`);
      await press(page, "Backspace");
      await press(page, "1");
      assert.equal(
        await page.getAttribute(tile("zoerichter"), "aria-current"),
        "true",
      );
      assert.deepEqual(page.errors, []);
      await page.context().close();
    }
  });

  test("in the popup, Enter in the field plays the first player it shows, and Esc empties it", async () => {
    const page = await open({ accounts: 12 });
    await page.click("#filter");
    await page.keyboard.type("emma");
    await settle(page);
    assert.equal(await page.locator("#profiles .tile").count(), 1);
    await press(page, "Escape");
    assert.equal(await page.inputValue("#filter"), "");
    assert.equal(await page.locator("#profiles .tile").count(), 12);
    await page.keyboard.type("180");
    await settle(page);
    await press(page, "Enter");
    assert.equal(
      await page.getAttribute(tile("emma180"), "aria-current"),
      "true",
    );
    // With four players, there is no field.
    const few = await open({ accounts: 4 });
    assert.equal(await few.isVisible("#filter"), false);
    assert.deepEqual([...page.errors, ...few.errors], []);
    await page.context().close();
    await few.context().close();
  });

  // A letter that leaves no player takes away the tile that had the focus. The next key
  // still has to reach the players: the focus went to "Add account" before, where an
  // Enter signed the display out.
  test("typing past a name that no player has never leads to Add account", async () => {
    for (const kind of ["popup", "switcher"]) {
      const page = await open({ page: kind, accounts: 12 });
      await page.focus(tile("miakeller"));
      await press(page, "z");
      await press(page, "x");
      assert.equal(await page.isVisible("#no-match"), true);
      assert.equal(await focused(page), "#no-match");
      // Enter has no player to pick, and signs nobody out.
      await press(page, "Enter");
      assert.equal(await page.isVisible("#adding"), false);
      // Without the wrong letter, the first player that shows has the focus again.
      await press(page, "Backspace");
      assert.equal(await focused(page), "demo-samortiz .tile");
      await press(page, "o");
      assert.equal(await focused(page), "demo-zoerichter .tile");
      await press(page, "Enter");
      assert.equal(
        await page.getAttribute(tile("zoerichter"), "aria-current"),
        "true",
      );
      assert.deepEqual(page.errors, []);
      await page.context().close();
    }
  });

  test("Copy diagnostics shows in Manage accounts, beside Report a problem", async () => {
    const page = await open();
    assert.equal(await page.isVisible("#diagnostics"), false);
    await page.click("#manage");
    await settle(page);
    assert.equal(await page.isVisible("#diagnostics"), true);
    await check(page, "the popup with Copy diagnostics");
    await page.click("#manage");
    await settle(page);
    assert.equal(await page.isVisible("#diagnostics"), false);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });

  test("the texts and names in German", async () => {
    const page = await open({ lang: "de" });
    assert.equal(await page.getAttribute("#profiles", "aria-label"), "Konten");
    assert.equal(await page.getAttribute("html", "lang"), "de");
    assert.equal(await page.textContent("#manage"), "Konten verwalten");
    await page.context().close();
  });
});

suite("a lobby on the Autodarts page", { skip: browser === null }, () => {
  for (const lang of LANGUAGES) {
    test(`Join the lobby and In the lobby, in ${lang} and both color schemes`, async () => {
      for (const scheme of ["light", "dark"]) {
        const page = await open({ lang, scheme, lobby: true });
        // The player on the page offers no join; each parked one does.
        assert.equal(
          await page.isVisible(control("miakeller", ".join")),
          false,
        );
        assert.equal(await page.isVisible(control("jonasberg", ".join")), true);
        await check(page, `a lobby, ${scheme}`);

        await page.click(control("jonasberg", ".join"));
        await settle(page);
        assert.notEqual(await page.textContent("#status"), "");
        // The tile says so, and the quieter "Join again" stays below it.
        assert.equal(
          await page.isVisible(control("jonasberg", ".join.again")),
          true,
        );
        assert.equal(
          await page.isVisible(control("jonasberg", ".chip.lobby")),
          true,
        );
        await check(page, `a seat in the lobby, ${scheme}`);
        assert.deepEqual(page.errors, []);
        await page.context().close();
      }
    });
  }

  test("the switcher offers the join in its large tiles", async () => {
    for (const scheme of ["light", "dark"]) {
      const page = await open({ page: "switcher", scheme, lobby: true });
      await check(page, `the switcher on a lobby, ${scheme}`);
      await page.context().close();
    }
  });

  test("with the keyboard alone, a join keeps the focus on its button, which then offers to join again", async () => {
    const page = await open({ lobby: true });
    await tabTo(page, control("jonasberg", ".join"));
    // A screen reader hears whose seat it is; the words on the button come first.
    assert.equal(
      await page.getAttribute(control("jonasberg", ".join"), "aria-label"),
      "Join the lobby as Jonas Berg",
    );
    await press(page, "Enter");
    assert.equal(await focused(page), "demo-jonasberg .again");
    assert.equal(
      await page.textContent("#status"),
      "Jonas Berg is in the lobby now, and the match counts for their own account.",
    );
    // The same button now says "Join again", and keeps a seat that the player has.
    assert.equal(
      await page.getAttribute(control("jonasberg", ".join"), "aria-label"),
      "Join again as Jonas Berg",
    );
    await press(page, "Enter");
    assert.equal(await focused(page), "demo-jonasberg .again");
    assert.equal(
      await page.textContent("#status"),
      "Jonas Berg is still in the lobby: Autodarts kept the seat, so nothing changed.",
    );
    // In "Manage accounts", the join steps aside with the tiles.
    await tabTo(page, "#manage", true);
    await press(page, "Enter");
    assert.equal(await page.isVisible(control("lenavogt", ".join")), false);
    await page.context().close();
  });
});

suite("a new lobby after the one before", { skip: browser === null }, () => {
  test("one tap seats the same players again, in every language and both color schemes", async () => {
    for (const [lang, scheme] of LOOKS) {
      for (const page of ["popup", "switcher"]) {
        const tab = await open({
          page,
          lang,
          scheme,
          lobby: true,
          group: true,
        });
        assert.equal(await tab.isVisible("#join-group"), true);
        await check(tab, `the ${page} on the next lobby, ${lang}, ${scheme}`);
        await tab.click("#join-group");
        await settle(tab);
        assert.equal(await tab.isVisible("#join-group"), false);
        await check(tab, `the group in the lobby, ${page}, ${lang}, ${scheme}`);
        assert.deepEqual(tab.errors, []);
        await tab.context().close();
      }
    }
  });

  test("the button names the players, and a seat that Autodarts refuses ends it with the reason", async () => {
    const page = await open({ lobby: true, group: true });
    assert.equal(
      await page.textContent("#group-names"),
      "In the last lobby: Jonas Berg and Lena Vogt",
    );
    await page.evaluate(() =>
      window.harness.refuse({ ok: false, reason: "refused" }),
    );
    await page.click("#join-group");
    await settle(page);
    assert.match(await page.textContent("#problem"), /^Autodarts didn't seat/);
    assert.equal(await page.locator(".chip.lobby").count(), 0);

    await page.click("#join-group");
    await settle(page);
    assert.equal(await page.locator(".chip.lobby").count(), 2);
    assert.equal(
      await page.textContent("#status"),
      "Jonas Berg and Lena Vogt are in the lobby now, and the match counts for their own accounts.",
    );
    // The button went, so the focus is on the player who plays.
    assert.equal(await focused(page), "demo-miakeller .tile");
    await page.context().close();
  });

  test("a player with a PIN types it on the way, and a cancel seats nobody else", async () => {
    const page = await open({ lobby: true, group: true, accounts: 4 });
    await page.evaluate(() =>
      window.harness.refuse({
        ok: false,
        reason: "pin",
        pin: "player",
        wrong: false,
      }),
    );
    await page.click("#join-group");
    await page.waitForSelector("dialog.pin[open]");
    await press(page, "Escape");
    assert.equal(await page.locator(".chip.lobby").count(), 0);
    assert.equal(await page.isVisible("#join-group"), true);
    await page.context().close();
  });
});

suite("the line at the board", { skip: browser === null }, () => {
  test("the next player and the tiles that line up, in every language and both color schemes", async () => {
    for (const [lang, scheme] of LOOKS) {
      for (const page of ["popup", "switcher"]) {
        const view = `${page}, ${lang}, ${scheme}`;
        const tab = await open({
          page,
          lang,
          scheme,
          accounts: 5,
          line: 2,
          on: 2,
        });
        assert.equal(await tab.isVisible("#next"), true);
        await check(tab, `who is next, ${view}`);
        await whole(tab, `who is next, ${view},`);
        await tab.click(".stay");
        await settle(tab);
        await check(tab, `who stays on, ${view}`);
        await whole(tab, `who stays on, ${view},`);
        await tab.click("#line");
        await settle(tab);
        assert.equal(await tab.isVisible("#next"), false);
        await check(tab, `the players line up, ${view}`);
        await tab.click(tile("noahf"));
        await settle(tab);
        assert.equal(
          await tab.getAttribute(tile("noahf"), "aria-pressed"),
          "true",
        );
        await check(tab, `one more in the line, ${view}`);
        assert.deepEqual(tab.errors, []);
        await tab.context().close();
      }
    }
  });

  test("a long name that is next is whole, on a small and on a large screen", async () => {
    for (const lang of LANGUAGES) {
      const page = await open({
        page: "switcher",
        lang,
        accounts: 4,
        line: 2,
        on: 2,
        long: true,
      });
      await page.click("#later");
      await settle(page);
      assert.match(await page.textContent("#next-name"), /^Maximiliane/);
      for (const [width, height] of [
        [320, 640],
        [800, 480],
        [1280, 800],
        [1080, 1920],
        [3840, 2160],
      ]) {
        await page.setViewportSize({ width, height });
        await settle(page);
        await whole(page, `who is next, ${lang}, ${width}x${height}`);
      }
      await page.context().close();
    }
  });

  test("with the keyboard alone, the players line up and the next one comes on", async () => {
    const page = await open({ accounts: 4 });
    // Nobody waits yet, so nothing stands above the tiles.
    assert.equal(await page.isVisible("#next"), false);
    await tabTo(page, "#line");
    await press(page, "Enter");
    assert.equal(await page.textContent("h1"), "Who's next?");
    assert.equal(await focused(page), "demo-miakeller .tile");
    assert.equal(await page.isVisible("#empty-line"), false);

    await tabTo(page, tile("lenavogt"));
    await press(page, "Enter");
    assert.equal(await focused(page), "demo-lenavogt .tile");
    assert.equal(
      await page.textContent("#status"),
      "Lena Vogt waits, at place 1.",
    );
    // A key of the number of a tile works here as well.
    await press(page, "2");
    assert.equal(
      await page.textContent("#status"),
      "Jonas Berg waits, at place 2.",
    );
    await press(page, "Enter");
    assert.equal(
      await page.textContent("#status"),
      "Jonas Berg is no longer in the line.",
    );
    await press(page, "Enter");

    await tabTo(page, "#line-done");
    await press(page, "Enter");
    assert.equal(await page.textContent("h1"), "Who's playing?");
    assert.equal(await page.textContent("#status"), "");
    assert.equal(await focused(page), "#play-next");
    assert.equal(await page.textContent("#next-name"), "Lena Vogt");
    assert.equal(await page.textContent("#next-behind"), "Then Jonas Berg");

    // Lena isn't there: Jonas plays, and the line goes on.
    await tabTo(page, "#later");
    await press(page, "Enter");
    assert.equal(await page.textContent("#next-name"), "Jonas Berg");
    await tabTo(page, "#play-next", true);
    await press(page, "Enter");
    assert.equal(
      await page.getAttribute(tile("jonasberg"), "aria-current"),
      "true",
    );
    assert.equal(await page.textContent("#next-name"), "Lena Vogt");
    // Nobody waits behind her, so she can't step back.
    assert.equal(await page.isVisible("#later"), false);
    await page.context().close();
  });

  test("one of those who played together stays on, and the next player who has left is out", async () => {
    const page = await open({ accounts: 4, line: 2, on: 2 });
    const stays = (name) => page.getByRole("button", { name });
    await tabTo(page, ".stay");
    assert.equal(
      await page.evaluate(() => document.activeElement?.textContent),
      "Mia Keller",
    );
    await press(page, "Enter");
    assert.equal(
      await page.textContent("#status"),
      "Mia Keller stays on for the next match.",
    );
    // The focus stays on the same button, which takes the choice back.
    assert.equal(
      await page.evaluate(() => document.activeElement?.ariaPressed),
      "true",
    );
    await press(page, "Enter");
    assert.equal(
      await page.textContent("#status"),
      "Mia Keller plays now, and waits at the end after that.",
    );
    await stays("Jonas Berg stays on").click();
    await settle(page);

    // Lena has left, so Sam comes on, and after him the winner is next, before Mia.
    await tabTo(page, "#gone", true);
    await press(page, "Enter");
    assert.equal(
      await page.textContent("#status"),
      "Lena Vogt is no longer in the line.",
    );
    assert.equal(await focused(page), "#gone");
    await page.click("#play-next");
    await settle(page);
    assert.equal(await page.textContent("#next-name"), "Jonas Berg");
    assert.equal(await page.textContent("#next-behind"), "Then Mia Keller");
    assert.equal(await page.isVisible("#stays"), false);
    await page.context().close();
  });

  test("a next player who has to sign in again signs in from there, in every language and both color schemes", async () => {
    for (const [lang, scheme] of LOOKS) {
      for (const page of ["popup", "switcher"]) {
        const view = `${page}, ${lang}, ${scheme}`;
        const tab = await open({
          page,
          lang,
          scheme,
          accounts: 3,
          line: 2,
          trouble: true,
          lobby: true,
        });
        assert.equal(await tab.isVisible("#next-warning"), true);
        await check(tab, `the next player signs in, ${view}`);
        await whole(tab, `the next player signs in, ${view},`);
        await tab.click("#play-next");
        await settle(tab);
        assert.equal(await tab.isVisible("#adding"), true);
        await check(tab, `the next player signs in now, ${view}`);
        // Meanwhile the one after comes on.
        await tab.click("#later");
        await settle(tab);
        assert.equal(await tab.isVisible("#next-warning"), false);
        assert.deepEqual(tab.errors, []);
        await tab.context().close();
      }
    }
    // On the sign-in page itself, it is the page that signs them in.
    const page = await open({
      accounts: 4,
      line: 2,
      trouble: true,
      signin: true,
    });
    assert.equal(await page.isVisible("#next-warning"), true);
    assert.equal(await page.isVisible("#play-next"), false);
    await page.context().close();
  });

  test("Empty the line and too few players leave no trace of it", async () => {
    const page = await open({ accounts: 3, line: 2 });
    await page.click("#line");
    await page.click("#empty-line");
    await settle(page);
    assert.equal(await page.locator(".in-line").count(), 0);
    assert.equal(await page.isVisible("#empty-line"), false);
    await page.click("#line-done");
    assert.equal(await page.isVisible("#next"), false);
    assert.equal(await focused(page), "#line");
    await page.context().close();

    const two = await open({ accounts: 2 });
    assert.equal(await two.isVisible("#line"), false);
    await two.context().close();
  });

  test("on a lobby, the next player joins it", async () => {
    const page = await open({ accounts: 4, line: 2, lobby: true, group: true });
    // The next in line takes the seat, not the group of the lobby before.
    assert.equal(await page.isVisible("#group"), false);
    assert.equal(await page.textContent("#play-next"), "Join the lobby");
    await page.click("#play-next");
    await settle(page);
    assert.equal(
      await page.isVisible(control("jonasberg", ".chip.lobby")),
      true,
    );
    assert.equal(await page.textContent("#next-name"), "Lena Vogt");
    await page.context().close();
  });

  test("once both of a singles sit in the lobby, the seat of the next player steps back, in every language and both color schemes", async () => {
    for (const [lang, scheme] of LOOKS) {
      const page = await open({
        lang,
        scheme,
        accounts: 4,
        line: 2,
        lobby: true,
        group: "singles",
      });
      const quiet = () =>
        page.$eval("#play-next", (button) =>
          button.classList.contains("quiet"),
        );
      assert.equal(await quiet(), false);
      await page.click("#play-next");
      await settle(page);
      assert.equal(await quiet(), true);
      assert.equal(await page.textContent("#next-name"), "Lena Vogt");
      await check(
        page,
        `the next player beside a full lobby, ${lang}, ${scheme}`,
      );
      // It still seats whoever plays along after all.
      await page.click("#play-next");
      await settle(page);
      assert.equal(
        await page.isVisible(control("lenavogt", ".chip.lobby")),
        true,
      );
      assert.deepEqual(page.errors, []);
      await page.context().close();
    }
  });

  test("the tile of the player who comes on stands out until the worker answers", async () => {
    const page = await open({ page: "switcher", accounts: 4, line: 1 });
    await page.evaluate(() => window.harness.hold());
    await page.click("#play-next");
    const coming = '[data-id="demo-jonasberg"].pending';
    await page.waitForSelector(coming);
    assert.equal(await page.locator(".pending").count(), 1);
    await page.evaluate(() => window.harness.release());
    await settle(page);
    assert.equal(await page.locator(".pending").count(), 0);
    await page.context().close();
  });
});

suite("a switcher that nobody touches", { skip: browser === null }, () => {
  /** The switcher with a clock of its own, and how often it asked the worker to close it. */
  async function left(options = {}) {
    const page = await open({
      page: "switcher",
      accounts: 4,
      clock: true,
      ...options,
    });
    await page.evaluate(() => {
      const send = chrome.runtime.sendMessage;
      window.closes = 0;
      chrome.runtime.sendMessage = (message) => {
        window.closes += message.type === "switcher" ? 1 : 0;
        return send(message);
      };
    });
    return { page, closes: () => page.evaluate(() => window.closes) };
  }

  test("says after a while that it closes, in every language and both color schemes, and closes", async () => {
    for (const [lang, scheme] of LOOKS) {
      const { page, closes } = await left({ lang, scheme });
      await page.clock.fastForward(80_000);
      assert.equal(await page.isVisible("#closing"), false);
      await page.clock.fastForward(20_000);
      assert.equal(await page.isVisible("#closing"), true);
      assert.equal(await page.getAttribute("#closing p", "role"), "alert");
      await check(page, `the switcher that closes soon, ${lang}, ${scheme}`);
      for (const [width, height] of [
        [320, 640],
        [1080, 1920],
      ]) {
        await page.setViewportSize({ width, height });
        await whole(page, `the switcher that closes soon, ${lang}, ${width},`);
      }
      // Those looks took their time: from the last key on, it is two minutes again.
      await page.keyboard.press("Shift");
      const before = await closes();
      await page.clock.fastForward(100_000);
      await page.clock.fastForward(10_000);
      assert.equal(await closes(), before);
      await page.clock.fastForward(10_000);
      assert.equal(await closes(), before + 1);
      assert.deepEqual(page.errors, []);
      await page.context().close();
    }
  });

  test("opened by itself after a break, it asks who plays until someone comes, in every language and both color schemes", async () => {
    for (const [lang, scheme] of LOOKS) {
      const { page, closes } = await left({ lang, scheme, by: "itself" });
      const text = await page.textContent("#status");
      assert.match(text ?? "", /Mia/, lang);
      await check(page, `the switcher that asks who plays, ${lang}, ${scheme}`);
      await whole(page, `the switcher that asks who plays, ${lang},`);
      await page.clock.fastForward(3_600_000);
      assert.equal(await page.isVisible("#closing"), false);
      assert.equal(await closes(), 0);

      // Whoever goes on taps their own tile, which closes the players and switches nobody.
      await page.click(tile("miakeller"));
      assert.equal(await closes(), 1);
      assert.equal(await page.textContent("#status"), text);
      // From the first touch on, it closes by itself as any other.
      await page.clock.fastForward(100_000);
      assert.equal(await page.isVisible("#closing"), true);
      assert.deepEqual(page.errors, []);
      await page.context().close();
    }
  });

  test("stays open for whoever is still there, and Keep open presses nothing behind it", async () => {
    const { page, closes } = await left();
    // A key or a finger starts the time anew.
    await page.clock.fastForward(90_000);
    await page.keyboard.press("Shift");
    await page.clock.fastForward(90_000);
    assert.equal(await page.isVisible("#closing"), false);
    await page.clock.fastForward(10_000);
    assert.equal(await page.isVisible("#closing"), true);

    // Over a tile, on a low screen: the tap answers the notice, and switches nobody.
    await page.setViewportSize({ width: 1024, height: 420 });
    await page.click("#keep-open");
    assert.equal(await page.isVisible("#closing"), false);
    await settle(page);
    assert.equal(
      await page.getAttribute(tile("miakeller"), "aria-current"),
      "true",
    );
    await page.clock.fastForward(60_000);
    assert.equal(await closes(), 0);

    // An open question waits for its answer.
    await page.click("#manage");
    await page.click(control("jonasberg", ".remove"));
    await page.clock.fastForward(100_000);
    await page.clock.fastForward(20_000);
    assert.equal(await page.isVisible("#closing"), false);
    assert.equal(await closes(), 0);
    await page.keyboard.press("Escape");
    await page.clock.fastForward(100_000);
    assert.equal(await page.isVisible("#closing"), true);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });
});

suite("a player who has to sign in again", { skip: browser === null }, () => {
  test("Sign in now below the tile signs the page out and says who signs in there", async () => {
    const page = await open({ trouble: true });
    await tabTo(page, control("jonasberg", ".sign-in"));
    assert.equal(
      await page.getAttribute(control("jonasberg", ".sign-in"), "aria-label"),
      "Sign in now as Jonas Berg",
    );
    assert.equal(await page.isVisible(control("lenavogt", ".sign-in")), false);
    await press(page, "Enter");
    assert.equal(await focused(page), "demo-jonasberg .sign-in");
    assert.equal(await page.isVisible("#adding"), true);
    assert.equal(
      await page.textContent("#status"),
      "Now sign in on Autodarts as Jonas Berg, once: the extension saves the session by itself.",
    );
    // The notice names them as well, also once the popup closed and opened again.
    assert.equal(
      await page.textContent("#adding p"),
      "Waiting for Jonas Berg to sign in on Autodarts. The session is then saved by itself.",
    );
    // In "Manage accounts", it steps aside with the tiles.
    await tabTo(page, "#manage", true);
    await press(page, "Enter");
    assert.equal(await page.isVisible(control("jonasberg", ".sign-in")), false);
    await page.context().close();
  });

  test("while Autodarts can't be reached, Sign in now says so and nothing else", async () => {
    const page = await open({ trouble: true });
    await page.evaluate(() =>
      window.harness.refuse({ ok: false, reason: "unreachable", page: true }),
    );
    await page.click(control("jonasberg", ".sign-in"));
    await settle(page);
    assert.match(await page.textContent("#problem"), /can't be reached/);
    assert.equal(await page.textContent("#status"), "");
    assert.equal(await page.isVisible("#adding"), false);
    await page.context().close();
  });
});

suite("the sign-in page of Autodarts", { skip: browser === null }, () => {
  for (const lang of LANGUAGES) {
    test(`Fill in sign-in, or the hint to remember a password, in ${lang} and both color schemes`, async () => {
      for (const scheme of ["light", "dark"]) {
        // Only the second account remembers its password, so only its tile fills in.
        const page = await open({ lang, scheme, signin: true });
        assert.equal(
          await page.isVisible(control("miakeller", ".fill")),
          false,
        );
        assert.equal(await page.isVisible(control("jonasberg", ".fill")), true);
        assert.equal(await page.isVisible("#fill-hint"), false);
        await check(page, `the sign-in page, ${scheme}`);
        assert.deepEqual(page.errors, []);
        await page.context().close();

        // With no remembered password, the popup says how to get one.
        const alone = await open({ lang, scheme, signin: true, accounts: 1 });
        assert.equal(await alone.isVisible("#fill-hint"), true);
        await check(alone, `the sign-in page without a password, ${scheme}`);
        await alone.context().close();
      }
    });
  }

  test("with the keyboard alone, the fill names whose sign-in it types", async () => {
    const page = await open({ signin: true });
    await tabTo(page, control("jonasberg", ".fill"));
    assert.equal(
      await page.getAttribute(control("jonasberg", ".fill"), "aria-label"),
      "Fill in sign-in for Jonas Berg",
    );
    // In "Manage accounts", the fill steps aside with the tiles.
    await tabTo(page, "#manage", true);
    await press(page, "Enter");
    assert.equal(await page.isVisible(control("jonasberg", ".fill")), false);
    await page.context().close();
  });
});

/**
 * How the page marks the player who plays: the gaps between the tile of their card and
 * the frame around it, the border of the card, and each element inside the card that
 * draws a frame of its own, with an outline, a shadow or a border in the color of the
 * frame. One line for each.
 */
function frame(page) {
  return page.evaluate(() => {
    const name = (element) =>
      `${element.tagName.toLowerCase()}${[...element.classList].map((kind) => `.${kind}`).join("")}`;
    const card = document.querySelector(".profile.active");
    const tile = card.querySelector(".tile");
    const style = getComputedStyle(card);
    const box = card.getBoundingClientRect();
    const own = tile.getBoundingClientRect();
    const sides = ["Top", "Right", "Bottom", "Left"];
    const inward = { Top: 1, Right: -1, Bottom: -1, Left: 1 };
    const gaps = [];
    for (const side of sides) {
      const edge = side.toLowerCase();
      const inside =
        box[edge] +
        inward[side] * Number.parseFloat(style[`border${side}Width`]);
      if (Math.abs(own[edge] - inside) > 0.5) {
        gaps.push(
          `the tile ends at ${Math.round(own[edge])} px on the ${edge}, its frame at ${Math.round(inside)} px`,
        );
      }
    }
    const color = style.borderTopColor;
    const seconds = [];
    if (
      style.outlineStyle !== "none" &&
      Number.parseFloat(style.outlineWidth) > 0
    ) {
      seconds.push(`${name(card)} draws an outline around its frame`);
    }
    for (const element of card.querySelectorAll("*")) {
      if (!element.checkVisibility()) {
        continue;
      }
      const look = getComputedStyle(element);
      if (
        look.outlineStyle !== "none" &&
        Number.parseFloat(look.outlineWidth) > 0
      ) {
        seconds.push(`${name(element)} draws an outline`);
      }
      if (look.boxShadow !== "none") {
        seconds.push(`${name(element)} draws a shadow`);
      }
      if (
        sides.some(
          (side) =>
            look[`border${side}Style`] !== "none" &&
            Number.parseFloat(look[`border${side}Width`]) > 0 &&
            look[`border${side}Color`] === color,
        )
      ) {
        seconds.push(
          `${name(element)} draws a border in the color of the frame`,
        );
      }
    }
    return [...gaps, ...seconds];
  });
}

/**
 * The ring of the focus on the tile of the player who plays, once a key shows it: it
 * must show, and lie inside their frame with a gap, so that it stays apart from it.
 */
async function ring(page, view) {
  const look = await page.evaluate(() => {
    const tile = document.querySelector(".profile.active .tile");
    const style = getComputedStyle(tile);
    return {
      focused: document.activeElement === tile,
      visible: tile.matches(":focus-visible"),
      style: style.outlineStyle,
      width: Number.parseFloat(style.outlineWidth),
      offset: Number.parseFloat(style.outlineOffset),
    };
  });
  assert.equal(
    look.focused,
    true,
    `the player who plays has the focus, ${view}`,
  );
  assert.equal(look.visible, true, `the focus shows, ${view}`);
  assert.equal(look.style, "solid", `the ring of the focus shows, ${view}`);
  assert.ok(look.width >= 2, `the ring of the focus is 2 px wide, ${view}`);
  assert.ok(
    -look.offset > look.width,
    `the ring of the focus lies inside the frame with a gap, ${view}`,
  );
}

// The tile of the player who plays had two frames in the switcher on the page of a
// lobby: the border of its card, stretched to the height of the card beside it with
// "Join the lobby", and the ring of the focus that the switcher gives the first tile,
// as high as the tile alone. The player who plays has one frame, around the whole tile,
// and the ring of the focus shows only for a keyboard, inside it.
suite("the player who plays has one frame", { skip: browser === null }, () => {
  for (const scheme of ["light", "dark"]) {
    test(`in the switcher opened with a tap on the page of a lobby, in ${scheme}`, async () => {
      const page = await open({
        page: "switcher",
        scheme,
        accounts: 2,
        lobby: true,
        by: "pointer",
      });
      // A monitor upright, as at the board of the photo, and a screen across.
      for (const size of [
        { width: 1080, height: 1920 },
        { width: 1024, height: 720 },
      ]) {
        await page.setViewportSize(size);
        await settle(page);
        const view = `at ${size.width}x${size.height}, ${scheme}`;
        // The card beside has "Join the lobby" below its tile and is the taller one,
        // so the row stretches the card of the player who plays.
        assert.equal(await page.isVisible(control("jonasberg", ".join")), true);
        const heights = await page.$$eval("#profiles .profile", (cards) =>
          cards.map((card) => Math.round(card.getBoundingClientRect().height)),
        );
        assert.equal(
          new Set(heights).size,
          1,
          `the cards of the row are as high, ${view}`,
        );
        assert.deepEqual(
          await frame(page),
          [],
          `the player who plays has one frame, ${view}`,
        );
      }
      // The first key shows the ring of the focus, which the switcher gave the tile.
      await press(page, "Shift");
      await ring(page, `after a key, ${scheme}`);
      assert.deepEqual(page.errors, []);
      await page.context().close();
    });

    test(`in the switcher opened with a key, in ${scheme}`, async () => {
      const page = await open({
        page: "switcher",
        scheme,
        accounts: 2,
        lobby: true,
      });
      await ring(page, `at once, ${scheme}`);
      assert.deepEqual(page.errors, []);
      await page.context().close();
    });

    test(`in the popup on the page of a lobby, in ${scheme}`, async () => {
      const page = await open({ scheme, accounts: 2, lobby: true });
      assert.deepEqual(await frame(page), [], `the popup, ${scheme}`);
      await tabTo(page, tile("miakeller"));
      await ring(page, `the popup, ${scheme}`);
      assert.deepEqual(page.errors, []);
      await page.context().close();
    });
  }

  // In "Manage accounts" the frame wraps the tile and its menu, so a tile keeps its own
  // height: the menu of a card stays below its tile when the form of a remembered
  // password opens in the card beside it and stretches the row.
  test("in the switcher, the menus stay below their tiles in Manage accounts", async () => {
    const page = await open({ page: "switcher", accounts: 2 });
    await page.setViewportSize({ width: 1080, height: 1920 });
    await settle(page);
    await page.click("#manage");
    await settle(page);
    const top = () =>
      page.$eval(
        '[data-id="demo-jonasberg"] .menu',
        (menu) =>
          menu.getBoundingClientRect().top -
          menu.closest(".profile").getBoundingClientRect().top,
      );
    const before = await top();
    await page.click(control("miakeller", ".toggle-remember"));
    await settle(page);
    assert.equal(await page.isVisible(control("miakeller", ".remember")), true);
    assert.equal(
      await top(),
      before,
      "the menu beside stays right below its tile",
    );
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });
});

// A tile cut "Passwort nicht mehr merken" off at "Passwort nicht mehr me" in the
// switcher on a monitor standing upright, at the width of four tiles in a row: every
// text of the tiles is whole on every screen, at every zoom and in every language.
// Physical pixels of a monitor upright and across; a zoom of the page or a scale of the
// screen leaves the page fewer pixels of CSS.
const MONITORS = [
  [1080, 1920],
  [1440, 2560],
  [1920, 1080],
];
const ZOOMS = [1, 1.25, 1.5];
// A window as narrow as a phone, and a tablet upright.
const WINDOWS = [
  [390, 844],
  [768, 1024],
];

suite("the texts of the tiles are whole", { skip: browser === null }, () => {
  /**
   * Shows the tiles of every kind one after the other: the player who plays, one who
   * has to sign in again and has a PIN, one in the lobby whose renewal fails and one
   * with a long name, with an error above them; then "Manage accounts", with the
   * longest texts of the actions, and the form of a remembered password. `look` sees
   * each view.
   */
  async function everyView(page, look) {
    await page.click(control("lenavogt", ".join"));
    await settle(page);
    await page.evaluate(() =>
      window.harness.refuse({ ok: false, reason: "unreachable" }),
    );
    await page.click(tile("samortiz"));
    await settle(page);
    assert.notEqual(await page.textContent("#problem"), "");
    await look("the list");
    await page.click("#manage");
    await settle(page);
    assert.equal(
      await page.isVisible(control("jonasberg", ".toggle-remember")),
      true,
    );
    await look('"Manage accounts"');
    await page.click(control("lenavogt", ".toggle-remember"));
    await settle(page);
    await look("the form of a remembered password");
  }

  for (const lang of LANGUAGES) {
    test(`in the switcher, in ${lang}, on monitors upright and across at every zoom, and in a narrow window`, async () => {
      for (const zoom of ZOOMS) {
        const page = await open({
          page: "switcher",
          lang,
          accounts: 4,
          pins: true,
          lobby: true,
          long: true,
          trouble: true,
          zoom,
        });
        const sizes = MONITORS.map(([width, height]) => ({
          width: Math.round(width / zoom),
          height: Math.round(height / zoom),
        }));
        if (zoom === 1) {
          sizes.push(...WINDOWS.map(([width, height]) => ({ width, height })));
        }
        await everyView(page, async (view) => {
          for (const size of sizes) {
            await page.setViewportSize(size);
            await settle(page);
            await whole(
              page,
              `the switcher, ${view}, at ${size.width}x${size.height} and ${zoom * 100} %`,
            );
          }
        });
        assert.deepEqual(page.errors, []);
        await page.context().close();
      }
    });

    test(`in the popup, in ${lang}`, async () => {
      const page = await open({
        lang,
        accounts: 4,
        pins: true,
        lobby: true,
        long: true,
        trouble: true,
      });
      await everyView(page, (view) => whole(page, `the popup, ${view}`));
      assert.deepEqual(page.errors, []);
      await page.context().close();
    });
  }
});

// In DejaVu Sans, the font of many a Linux, "Manage accounts" had next to no room beside the
// title of the popup, and a runner with a slightly wider font turned the checks red.
suite("the buttons hold a tenth more width", { skip: browser === null }, () => {
  const SIZES = {
    popup: [[340, 720]],
    switcher: [
      [390, 844],
      [800, 480],
      [1024, 720],
      [1080, 1920],
      [1920, 1080],
    ],
    options: [[400, 720]],
    welcome: [[1024, 720]],
  };
  // The setup of each view, and what is tapped in it one after the other.
  const PLAYERS = [
    ["who is next", { accounts: 4, line: 2, on: 2 }, [".stay", "#line"]],
    [
      "a lobby",
      { accounts: 4, lobby: true, group: true, pins: true },
      ["#manage", control("miakeller", ".toggle-remember"), ".show-password"],
    ],
    [
      "a player who signs in",
      { accounts: 3, line: 2, lobby: true, trouble: true },
      ["#play-next", "#stop-adding"],
    ],
    ["a venue", { manager: true, accounts: 2 }, []],
    ["a venue with PINs", { manager: true, pins: true }, []],
  ];
  const VIEWS = {
    popup: [...PLAYERS, ["the sign-in page", { signin: true }, []]],
    switcher: [
      ...PLAYERS,
      ["a lobby of a club", { accounts: 8, lobby: true, line: 7 }, []],
    ],
    options: [["the settings", { manager: true, guests: true }, ["#unlock"]]],
    welcome: [["the welcome", {}, []]],
  };

  for (const lang of LANGUAGES) {
    test(`on every page, in ${lang}`, async () => {
      for (const [page, sizes] of Object.entries(SIZES)) {
        for (const [view, options, taps] of VIEWS[page]) {
          const tab = await open({ page, lang, wider: true, ...options });
          const look = async (what) => {
            for (const [width, height] of sizes) {
              await tab.setViewportSize({ width, height });
              await settle(tab);
              const where = `${what}, ${page}, ${lang}, ${width}x${height}, a tenth wider,`;
              assert.deepEqual(await measure(tab), [], where);
              await whole(tab, where);
            }
          };
          await look(view);
          for (const selector of taps) {
            await tab.click(`${selector} >> visible=true >> nth=0`);
            await settle(tab);
            await look(`${view}, after ${selector}`);
          }
          assert.deepEqual(tab.errors, []);
          await tab.context().close();
        }
      }
    });
  }
});

suite("the welcome page in axe-core", { skip: browser === null }, () => {
  for (const lang of LANGUAGES) {
    test(`every step, in ${lang} and both color schemes`, async () => {
      for (const scheme of ["light", "dark"]) {
        const page = await open({ page: "welcome", lang, scheme });
        assert.equal(
          await page.getAttribute("html", "lang"),
          lang.replace("_", "-"),
          `the welcome page shows ${lang} in English: add it to LANGUAGES in test/harness/chrome-stub.js`,
        );
        // Four steps, the last one shares the board, and its link leads to the entry
        // of the help that says why a player sees no board.
        assert.equal(await page.locator(".step").count(), 4);
        assert.match(
          await page.getAttribute("#share a[data-link=help]", "href"),
          /\/help\.html#board-not-shared$/,
        );
        await check(page, `the welcome page, ${lang}, ${scheme}`);
        assert.deepEqual(page.errors, []);
        await page.context().close();
      }
    });
  }
});

suite("the question for a PIN of the venue mode", {
  skip: browser === null,
}, () => {
  /** Taps the tile of Jonas, whose account asks for a PIN, as the worker refuses it first. */
  async function askForPin(
    page,
    reply = { ok: false, reason: "pin", pin: "player" },
  ) {
    await page.evaluate((refusal) => window.harness.refuse(refusal), reply);
    await page.click(tile("jonasberg"));
    await settle(page);
    assert.equal(await page.locator("dialog.pin[open]").count(), 1);
  }

  test("in the popup and the switcher, in every language and both color schemes", async () => {
    for (const page of ["popup", "switcher"]) {
      for (const [lang, scheme] of LOOKS) {
        const tab = await open({ page, lang, scheme, pins: true });
        const view = `the question for a PIN in the ${page}, ${lang}, ${scheme}`;
        assert.equal(
          await tab.locator(`${tile("jonasberg")} .pin-mark`).count(),
          1,
          "the tile of an account with a PIN shows a lock",
        );
        await askForPin(tab, {
          ok: false,
          reason: "pin",
          pin: "player",
          wrong: true,
        });
        assert.notEqual(await tab.textContent(".pin-problem"), "");
        await check(tab, view);
        assert.deepEqual(tab.errors, []);
        await tab.context().close();
      }
    }
  });

  test("the number pad types the PIN, and OK switches", async () => {
    const page = await open({ pins: true });
    await askForPin(page);
    // The field has the focus, so a keyboard types at once.
    assert.equal(await focused(page), ".pin-input");
    for (const digit of ["4", "7", "1", "9"]) {
      await page.click(`.pad-key:text-is("${digit}")`);
    }
    await page.click(".pad-key.delete");
    await page.click('.pad-key:text-is("1")');
    assert.equal(await page.inputValue(".pin-input"), "4711");
    await page.click(".pad-ok");
    await settle(page);
    assert.equal(await page.locator("dialog").count(), 0);
    assert.equal(
      await page.getAttribute(tile("jonasberg"), "aria-current"),
      "true",
    );
    await page.context().close();
  });

  test("after a click on the number pad, the keyboard goes on with the PIN", async () => {
    const page = await open({ pins: true });
    await askForPin(page);
    // A mouse leaves the focus in the field: Enter confirms, and presses no digit again.
    await page.click('.pad-key:text-is("4")');
    await page.click('.pad-key:text-is("7")');
    assert.equal(await focused(page), ".pin-input");
    await page.keyboard.type("11");
    assert.equal(await page.inputValue(".pin-input"), "4711");
    await press(page, "Enter");
    assert.equal(await page.locator("dialog").count(), 0);
    assert.equal(
      await page.getAttribute(tile("jonasberg"), "aria-current"),
      "true",
    );
    await page.context().close();
  });

  test("a digit or Backspace typed on a key of the number pad goes into the PIN", async () => {
    const page = await open({ pins: true });
    await askForPin(page);
    await press(page, "Tab");
    assert.equal(await focused(page), ".pad-key");
    await page.keyboard.type("4719");
    await press(page, "Backspace");
    await page.keyboard.type("1");
    // Enter and Space press the key that has the focus, as on every button.
    await press(page, "Space");
    assert.equal(await page.inputValue(".pin-input"), "47111");
    // A finger leaves the focus on the key: in the field, it would bring up an
    // on-screen keyboard over the number pad.
    await page.dispatchEvent('.pad-key:text-is("2")', "click", {
      pointerType: "touch",
    });
    assert.equal(await page.inputValue(".pin-input"), "471112");
    assert.equal(await focused(page), ".pad-key");
    await page.context().close();
  });

  test("too few digits keep the question open and say why", async () => {
    const page = await open({ pins: true });
    await askForPin(page);
    await page.keyboard.type("12");
    await press(page, "Enter");
    assert.equal(await page.locator("dialog.pin[open]").count(), 1);
    assert.equal(
      await page.textContent(".pin-problem"),
      "A PIN has 4 to 8 digits.",
    );
    assert.equal(await focused(page), ".pin-input");
    await page.context().close();
  });

  test("Esc cancels, changes nothing and gives the focus back to the tile", async () => {
    const page = await open({ pins: true });
    await page.focus(tile("jonasberg"));
    await askForPin(page);
    await press(page, "Escape");
    assert.equal(await page.locator("dialog").count(), 0);
    assert.equal(await focused(page), "demo-jonasberg .tile");
    assert.equal(
      await page.getAttribute(tile("miakeller"), "aria-current"),
      "true",
    );
    await page.context().close();
  });

  test("the player who plays protects their account below its tile, and then may remove it", async () => {
    for (const page of ["popup", "switcher"]) {
      for (const [lang, scheme] of LOOKS) {
        const tab = await open({ page, lang, scheme, manager: true });
        const view = `the own action of the player in the ${page}, ${lang}, ${scheme}`;
        const own = control("miakeller", ".own");
        assert.equal(await tab.isVisible(own), true, view);
        // The parked players offer nothing of the kind.
        assert.equal(await tab.isVisible(control("jonasberg", ".own")), false);
        await check(tab, view);
        await tab.click(own);
        await settle(tab);
        for (let ask = 0; ask < 2; ask += 1) {
          assert.equal(await tab.locator("dialog.pin[open]").count(), 1);
          await tab.keyboard.type("4711");
          await press(tab, "Enter");
        }
        assert.equal(await tab.locator("dialog").count(), 0);
        assert.equal(
          await tab.locator(`${control("miakeller", ".own")}.danger`).count(),
          1,
          "once the account has a PIN, it offers its removal",
        );
        await check(tab, `${view}, with a PIN`);
        assert.deepEqual(tab.errors, []);
        await tab.context().close();
      }
    }
  });

  test("Manage accounts asks for the manager PIN before it opens", async () => {
    const page = await open({ manager: true });
    await page.evaluate(() =>
      window.harness.refuse({ ok: false, reason: "pin", pin: "manager" }),
    );
    await page.click("#manage");
    await settle(page);
    assert.equal(await page.locator("dialog.pin[open]").count(), 1);
    assert.equal(await page.textContent("dialog.pin h2"), "Manager PIN");
    await page.keyboard.type("2468");
    await press(page, "Enter");
    assert.equal(await page.locator("dialog").count(), 0);
    assert.equal(await page.getAttribute("#manage", "aria-pressed"), "true");
    await page.context().close();
  });
});

suite("the options page with the venue mode", {
  skip: browser === null,
}, () => {
  test("every part, in every language and both color schemes", async () => {
    for (const [lang, scheme] of LOOKS) {
      const page = await open({ page: "options", lang, scheme, pins: true });
      // Chrome shows the page, whose own background is transparent, in a box of
      // the colors of its scheme; the stand-in paints that box.
      await page.addStyleTag({ content: "html { background: Canvas; }" });
      assert.equal(await page.isVisible("#venue"), true);
      assert.equal(await page.isVisible("#locked"), false);
      await check(page, `the options page, ${lang}, ${scheme}`);
      assert.deepEqual(page.errors, []);
      await page.context().close();
    }
  });

  // The list of the house accounts was as wide as the longest name in it, and pushed the
  // whole page beyond the box in which Chrome shows it.
  test("no text is cut off in a narrow box, also with a long name, in every language", async () => {
    for (const lang of LANGUAGES) {
      const page = await open({
        page: "options",
        lang,
        accounts: 4,
        pins: true,
        long: true,
      });
      for (const width of [360, 400, 640]) {
        await page.setViewportSize({ width, height: 720 });
        await settle(page);
        await whole(page, `the options page, ${lang}, at ${width} pixels,`);
      }
      assert.deepEqual(page.errors, []);
      await page.context().close();
    }
  });

  test("a manager PIN locks the page until it is entered", async () => {
    const page = await open({ page: "options", manager: true });
    assert.equal(await page.isVisible("#locked"), true);
    assert.equal(await page.isVisible("#settings"), false);
    assert.deepEqual(await violations(page), [], "axe-core, the locked page");
    await page.click("#unlock");
    await settle(page);
    assert.equal(await page.isVisible("#settings"), true);
    assert.equal(await focused(page), "#show-button");
    await page.context().close();
  });

  test("a new PIN is asked for twice, and the account then says so", async () => {
    const page = await open({ page: "options" });
    await page.click('[data-focus="set:demo-lenavogt"]');
    await page.keyboard.type("1357");
    await press(page, "Enter");
    await page.keyboard.type("1357");
    await press(page, "Enter");
    assert.equal(await page.locator("dialog").count(), 0);
    assert.match(await page.textContent("#player-pins"), /Lena Vogt.*PIN set/);
    // The focus stays on the control of the account, which now changes the PIN.
    assert.equal(await focused(page), ".link");
    assert.equal(
      await page.getAttribute('[data-focus="set:demo-lenavogt"]', "aria-label"),
      "Change PIN: Lena Vogt",
    );
    assert.equal(await page.textContent("#saved"), "Saved.");
    await page.context().close();
  });

  test("a PIN that goes leaves the focus on the control beside the one that went with it", async () => {
    const page = await open({ page: "options", pins: true });
    await page.focus('[data-focus="remove:demo-jonasberg"]');
    await press(page, "Enter");
    assert.equal(
      await page.locator('[data-focus="remove:demo-jonasberg"]').count(),
      0,
    );
    const label = () =>
      page.evaluate(() => {
        const element = document.activeElement;
        return element?.getAttribute("aria-label") ?? element?.textContent;
      });
    assert.equal(await label(), "Set PIN: Jonas Berg");

    // The manager PIN, set and taken away again.
    await page.click("#set-manager");
    for (let ask = 0; ask < 2; ask += 1) {
      await page.keyboard.type("2468");
      await press(page, "Enter");
    }
    await page.focus("#remove-manager");
    await press(page, "Enter");
    await page.click('dialog[open] button[value="confirm"]');
    await settle(page);
    assert.equal(await page.isVisible("#remove-manager"), false);
    assert.equal(await focused(page), "#set-manager");
    await page.context().close();
  });

  test("the guests leave after the days that the manager picks, and one stays for good", async () => {
    // Without a manager PIN, the display knows no guests: the page says so.
    const open_ = await open({ page: "options" });
    assert.equal(await open_.isDisabled("#guest-days"), true);
    assert.match(
      await open_.textContent("#guests-hint"),
      /needs a manager PIN/,
    );
    await open_.context().close();

    for (const [lang, scheme] of LOOKS) {
      const page = await open({
        page: "options",
        lang,
        scheme,
        manager: true,
        guests: true,
      });
      await page.addStyleTag({ content: "html { background: Canvas; }" });
      await page.click("#unlock");
      await settle(page);
      assert.equal(await page.isDisabled("#guest-days"), false);
      await page.selectOption("#guest-days", "30");
      await settle(page);
      assert.equal(await page.inputValue("#guest-days"), "30");
      await check(page, `the guests on the options page, ${lang}, ${scheme}`);

      assert.equal(await page.locator('[data-focus^="keep:"]').count(), 2);
      await page.focus('[data-focus="keep:demo-jonasberg"]');
      await press(page, "Enter");
      assert.equal(await page.locator('[data-focus^="keep:"]').count(), 1);
      // The control went with the guest, so the focus is on the one beside it.
      assert.equal(
        await page.evaluate(() => document.activeElement?.dataset.focus),
        "set:demo-jonasberg",
      );
      assert.deepEqual(page.errors, []);
      await page.context().close();
    }
  });

  test("the shortcuts show anew once the person comes back from changing them", async () => {
    const page = await open({ page: "options" });
    const keys = () =>
      page.$$eval("#commands kbd", (list) =>
        list.map((key) => key.textContent),
      );
    assert.deepEqual(await keys(), ["Alt+Shift+P", "Alt+Shift+O"]);
    await page.evaluate(() => {
      chrome.commands.getAll = async () => [
        { name: "_execute_action", shortcut: "Alt+Shift+P" },
        { name: "toggle-switcher", shortcut: "Ctrl+Shift+9" },
      ];
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await settle(page);
    assert.deepEqual(await keys(), ["Alt+Shift+P", "Ctrl+Shift+9"]);
    assert.equal(await page.locator("#commands dt").count(), 2);
    await page.context().close();
  });

  test("two PINs that differ ask again", async () => {
    const page = await open({ page: "options" });
    await page.click('[data-focus="set:demo-lenavogt"]');
    await page.keyboard.type("1357");
    await press(page, "Enter");
    await page.keyboard.type("1358");
    await press(page, "Enter");
    assert.equal(await page.locator("dialog.pin[open]").count(), 1);
    assert.equal(
      await page.textContent(".pin-problem"),
      "The two PINs differ. Choose the PIN again.",
    );
    await page.context().close();
  });

  test("the question who plays has its break in the settings of the players", async () => {
    const page = await open({ page: "options" });
    assert.equal(await page.inputValue("#ask-minutes"), "");
    await page.evaluate(() => {
      chrome.storage.local.set = async (items) => {
        window.kept = items.pageSettings.askMinutes;
      };
    });
    await page.selectOption("#ask-minutes", "10");
    await page.waitForFunction(() => window.kept === 10);
    await page.selectOption("#ask-minutes", "");
    await page.waitForFunction(() => window.kept === null);
    assert.equal(await page.textContent("#saved"), "Saved.");
    await page.context().close();
  });

  test("the return after a break offers the house accounts once it is on", async () => {
    const page = await open({ page: "options" });
    assert.equal(await page.isDisabled("#idle-house"), true);
    await page.selectOption("#idle-minutes", "10");
    await settle(page);
    assert.equal(await page.isDisabled("#idle-house"), false);
    assert.deepEqual(
      await page.$$eval("#idle-house option", (options) =>
        options.map((option) => option.textContent),
      ),
      ["Nobody: sign out", "Mia Keller", "Jonas Berg", "Lena Vogt"],
    );
    await page.context().close();
  });
});

suite("the popup with the keyboard alone", {
  skip: browser === null,
}, () => {
  let page;
  before(async () => {
    page = await open();
  });

  test("Tab starts at Manage accounts, and the key numbers show", async () => {
    assert.equal(await page.locator(".key").first().isVisible(), false);
    await press(page, "Tab");
    assert.equal(await focused(page), "#manage");
    assert.equal(await page.locator(".key").first().isVisible(), true);
    assert.equal(
      await page.getAttribute(tile("miakeller"), "aria-current"),
      "true",
    );
    assert.equal(
      await page.getAttribute(tile("jonasberg"), "aria-keyshortcuts"),
      "2",
    );
  });

  test("a key from 1 to 9 switches, and the focus stays on the new player", async () => {
    await press(page, "2");
    assert.equal(await focused(page), "demo-jonasberg .tile");
    assert.equal(
      await page.getAttribute(tile("jonasberg"), "aria-current"),
      "true",
    );
    assert.equal(
      await page.getAttribute(tile("miakeller"), "aria-current"),
      null,
    );
    // The switch is over, so the popup no longer says it is under way.
    assert.equal(await page.textContent("#status"), "");
  });

  test("Enter on a tile switches, and the focus stays on it", async () => {
    await tabTo(page, tile("lenavogt"));
    await press(page, "Enter");
    assert.equal(await focused(page), "demo-lenavogt .tile");
    assert.equal(
      await page.getAttribute(tile("lenavogt"), "aria-current"),
      "true",
    );
  });

  test("an error is read out at once, and the focus stays where it was", async () => {
    await tabTo(page, tile("miakeller"), true);
    await page.evaluate(() =>
      window.harness.refuse({ ok: false, reason: "unreachable" }),
    );
    await press(page, "Enter");
    assert.equal(await focused(page), "demo-miakeller .tile");
    assert.equal(
      await page.textContent("#problem"),
      "Autodarts can't be reached right now. Try again in a moment.",
    );
    assert.equal(await page.getAttribute("#problem", "role"), "alert");
    assert.equal(await page.textContent("#status"), "");
  });

  test("Manage accounts is a toggle, and the tiles step aside", async () => {
    await tabTo(page, "#manage", true);
    await press(page, "Enter");
    assert.equal(await focused(page), "#manage");
    assert.equal(await page.getAttribute("#manage", "aria-pressed"), "true");
    assert.equal(await page.textContent("#manage"), "Manage accounts");
    await press(page, "Tab");
    // The next stop is the first action of the first account, not its tile.
    assert.equal(await focused(page), "demo-miakeller .toggle-remember");
    assert.equal(
      await page.getAttribute('[data-id="demo-miakeller"] .menu', "aria-label"),
      "Mia Keller",
    );
    // The keys pick no player while the accounts are managed.
    await press(page, "2");
    assert.equal(
      await page.getAttribute(tile("lenavogt"), "aria-current"),
      "true",
    );
    assert.equal(await focused(page), "demo-miakeller .toggle-remember");
  });

  test("Remember password opens its form with the username, and Cancel leads back", async () => {
    const toggle = control("miakeller", ".toggle-remember");
    assert.equal(await page.getAttribute(toggle, "aria-expanded"), "false");
    await press(page, "Enter");
    assert.equal(await page.getAttribute(toggle, "aria-expanded"), "true");
    // The tile knows the username, so only the password is left to type.
    assert.equal(
      await page.inputValue(control("miakeller", ".cred-username")),
      "miakeller",
    );
    assert.equal(await focused(page), "demo-miakeller .cred-password");
    // Without a password there is nothing to save: the focus goes to what is missing.
    await tabTo(page, control("miakeller", ".save-remember"));
    await press(page, "Enter");
    assert.equal(await focused(page), "demo-miakeller .cred-password");
    assert.equal(await page.isVisible(control("miakeller", ".remember")), true);
    await tabTo(page, control("miakeller", ".cancel-remember"));
    await press(page, "Enter");
    assert.equal(await focused(page), "demo-miakeller .toggle-remember");
    assert.equal(
      await page.locator(control("miakeller", ".remember")).isVisible(),
      false,
    );
    assert.equal(await page.getAttribute(toggle, "aria-expanded"), "false");
  });

  test("a saved password leads back to its toggle, which now forgets it", async () => {
    await press(page, "Enter");
    // Someone who signs in with their email types it over the username.
    await tabTo(page, control("miakeller", ".cred-username"), true);
    await page.keyboard.type("mia@example.com");
    assert.equal(
      await page.inputValue(control("miakeller", ".cred-username")),
      "mia@example.com",
    );
    await press(page, "Tab");
    await page.keyboard.type("not-a-real-password");
    await tabTo(page, control("miakeller", ".save-remember"));
    await press(page, "Enter");
    assert.equal(await focused(page), "demo-miakeller .toggle-remember");
    assert.equal(
      await page.textContent(control("miakeller", ".toggle-remember")),
      "Forget password",
    );
  });

  test("Forget password keeps the focus on its toggle", async () => {
    await press(page, "Enter");
    assert.equal(await focused(page), "demo-miakeller .toggle-remember");
    assert.equal(
      await page.textContent(control("miakeller", ".toggle-remember")),
      "Remember password",
    );
  });

  test("Esc in the question before a removal keeps the account and the focus", async () => {
    await tabTo(page, control("jonasberg", ".remove"));
    await press(page, "Enter");
    assert.equal(await page.locator("dialog[open]").count(), 1);
    // The safe answer has the focus.
    assert.equal(await focused(page), ".link");
    await press(page, "Escape");
    assert.equal(await page.locator("dialog").count(), 0);
    assert.equal(await focused(page), "demo-jonasberg .remove");
  });

  test("a removal leads to the account in its place, and the last one to the one before", async () => {
    await press(page, "Enter");
    await press(page, "Tab");
    await press(page, "Enter");
    assert.equal(await page.locator(tile("jonasberg")).count(), 0);
    assert.equal(await focused(page), "demo-lenavogt .remove");
    await press(page, "Enter");
    await press(page, "Tab");
    await press(page, "Enter");
    assert.equal(await focused(page), "demo-miakeller .remove");
  });

  test("Manage accounts pressed again brings the tiles back", async () => {
    await tabTo(page, "#manage", true);
    await press(page, "Enter");
    assert.equal(await page.getAttribute("#manage", "aria-pressed"), "false");
    await press(page, "Tab");
    assert.equal(await focused(page), "demo-miakeller .tile");
  });

  test("Add account keeps the focus, and Cancel of the notice leads back to it", async () => {
    await tabTo(page, "#add");
    await press(page, "Enter");
    assert.equal(await focused(page), "#add");
    assert.equal(await page.locator("#adding").isVisible(), true);
    await tabTo(page, "#stop-adding", true);
    await press(page, "Enter");
    assert.equal(await page.locator("#adding").isVisible(), false);
    assert.equal(await focused(page), "#add");
    assert.deepEqual(page.errors, []);
  });
});

suite("the popup in the settings of the system", {
  skip: browser === null,
}, () => {
  test("a contrast theme keeps the player who plays and the chips apart", async () => {
    const page = await open({ forcedColors: "active" });
    const looks = await page.evaluate(() =>
      [".profile.active", ".profile:not(.active)", ".chip.playing"].map(
        (selector) => {
          const style = getComputedStyle(document.querySelector(selector));
          return {
            color: style.borderTopColor,
            width: style.borderTopWidth,
            background: style.backgroundColor,
          };
        },
      ),
    );
    const [active, other, chip] = looks;
    assert.notEqual(active.color, other.color);
    assert.equal(active.width, "3px");
    assert.notEqual(chip.background, "rgba(0, 0, 0, 0)");
    const inside = await page.evaluate(
      () =>
        getComputedStyle(document.querySelector(".profile.active .name"))
          .forcedColorAdjust,
    );
    assert.equal(
      inside,
      "auto",
      "the text of the active tile keeps the colors of the contrast theme",
    );
    await page.context().close();
  });

  test("reduced motion leaves no transition", async () => {
    const page = await open();
    const durations = await page.evaluate(() =>
      [...document.querySelectorAll("*")]
        .map((element) => getComputedStyle(element).transitionDuration)
        .filter((value) => value !== "0s"),
    );
    assert.deepEqual(durations, []);
    await page.context().close();
  });
});
