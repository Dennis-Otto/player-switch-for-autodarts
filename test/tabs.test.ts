import assert from "node:assert/strict";
import { test } from "node:test";

import type { Identity } from "../src/autodarts.ts";
import type { PageRequest } from "../src/messages.ts";
import { createQueue } from "../src/queue.ts";
import { EMPTY, find, park, setActive } from "../src/state.ts";
import { type Deps, signOutForNewAccount, switchTo } from "../src/switch.ts";
import {
  ANSWER_ATTEMPTS,
  createPage,
  injectAll,
  NoPageError,
  type OpenTab,
  PLAY_URL,
  POLL_MS,
  preparePage,
  rankTabs,
  reach,
  SETTLE_ATTEMPTS,
  STARTING_MS,
  settleTab,
  showPage,
  type Tab,
  type TabsPort,
  withPage,
} from "../src/tabs.ts";
import { FakeAutodarts, FakeStore } from "./helpers.ts";

const ada: Identity = { id: "a", username: "ada", name: "Ada", picture: null };
const bob: Identity = { id: "b", username: "bob", name: "Bob", picture: null };

/** A tab of the fake browser, with how its page is doing. */
interface FakeTab extends OpenTab {
  /**
   * How many more requests find no content script, as while the tab loads, or until
   * the extension runs one there, as in a tab that was open before an update.
   */
  silentFor: number;
  /** Whether the browser refuses to run a script in the tab, as in a discarded tab. */
  blocked: boolean;
  /** How many more answers until the page renews the session it started with. */
  renewsIn: number | null;
  /** The session the page started with, which it renews; unknown before the tab loads. */
  startedWith: string | null | undefined;
  /** How many more requests the page that goes answers before the next one loads. */
  lingersFor: number;
  /** When its page started, on the clock of the browser. */
  loadedAt: number;
}

interface FakeTabOptions {
  windowId?: number;
  active?: boolean;
  lastAccessed?: number;
  silentFor?: number;
  blocked?: boolean;
}

/**
 * A browser with Autodarts tabs that share one `localStorage`, as the tabs of one site
 * do. A tab that (re)loads, also after a write or a clear as `content.js` does, finds
 * no content script for a while, and its page renews the session it started with, as
 * Autodarts does when it starts. Time passes for every page with each answer of any
 * tab, so pages that start together renew the same token, as they do in a browser.
 */
class FakeBrowser implements TabsPort {
  /** The refresh token in the `localStorage` of Autodarts. */
  token: string | null;
  readonly tabs: FakeTab[] = [];
  focused: number | undefined = 1;
  /** What the extension did with the tabs, in order. */
  readonly log: string[] = [];
  waits = 0;
  /** The time that the waits took, in milliseconds. */
  private clock = 0;
  /** How many requests a tab that (re)loads lets pass before its content script answers. */
  loadingFor = 1;
  /**
   * How many requests the page before a (re)load still answers, as in a browser, which
   * keeps it until the server sends the next one.
   */
  lingersFor = 0;
  /** How many answers a page that starts gives before it renews its session; null for never. */
  renewsAfter: number | null = 2;
  /** What the page does to renew its session. */
  renew: (token: string) => Promise<string | null> = (token) =>
    Promise.resolve(`${token}+`);
  /** Tabs that close as soon as they would reload. */
  readonly closing = new Set<number>();
  /** Whether a tab that opens has an id. */
  opensWithId = true;
  private nextId = 100;

  constructor(token: string | null = null) {
    this.token = token;
  }

  add(id: number, options: FakeTabOptions = {}): this {
    this.tabs.push({
      id,
      windowId: options.windowId ?? 1,
      active: options.active ?? false,
      lastAccessed: options.lastAccessed,
      silentFor: options.silentFor ?? 0,
      blocked: options.blocked ?? false,
      renewsIn: null,
      startedWith: undefined,
      lingersFor: 0,
      loadedAt: 0,
    });
    return this;
  }

  query(): Promise<Tab[]> {
    return Promise.resolve(
      this.tabs.map(({ id, windowId, active, lastAccessed }) => ({
        id,
        windowId,
        active,
        lastAccessed,
      })),
    );
  }

  focusedWindow(): Promise<number | undefined> {
    return Promise.resolve(this.focused);
  }

