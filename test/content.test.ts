import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { afterEach, test } from "node:test";
import { type Context, createContext, runInContext } from "node:vm";

import { SESSION_KEY } from "../src/autodarts.ts";
import type { PageButtonView, ReturnNotice } from "../src/messages.ts";
import { isMatchPage, LOBBY_ROUTE, MATCH_ROUTE } from "../src/page.ts";

// The content script, run as Chrome runs it: a classic script, in a world of its own
// beside an Autodarts page (happy-dom), with a fake `chrome`. A second run in the same
// world is a second injection into the same tab, as after an update of the extension.
// A script with an import or an export would fail to run here at all.
const FILE = new URL("../src/content.ts", import.meta.url);
const SCRIPT = stripTypeScriptTypes(readFileSync(FILE, "utf8"));
const EXTENSION_ID = "extension-id";

/** A window of happy-dom: the DOM of a browser, which closes again after a test. */
type PageWindow = Window &
  typeof globalThis & { happyDOM: { close(): Promise<void> } };

// The types of happy-dom need a newer @types/node than the Node 24 of this project has,
// so the test takes its window as the DOM of the TypeScript lib, which happy-dom
// implements, and leaves the module out of the type check: a specifier that isn't a
// literal makes the compiler skip it.
const HAPPY_DOM: string = "happy-dom";
const { Window: HappyWindow } = (await import(HAPPY_DOM)) as {
  Window: new (options: {
    url: string;
    settings: { disableIframePageLoading: boolean };
  }) => PageWindow;
};

type Listener = (
  message: unknown,
  sender: { id?: string },
  sendResponse: (response: unknown) => void,
) => boolean;

/** The part of `chrome` that the content script uses, with what it sent and heard. */
class FakeChrome {
  readonly listeners: Listener[] = [];
  readonly sent: unknown[] = [];
  /** What the worker answers to "button", or an error to throw. */
  button: unknown = undefined;
  /** Whether the worker answers "activity" with a failure. */
  activityFails = false;
  readonly runtime = {
    id: EXTENSION_ID as string | undefined,
    getURL: (path: string) => `chrome-extension://${EXTENSION_ID}/${path}`,
    sendMessage: (message: { type: string }) => {
      // A copy from the world of the script, so that it compares as a plain object.
      this.sent.push(structuredClone(message));
      if (message.type === "button") {
        return this.button instanceof Error
          ? Promise.reject(this.button)
          : Promise.resolve(this.button);
      }
      return this.activityFails
        ? Promise.reject(new Error("no worker"))
        : Promise.resolve(undefined);
    },
    onMessage: {
      addListener: (listener: Listener) => {
        this.listeners.push(listener);
      },
    },
  };
  readonly i18n = {
    getMessage: (key: string, substitution?: string) =>
      substitution === undefined ? key : `${key}: ${substitution}`,
  };
}

const opened: PageWindow[] = [];

afterEach(async () => {
  for (const window of opened.splice(0)) {
    await window.happyDOM.close();
  }
});

interface PageOptions {
  url?: string;
  /** Whether the page has its body yet; without, the script waits for it. */
  body?: boolean;
  /** The answer of window.confirm. */
  confirms?: boolean;
  /** Whether the page still loads, as at `document_start`, or runs already. */
  loading?: boolean;
}

