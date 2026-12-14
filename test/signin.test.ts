import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createContext, runInContext } from "node:vm";

import {
  SIGN_IN_FIELDS,
  SIGN_IN_ORIGIN,
  SIGN_IN_PATH,
} from "../src/autodarts.ts";
import {
  type FillResult,
  fillSignIn,
  isSignInPage,
  SIGN_IN_FORM,
} from "../src/signin.ts";

/** A window of happy-dom: the DOM of a browser, which closes again after a test. */
type PageWindow = Window &
  typeof globalThis & { happyDOM: { close(): Promise<void> } };

// As in test/content.test.ts: the types of happy-dom need a newer @types/node, so the
// module stays out of the type check, and the test takes its window as the DOM of the
// TypeScript lib, which happy-dom implements.
const HAPPY_DOM: string = "happy-dom";
const { Window: HappyWindow } = (await import(HAPPY_DOM)) as {
  Window: new (options: { url: string }) => PageWindow;
};

const PAGE = `${SIGN_IN_ORIGIN}${SIGN_IN_PATH}?next=%2Flink%3Fuser_code%3DBCDF-GHJK`;

/** The form of the sign-in page of Autodarts, as its React app draws it. */
const FORM = `
  <form>
    <label for="email">Email or username</label>
    <input id="email" name="email" type="text" autocomplete="username" />
    <label for="password">Password</label>
    <input id="password" name="password" type="password" autocomplete="current-password" />
    <button type="submit">Sign in</button>
  </form>
  <button type="button">Sign in with Google</button>`;

const opened: PageWindow[] = [];

afterEach(async () => {
  for (const window of opened.splice(0)) {
    await window.happyDOM.close();
  }
});

/** What the code of the page saw: each event of a field with its value, and each sending. */
interface Seen {
  events: string[];
  sent: number;
}

/** A page at an address with some markup, and what its code sees happen there. */
function page(url: string, markup: string) {
  const window = new HappyWindow({ url });
  opened.push(window);
  window.document.body.innerHTML = markup;
  const seen: Seen = { events: [], sent: 0 };
  // Like React, the page listens at the top for the events of its fields.
  for (const type of ["input", "change"]) {
    window.document.addEventListener(type, (event) => {
      const field = event.target as HTMLInputElement;
      seen.events.push(`${type} ${field.name}=${field.value}`);
    });
  }
  window.document.addEventListener("submit", (event) => {
    event.preventDefault();
    seen.sent += 1;
  });
  return { window, seen };
}

/**
 * Runs `fillSignIn` in a page, with `document` and `Event` of that page as its globals,
 * as the browser runs it there, and gives them back after.
 */
function fillIn(
  window: PageWindow,
  username = "ada",
  password = "s3cret äö",
): FillResult {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "Event");
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: window.document,
  });
  Object.defineProperty(globalThis, "Event", {
    configurable: true,
    writable: true,
    value: window.Event,
  });
  try {
    return fillSignIn(SIGN_IN_FORM, username, password);
  } finally {
    Reflect.deleteProperty(globalThis, "document");
    if (saved === undefined) {
      Reflect.deleteProperty(globalThis, "Event");
    } else {
      Object.defineProperty(globalThis, "Event", saved);
    }
  }
}

const field = (window: PageWindow, selector: string) =>
  window.document.querySelector(selector) as HTMLInputElement;

test("the sign-in page of Autodarts is the form at /login of auth.autodarts.io, with any address after it", () => {
  for (const url of [
    PAGE,
    `${SIGN_IN_ORIGIN}${SIGN_IN_PATH}`,
    `${SIGN_IN_ORIGIN}${SIGN_IN_PATH}/`,
    `${SIGN_IN_ORIGIN}${SIGN_IN_PATH}?next=%2Fauthorize%3Fclient_id%3Dx#top`,
  ]) {
    assert.equal(isSignInPage(url), true, url);
  }
  for (const url of [
    undefined,
    "",
    "not an address",
    `${SIGN_IN_ORIGIN}/`,
    `${SIGN_IN_ORIGIN}/link?user_code=BCDF-GHJK`,
    `${SIGN_IN_ORIGIN}/register`,
    `${SIGN_IN_ORIGIN}${SIGN_IN_PATH}x`,
    `${SIGN_IN_ORIGIN}${SIGN_IN_PATH}/x`,
    `http://auth.autodarts.io${SIGN_IN_PATH}`,
    `https://auth.autodarts.io:8443${SIGN_IN_PATH}`,
    `https://auth.autodarts.io.example.com${SIGN_IN_PATH}`,
    `https://play.autodarts.com${SIGN_IN_PATH}`,
    `https://example.com${SIGN_IN_PATH}?next=${SIGN_IN_ORIGIN}`,
  ]) {
    assert.equal(isSignInPage(url), false, String(url));
  }
});