  async send(tabId: number, request: PageRequest): Promise<unknown> {
    const tab = this.tabs.find((candidate) => candidate.id === tabId);
    if (tab !== undefined && tab.lingersFor > 0) {
      tab.lingersFor -= 1;
      this.log.push(`${request.action} ${tabId} before it goes`);
      return { token: this.token };
    }
    if (tab === undefined || tab.silentFor > 0) {
      if (tab !== undefined) {
        tab.silentFor -= 1;
      }
      throw new Error(
        "Could not establish connection. Receiving end does not exist.",
      );
    }
    await this.tick();
    this.log.push(`${request.action} ${tabId}`);
    switch (request.action) {
      case "read":
      case "take":
        return tab.startedWith === undefined
          ? { token: this.token }
          : {
              token: this.token,
              startedWith: tab.startedWith,
              age: this.clock - tab.loadedAt,
            };
      case "write":
        this.token = request.token;
        this.load(tab);
        return { ok: true };
      case "clear":
        this.token = null;
        this.load(tab);
        return { ok: true };
      default:
        return { ok: true };
    }
  }

  /**
   * Runs the content script in a tab: from then on it answers, as Chrome runs the
   * script once the page is ready, also in a page that still loads.
   */
  inject(tabId: number): Promise<void> {
    this.log.push(`inject ${tabId}`);
    const tab = this.tabs.find((candidate) => candidate.id === tabId);
    if (tab === undefined || tab.blocked) {
      return Promise.reject(new Error(`Cannot access the tab ${tabId}.`));
    }
    tab.silentFor = 0;
    return Promise.resolve();
  }

  /** Lets time pass: each page that starts renews its session after a few ticks. */
  private async tick(): Promise<void> {
    for (const tab of this.tabs) {
      if (tab.renewsIn === null) {
        continue;
      }
      tab.renewsIn -= 1;
      if (tab.renewsIn > 0) {
        continue;
      }
      tab.renewsIn = null;
      if (typeof tab.startedWith === "string") {
        this.token = await this.renew(tab.startedWith);
      }
    }
  }

  /** Lets time pass until every page has started. */
  async idle(): Promise<void> {
    while (this.tabs.some((tab) => tab.renewsIn !== null)) {
      await this.tick();
    }
  }

  reload(tabId: number): Promise<void> {
    this.log.push(`reload ${tabId}`);
    const tab = this.tabs.find((candidate) => candidate.id === tabId);
    if (tab === undefined || this.closing.has(tabId)) {
      return Promise.reject(new Error(`No tab with id: ${tabId}.`));
    }
    this.load(tab);
    return Promise.resolve();
  }

  open(url: string, active: boolean): Promise<Tab> {
    this.log.push(`open ${url} ${active ? "in front" : "behind"}`);
    const tab: FakeTab = {
      id: this.nextId,
      windowId: this.focused ?? 1,
      active,
      silentFor: 0,
      blocked: false,
      renewsIn: null,
      startedWith: undefined,
      lingersFor: 0,
      loadedAt: 0,
    };
    this.nextId += 1;
    this.load(tab);
    this.tabs.push(tab);
    const { id, windowId } = tab;
    return Promise.resolve(
      this.opensWithId ? { id, windowId, active } : { windowId, active },
    );
  }

  focus(tab: OpenTab): Promise<void> {
    this.log.push(`focus ${tab.id}`);
    return Promise.resolve();
  }

  wait(ms: number): Promise<void> {
    assert.equal(ms, POLL_MS);
    this.waits += 1;
    this.clock += ms;
    return Promise.resolve();
  }

  private load(tab: FakeTab): void {
    tab.silentFor = this.loadingFor;
    tab.lingersFor = this.lingersFor;
    tab.loadedAt = this.clock;
    tab.renewsIn = this.renewsAfter;
    tab.startedWith = this.token;
  }
}

test("the tab shown in the window used last comes first, wherever the browser lists it", () => {
  const tabs: Tab[] = [
    { id: 1, windowId: 1, active: false, lastAccessed: 900 },
    { id: 2, windowId: 2, active: true, lastAccessed: 100 },
    { id: 3, windowId: 1, active: true, lastAccessed: 50 },
  ];
  assert.deepEqual(
    rankTabs(tabs, 1).map((tab) => tab.id),
    [3, 2, 1],
  );
});

test("without a window used last, the tabs shown in their windows still come first", () => {
  const tabs: Tab[] = [
    { id: 1, windowId: 1, active: false, lastAccessed: 900 },
    { id: 2, windowId: 2, active: true, lastAccessed: 100 },
    { id: 3, windowId: 1, active: true, lastAccessed: 200 },
  ];
  assert.deepEqual(
    rankTabs(tabs, undefined).map((tab) => tab.id),
    [3, 2, 1],
  );
});