/** An Autodarts page, the world of the content script beside it, and what happened there. */
function page({
  url = "https://play.autodarts.com/",
  body = true,
  confirms = false,
  loading = false,
}: PageOptions = {}) {
  const window = new HappyWindow({
    url,
    settings: { disableIframePageLoading: true },
  });
  opened.push(window);
  const { document } = window;
  Object.defineProperty(document, "readyState", {
    configurable: true,
    get: () => (loading ? "loading" : "complete"),
  });
  if (!body) {
    document.body.remove();
  }
  // The shadow roots are closed: the test keeps them as they are made.
  const roots: ShadowRoot[] = [];
  const attach = window.HTMLElement.prototype.attachShadow;
  window.HTMLElement.prototype.attachShadow = function (init) {
    const root = attach.call(this, init);
    roots.push(root as unknown as ShadowRoot);
    return root;
  };
  let fullscreen: Element | null = null;
  Object.defineProperty(document, "fullscreenElement", {
    configurable: true,
    get: () => fullscreen,
  });
  const chrome = new FakeChrome();
  const clock = { now: 1_000_000 };
  const startedAt = clock.now;
  const reloads: string[] = [];
  const questions: string[] = [];
  let timers: { at: number; run: () => void }[] = [];
  const pageWindow = {
    localStorage: window.localStorage,
    location: {
      get pathname() {
        return window.location.pathname;
      },
      reload: () => reloads.push(window.location.pathname),
    },
    confirm: (question: string) => {
      questions.push(question);
      return confirms;
    },
    addEventListener: window.addEventListener.bind(window),
    removeEventListener: window.removeEventListener.bind(window),
  };
  const world: Context = createContext({
    window: pageWindow,
    document,
    location: window.location,
    HTMLElement: window.HTMLElement,
    chrome,
    Date: { now: () => clock.now },
    performance: { now: () => clock.now - startedAt },
    setTimeout: (run: () => void, ms: number) => {
      timers.push({ at: clock.now + ms, run });
    },
  });
  return {
    window,
    document,
    chrome,
    clock,
    reloads,
    questions,
    world,
    roots,
    setFullscreen(element: Element | null) {
      fullscreen = element;
      document.dispatchEvent(new window.Event("fullscreenchange"));
    },
    run() {
      runInContext(SCRIPT, world, { filename: FILE.href });
    },
    /** Sends the content script a message, as the worker does, and answers what it says. */
    tell(message: unknown, sender: { id?: string } = { id: EXTENSION_ID }) {
      const answers: unknown[] = [];
      const results = chrome.listeners.map((listener) =>
        listener(message, sender, (response) =>
          answers.push(structuredClone(response)),
        ),
      );
      return { answers, results };
    },
    /** The button of the switcher in the shadow root of the newest script. */
    button(): HTMLButtonElement {
      const root = roots.at(-1);
      assert.ok(root, "the script made no shadow root");
      return root.querySelector("button") as HTMLButtonElement;
    },
    /** Who is next at the board, beside the button. */
    next(): HTMLElement {
      return roots.at(-1)?.querySelector(".next") as HTMLElement;
    },
    frame(): HTMLIFrameElement | null {
      return roots.at(-1)?.querySelector("iframe") ?? null;
    },
    host(): Element | null {
      return document.querySelector("player-switch-ui");
    },
    /** The notices before a return, those on their way out as well. */
    notices(): HTMLElement[] {
      return [...(roots.at(-1)?.querySelectorAll(".notice") ?? [])] as never;
    },
    /** Lets time pass, with the timers that end in it. */
    pass(ms: number) {
      clock.now += ms;
      const due = timers.filter(({ at }) => at <= clock.now);
      timers = timers.filter(({ at }) => at > clock.now);
      for (const { run } of due) {
        run();
      }
    },
  };
}

/** Lets the answers of the fake worker arrive. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

const VIEW: PageButtonView = {
  settings: { showButton: true, corner: "top-left" },
  player: { name: "Ada", picture: null, initial: "A" },
  next: null,
  reportActivity: false,
};

test("the content script runs as a classic script and touches the session under the key of autodarts.ts", () => {
  const tab = page();
  tab.run();
  tab.window.localStorage.setItem(SESSION_KEY, "token-a");

  assert.deepEqual(tab.tell({ type: "page", action: "read" }).answers, [
    { token: "token-a" },
  ]);
  assert.deepEqual(
    tab.tell({ type: "page", action: "write", token: "token-b" }).answers,
    [{ ok: true }],
  );
  assert.deepEqual(tab.tell({ type: "page", action: "read" }).answers, [
    { token: "token-b" },
  ]);
  assert.deepEqual(tab.tell({ type: "page", action: "clear" }).answers, [
    { ok: true },
  ]);
  assert.deepEqual(tab.tell({ type: "page", action: "read" }).answers, [
    { token: null },
  ]);
  assert.equal(tab.window.localStorage.getItem(SESSION_KEY), null);
  // Autodarts picks up a new session, or none, with a reload.
  assert.deepEqual(tab.reloads, ["/", "/"]);
});

/** Where the content script marks the session that the worker takes to renew. */
const RENEWING_KEY = "player_switch_renewing";
/** Where a session that the worker wrote waits for the page that starts next. */
const NEXT_KEY = "player_switch_next";

test("the worker takes the session to renew it, and a release, a write or a clear ends the mark", () => {
  const tab = page();
  tab.run();
  const storage = tab.window.localStorage;
  const take = () => tab.tell({ type: "page", action: "take" }).answers;
  assert.deepEqual(take(), [{ token: null }]);
  assert.equal(storage.getItem(RENEWING_KEY), null, "no session, no mark");

  storage.setItem(SESSION_KEY, "token-a");
  for (const end of [
    { type: "page", action: "release" },
    { type: "page", action: "write", token: "token-b" },
    { type: "page", action: "clear" },
  ]) {
    const before = storage.getItem(NEXT_KEY) ?? storage.getItem(SESSION_KEY);
    assert.deepEqual(take(), [{ token: before }]);
    assert.equal(storage.getItem(RENEWING_KEY), before);
    assert.deepEqual(tab.tell(end).answers, [{ ok: true }]);
    assert.equal(storage.getItem(RENEWING_KEY), null, end.action);
  }
  // A release changes no session, so only the write and the clear reload the page.
  assert.deepEqual(tab.reloads, ["/", "/"]);
});

