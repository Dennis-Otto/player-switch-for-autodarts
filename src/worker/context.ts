/**
 * What every part of the service worker shares: the browser, the saved accounts with the
 * queue in which they change one at a time, the settings of the venue mode, the Autodarts
 * tabs, and the ring of events for a bug report. `worker.ts` makes one at each start and
 * hands it to each part, such as the badge or the renewal.
 */
import {
  createJournal,
  errorKind,
  type Journal,
  serviceOf,
} from "../diagnostics.ts";
import { type Health, parseHealth } from "../health.ts";
import {
  mustConfirm,
  type PageSettings,
  PLAY_ORIGINS,
  parseSettings,
  SETTINGS_KEY,
} from "../page.ts";
import { createQueue } from "../queue.ts";
import type { State } from "../state.ts";
import { type AccountStore, createStore } from "../storage.ts";
import type { Deps, Store } from "../switch.ts";
import { createPage, type TabsPort } from "../tabs.ts";
import { createVault, keyStoreIn } from "../vault.ts";
import { addGuests, parseVenue, VENUE_KEY, type Venue } from "../venue.ts";
import type { BrowserTab, ChromeApi, Platform } from "./browser.ts";

/** The file of the content script, which the worker runs again in a tab that needs it. */
export const CONTENT_SCRIPT = "lib/content.js";
const TAB_MATCHES = PLAY_ORIGINS.map((origin) => `${origin}/*`);
/** How the renewal went, beside the accounts: see `health.ts`. */
export const HEALTH_KEY = "health";
/**
 * How long a request to Autodarts may take. The account changes wait for each other,
 * so one request that never ends would hold up every tap after it.
 */
export const REQUEST_TIMEOUT_MS = 20_000;

/**
 * The signal that ends a request to Autodarts after REQUEST_TIMEOUT_MS, or sooner when
 * the request brings a shorter limit of its own, as the one of the boards does.
 */
export function limitOf(own: AbortSignal | null | undefined): AbortSignal {
  const limit = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  return own ? AbortSignal.any([own, limit]) : limit;
}

/** What the parts of the service worker share. */
export interface Context {
  readonly api: ChromeApi;
  readonly platform: Platform;
  /** A text of the extension in the language of the browser. */
  t(key: string, substitution?: string): string;
  /**
   * Writes a failure of the service worker to its console, instead of dropping it, so
   * that a renewal that keeps failing leaves a trace.
   */
  logFailure(what: string): (error: unknown) => void;
  /**
   * The ring of the last events for a bug report (`diagnostics.ts`): no name, token or
   * password, only what happened and how it ended.
   */
  readonly journal: Journal;
  /** The saved accounts as they are stored, without the note of a guest's account. */
  readonly store: AccountStore;
  /** What every change of the accounts shares; each one adds the page of its tab. */
  readonly shared: Omit<Deps, "page">;
  readonly tabs: TabsPort;
  /** The change of the accounts in the Autodarts tab in front. */
  anyPage(): Deps;
  /** The change of the accounts in this Autodarts tab first, while it is open. */
  pageOf(tabId: number | undefined): Deps;
  /** Every Autodarts tab; fails when the browser can't say. */
  playTabs(): Promise<BrowserTab[]>;
  /**
   * Whether no match runs in any Autodarts tab: saving a session by itself reloads every
   * Autodarts tab, which would end a match without asking, as a switch asks first.
   */
  noMatchRuns(): Promise<boolean>;
  /**
   * The account that signs in again on the page, as "Sign in now" noted it for the notice
   * of the popup, or null for a new one; the browser forgets it as it closes.
   */
  signingIn(): Promise<string | null>;
  noteSigningIn(id: string | null): Promise<void>;
  loadHealth(): Promise<Health>;
  loadSettings(): Promise<PageSettings>;
  loadVenue(): Promise<Venue>;
  /** Changes the venue settings: `change` gets the stored ones and answers the new ones. */
  changeVenue(change: (venue: Venue) => Venue): Promise<Venue>;
}

/** The key of the account that signs in again on the page, in `chrome.storage.session`. */
const SIGNING_IN_KEY = "signingIn";