test("among the hidden tabs, the one shown most recently comes first", () => {
  const tabs: Tab[] = [
    { id: 1, windowId: 1, active: false, lastAccessed: 100 },
    { id: 2, windowId: 1, active: false },
    { id: 3, windowId: 1, active: false, lastAccessed: 300 },
    { id: 4, windowId: 1, active: false },
  ];
  // Tabs that the browser gives no time keep its order, after the others.
  assert.deepEqual(
    rankTabs(tabs, 1).map((tab) => tab.id),
    [3, 1, 2, 4],
  );
});

test("a tab without an id is left out, as the browser can't address it", () => {
  const tabs: Tab[] = [
    { windowId: 1, active: true },
    { id: 2, windowId: 1, active: false },
  ];
  assert.deepEqual(rankTabs(tabs, 1), [{ id: 2, windowId: 1, active: false }]);
  assert.deepEqual(rankTabs([], 1), []);
});

test("the page reads the session from the tab in front, not the first one listed", async () => {
  const browser = new FakeBrowser("t").add(1).add(2, { active: true });
  assert.equal(await createPage(browser).readToken(), "t");
  assert.deepEqual(browser.log, ["read 2"]);
});

test("a preferred tab takes the request first, and the others reload after a write", async () => {
  const browser = new FakeBrowser("t").add(1, { active: true }).add(2);
  assert.equal(await createPage(browser, 2).readToken(), "t");
  await createPage(browser, 2).writeToken("new");
  assert.deepEqual(browser.log.slice(0, 2), ["read 2", "write 2"]);
  assert.ok(browser.log.includes("reload 1"));
});

test("the page takes the session to renew it, and gives it back, at the tab of a read", async () => {
  const browser = new FakeBrowser("t").add(1).add(2, { active: true });
  const page = createPage(browser, 1);
  assert.equal(await page.takeToken(), "t");
  await page.releaseToken();
  // Neither changes the session, so no tab reloads.
  assert.deepEqual(browser.log, ["take 1", "release 1"]);
  await assert.rejects(
    createPage(new FakeBrowser("t")).releaseToken(),
    NoPageError,
  );
});

test("a preferred tab that closed leaves the request to the tab in front", async () => {
  const browser = new FakeBrowser("t").add(1, { active: true });
  assert.equal(await createPage(browser, 9).readToken(), "t");
  assert.deepEqual(browser.log, ["read 1"]);
});

test("a tab in front whose content script doesn't answer gets the one of this version and takes the request", async () => {
  // As after an update of the extension: the tab in front runs the script of the version
  // before, which no longer answers, and would stay so for good without a new one.
  const browser = new FakeBrowser("t")
    .add(1)
    .add(2, { active: true, silentFor: 99 });
  assert.equal(await createPage(browser).readToken(), "t");
  assert.deepEqual(browser.log, ["inject 2", "read 2"]);
});

test("when the browser can't run the content script in the tab in front, the next one takes the request", async () => {
  const browser = new FakeBrowser("t")
    .add(1)
    .add(2, { active: true, silentFor: 99, blocked: true });
  assert.equal(await createPage(browser).readToken(), "t");
  assert.deepEqual(browser.log, ["inject 2", "read 1"]);
});

test("a tab that has the content script answers without a second one", async () => {
  const browser = new FakeBrowser("t").add(1, { active: true });
  assert.deepEqual(await reach(browser, 1, { type: "page", action: "read" }), {
    token: "t",
  });
  assert.deepEqual(browser.log, ["read 1"]);
});

test("a tab that doesn't answer even with the content script of this version fails the request", async () => {
  // As in a page whose frame went away while the script ran.
  const browser = new FakeBrowser("t").add(1, { active: true, silentFor: 99 });
  browser.inject = () => Promise.resolve();
  await assert.rejects(
    reach(browser, 1, { type: "page", action: "read" }),
    /Receiving end does not exist/,
  );
});

test("the page fails with NoPageError when no tab answers, or none is open", async () => {
  const silent = new FakeBrowser("t")
    .add(1, { silentFor: 5, blocked: true })
    .add(2, { silentFor: 5, blocked: true });
  await assert.rejects(createPage(silent).readToken(), NoPageError);
  await assert.rejects(
    createPage(new FakeBrowser("t")).writeToken("n"),
    NoPageError,
  );
  await assert.rejects(
    createPage(new FakeBrowser("t")).clearToken(),
    NoPageError,
  );
});

test("a write reaches a page that is between two loads, where no script runs yet", async () => {
  // Someone signs in on the page and it loads again, just as the worker renewed that session.
  const browser = new FakeBrowser(null).add(1, {
    active: true,
    silentFor: 7,
    blocked: true,
  });
  await createPage(browser).writeToken("fresh");
  assert.equal(browser.token, "fresh+");
  assert.ok(browser.log.includes("write 1"));

  // A sign-out as well.
  const signedIn = new FakeBrowser("t").add(1, { silentFor: 7, blocked: true });
  await createPage(signedIn).clearToken();
  assert.equal(signedIn.token, null);
});