test("a page that loads starts without the session that the worker took and didn't replace", () => {
  const cases = [
    // The worker renewed the session and lost the page before it wrote the next one.
    { loading: true, mark: "spent", session: "spent", after: null },
    // The page renewed its session since, or nothing was taken: it keeps it.
    { loading: true, mark: "older", session: "fresh", after: "fresh" },
    { loading: true, mark: null, session: "fresh", after: "fresh" },
    // A page that runs read its session long ago: the script leaves it alone.
    { loading: false, mark: "spent", session: "spent", after: "spent" },
  ];
  for (const { loading, mark, session, after } of cases) {
    const tab = page({ loading });
    const storage = tab.window.localStorage;
    storage.clear();
    storage.setItem(SESSION_KEY, session);
    if (mark !== null) {
      storage.setItem(RENEWING_KEY, mark);
    }
    tab.run();
    assert.equal(storage.getItem(SESSION_KEY), after);
    assert.equal(
      storage.getItem(RENEWING_KEY),
      loading ? null : mark,
      "a page that loads takes the mark away",
    );
  }
});

test("a session that the worker writes is only there for the page that starts next", () => {
  const before = page();
  const storage = before.window.localStorage;
  storage.clear();
  before.run();
  before.tell({ type: "page", action: "write", token: "token-b" });
  // The page that goes may start its own code only now: it finds no session to renew.
  assert.equal(storage.getItem(SESSION_KEY), null);

  for (const { loading, taken, session, startedWith } of [
    { loading: true, taken: false, session: "token-b", startedWith: "token-b" },
    // The worker took it to renew it before the next page started: it is spent.
    { loading: true, taken: true, session: null, startedWith: null },
    // A page that runs doesn't start with it.
    { loading: false, taken: false, session: null, startedWith: undefined },
  ]) {
    const next = page({ loading });
    const { localStorage } = next.window;
    localStorage.clear();
    localStorage.setItem(NEXT_KEY, "token-b");
    if (taken) {
      localStorage.setItem(RENEWING_KEY, "token-b");
    }
    next.run();
    assert.equal(localStorage.getItem(SESSION_KEY), session);
    assert.equal(localStorage.getItem(NEXT_KEY), loading ? null : "token-b");
    const [reply] = next.tell({ type: "page", action: "read" }).answers;
    assert.equal(
      (reply as { startedWith?: string | null }).startedWith,
      startedWith,
    );
  }
});

test("a page that the browser shows again as it was loads anew when the session changed meanwhile", () => {
  const cases = [
    // A switch in another tab brought the next player on, or signed the page out.
    { persisted: true, session: "bob", reloads: 1 },
    { persisted: true, session: null, reloads: 1 },
    // Nothing changed, or the page loads anew anyway.
    { persisted: true, session: "ada", reloads: 0 },
    { persisted: false, session: "bob", reloads: 0 },
  ];
  for (const { persisted, session, reloads } of cases) {
    const tab = page();
    const storage = tab.window.localStorage;
    storage.clear();
    storage.setItem(SESSION_KEY, "ada");
    tab.run();
    tab.window.dispatchEvent(new tab.window.Event("pagehide"));
    storage.clear();
    if (session !== null) {
      storage.setItem(SESSION_KEY, session);
    }
    const shown = new tab.window.Event("pageshow");
    Object.defineProperty(shown, "persisted", { value: persisted });
    tab.window.dispatchEvent(shown);
    assert.equal(tab.reloads.length, reloads, `${persisted} ${session}`);
  }
});

test("a read says what the page started with, so that the worker sees when the page has renewed it", () => {
  const read = { type: "page", action: "read" };
  const tab = page({ loading: true });
  const storage = tab.window.localStorage;
  storage.setItem(SESSION_KEY, "started");
  tab.run();
  assert.deepEqual(tab.tell(read).answers, [
    { token: "started", startedWith: "started", age: 0 },
  ]);
  storage.setItem(SESSION_KEY, "renewed");
  tab.clock.now += 1500;
  assert.deepEqual(tab.tell(read).answers, [
    { token: "renewed", startedWith: "started", age: 1500 },
  ]);

  // A page that starts without the session that the worker took starts with none.
  const after = page({ loading: true });
  after.window.localStorage.setItem(SESSION_KEY, "spent");
  after.window.localStorage.setItem(RENEWING_KEY, "spent");
  after.run();
  assert.deepEqual(after.tell(read).answers, [
    { token: null, startedWith: null, age: 0 },
  ]);
});

