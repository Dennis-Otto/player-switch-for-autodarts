/**
 * The Autodarts tabs: which one a switch talks to, what happens to the others, and
 * what happens when none is open. The browser is passed in as a `TabsPort`: the
 * extension wires it to `chrome.tabs`, a test to a fake, so every path here runs
 * without a browser.
 *
 * Every Autodarts tab of the browser shares one `localStorage`, and with it one
 * refresh token. So a switch happens on the tab that the person is looking at, and
 * every other Autodarts tab reloads afterwards: a tab that went on running would keep
 * the account before in memory and, when it renews its session, spend a token of the
 * wrong account or write it over the new one.
 *
 * The extension finds the tabs through its access to the Autodarts sites, which lets
 * the browser filter tabs by their address; it needs no `tabs` permission, which
 * would let it read the address of every tab, the browsing history.
 *
 * Chrome runs the content script of the manifest only in pages that load after the
 * extension was installed or updated, and an update cuts the script of the version
 * before off from the extension. So a tab whose content script doesn't answer gets
 * `content.js` of this version, and the request once more, before the extension
 * gives up on it: a display that keeps Autodarts open for days still switches after
 * a silent update of the extension, without a reload. `content.js` runs once per
 * version of the extension in a page, so a tab that gets it twice answers once.
 */
import { PLAY_ORIGIN } from "./autodarts.ts";
import type { PageRequest } from "./messages.ts";
import type { PagePort } from "./switch.ts";

/** Where a tab that the extension opens goes. */
export const PLAY_URL = `${PLAY_ORIGIN}/`;

/** How long to wait between two looks at a tab that is still loading. */
export const POLL_MS = 250;
/** How often to look for the content script of a tab that loads: 30 seconds. */
export const ANSWER_ATTEMPTS = 120;
/**
 * How often to look for a page to renew its session when its content script can't say
 * whether it still starts: 8 seconds, longer than a page usually takes.
 */
export const SETTLE_ATTEMPTS = 32;
/**
 * How long a page counts as starting while it hasn't renewed the session it started with,
 * from its start on: a slow computer at the board takes its time. One that runs longer
 * renews nothing by itself any more, such as one that started without a network.
 */
export const STARTING_MS = 30_000;

/** What the extension needs to know of a tab; a `chrome.tabs.Tab` has it. */
export interface Tab {
  id?: number | undefined;
  windowId: number;
  /** Whether the tab is the one shown in its window. */
  active: boolean;
  /** When the tab was last shown in its window, in milliseconds since 1970. */
  lastAccessed?: number | undefined;
}

/** A tab that the browser can address. */
export type OpenTab = Tab & { id: number };

/** The browser's tabs, as far as the extension uses them. */
export interface TabsPort {
  /** Every tab with Autodarts Play open, in every window. */
  query(): Promise<Tab[]>;
  /** The window the person used last, if the browser knows one. */
  focusedWindow(): Promise<number | undefined>;
  /** Sends a request to the content script of a tab; fails when none answers. */
  send(tabId: number, request: PageRequest): Promise<unknown>;
  /**
   * Runs `content.js` of this version in a tab; fails when the browser can't run a
   * script there, as in a tab that it discarded or that shows an error.
   */
  inject(tabId: number): Promise<void>;
  /** Loads a tab again. */
  reload(tabId: number): Promise<void>;
  /** Opens a new tab in the window used last, in front or behind the others. */
  open(url: string, active: boolean): Promise<Tab>;
  /** Shows a tab in its window and brings that window to the front. */
  focus(tab: OpenTab): Promise<void>;
  /** Waits; a test passes one that need not wait. */
  wait(ms: number): Promise<void>;
}

/** Thrown when no Autodarts tab has a content script that answers. */
export class NoPageError extends Error {
  constructor() {
    super("no Autodarts page");
    this.name = "NoPageError";
  }
}

/**
 * Orders the tabs by how likely the person looks at them: the tab shown in the
 * window used last, then the tabs shown in other windows, then the rest, each the
 * one shown most recently first. Tabs that can't be addressed are left out; tabs
 * alike keep the order of the browser.
 */