test("the form is found by the autocomplete tokens that autodarts.ts names", () => {
  assert.deepEqual(SIGN_IN_FORM, {
    origin: SIGN_IN_ORIGIN,
    path: SIGN_IN_PATH,
    username: SIGN_IN_FIELDS.username,
    password: SIGN_IN_FIELDS.password,
  });
  assert.equal(SIGN_IN_ORIGIN, "https://auth.autodarts.io");
  assert.deepEqual(SIGN_IN_FIELDS, {
    username: "username",
    password: "current-password",
  });
});

test("fillSignIn types the sign-in into the form, as a person does, and sends it once", () => {
  const { window, seen } = page(PAGE, FORM);
  assert.equal(fillIn(window), "sent");
  assert.equal(field(window, "#email").value, "ada");
  assert.equal(field(window, "#password").value, "s3cret äö");
  // The code of the page reads each field from its events, with the value in it.
  assert.deepEqual(seen.events, [
    "input email=ada",
    "change email=ada",
    "input password=s3cret äö",
    "change password=s3cret äö",
  ]);
  assert.equal(seen.sent, 1);
});

test("fillSignIn takes the sign-in page with a slash at the end of its path, and a token list", () => {
  const { window, seen } = page(
    `${SIGN_IN_ORIGIN}${SIGN_IN_PATH}/`,
    FORM.replace(
      'autocomplete="username"',
      'autocomplete="section-a username"',
    ),
  );
  assert.equal(fillIn(window), "sent");
  assert.equal(field(window, "#email").value, "ada");
  assert.equal(seen.sent, 1);
});

test("fillSignIn puts a password into no other page, also when the tab went there meanwhile", () => {
  for (const url of [
    `https://example.com${SIGN_IN_PATH}`,
    `${SIGN_IN_ORIGIN}/link?user_code=BCDF-GHJK`,
    `${SIGN_IN_ORIGIN}/`,
  ]) {
    const { window, seen } = page(url, FORM);
    assert.equal(fillIn(window), "elsewhere", url);
    assert.equal(field(window, "#email").value, "", url);
    assert.equal(field(window, "#password").value, "", url);
    assert.deepEqual(seen, { events: [], sent: 0 }, url);
  }
});

test("fillSignIn fills in nothing on a sign-in page without the two fields in one form", () => {
  for (const markup of [
    // No password field, such as a page that Autodarts changed.
    '<form><input autocomplete="username" /><button type="submit">Go</button></form>',
    // A password field outside any form.
    '<input autocomplete="username" /><input type="password" autocomplete="current-password" />',
    // A form without the username field; the one outside it doesn't count.
    '<input autocomplete="username" /><form><input type="password" autocomplete="current-password" /></form>',
    // A form for a new password, as on the page that signs up.
    '<form><input autocomplete="username" /><input type="password" autocomplete="new-password" /></form>',
  ]) {
    const { window, seen } = page(PAGE, markup);
    assert.equal(fillIn(window), "noForm", markup);
    assert.deepEqual(seen, { events: [], sent: 0 }, markup);
    for (const input of window.document.querySelectorAll("input")) {
      assert.equal(input.value, "", markup);
    }
  }
});

test("fillSignIn runs from its source alone, as the browser runs it in the page", () => {
  // scripting.executeScript sends the source of the function and its arguments as
  // JSON: a name from the module around it would be missing in the page.
  const { window, seen } = page(PAGE, FORM);
  const world = createContext({
    document: window.document,
    Event: window.Event,
  });
  const result = runInContext(
    `(${fillSignIn.toString()})(...${JSON.stringify([SIGN_IN_FORM, "ada", "pw"])})`,
    world,
  );
  assert.equal(result, "sent");
  assert.equal(field(window, "#password").value, "pw");
  assert.equal(seen.sent, 1);
});