test("the content script writes only a token into the session of the page", () => {
  const tab = page();
  tab.run();
  tab.window.localStorage.setItem(SESSION_KEY, "token-a");

  for (const token of ["", 42, undefined]) {
    const { answers, results } = tab.tell({
      type: "page",
      action: "write",
      token,
    });
    assert.deepEqual(answers, [{ ok: false }]);
    assert.deepEqual(results, [false]);
  }
  assert.equal(tab.window.localStorage.getItem(SESSION_KEY), "token-a");
  assert.deepEqual(tab.reloads, []);
});

test("the content script answers only requests of the page from its own extension", () => {
  const tab = page();
  tab.run();
  tab.window.localStorage.setItem(SESSION_KEY, "token-a");

  for (const [message, sender] of [
    [null, { id: EXTENSION_ID }],
    ["read", { id: EXTENSION_ID }],
    [{ type: "popup", action: "read" }, { id: EXTENSION_ID }],
    [{ type: "page", action: "read" }, { id: "another-extension" }],
    [{ type: "page", action: "read" }, {}],
    [{ type: "page", action: "unknown" }, { id: EXTENSION_ID }],
  ] as const) {
    const { answers, results } = tab.tell(message, sender);
    assert.deepEqual(answers, [], JSON.stringify(message));
    assert.deepEqual(results, [false]);
  }
});

test("the content script does nothing in a tab that went to another site", () => {
  const tab = page({ url: "https://example.com/" });
  tab.run();
  assert.equal(tab.chrome.listeners.length, 0);
  assert.equal(tab.host(), null);
});

test("a second run beside a script that still works leaves that one in charge", () => {
  const tab = page();
  tab.run();
  tab.run();
  assert.equal(tab.chrome.listeners.length, 1);
  assert.equal(tab.document.querySelectorAll("player-switch-ui").length, 1);
});

test("the script of a new version takes over from one that was cut off, without a reload", async () => {
  const tab = page();
  tab.chrome.button = VIEW;
  tab.run();
  await settle();
  tab.tell({ type: "page", action: "toggleSwitcher" });
  const content = tab.document.createElement("main");
  tab.document.body.prepend(content);
  // The page made inert by the old switcher: the old script marked what it did.
  content.inert = true;
  content.setAttribute("data-player-switch-inert", "");
  // The update cuts the old script off, and the new one runs in the same world.
  tab.chrome.runtime.id = undefined;
  tab.chrome.runtime.id = EXTENSION_ID;
  (tab.world as { playerSwitchAlive?: () => boolean }).playerSwitchAlive = () =>
    false;
  tab.run();
  await settle();

  assert.equal(tab.document.querySelectorAll("player-switch-ui").length, 1);
  assert.equal(content.inert, false);
  assert.equal(content.hasAttribute("data-player-switch-inert"), false);
  assert.equal(tab.reloads.length, 0);
});

test("while players wait for the board, the next one stands beside the button and in its name", async () => {
  const tab = page();
  tab.chrome.button = { ...VIEW, next: "Bob" };
  tab.run();
  await settle();
  const button = tab.button();
  assert.equal(tab.next().hidden, false);
  assert.equal(tab.next().className, "next top-left");
  assert.equal(tab.next().textContent, "buttonNext: Bob");
  assert.equal(
    button.getAttribute("aria-label"),
    "switchButtonPlaying: Ada. buttonNext: Bob",
  );
  // A tap on the name opens the players, and another one closes them.
  tab.next().click();
  assert.match(tab.frame()?.src ?? "", /switcher\.html\?by=pointer$/);
  tab.next().click();
  assert.equal(tab.frame(), null);

  // The name goes with the line, and with the button.
  const show = (view: PageButtonView) =>
    tab.tell({ type: "page", action: "button", view });
  show(VIEW);
  assert.equal(tab.next().hidden, true);
  assert.equal(button.title, "switchButtonPlaying: Ada");
  show({
    ...VIEW,
    settings: { showButton: false, corner: "top-left" },
    next: "Bob",
  });
  assert.equal(tab.next().hidden, true);
});