export function rankTabs(
  tabs: readonly Tab[],
  focusedWindow: number | undefined,
): OpenTab[] {
  const place = (tab: Tab): number => {
    if (!tab.active) {
      return 2;
    }
    return tab.windowId === focusedWindow ? 0 : 1;
  };
  return tabs
    .filter((tab): tab is OpenTab => typeof tab.id === "number")
    .toSorted(
      (a, b) =>
        place(a) - place(b) || (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0),
    );
}

async function ranked(tabs: TabsPort): Promise<OpenTab[]> {
  const [all, focused] = await Promise.all([
    tabs.query(),
    tabs.focusedWindow(),
  ]);
  return rankTabs(all, focused);
}

/**
 * Sends a request to the content script of one tab. When none answers there, as in a
 * tab that was open before the extension was installed or updated, it runs
 * `content.js` of this version in the tab and sends the request once more. Fails
 * when the tab doesn't answer even then.
 *
 * Sending the request again is safe: a request that found no content script reached
 * no page, and `content.js` answers a request before it reloads the page.
 */
export async function reach(
  tabs: TabsPort,
  tabId: number,
  request: PageRequest,
): Promise<unknown> {
  try {
    return await tabs.send(tabId, request);
  } catch {
    // No content script of this version answers in the tab: run one there.
  }
  await tabs.inject(tabId);
  return tabs.send(tabId, request);
}

/**
 * Runs `content.js` of this version in every open Autodarts tab, as after an install
 * or an update: the button comes back without a reload, and a running match goes on.
 * A tab that the browser discarded, or that still loads, gets the script when it
 * loads.
 */
export async function injectAll(tabs: TabsPort): Promise<void> {
  const open = (await tabs.query()).filter(
    (tab): tab is OpenTab => typeof tab.id === "number",
  );
  await Promise.all(
    open.map((tab) => tabs.inject(tab.id).catch(() => undefined)),
  );
}

/** The answer of a tab to a request, the tab that answered, and the other Autodarts tabs. */
interface Delivery {
  reply: unknown;
  tab: OpenTab;
  others: OpenTab[];
}

/**
 * Sends a request to the tab in front, or to the `preferred` one while it is open.
 * A tab whose content script doesn't answer gets the one of this version first, as
 * `reach` does; only when it doesn't answer even then, as a tab that the browser
 * discarded, the next tab gets the request.
 */
async function deliver(
  tabs: TabsPort,
  request: PageRequest,
  preferred: number | undefined,
): Promise<Delivery> {
  const all = await ranked(tabs);
  const candidates = [
    ...all.filter((tab) => tab.id === preferred),
    ...all.filter((tab) => tab.id !== preferred),
  ];
  for (const tab of candidates) {
    try {
      const reply = await reach(tabs, tab.id, request);
      return {
        reply,
        tab,
        others: candidates.filter((other) => other !== tab),
      };
    } catch {
      // Not even a content script of this version answers in this tab: try the next one.
    }
  }
  throw new NoPageError();
}

/**
 * Sends a change of the session to a page that may be between two loads, as right after
 * someone signed in there: the page before is gone, the next one has no content script yet,
 * and the browser runs none there either. The token that the page held is spent by now and
 * the next one is on its way, so giving up here would sign that player out: it looks again
 * until a tab answers, as long as a tab may take to load. With no tab left, it gives up.
 */
async function deliverChange(
  tabs: TabsPort,
  request: PageRequest,
  preferred: number | undefined,
): Promise<Delivery> {
  for (let attempt = 1; attempt < ANSWER_ATTEMPTS; attempt += 1) {
    try {
      return await deliver(tabs, request, preferred);
    } catch (error) {
      if ((await ranked(tabs)).length === 0) {
        throw error;
      }
    }
    await tabs.wait(POLL_MS);
  }
  return deliver(tabs, request, preferred);
}

/** What a page answers to a read or a take. */
interface PageState {
  /** The session that the page holds, or null for none. */
  token: string | null;
  /**
   * Whether the page still starts, and is about to renew the session that it started with,
   * as Autodarts does; or it has done so, or someone signed in or out since ("settled").
   * "unknown" from a content script that came into a page that ran already.
   */
  progress: "starting" | "settled" | "unknown";
}