test("a write gives up on a tab that never answers, and at once when the last tab closes", async () => {
  const dead = new FakeBrowser("t").add(1, {
    silentFor: Number.POSITIVE_INFINITY,
    blocked: true,
  });
  await assert.rejects(createPage(dead).writeToken("n"), NoPageError);
  assert.equal(dead.waits, ANSWER_ATTEMPTS - 1);

  const closing = new FakeBrowser("t").add(1, {
    silentFor: Number.POSITIVE_INFINITY,
    blocked: true,
  });
  const wait = closing.wait.bind(closing);
  closing.wait = (ms) => {
    closing.tabs.length = 0;
    return wait(ms);
  };
  await assert.rejects(createPage(closing).writeToken("n"), NoPageError);
  assert.equal(closing.waits, 1);
});

test("the page reads no session from an answer without a token", async () => {
  const answers: unknown[] = [undefined, null, "t", { token: 7 }, {}];
  for (const answer of answers) {
    const browser = new FakeBrowser().add(1, { active: true });
    browser.send = () => Promise.resolve(answer);
    assert.equal(await createPage(browser).readToken(), null);
  }
});

test("a new session goes into the tab in front, and every other Autodarts tab reloads", async () => {
  const browser = new FakeBrowser("old")
    .add(1, { lastAccessed: 10 })
    .add(2, { windowId: 2, active: true })
    .add(3, { active: true });
  await createPage(browser).writeToken("new");
  // One tab after another: each reloads once the one before has renewed the session.
  assert.equal(browser.token, "new+++");
  assert.deepEqual(browser.log, [
    "write 3",
    "read 3",
    "read 3",
    "reload 2",
    "read 2",
    "read 2",
    "reload 1",
    "read 1",
    "read 1",
  ]);
  await browser.idle();
  assert.equal(browser.token, "new+++");
});

test("a sign-out clears the session in the tab in front and reloads the others", async () => {
  const browser = new FakeBrowser("old").add(1, { active: true }).add(2);
  await createPage(browser).clearToken();
  assert.equal(browser.token, null);
  // Without a session, a page that starts has nothing to renew and needs no waiting.
  assert.deepEqual(browser.log, ["clear 1", "read 1", "reload 2", "read 2"]);
});

test("a tab that closed before its reload doesn't fail the switch", async () => {
  const browser = new FakeBrowser("old").add(1, { active: true }).add(2).add(3);
  browser.closing.add(2);
  await createPage(browser).writeToken("new");
  assert.deepEqual(browser.log, [
    "write 1",
    "read 1",
    "read 1",
    "reload 2",
    "reload 3",
    "read 3",
    "read 3",
  ]);
});

test("a tab that doesn't come back after its reload doesn't fail the switch", async () => {
  const browser = new FakeBrowser("old").add(1, { active: true }).add(2);
  browser.loadingFor = ANSWER_ATTEMPTS;
  await createPage(browser).writeToken("new");
  assert.equal(browser.token, "new");
  assert.deepEqual(browser.log, ["write 1", "reload 2"]);
  assert.equal(browser.waits, 2 * (ANSWER_ATTEMPTS - 1));
});

test("pages that reload after a write renew the new session one at a time, so none is spent twice", async () => {
  const autodarts = new FakeAutodarts();
  const browser = withAutodarts(autodarts, autodarts.issue("a"))
    .add(1, { active: true })
    .add(2)
    .add(3, { windowId: 2 });
  await createPage(browser).writeToken(autodarts.issue("b"));
  await browser.idle();
  assert.equal(autodarts.reuses, 0);
  assert.equal(browser.token, autodarts.live.get("b"));
  // The written token and one renewal per tab after it: each tab started with a fresh one.
  assert.equal(autodarts.refreshes.length, 3);
});

test("a page that still answers before it goes, and the gap after it, start no other tab too early", async () => {
  const autodarts = new FakeAutodarts();
  const browser = withAutodarts(autodarts, autodarts.issue("a"))
    .add(1, { active: true })
    .add(2);
  browser.lingersFor = 1;
  await createPage(browser).writeToken(autodarts.issue("b"));
  await browser.idle();
  // Between the two pages of a tab no content script answers: the wait goes on until the
  // new page has renewed the session, and only then the next tab starts with it.
  assert.deepEqual(browser.log, [
    "write 1",
    "read 1 before it goes",
    "read 1",
    "read 1",
    "reload 2",
    "read 2 before it goes",
    "read 2",
    "read 2",
  ]);
  assert.equal(autodarts.reuses, 0);
  assert.equal(browser.token, autodarts.live.get("b"));
});