test("the button shows the player in the corner that the settings say", async () => {
  const tab = page();
  tab.chrome.button = VIEW;
  tab.run();
  await settle();

  assert.deepEqual(tab.chrome.sent, [{ type: "button" }]);
  const button = tab.button();
  assert.equal(button.hidden, false);
  assert.equal(button.className, "button top-left");
  assert.equal(button.getAttribute("aria-label"), "switchButtonPlaying: Ada");
  assert.equal(button.title, "switchButtonPlaying: Ada");
  assert.equal(button.textContent, "A");
  assert.equal(button.getAttribute("aria-haspopup"), "dialog");
});

test("the button stays hidden while the worker has no view for it", async () => {
  for (const answer of [
    undefined,
    null,
    { settings: "none" },
    new Error("no worker"),
  ]) {
    const tab = page();
    tab.chrome.button = answer;
    tab.run();
    await settle();
    assert.equal(tab.button().hidden, true, String(answer));
  }
});

test("the button shows the picture of the player, the initial when it fails, and a symbol for nobody", async () => {
  const tab = page();
  tab.chrome.button = {
    ...VIEW,
    player: {
      name: "Ada",
      picture: "https://example.com/ada.png",
      initial: "A",
    },
  };
  tab.run();
  await settle();
  const image = tab.button().querySelector("img") as HTMLImageElement;
  assert.equal(image.src, "https://example.com/ada.png");
  assert.equal(image.alt, "");
  image.dispatchEvent(new tab.window.Event("error"));
  assert.equal(tab.button().querySelector("img"), null);
  assert.equal(tab.button().textContent, "A");

  tab.tell({
    type: "page",
    action: "button",
    view: {
      ...VIEW,
      settings: { showButton: false, corner: "bottom-left" },
      player: null,
    },
  });
  const button = tab.button();
  assert.equal(button.hidden, true);
  assert.equal(button.className, "button bottom-left");
  assert.equal(button.getAttribute("aria-label"), "switchButton");
  assert.ok(button.querySelector("svg path"));
});

test("a tap on the button lays the switcher over the page, which then takes no tap, and a second tap closes it", async () => {
  const tab = page();
  tab.chrome.button = VIEW;
  const before = tab.document.createElement("button");
  const asleep = tab.document.createElement("aside");
  asleep.inert = true;
  const drawing = tab.document.createElementNS(
    "http://www.w3.org/2000/svg",
    "svg",
  );
  tab.document.body.append(before, asleep, drawing);
  tab.run();
  await settle();
  before.focus();
  tab.button().click();

  const frame = tab.frame();
  assert.ok(frame);
  assert.equal(frame.src, `chrome-extension://${EXTENSION_ID}/switcher.html`);
  assert.equal(frame.title, "title");
  assert.equal(tab.button().getAttribute("aria-expanded"), "true");
  assert.equal(before.inert, true);
  assert.equal(before.hasAttribute("data-player-switch-inert"), true);
  // What was inert before stays so, and is not the switcher's to restore.
  assert.equal(asleep.hasAttribute("data-player-switch-inert"), false);
  frame.dispatchEvent(new tab.window.Event("load"));
  assert.equal(tab.document.activeElement, tab.host());
  // The shortcut closes it as well, and a second close changes nothing.
  tab.tell({ type: "page", action: "toggleSwitcher" });
  assert.equal(tab.frame(), null);
  tab.tell({ type: "page", action: "closeSwitcher" });
  assert.equal(tab.frame(), null);
  tab.tell({ type: "page", action: "toggleSwitcher" });
  assert.ok(tab.frame());

  tab.button().click();
  assert.equal(tab.frame(), null);
  assert.equal(tab.button().getAttribute("aria-expanded"), "false");
  assert.equal(before.inert, false);
  assert.equal(asleep.inert, true);
});

test("a tap or a click opens the switcher to show its focus only after a key, a key to show it at once", async () => {
  const tab = page();
  tab.chrome.button = VIEW;
  tab.run();
  await settle();
  // A tap or a click counts its clicks; Enter or Space on the button counts none.
  const click = (detail: number) =>
    tab
      .button()
      .dispatchEvent(
        new tab.window.MouseEvent("click", { bubbles: true, detail }),
      );

  click(1);
  assert.equal(
    tab.frame()?.src,
    `chrome-extension://${EXTENSION_ID}/switcher.html?by=pointer`,
  );
  click(1);
  assert.equal(tab.frame(), null);

  click(0);
  assert.equal(
    tab.frame()?.src,
    `chrome-extension://${EXTENSION_ID}/switcher.html`,
  );
  tab.tell({ type: "page", action: "closeSwitcher" });

  // The keyboard shortcut is a key, too.
  tab.tell({ type: "page", action: "toggleSwitcher" });
  assert.equal(
    tab.frame()?.src,
    `chrome-extension://${EXTENSION_ID}/switcher.html`,
  );
});