/** Reads the answer of a page; no session and nothing known from anything else. */
function stateOf(reply: unknown): PageState {
  if (typeof reply !== "object" || reply === null) {
    return { token: null, progress: "unknown" };
  }
  const fields = reply as Record<string, unknown>;
  const token = typeof fields.token === "string" ? fields.token : null;
  const { startedWith, age } = fields;
  if (startedWith === undefined || typeof age !== "number") {
    return { token, progress: "unknown" };
  }
  const starting = token !== null && startedWith === token && age < STARTING_MS;
  return { token, progress: starting ? "starting" : "settled" };
}

/**
 * Changes the session in the page, which reloads the tab that does it, and reloads
 * every other Autodarts tab as well, so none goes on as the account before.
 *
 * The tabs reload one after another, each once the one before has renewed the
 * session it started with. Autodarts renews its session as it starts, and every tab
 * reads the same token from the shared `localStorage`: two tabs that started at the
 * same moment would both send that token, and Autodarts takes a token that comes a
 * second time for a stolen one and ends the session of its account.
 */
async function change(
  tabs: TabsPort,
  request: PageRequest,
  preferred: number | undefined,
): Promise<void> {
  const { tab, others } = await deliverChange(tabs, request, preferred);
  // The session is in the page already; a tab that doesn't come back fails no switch.
  await settle(tabs, tab.id, true).catch(() => undefined);
  for (const other of others) {
    try {
      await tabs.reload(other.id);
    } catch {
      // A tab that closed in the meantime needs no reload.
      continue;
    }
    await settle(tabs, other.id, true).catch(() => undefined);
  }
}

const TAKE: PageRequest = { type: "page", action: "take" };
const RELEASE: PageRequest = { type: "page", action: "release" };

/**
 * The page of `switch.ts`, in the Autodarts tab in front, or in the `preferred` tab
 * while it is open, such as the one whose switcher the person tapped.
 */
export function createPage(tabs: TabsPort, preferred?: number): PagePort {
  return {
    async readToken() {
      const { reply } = await deliver(
        tabs,
        { type: "page", action: "read" },
        preferred,
      );
      return stateOf(reply).token;
    },
    async takeToken() {
      const { reply, tab } = await deliver(tabs, TAKE, preferred);
      const { token, progress } = stateOf(reply);
      if (progress !== "starting") {
        return token;
      }
      // The page just started and is about to renew this very session, as at a tap right
      // after the browser started: the token would reach Autodarts twice. So the page gets
      // it back, and the time to renew it.
      await deliver(tabs, RELEASE, preferred);
      await settleTab(tabs, tab.id);
      return stateOf((await deliver(tabs, TAKE, preferred)).reply).token;
    },
    async releaseToken() {
      await deliver(tabs, RELEASE, preferred);
    },
    writeToken(token) {
      return change(tabs, { type: "page", action: "write", token }, preferred);
    },
    clearToken() {
      return change(tabs, { type: "page", action: "clear" }, preferred);
    },
  };
}

/** What one tab answers to a read, or `undefined` when its content script doesn't answer. */
async function look(
  tabs: TabsPort,
  tabId: number,
): Promise<PageState | undefined> {
  try {
    return stateOf(await tabs.send(tabId, { type: "page", action: "read" }));
  } catch {
    return undefined;
  }
}

/**
 * Shows Autodarts: the Autodarts tab in front comes to the front of its window. When
 * its content script doesn't answer, it gets the one of this version, and reloads
 * only when that doesn't answer either; with no Autodarts tab, a new one opens.
 */
export async function showPage(tabs: TabsPort): Promise<void> {
  const [tab] = await ranked(tabs);
  if (tab === undefined) {
    await tabs.open(PLAY_URL, true);
    return;
  }
  await tabs.focus(tab);
  try {
    await reach(tabs, tab.id, { type: "page", action: "read" });
  } catch {
    // Not even a content script of this version answers: a reload loads the page anew.
    await tabs.reload(tab.id);
  }
}

/** Looks at a tab until its content script answers, as while the tab loads. */
async function answered(tabs: TabsPort, tabId: number): Promise<PageState> {
  let page = await look(tabs, tabId);
  for (let attempt = 1; page === undefined; attempt += 1) {
    if (attempt === ANSWER_ATTEMPTS) {
      throw new NoPageError();
    }
    await tabs.wait(POLL_MS);
    page = await look(tabs, tabId);
  }
  return page;
}