/** Eighteen seconds: more than twice the time of a page that can't say whether it still starts. */
const SLOW = 2 * SETTLE_ATTEMPTS + 8;

test("on a slow computer, a switch waits for each page as long as it takes to start", async () => {
  const autodarts = new FakeAutodarts();
  const browser = withAutodarts(autodarts, autodarts.issue("a"))
    .add(1, { active: true })
    .add(2);
  browser.renewsAfter = SLOW;
  await createPage(browser).writeToken(autodarts.issue("b"));
  await browser.idle();
  assert.equal(autodarts.reuses, 0);
  assert.equal(browser.token, autodarts.live.get("b"));
  assert.equal(autodarts.refreshes.length, 2);
});

test("a page before that answers for long, as behind a slow network, starts no other tab too early", async () => {
  const autodarts = new FakeAutodarts();
  const browser = withAutodarts(autodarts, autodarts.issue("a"))
    .add(1, { active: true })
    .add(2);
  browser.lingersFor = SLOW;
  await createPage(browser).writeToken(autodarts.issue("b"));
  await browser.idle();
  assert.equal(autodarts.reuses, 0);
  assert.equal(browser.token, autodarts.live.get("b"));
});

test("on a slow computer, a new session is read only once its page has renewed it", async () => {
  const autodarts = new FakeAutodarts();
  const browser = withAutodarts(autodarts, autodarts.issue("a")).add(1, {
    active: true,
  });
  browser.renewsAfter = SLOW;
  await browser.reload(1);
  await settleTab(browser, 1);
  const token = await createPage(browser, 1).takeToken();
  assert.equal(token, autodarts.live.get("a"));
  assert.equal(autodarts.refreshes.length, 1);
});

test("a page that never renewed its session is waited for once, and no longer when it runs for long", async () => {
  // As one that started while Autodarts couldn't be reached.
  const browser = new FakeBrowser("t").add(1, { active: true });
  browser.renewsAfter = null;
  await browser.reload(1);
  assert.equal(await createPage(browser).takeToken(), "t");
  const waited = browser.waits;
  assert.ok(waited * POLL_MS <= STARTING_MS, String(waited));
  assert.equal(await createPage(browser).takeToken(), "t");
  assert.equal(browser.waits, waited);
});

test("a tab that closes while its page loads ends the wait at once", async () => {
  const browser = new FakeBrowser("old").add(1, { active: true }).add(2);
  browser.lingersFor = 1;
  const wait = browser.wait.bind(browser);
  browser.wait = (ms) => {
    // The person closes the tab in front right after the switch.
    if (browser.tabs[0]?.id === 1) {
      browser.tabs.shift();
    }
    return wait(ms);
  };
  await createPage(browser).writeToken("new");
  assert.deepEqual(browser.log.slice(0, 3), [
    "write 1",
    "read 1 before it goes",
    "reload 2",
  ]);
  assert.ok(browser.waits < ANSWER_ATTEMPTS);
});

test("after an update, a write goes into the tab in front without reloading it first", async () => {
  // Both tabs run the content script of the version before, which no longer answers.
  const browser = new FakeBrowser("old")
    .add(1, { active: true, silentFor: 99 })
    .add(2, { silentFor: 99 });
  await createPage(browser).writeToken("new");
  assert.deepEqual(browser.log, [
    "inject 1",
    "write 1",
    "read 1",
    "read 1",
    "reload 2",
    "read 2",
    "read 2",
  ]);
  assert.equal(browser.token, "new++");
});

test("a write that reaches only a later tab still reloads the one in front", async () => {
  // As with a tab in front that the browser discarded: no script runs there until a
  // reload loads the page again.
  const browser = new FakeBrowser("old")
    .add(1, { active: true, silentFor: 1, blocked: true })
    .add(2);
  await createPage(browser).writeToken("new");
  assert.deepEqual(browser.log, [
    "inject 1",
    "write 2",
    "read 2",
    "read 2",
    "reload 1",
    "read 1",
    "read 1",
  ]);
});

test("Open Autodarts opens a tab in front when none is open", async () => {
  const browser = new FakeBrowser();
  await showPage(browser);
  assert.deepEqual(browser.log, [`open ${PLAY_URL} in front`]);
});

test("Open Autodarts brings the tab in front forward and leaves a tab that answers as it is", async () => {
  const browser = new FakeBrowser("t")
    .add(1)
    .add(2, { windowId: 2, active: true });
  await showPage(browser);
  assert.deepEqual(browser.log, ["focus 2", "read 2"]);
});