test("after a break, the players open by themselves, and only a match takes these away again", async () => {
  const tab = page();
  tab.chrome.button = VIEW;
  tab.run();
  await settle();
  const ask = (open: boolean) =>
    tab.tell({ type: "page", action: "ask", open });

  ask(true);
  const frame = tab.frame();
  assert.equal(
    frame?.src,
    `chrome-extension://${EXTENSION_ID}/switcher.html?by=itself`,
  );
  // A second question changes nothing in the players that stand open.
  ask(true);
  assert.equal(tab.frame(), frame);
  ask(false);
  assert.equal(tab.frame(), null);
  ask(false);
  assert.equal(tab.frame(), null);

  // The players that someone opened are theirs: no question, and no match closes them.
  tab.tell({ type: "page", action: "toggleSwitcher" });
  ask(true);
  assert.equal(
    tab.frame()?.src,
    `chrome-extension://${EXTENSION_ID}/switcher.html`,
  );
  ask(false);
  assert.ok(tab.frame());
});

test("no question stands before the button was ever drawn", () => {
  const tab = page();
  tab.run();
  tab.tell({ type: "page", action: "ask", open: false });
  assert.equal(tab.frame(), null);
});

test("the focus goes back to where it was in the page, or else to the button", async () => {
  const tab = page();
  tab.chrome.button = VIEW;
  const field = tab.document.createElement("input");
  tab.document.body.append(field);
  tab.run();
  await settle();

  field.focus();
  tab.tell({ type: "page", action: "toggleSwitcher" });
  tab.tell({ type: "page", action: "closeSwitcher" });
  assert.equal(tab.document.activeElement, field);

  // The shortcut opened it with the focus nowhere in the page: back to the button.
  field.blur();
  tab.tell({ type: "page", action: "toggleSwitcher" });
  tab.tell({ type: "page", action: "closeSwitcher" });
  assert.equal(tab.document.activeElement, tab.host());

  // A control that went away in between takes no focus, and a hidden button neither.
  tab.tell({
    type: "page",
    action: "button",
    view: { ...VIEW, settings: { showButton: false, corner: "top-left" } },
  });
  field.focus();
  tab.tell({ type: "page", action: "toggleSwitcher" });
  field.remove();
  (tab.document.activeElement as HTMLElement | null)?.blur();
  tab.tell({ type: "page", action: "closeSwitcher" });
  assert.equal(tab.document.activeElement, tab.document.body);
  // Nothing to close.
  assert.deepEqual(
    tab.tell({ type: "page", action: "closeSwitcher" }).answers,
    [{ ok: true }],
  );
});

test("closing before anything opened changes nothing", () => {
  const tab = page({ body: false });
  tab.run();
  assert.deepEqual(
    tab.tell({ type: "page", action: "closeSwitcher" }).answers,
    [{ ok: true }],
  );
});

test("before the page has a body, the script waits for it, and the switcher opens only in a page", async () => {
  const tab = page({ body: false });
  tab.chrome.button = VIEW;
  tab.run();
  assert.deepEqual(tab.chrome.sent, []);
  // The shortcut before the page is there: nothing to lay the switcher over.
  tab.tell({ type: "page", action: "toggleSwitcher" });
  assert.equal(tab.frame(), null);

  tab.document.documentElement.append(tab.document.createElement("body"));
  tab.document.dispatchEvent(new tab.window.Event("DOMContentLoaded"));
  await settle();
  assert.deepEqual(tab.chrome.sent, [{ type: "button" }]);
  assert.equal(tab.host()?.parentNode, tab.document.body);
});

test("in fullscreen the button moves into the element that shows, and back after", async () => {
  const tab = page();
  tab.chrome.button = VIEW;
  tab.run();
  await settle();
  const board = tab.document.createElement("div");
  tab.document.body.append(board);

  tab.setFullscreen(board);
  assert.equal(tab.host()?.parentNode, board);
  tab.setFullscreen(tab.document.documentElement);
  assert.equal(tab.host()?.parentNode, tab.document.body);
  tab.setFullscreen(null);
  assert.equal(tab.host()?.parentNode, tab.document.body);
});