/** Whether a tab still shows Autodarts: it is neither closed nor at another address. */
async function isOpen(tabs: TabsPort, tabId: number): Promise<boolean> {
  return (await tabs.query()).some((tab) => tab.id === tabId);
}

/**
 * Waits until a tab that loads can take a switch: until its content script answers,
 * and then until the page has renewed the session it started with. Autodarts renews
 * its session as it starts, which spends the token in `localStorage`; a switch that
 * parked that token before would park a spent one. The page says whether it still starts,
 * so a slow computer gets the time that it needs, and a page that is done needs none; one
 * that can't say gets `SETTLE_ATTEMPTS` looks.
 *
 * A tab that was told to reload (`reloading`) still answers from the page before until the
 * next one arrives, and what that page says of itself tells nothing of the next one; and
 * between the two no content script answers for a moment. Neither ends the wait: the next
 * page has yet to start with the session.
 */
async function settle(
  tabs: TabsPort,
  tabId: number,
  reloading = false,
): Promise<void> {
  let page = await answered(tabs, tabId);
  const { token } = page;
  // Without a session in the page, there is nothing that it could renew.
  const isDone = () =>
    token === null ||
    page.token !== token ||
    (page.progress === "settled" && !reloading);
  const limit = () =>
    page.progress === "unknown" && !reloading
      ? SETTLE_ATTEMPTS
      : ANSWER_ATTEMPTS;
  for (let attempt = 0; !isDone() && attempt < limit(); attempt += 1) {
    await tabs.wait(POLL_MS);
    const next = await look(tabs, tabId);
    if (next === undefined && !(await isOpen(tabs, tabId))) {
      // The tab went away, which the switch then finds.
      return;
    }
    page = next ?? (await answered(tabs, tabId));
  }
}

/**
 * Waits until the page of an Autodarts tab has renewed the session it started with, or
 * until it has had time to: then its token can be read without racing the page. A page
 * that is done, as one whose pictures load longer than its code does, needs no wait, and
 * a tab that doesn't answer ends the wait as well.
 */
export function settleTab(tabs: TabsPort, tabId: number): Promise<void> {
  return settle(tabs, tabId).catch(() => undefined);
}

/**
 * Makes an Autodarts tab answer when none does: reloads the tab in front, or, with
 * no Autodarts tab at all, opens one in the background, so that the popup stays open
 * and can show how the switch ended. Answers with the tab that it opened, if any.
 */
export async function preparePage(tabs: TabsPort): Promise<OpenTab | null> {
  const [front] = await ranked(tabs);
  if (front !== undefined) {
    await tabs.reload(front.id);
    await settle(tabs, front.id);
    return null;
  }
  const opened = await tabs.open(PLAY_URL, false);
  if (typeof opened.id !== "number") {
    throw new NoPageError();
  }
  const tab: OpenTab = { ...opened, id: opened.id };
  await settle(tabs, tab.id);
  return tab;
}

/**
 * Runs `task`, which talks to the page. When no Autodarts tab answers, it makes one
 * answer and runs the task once more: a tap needs no open Autodarts tab. A tab that
 * it opened comes to the front when `shows` says so of the result, such as of a
 * switch that worked; after one that failed, the popup stays open with the reason.
 *
 * Running the task again is safe: `switch.ts` reads the page before it spends a
 * token, and keeps every fresh token before it writes one into the page. And the
 * page that loads here never sends a token that the task spent before it failed: the
 * token of the page that a task renews is marked when the task takes it ("take"), and
 * a page that loads before the next write, clear or release starts without it
 * (`content.ts`), so Autodarts can't take it for a stolen one and end the session that
 * the task kept for its account.
 */
export async function withPage<T>(
  tabs: TabsPort,
  task: () => Promise<T>,
  shows: (result: T) => boolean = () => true,
): Promise<T> {
  try {
    return await task();
  } catch (error) {
    if (!(error instanceof NoPageError)) {
      throw error;
    }
  }
  const opened = await preparePage(tabs);
  const result = await task();
  if (opened !== null && shows(result)) {
    // A tab closed in the meantime can't come to the front; the task worked all the same.
    await tabs.focus(opened).catch(() => undefined);
  }
  return result;
}