/** Makes what the parts of the service worker share, on this browser. */
export function createContext(api: ChromeApi, platform: Platform): Context {
  const journal = createJournal(
    api.storage.local,
    () => platform.now(),
    createQueue(),
  );

  // The key of the vault never leaves the browser: it can't be exported, and neither the
  // content script nor a page of another origin reaches the IndexedDB of the extension.
  const store = createStore(
    api.storage.local,
    createVault(keyStoreIn(platform.indexedDB)),
  );

  // The Autodarts tabs. The host access of the manifest lets the query filter tabs by
  // their address, so the extension needs no "tabs" permission, which would let it read
  // the address of every tab. It also lets "scripting" run the content script, the
  // extension's own file and no other code, in an Autodarts tab whose content script
  // doesn't answer.
  const tabs: TabsPort = {
    query: () => api.tabs.query({ url: TAB_MATCHES }),
    focusedWindow: () =>
      api.windows.getLastFocused().then(
        (window) => window.id,
        () => undefined,
      ),
    send: (tabId, request) =>
      api.tabs.sendMessage(tabId, request, { frameId: 0 }),
    inject: async (tabId) => {
      await api.scripting.executeScript({
        target: { tabId },
        files: [CONTENT_SCRIPT],
      });
    },
    reload: (tabId) => api.tabs.reload(tabId),
    open: (url, active) => api.tabs.create({ url, active }),
    async focus(tab) {
      await api.tabs.update(tab.id, { active: true });
      await api.windows.update(tab.windowId, { focused: true });
    },
    wait: (ms) => platform.wait(ms),
  };

  const playTabs = () => api.tabs.query({ url: TAB_MATCHES });

  async function loadVenue(): Promise<Venue> {
    const data = await api.storage.local.get([VENUE_KEY]);
    return parseVenue(data[VENUE_KEY]);
  }

  // The changes of the venue settings, one at a time, so that two at once lose nothing.
  const venueQueue = createQueue();

  function changeVenue(change: (venue: Venue) => Venue): Promise<Venue> {
    return venueQueue(async () => {
      const venue = change(await loadVenue());
      await api.storage.local.set({ [VENUE_KEY]: venue });
      return venue;
    });
  }

  // The accounts as every change of them reads and saves them. An account saved while a
  // manager PIN is set is a guest's (decision 0018): the changes run one at a time, each
  // saving what it loaded, so an id that the last load didn't have is a new account.
  let loaded: ReadonlySet<string> = new Set();
  const ids = (state: State) => state.profiles.map((profile) => profile.id);
  const accounts: Store = {
    async load() {
      const state = await store.load();
      loaded = new Set(ids(state));
      return state;
    },
    async save(state) {
      await store.save(state);
      const before = loaded;
      loaded = new Set(ids(state));
      const added = ids(state).filter((id) => !before.has(id));
      if (added.length > 0) {
        await changeVenue((venue) => addGuests(venue, added));
      }
    },
  };

  // What every change of the accounts shares; each one adds the page of its tab.
  const shared: Omit<Deps, "page"> = {
    store: accounts,
    // A request that fails leaves its status in the ring, with the service of Autodarts
    // that it went to but never its address, which may name a lobby.
    fetcher: async (url, init) => {
      try {
        const response = await platform.fetch(url, {
          ...init,
          signal: limitOf(init.signal),
        });
        if (!response.ok) {
          void journal.note({
            action: "request",
            service: serviceOf(url),
            outcome: "http",
            status: response.status,
          });
        }
        return response;
      } catch (error) {
        void journal.note({
          action: "request",
          service: serviceOf(url),
          outcome: errorKind(error),
          status: null,
        });
        throw error;
      }
    },
    now: () => platform.now(),
    queue: createQueue(),
  };

  return {
    api,
    platform,
    t: (key, substitution) => api.i18n.getMessage(key, substitution),
    logFailure: (what) => (error) => {
      platform.log(`Player Switch: ${what} failed.`, error);
      void journal.note({
        action: "failure",
        outcome: errorKind(error),
        status: null,
      });
    },
    journal,
    store,
    shared,
    tabs,
    anyPage: () => ({ ...shared, page: createPage(tabs) }),
    pageOf: (tabId) => ({ ...shared, page: createPage(tabs, tabId) }),
    playTabs,
    async noMatchRuns() {
      return !(await playTabs()).some((tab) => mustConfirm(tab.url, false));
    },
    async signingIn() {
      const { [SIGNING_IN_KEY]: id } = await api.storage.session.get([
        SIGNING_IN_KEY,
      ]);
      return typeof id === "string" ? id : null;
    },
    noteSigningIn: (id) => api.storage.session.set({ [SIGNING_IN_KEY]: id }),
    async loadHealth() {
      const data = await api.storage.local.get([HEALTH_KEY]);
      return parseHealth(data[HEALTH_KEY]);
    },
    async loadSettings() {
      const data = await api.storage.local.get([SETTINGS_KEY]);
      return parseSettings(data[SETTINGS_KEY]);
    },
    loadVenue,
    changeVenue,
  };
}