test("Open Autodarts gives a tab without a content script the one of this version, and no reload", async () => {
  const browser = new FakeBrowser("t").add(1, { active: true, silentFor: 99 });
  await showPage(browser);
  assert.deepEqual(browser.log, ["focus 1", "inject 1", "read 1"]);
});

test("Open Autodarts reloads a tab that no content script reaches", async () => {
  const browser = new FakeBrowser("t").add(1, {
    active: true,
    silentFor: 1,
    blocked: true,
  });
  await showPage(browser);
  assert.deepEqual(browser.log, ["focus 1", "inject 1", "reload 1"]);
});

test("the keyboard shortcut reaches a tab that was open before an update", async () => {
  const browser = new FakeBrowser("t").add(1, { active: true, silentFor: 99 });
  assert.deepEqual(
    await reach(browser, 1, { type: "page", action: "toggleSwitcher" }),
    { ok: true },
  );
  assert.deepEqual(browser.log, ["inject 1", "toggleSwitcher 1"]);
});

test("an install or an update runs the content script in every open Autodarts tab", async () => {
  const browser = new FakeBrowser("t")
    .add(1, { active: true, silentFor: 99 })
    .add(2, { silentFor: 99, blocked: true })
    .add(3, { windowId: 2, silentFor: 99 });
  // A tab that refuses the script, as a discarded one, stops none of the others.
  await injectAll(browser);
  assert.deepEqual(browser.log, ["inject 1", "inject 2", "inject 3"]);
  assert.deepEqual(
    browser.tabs.map((tab) => tab.silentFor),
    [0, 99, 0],
  );
});

test("an install or an update leaves out a tab that the browser can't address", async () => {
  const browser = new FakeBrowser("t").add(1);
  browser.query = () =>
    Promise.resolve([
      { windowId: 1, active: true },
      { id: 1, windowId: 1, active: false },
    ]);
  await injectAll(browser);
  assert.deepEqual(browser.log, ["inject 1"]);
});

test("with no tab open, a tab opens behind the popup and the task runs once it answers", async () => {
  const browser = new FakeBrowser(null);
  browser.loadingFor = 3;
  const page = createPage(browser);
  const token = await withPage(browser, () => page.readToken());
  assert.equal(token, null);
  assert.deepEqual(browser.log, [
    `open ${PLAY_URL} behind`,
    "read 100",
    "read 100",
    "focus 100",
  ]);
  // Three looks found no content script yet, and no session meant nothing to wait for.
  assert.equal(browser.waits, 3);
});

test("a page that starts renews its session before the task reads it", async () => {
  const browser = new FakeBrowser("t");
  browser.loadingFor = 0;
  browser.renewsAfter = 3;
  const page = createPage(browser);
  assert.equal(await withPage(browser, () => page.readToken()), "t+");
  // The page answered "t" twice and renewed it at the third look.
  assert.deepEqual(browser.log, [
    `open ${PLAY_URL} behind`,
    "read 100",
    "read 100",
    "read 100",
    "read 100",
    "focus 100",
  ]);
  assert.equal(browser.waits, 2);
});

test("a page that renews nothing is waited for until it has run for half a minute", async () => {
  const browser = new FakeBrowser("t");
  browser.loadingFor = 0;
  browser.renewsAfter = null;
  assert.equal(await preparePage(browser).then((tab) => tab?.id), 100);
  assert.equal(browser.waits, STARTING_MS / POLL_MS);
});

test("a page that ends its session as it starts needs no more waiting", async () => {
  const browser = new FakeBrowser("dead");
  browser.loadingFor = 0;
  browser.renew = () => Promise.resolve(null);
  await preparePage(browser);
  assert.equal(browser.token, null);
  assert.equal(browser.waits, 1);
});

test("a tab that never answers ends in NoPageError", async () => {
  const browser = new FakeBrowser("t");
  browser.loadingFor = ANSWER_ATTEMPTS;
  await assert.rejects(preparePage(browser), NoPageError);
  assert.equal(browser.waits, ANSWER_ATTEMPTS - 1);
});

test("a tab that opens without an id ends in NoPageError", async () => {
  const browser = new FakeBrowser("t");
  browser.opensWithId = false;
  await assert.rejects(preparePage(browser), NoPageError);
});

test("open tabs that don't answer: the one in front reloads, and no new tab opens", async () => {
  // As with tabs that the browser discarded: no tab answers, and no script runs in one,
  // until a reload loads its page again.
  const browser = new FakeBrowser(null)
    .add(1, { silentFor: 9, blocked: true })
    .add(2, { active: true, silentFor: 9, blocked: true });
  const page = createPage(browser);
  assert.equal(await withPage(browser, () => page.readToken()), null);
  assert.deepEqual(browser.log, [
    "inject 2",
    "inject 1",
    "reload 2",
    "read 2",
    "read 2",
  ]);
  assert.equal(browser.tabs.length, 2);
});