test("an open switcher that moves into or out of fullscreen stays usable, over a page that takes no tap", async () => {
  const tab = page();
  tab.chrome.button = VIEW;
  const board = tab.document.createElement("div");
  const score = tab.document.createElement("p");
  board.append(score);
  const menu = tab.document.createElement("nav");
  tab.document.body.append(board, menu);
  tab.run();
  await settle();
  tab.tell({ type: "page", action: "toggleSwitcher" });
  assert.deepEqual([board.inert, menu.inert, score.inert], [true, true, false]);

  // The page goes fullscreen with an element that the open switcher made inert: the
  // switcher moves into it, which would make the switcher itself inert.
  tab.setFullscreen(board);
  assert.equal(tab.host()?.parentNode, board);
  assert.deepEqual([board.inert, score.inert], [false, true]);

  // Esc leaves the fullscreen: the page behind the switcher takes no tap again.
  tab.setFullscreen(null);
  assert.equal(tab.host()?.parentNode, tab.document.body);
  assert.deepEqual([board.inert, menu.inert, score.inert], [true, true, false]);
  // The move loads the frame anew, and the keyboard goes on inside it each time.
  menu.tabIndex = 0;
  menu.focus();
  for (let load = 0; load < 2; load += 1) {
    tab.frame()?.dispatchEvent(new tab.window.Event("load"));
    assert.equal(tab.document.activeElement, tab.host());
    (tab.document.activeElement as HTMLElement).blur();
  }

  tab.tell({ type: "page", action: "closeSwitcher" });
  assert.equal(
    tab.document.querySelectorAll("[data-player-switch-inert]").length,
    0,
  );
  assert.deepEqual([board.inert, menu.inert], [false, false]);
});

test("a script that an update cut off steps aside, and its button reloads the page", async () => {
  const tab = page();
  tab.chrome.button = VIEW;
  tab.run();
  await settle();
  const button = tab.button();
  tab.chrome.runtime.id = undefined;

  button.click();
  assert.equal(tab.host(), null);
  assert.deepEqual(tab.reloads, ["/"]);
  assert.deepEqual(tab.questions, []);
});

test("on a match page, the button of a cut-off script reloads only after a yes", async () => {
  for (const confirms of [false, true]) {
    const tab = page({
      url: `https://play.autodarts.com/${MATCH_ROUTE}/42`,
      confirms,
    });
    tab.chrome.button = VIEW;
    tab.run();
    await settle();
    const button = tab.button();
    tab.chrome.runtime.id = undefined;

    button.click();
    assert.deepEqual(tab.questions, ["reloadAfterUpdate"]);
    assert.deepEqual(tab.reloads, confirms ? [`/${MATCH_ROUTE}/42`] : []);
  }
});

test("the content script asks before a reload exactly where isMatchPage sees a match, with the route of page.ts", async () => {
  // The content script can't import page.ts and keeps its own copy of the route.
  for (const path of [
    `/${MATCH_ROUTE}/42`,
    `/${MATCH_ROUTE}/42/`,
    `/${MATCH_ROUTE}/`,
    "/history/matches/42",
    `/${LOBBY_ROUTE}/42`,
    "/",
  ]) {
    const url = `https://play.autodarts.com${path}`;
    const tab = page({ url, confirms: false });
    tab.chrome.button = VIEW;
    tab.run();
    await settle();
    const button = tab.button();
    tab.chrome.runtime.id = undefined;

    button.click();
    assert.equal(tab.questions.length > 0, isMatchPage(url), path);
  }
});

test("a cut-off script takes its button off the page when the page goes fullscreen", async () => {
  const tab = page();
  tab.chrome.button = VIEW;
  tab.run();
  await settle();
  tab.tell({ type: "page", action: "toggleSwitcher" });
  const other = tab.document.createElement("p");
  tab.document.body.append(other);
  tab.chrome.runtime.id = undefined;

  tab.setFullscreen(other);
  assert.equal(tab.host(), null);
  // The page that the switcher made inert works again.
  assert.equal(
    tab.document.querySelectorAll("[data-player-switch-inert]").length,
    0,
  );
  // Once retired, a change of fullscreen does nothing more.
  tab.setFullscreen(null);
  assert.equal(tab.host(), null);
});

test("while the venue mode asks for it, the page tells the worker of an input, at most every 15 seconds", async () => {
  const tab = page();
  tab.chrome.button = VIEW;
  tab.run();
  await settle();
  const input = (type: string) =>
    tab.window.dispatchEvent(new tab.window.Event(type));
  const activity = () =>
    tab.chrome.sent.filter(
      (message) => (message as { type: string }).type === "activity",
    ).length;

  // Not asked for: nothing goes to the worker.
  input("pointerdown");
  assert.equal(activity(), 0);

  tab.tell({
    type: "page",
    action: "button",
    view: { ...VIEW, reportActivity: true },
  });
  input("keydown");
  input("wheel");
  assert.equal(activity(), 1);
  tab.clock.now += 15_000;
  input("touchstart");
  assert.equal(activity(), 2);

  // A message the worker missed is sent again with the next input.
  tab.clock.now += 15_000;
  tab.chrome.activityFails = true;
  input("pointerdown");
  await settle();
  input("pointerdown");
  assert.equal(activity(), 4);

  // A script that an update cut off tells nothing more.
  tab.clock.now += 15_000;
  tab.chrome.runtime.id = undefined;
  input("pointerdown");
  assert.equal(activity(), 4);
});