test("a tab that was opened stays behind when the task says its result isn't worth showing", async () => {
  const browser = new FakeBrowser(null);
  const page = createPage(browser);
  const result = await withPage(
    browser,
    async () => ({ ok: false, token: await page.readToken() }),
    (outcome) => outcome.ok,
  );
  assert.deepEqual(result, { ok: false, token: null });
  assert.ok(!browser.log.some((entry) => entry.startsWith("focus")));
});

test("a tab that closes before it can come to the front doesn't fail the task", async () => {
  const browser = new FakeBrowser(null);
  browser.focus = () => Promise.reject(new Error("No tab with id: 100."));
  const page = createPage(browser);
  assert.equal(await withPage(browser, () => page.readToken()), null);
});

test("a task that works the first time opens nothing", async () => {
  const browser = new FakeBrowser("t").add(1, { active: true });
  const page = createPage(browser);
  assert.equal(await withPage(browser, () => page.readToken()), "t");
  assert.deepEqual(browser.log, ["read 1"]);
});

test("a task that fails for another reason fails as it is, and opens nothing", async () => {
  const browser = new FakeBrowser();
  await assert.rejects(
    withPage(browser, () => Promise.reject(new Error("offline"))),
    /offline/,
  );
  assert.deepEqual(browser.log, []);
});

/** A fake browser whose Autodarts page renews its session at a fake Autodarts. */
function withAutodarts(
  autodarts: FakeAutodarts,
  token: string | null,
): FakeBrowser {
  const browser = new FakeBrowser(token);
  browser.renew = async (current) => {
    const response = await autodarts.fetch(
      "https://api.autodarts.com/auth/v1/refresh",
      {
        method: "POST",
        body: JSON.stringify({ refresh_token: current }),
      },
    );
    if (!response.ok) {
      return null;
    }
    return ((await response.json()) as { refresh_token: string }).refresh_token;
  };
  return browser;
}

function deps(
  store: FakeStore,
  browser: FakeBrowser,
  autodarts: FakeAutodarts,
): Deps {
  return {
    store,
    page: createPage(browser),
    fetcher: autodarts.fetch,
    now: () => 1000,
    queue: createQueue(),
  };
}

test("with two windows, a switch happens on the tab in front and the other tab reloads", async () => {
  const autodarts = new FakeAutodarts();
  const browser = withAutodarts(autodarts, autodarts.issue("a"))
    .add(1, { windowId: 2, active: true })
    .add(2, { windowId: 1, active: true });
  const store = new FakeStore(
    setActive(park(EMPTY, bob, autodarts.issue("b"), 0), ada),
  );
  const result = await switchTo(deps(store, browser, autodarts), "b");
  assert.ok(result.ok);
  await browser.idle();
  // Both pages renewed Bob's session, one after the other, and his session still works.
  assert.equal(autodarts.reuses, 0);
  assert.equal(browser.token, autodarts.live.get("b"));
  // The switch reads the page, then takes Ada's session to keep it, then writes Bob's.
  assert.deepEqual(browser.log, [
    "read 2",
    "take 2",
    "write 2",
    "read 2",
    "read 2",
    "reload 1",
    "read 1",
    "read 1",
  ]);
  assert.equal(store.state.activeId, "b");
});

test("after an update, a switch with two tabs open reloads only the other tab and spends no token twice", async () => {
  const autodarts = new FakeAutodarts();
  // Both tabs were open before the update, so the content script in each of them was cut
  // off; the tab on the board display in window 1 is the one in front.
  const browser = withAutodarts(autodarts, autodarts.issue("a"))
    .add(1, { windowId: 2, active: true, silentFor: 99 })
    .add(2, { windowId: 1, active: true, silentFor: 99 });
  const store = new FakeStore(
    setActive(park(EMPTY, bob, autodarts.issue("b"), 0), ada),
  );
  const result = await switchTo(deps(store, browser, autodarts), "b");
  assert.ok(result.ok);
  await browser.idle();
  assert.deepEqual(browser.log.slice(0, 4), [
    "inject 2",
    "read 2",
    "take 2",
    "write 2",
  ]);
  assert.ok(!browser.log.includes("reload 2"));
  assert.ok(browser.log.includes("reload 1"));
  // Both tabs show Bob, nobody's session was sent twice, and Ada's parked token works.
  assert.equal(autodarts.reuses, 0);
  assert.equal(browser.token, autodarts.live.get("b"));
  assert.equal(find(store.state, "a")?.token, autodarts.live.get("a"));
  assert.equal(store.state.activeId, "b");
});

test("a tap while the page starts waits until it has renewed its session, and spends no token twice", async () => {
  const autodarts = new FakeAutodarts();
  const browser = withAutodarts(autodarts, autodarts.issue("a")).add(1, {
    active: true,
  });
  const store = new FakeStore(
    setActive(park(EMPTY, bob, autodarts.issue("b"), 0), ada),
  );
  // The browser just started with Autodarts, whose code takes a moment, and someone taps.
  browser.renewsAfter = 3;
  await browser.reload(1);
  const result = await switchTo(deps(store, browser, autodarts), "b");
  assert.ok(result.ok);
  await browser.idle();
  assert.equal(autodarts.reuses, 0);
  assert.equal(browser.token, autodarts.live.get("b"));
  assert.equal(find(store.state, "a")?.token, autodarts.live.get("a"));
  assert.deepEqual(browser.log.slice(0, 5), [
    "reload 1",
    "inject 1",
    "read 1",
    "take 1",
    "release 1",
  ]);
});

test("a tap with no Autodarts tab open opens one, switches there and keeps the player before", async () => {
  const autodarts = new FakeAutodarts();
  // Ada played last: her session is in the storage of Autodarts, with no tab open.
  const browser = withAutodarts(autodarts, autodarts.issue("a"));
  const store = new FakeStore(
    setActive(park(EMPTY, bob, autodarts.issue("b"), 0), ada),
  );
  const run = deps(store, browser, autodarts);

  const result = await withPage(
    browser,
    () => switchTo(run, "b"),
    (outcome) => outcome.ok,
  );
  assert.ok(result.ok);
  assert.equal(store.state.activeId, "b");
  assert.equal(browser.token, autodarts.live.get("b"));
  assert.equal(browser.log.at(-1), "focus 100");
  // Ada's session was parked after the page had renewed it as it started, not before:
  // the token the extension keeps for her is the one that works.
  assert.equal(find(store.state, "a")?.token, autodarts.live.get("a"));

  const back = await switchTo(run, "a");
  assert.ok(back.ok);
  assert.equal(autodarts.reuses, 0);
});

test("a tap that can't switch leaves the tab it opened behind the popup", async () => {
  const autodarts = new FakeAutodarts();
  const browser = withAutodarts(autodarts, null);
  // Bob's parked token is dead and he has no remembered password.
  const store = new FakeStore(park(EMPTY, bob, "dead", 0));
  const result = await withPage(
    browser,
    () => switchTo(deps(store, browser, autodarts), "b"),
    (outcome) => outcome.ok,
  );
  assert.deepEqual([result.ok, result.reason], [false, "signin"]);
  assert.ok(!browser.log.some((entry) => entry.startsWith("focus")));
});

test("Add account with no tab open opens Autodarts and shows it signed out", async () => {
  const autodarts = new FakeAutodarts();
  const browser = withAutodarts(autodarts, autodarts.issue("a"));
  const store = new FakeStore(setActive(EMPTY, ada));
  await withPage(browser, () =>
    signOutForNewAccount(deps(store, browser, autodarts)),
  );
  assert.equal(browser.token, null);
  assert.equal(browser.log.at(-1), "focus 100");
  assert.equal(find(store.state, "a")?.token, autodarts.live.get("a"));
});

test("settleTab waits until a tab that just loaded has renewed its session", async () => {
  const browser = new FakeBrowser("old").add(1, { active: true });
  await browser.reload(1);
  await settleTab(browser, 1);
  assert.equal(browser.token, "old+");
  assert.ok(browser.waits < SETTLE_ATTEMPTS);
});

test("settleTab waits for no page that has renewed its session already, or signed someone in since", async () => {
  for (const startedWith of ["old", null]) {
    const browser = new FakeBrowser("new").add(1, { active: true });
    browser.send = () =>
      Promise.resolve({ token: "new", startedWith, age: 100 });
    await settleTab(browser, 1);
    assert.equal(browser.waits, 0, String(startedWith));
  }
  // A script that came into a page that ran already can't say what the page started with:
  // it gets the time that a page usually takes.
  const browser = new FakeBrowser("old").add(1, { active: true });
  await settleTab(browser, 1);
  assert.equal(browser.waits, SETTLE_ATTEMPTS);
});

test("settleTab gives up on a tab that never answers", async () => {
  const browser = new FakeBrowser("t").add(1, {
    active: true,
    silentFor: ANSWER_ATTEMPTS + 1,
  });
  await settleTab(browser, 1);
  assert.equal(browser.waits, ANSWER_ATTEMPTS - 1);
});