/** A page whose inputs the worker hears of, as while the venue mode returns the display. */
async function venuePage(view: Partial<PageButtonView> = {}) {
  const tab = page();
  tab.chrome.button = { ...VIEW, reportActivity: true, ...view };
  tab.run();
  await settle();
  const returning = (notice: ReturnNotice | null) =>
    tab.tell({ type: "page", action: "returning", notice }).answers;
  const input = (type: string, target?: EventTarget) => {
    const event = new tab.window.Event(type, { bubbles: true });
    (target ?? tab.window).dispatchEvent(event);
  };
  const activity = () =>
    tab.chrome.sent.filter(
      (message) => (message as { type: string }).type === "activity",
    ).length;
  return { ...tab, returning, input, activity };
}

test("before the display returns, the page asks whether someone is still there, and says where it returns to", async () => {
  const tab = await venuePage();
  assert.deepEqual(tab.returning({ house: "Club" }), [{ ok: true }]);
  const [notice] = tab.notices();
  assert.ok(notice);
  assert.equal(notice.getAttribute("role"), "alert");
  assert.deepEqual(
    [...notice.querySelectorAll("p, button")].map((part) => part.textContent),
    ["returnQuestion", "returnTo: Club", "stillHere"],
  );
  // On the edge that the button leaves free.
  assert.ok(notice.classList.contains("bottom"));

  // Another notice takes the place of the first one.
  tab.returning({ house: null });
  assert.equal(tab.notices().length, 1);
  assert.match(tab.notices()[0]?.textContent ?? "", /returnSignOut/);

  const below = await venuePage({
    settings: { showButton: true, corner: "bottom-left" },
  });
  below.returning({ house: null });
  assert.ok(below.notices()[0]?.classList.contains("top"));
});

test("I'm still here tells the worker and takes the notice away, which still catches the finger", async () => {
  const tab = await venuePage();
  tab.returning({ house: "Club" });
  const [notice] = tab.notices();
  const button = notice?.querySelector("button") as HTMLButtonElement;

  // The finger lands on the button: the worker hears of it, and the button waits for it.
  tab.input("pointerdown", tab.host() as Element);
  assert.equal(tab.activity(), 1);
  assert.equal(notice?.classList.contains("gone"), false);
  button.click();
  assert.ok(notice?.classList.contains("gone"));
  assert.equal(notice?.getAttribute("aria-hidden"), "true");
  assert.equal(button.disabled, true);
  assert.equal(tab.activity(), 1);
  tab.pass(499);
  assert.equal(tab.notices().length, 1);
  tab.pass(1);
  assert.equal(tab.notices().length, 0);

  // The click of a screen reader comes without a finger or a key.
  tab.pass(60_000);
  tab.returning({ house: "Club" });
  tab.notices()[0]?.querySelector("button")?.click();
  assert.equal(tab.activity(), 2);
});

test("an input anywhere on the page or at the worker takes the notice away, and so does time", async () => {
  const tab = await venuePage();
  tab.returning({ house: "Club" });
  tab.input("keydown");
  assert.equal(tab.activity(), 1);
  tab.pass(500);
  assert.equal(tab.notices().length, 0);

  // Someone used the popup.
  tab.returning({ house: "Club" });
  assert.deepEqual(tab.returning(null), [{ ok: true }]);
  tab.pass(500);
  assert.equal(tab.notices().length, 0);

  // The display couldn't return, such as while Autodarts is out of reach.
  tab.returning({ house: "Club" });
  tab.pass(89_999);
  assert.equal(tab.notices()[0]?.classList.contains("gone"), false);
  tab.pass(1);
  assert.ok(tab.notices()[0]?.classList.contains("gone"));
  tab.pass(500);
  assert.equal(tab.notices().length, 0);

  // Without a notice, there is nothing to take away; nor before the script has its button.
  assert.deepEqual(tab.returning(null), [{ ok: true }]);
  const early = page({ body: false });
  early.run();
  assert.deepEqual(
    early.tell({ type: "page", action: "returning", notice: null }).answers,
    [{ ok: true }],
  );
});
