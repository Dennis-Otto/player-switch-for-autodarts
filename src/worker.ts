/**
 * The service worker: it wires the browser (storage, the Autodarts tabs, the clock and
 * fetch) to the logic of the other modules. It holds no account logic of its own, only
 * the wiring, and it reaches the browser only through the `ChromeApi` that
 * `background.ts` passes in, the real `chrome`, or a test a fake one.
 *
 * Every read and change of the accounts goes through `switch.ts`, which runs them one at
 * a time in the queue below, so a double tap or the background renewal can't spend a
 * token twice. When to renew, and what the toolbar icon says, `health.ts` decides; when
 * the welcome page opens, `onboarding.ts`. `storage.ts` keeps the accounts, and never
 * saves over accounts in a format that this version doesn't know; `vault.ts` seals their
 * sessions and passwords with a key that only this worker uses, kept in the IndexedDB of
 * the extension, so chrome.storage.local holds none in plain text.
 *
 * Removing an account ends its session at Autodarts before the worker forgets it, and
 * "Forget all accounts" does so for every account and then deletes all that the
 * extension keeps, the key of the vault as well, so that a display can change hands.
 *
 * The popup and the switcher in the Autodarts page (switcher.html) send it the same
 * requests (`messages.ts`); the content script asks it what the button in the page
 * shows, and it relays the keyboard shortcut and the close of the switcher to the page.
 * `trust.ts` decides who may send which request, and keeps the storage out of the reach
 * of the content script.
 *
 * A join seats a parked account in the lobby that the Autodarts tab in front shows,
 * which the worker reads from the address of the tab, with the session that it keeps
 * for that account; the token never reaches the page (decision 0016). It notes each
 * seat in `chrome.storage.session` (`lobby.ts`), and the view of a lobby names the
 * accounts seated there, so that their tiles say "In the lobby" and offer "Join again".
 *
 * While the popup is open on the sign-in page of Autodarts, the browser lets the worker
 * see that tab (`activeTab`), and the view says so: a tap on "Fill in sign-in" has the
 * worker open the remembered password of the account and fill in that page with it,
 * which the popup itself never sees (decision 0384).
 *
 * The venue mode, which the options page turns on, comes from `venue.ts`: the worker
 * checks the PIN of every switch to an account that has one, and of its join, and of
 * every change in "Manage accounts" while a manager PIN is set, so neither the popup
 * nor the switcher can go around it. A player looks after their own account without
 * the manager: a first PIN for the account that plays, and a removal with the PIN of
 * the account (decision 0018). It returns the display to the house account
 * after a break that the content script measures, never during a match.
 */
import type { Identity } from "./autodarts.ts";
import {
  type AccountDiagnosis,
  createJournal,
  type Diagnostics,
  errorKind,
  renewalNote,
  requestNote,
  serviceOf,
} from "./diagnostics.ts";
import {
  badge,
  nextRunAt,
  parseHealth,
  planStart,
  REFRESH_PERIOD_MINUTES,
  recordRun,
  suggestsUpdate,
} from "./health.ts";
import { parseSeats, SEATS_KEY, seatsIn, withSeat } from "./lobby.ts";
import {
  type Failure,
  type Outcome,
  type PageButtonView,
  type PageRequest,
  type PinKind,
  type PlayersReply,
  type PlayersRequest,
  type PlayersView,
  type Refusal,
  readRequest,
  type VenueOutcome,
  type VenueReply,
  type VenueRequest,
  type VenueStatus,
} from "./messages.ts";
import { welcomes } from "./onboarding.ts";
import {
  isPlayPage,
  lobbyOf,
  mustConfirm,
  PLAY_ORIGINS,
  parseSettings,
  SETTINGS_KEY,
  toButtonView,
} from "./page.ts";
import { createQueue } from "./queue.ts";
import { fillSignIn, isSignInPage, SIGN_IN_FORM } from "./signin.ts";
import {
  EMPTY,
  forgetCredentials,
  inOrder,
  STATE_VERSION,
  type State,
  toView,
} from "./state.ts";
import {
  ACCOUNTS_KEY,
  accountsIn,
  createStore,
  type StorageArea,
  UnknownStateError,
} from "./storage.ts";
import {
  adoptCurrentSession,
  adoptNewSignIn,
  type Deps,
  edit,
  forgetAll,
  joinLobbyAs,
  leaveDisplay,
  type PagePort,
  type Removal,
  readView,
  refreshParked,
  rememberPassword,
  removeAccount,
  type Store,
  signInOf,
  signOutForNewAccount,
  startAddingAccount,
  stopAddingAccount,
  switchTo,
  syncFromPage,
} from "./switch.ts";
import {
  createPage,
  injectAll,
  NoPageError,
  rankTabs,
  reach,
  settleTab,
  showPage,
  type TabsPort,
  withPage,
} from "./tabs.ts";
import {
  fromExtension,
  fromExtensionPage,
  keepFromContentScripts,
  type RestrictableArea,
  type Sender,
} from "./trust.ts";
import { createVault, keyStoreIn } from "./vault.ts";
import {
  ACTIVITY_KEY,
  addGuests,
  checkPin,
  currentPinFor,
  forgetAccount,
  forgetGuest,
  hashPin,
  idleTick,
  isPin,
  LOCKOUT_KEY,
  ownRemovalPin,
  type PinCheck,
  type PinHash,
  parseActivity,
  parseLockout,
  parseVenue,
  pinOf,
  protectsItself,
  returnsAfterBreak,
  setIdle,
  setManagerPin,
  setPlayerPin,
  VENUE_KEY,
  type Venue,
  withPins,
} from "./venue.ts";

/** An event of the browser, as far as the worker listens to it. */
export interface BrowserEvent<Listener> {
  addListener(listener: Listener): void;
}

/** A tab, as the browser tells the worker of it. */
export interface BrowserTab {
  id?: number | undefined;
  windowId: number;
  active: boolean;
  lastAccessed?: number | undefined;
  url?: string | undefined;
}

/** Who sent a message, as `chrome.runtime.MessageSender` has it. */
export interface MessageSender extends Sender {
  tab?: BrowserTab | undefined;
}

/** A change of a stored value, as `chrome.storage.onChanged` tells of it. */
export interface StorageChange {
  newValue?: unknown;
  oldValue?: unknown;
}

/** An alarm of the browser. */
export interface Alarm {
  name: string;
}

/**
 * The browser, as far as the service worker uses it: the members of `chrome` that it
 * calls, with the types that it relies on. `background.ts` passes in the real `chrome`,
 * which the compiler checks against this; a test passes a fake one.
 */
export interface ChromeApi {
  readonly runtime: {
    readonly id: string;
    getURL(path: string): string;
    readonly onMessage: BrowserEvent<
      (
        message: unknown,
        sender: MessageSender,
        sendResponse: (response?: unknown) => void,
      ) => boolean
    >;
    readonly onStartup: BrowserEvent<() => void>;
    readonly onInstalled: BrowserEvent<(details: { reason: string }) => void>;
  };
  readonly storage: {
    readonly local: StorageArea & RestrictableArea & ClearableArea;
    /** Outlives a sleep of the worker, not a restart of the browser. */
    readonly session: Pick<StorageArea, "get" | "set"> & ClearableArea;
    readonly onChanged: BrowserEvent<
      (changes: Record<string, StorageChange>, area: string) => void
    >;
  };
  readonly tabs: {
    /**
     * The tabs at these addresses, or the tab in front of the window used last, whose
     * address the browser reports only where the extension may see it: on the Autodarts
     * sites, and on the page where the person opened the popup (`activeTab`).
     */
    query(
      info: { url: string[] } | { active: true; lastFocusedWindow: true },
    ): Promise<BrowserTab[]>;
    sendMessage(
      tabId: number,
      message: PageRequest,
      options: { frameId: number },
    ): Promise<unknown>;
    reload(tabId: number): Promise<void>;
    create(properties: { url: string; active?: boolean }): Promise<BrowserTab>;
    update(tabId: number, properties: { active: boolean }): Promise<unknown>;
    readonly onUpdated: BrowserEvent<
      (tabId: number, change: { status?: string }, tab: BrowserTab) => void
    >;
    readonly onRemoved: BrowserEvent<() => void>;
  };
  readonly windows: {
    getLastFocused(): Promise<{ id?: number | undefined }>;
    update(windowId: number, info: { focused: boolean }): Promise<unknown>;
  };
  readonly scripting: {
    executeScript(injection: {
      target: { tabId: number };
      files: string[];
    }): Promise<unknown>;
    /** Runs a function of the extension in the page of a tab, and answers what it returned. */
    executeScript<Args extends unknown[], Result>(injection: {
      target: { tabId: number };
      func: (...args: Args) => Result;
      args: Args;
    }): Promise<{ result?: Awaited<Result> }[]>;
  };
  readonly alarms: {
    create(
      name: string,
      info: { when?: number; periodInMinutes?: number },
    ): Promise<void>;
    get(name: string): Promise<Alarm | undefined>;
    clear(name: string): Promise<boolean>;
    readonly onAlarm: BrowserEvent<(alarm: Alarm) => void>;
  };
  readonly action: {
    setBadgeText(details: { text: string }): Promise<void>;
    setBadgeBackgroundColor(details: { color: string }): Promise<void>;
    setTitle(details: { title: string }): Promise<void>;
    /** Since Chrome 110; an older one picks the color of the badge text itself. */
    setBadgeTextColor?:
      | ((details: { color: string }) => Promise<void>)
      | undefined;
  };
  readonly commands: {
    readonly onCommand: BrowserEvent<
      (command: string, tab?: BrowserTab) => void
    >;
  };
  readonly i18n: {
    getMessage(key: string, substitutions?: string | string[]): string;
  };
}

/** What the service worker takes from its global scope besides `chrome`. */
export interface Platform {
  readonly indexedDB: IDBFactory;
  fetch(url: string, init: RequestInit): Promise<Response>;
  now(): number;
  /** Waits; a test passes one that need not wait. */
  wait(ms: number): Promise<void>;
  /** Runs a task later, as `setTimeout` does. */
  later(ms: number, task: () => void): void;
  /** Writes a failure to the console of the worker, which `chrome://extensions` shows. */
  log(text: string, error: unknown): void;
}

/** What `platformOf` takes from the global scope of a service worker. */
export interface WorkerScope {
  readonly indexedDB: IDBFactory;
  fetch(url: string, init: RequestInit): Promise<Response>;
  setTimeout(task: () => void, ms: number): unknown;
  readonly console: { error(...data: unknown[]): void };
  readonly Date: { now(): number };
}

/** The platform of a service worker, from its global scope: `globalThis` in Chrome. */
export function platformOf(scope: WorkerScope): Platform {
  return {
    indexedDB: scope.indexedDB,
    fetch: (url, init) => scope.fetch(url, init),
    now: () => scope.Date.now(),
    wait: (ms) =>
      new Promise((resolve) => {
        scope.setTimeout(resolve, ms);
      }),
    later: (ms, task) => {
      scope.setTimeout(task, ms);
    },
    log: (text, error) => scope.console.error(text, error),
  };
}

/** The started worker: `ready` settles once the check of the renewal at its start has run. */
export interface StartedWorker {
  readonly ready: Promise<void>;
}

/** The file of the content script, which the worker runs again in a tab that needs it. */
export const CONTENT_SCRIPT = "lib/content.js";
const TAB_MATCHES = PLAY_ORIGINS.map((origin) => `${origin}/*`);
const STORAGE_KEY = ACCOUNTS_KEY;
/** How the renewal went, beside the accounts: see `health.ts`. */
export const HEALTH_KEY = "health";
export const REFRESH_ALARM = "refresh-parked";
/** The look, once a minute while the venue mode returns the display, whether a break is over. */
export const IDLE_ALARM = "venue-idle";
/**
 * The colors of the badge, each with white text at a contrast of at least 4.5:1: a dark
 * red for the accounts that have to sign in again, an indigo for a session on the page
 * that no account keeps yet, and a green for an account that was just saved.
 */
export const BADGE_COLORS = {
  signIn: "#b3261e",
  none: "#b3261e",
  unsaved: "#3949ab",
} as const;
export const SAVED_COLOR = "#1e7e34";
export const BADGE_TEXT_COLOR = "#ffffff";
/** How long the check mark of a saved account stays on the icon. */
export const SAVED_BADGE_MS = 4000;
/**
 * When to look for the session of a new sign-in after an Autodarts page has finished
 * loading: Autodarts stores it a moment after the page has loaded, so the extension
 * looks again a few times. Within 15 seconds, while the service worker is awake.
 */
export const PICK_UP_DELAYS_MS: readonly number[] = [0, 1000, 2000, 4000, 8000];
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

/** A storage area that the browser can empty, as "Forget all accounts" does. */
export interface ClearableArea {
  clear(): Promise<void>;
}

/**
 * The answer to a removal: the sessions end at Autodarts first. While an account plays,
 * the page signs out for it, which needs a page that answers, so one opens when none
 * does, and asks first while a match runs. `ended` tells the popup whether Autodarts
 * ended every session or could not be reached.
 */
function removed(removal: Removal): Outcome {
  return removal.kind === "match"
    ? { ok: false, reason: "match" }
    : { ok: true, ended: removal.ended };
}

/** What the status line names of an account that was saved just now. */
function savedOf(identity: Identity): { name: string; username: string } {
  return { name: identity.name, username: identity.username };
}

/**
 * The requests that change an account in "Manage accounts", and "unlock", with which
 * the popup or the switcher opens it: each needs the manager PIN while one is set,
 * apart from what a player does with their own account (see `permit`).
 */
const MANAGER_ACTIONS: ReadonlySet<string> = new Set([
  "unlock",
  "remember",
  "forgetPassword",
  "removeAccount",
  "protect",
  "forgetAll",
  "diagnostics",
]);

/**
 * Starts the service worker on a browser: it listens to the events of the browser and
 * makes sure that the renewal of the parked sessions keeps running.
 */
export function startWorker(api: ChromeApi, platform: Platform): StartedWorker {
  const t = (key: string, substitution?: string) =>
    api.i18n.getMessage(key, substitution);

  /**
   * Writes a failure of the service worker to its console, instead of dropping it, so
   * that a renewal that keeps failing leaves a trace.
   */
  const logFailure = (what: string) => (error: unknown) => {
    platform.log(`Player Switch: ${what} failed.`, error);
    void journal.note({
      action: "failure",
      outcome: errorKind(error),
      status: null,
    });
  };

  // The ring of the last events for a bug report (`diagnostics.ts`): no name, token or
  // password, only what happened and how it ended.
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

  // The saved accounts hold tokens and remembered passwords: only the service worker and
  // the pages of the extension may read them, not the content script in the Autodarts
  // page. Firefox can't do that (decision 0012), at any of the many starts of the worker,
  // so the failure stays out of the ring, whose events it would push out one by one.
  keepFromContentScripts(api.storage.local).catch((error: unknown) =>
    platform.log(
      "Player Switch: keeping the saved accounts from the Autodarts page failed.",
      error,
    ),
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

  /** Every Autodarts tab; none when the browser can't say. */
  const playTabs = () => api.tabs.query({ url: TAB_MATCHES });

  /**
   * The Autodarts tab that a request of the toolbar popup is for: the one that
   * `tabs.ts` sends a switch to first, the tab in front in the window used last.
   */
  async function findTab(): Promise<BrowserTab | undefined> {
    const [all, focused] = await Promise.all([
      tabs.query(),
      tabs.focusedWindow(),
    ]);
    return rankTabs(all, focused)[0];
  }

  /**
   * The tab of one request, chosen once, so that the check for a match and the switch
   * concern the same tab: the tab of the switcher in the page, where the person tapped,
   * or else the one that findTab picks for the toolbar popup.
   */
  function tabOf(sender: MessageSender): Promise<BrowserTab | undefined> {
    const tab = sender.tab;
    return typeof tab?.id === "number" && isPlayPage(tab.url)
      ? Promise.resolve(tab)
      : findTab();
  }

  /**
   * The tab in front of the window used last, when it shows the sign-in page of
   * Autodarts: the browser reports its address only while the popup is open there, or
   * was opened there, until the tab leaves that page (`activeTab`).
   */
  async function signInTab(): Promise<(BrowserTab & { id: number }) | null> {
    const [tab] = await api.tabs
      .query({ active: true, lastFocusedWindow: true })
      .catch(() => []);
    return typeof tab?.id === "number" && isSignInPage(tab.url)
      ? { ...tab, id: tab.id }
      : null;
  }

  async function loadHealth() {
    const data = await api.storage.local.get([HEALTH_KEY]);
    return parseHealth(data[HEALTH_KEY]);
  }

  async function loadVenue(): Promise<Venue> {
    const data = await api.storage.local.get([VENUE_KEY]);
    return parseVenue(data[VENUE_KEY]);
  }

  /** The page of a request: its tab first, and the tab in front when that one is gone. */
  async function pageFor(
    tab: Promise<BrowserTab | undefined>,
  ): Promise<PagePort> {
    return createPage(tabs, (await tab)?.id);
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
  const anyPage = (): Deps => ({ ...shared, page: createPage(tabs) });

  // The changes of the venue settings, and the checks of a PIN with their count of wrong
  // ones, each one at a time, so that two at once lose nothing and try no PIN twice as fast.
  const venueQueue = createQueue();
  const pinQueue = createQueue();
  // The record of the seats in a lobby, one change at a time, so that two joins at once
  // both stay in it.
  const seatQueue = createQueue();

  async function loadSeats() {
    const stored = await api.storage.session.get([SEATS_KEY]);
    return parseSeats(stored[SEATS_KEY]);
  }

  /** Notes that an account sits in a lobby now, for "In the lobby" on its tile. */
  function noteSeat(lobby: string, id: string): Promise<void> {
    return seatQueue(async () => {
      const seats = withSeat(await loadSeats(), lobby, id);
      await api.storage.session.set({ [SEATS_KEY]: seats });
    });
  }

  /**
   * The lobby that the Autodarts tab of a request shows, with the accounts that the
   * extension seated there, or null when the tab shows none.
   */
  async function lobbyView(
    tab: Promise<BrowserTab | undefined>,
  ): Promise<PlayersView["lobby"]> {
    const lobby = lobbyOf((await tab)?.url);
    if (lobby === null) {
      return null;
    }
    // A record that can't be read costs a tap at most: the tiles offer the join again,
    // which keeps a seat that the account already has, and the view still lists them.
    const seats = await loadSeats().catch((error: unknown) => {
      logFailure("reading the seats in the lobby")(error);
      return [];
    });
    return { seated: seatsIn(seats, lobby) };
  }

  /** Changes the venue settings: `change` gets the stored ones and answers the new ones. */
  function changeVenue(change: (venue: Venue) => Venue): Promise<Venue> {
    return venueQueue(async () => {
      const venue = change(await loadVenue());
      await api.storage.local.set({ [VENUE_KEY]: venue });
      return venue;
    });
  }

  /**
   * Checks the PIN that a request carries against the hash that guards it, and keeps the
   * count of wrong PINs in the session storage, which outlives a sleep of the worker but
   * not a restart of the browser, and which the content script can't reach.
   */
  function guard(hash: PinHash | null, pin: unknown): Promise<PinCheck> {
    if (hash === null) {
      return Promise.resolve({ kind: "ok" });
    }
    return pinQueue(async () => {
      const stored = await api.storage.session.get([LOCKOUT_KEY]);
      const { check, lockout } = await checkPin(
        hash,
        pin,
        parseLockout(stored[LOCKOUT_KEY]),
        platform.now(),
      );
      await api.storage.session.set({ [LOCKOUT_KEY]: lockout });
      return check;
    });
  }

  /**
   * The answer to a request that a PIN guards and that carries none or a wrong one: the
   * popup and the switcher then ask for the PIN, of the account (`player`) or the
   * manager, and send the request again. After too many wrong PINs they only say how
   * long to wait.
   */
  function refusal(
    check: Exclude<PinCheck, { kind: "ok" }>,
    kind: PinKind,
  ): Refusal {
    return check.kind === "locked"
      ? { ok: false, reason: "locked", retryIn: check.retryInMs }
      : { ok: false, reason: "pin", pin: kind, wrong: check.kind === "wrong" };
  }

  /** Notes an input at the display, from which the break of the venue mode counts. */
  function noteActivity(): Promise<void> {
    return api.storage.session.set({ [ACTIVITY_KEY]: platform.now() });
  }

  /**
   * A switch, the sign-out for a new account, or "Save account", which writes the fresh
   * token back, reloads the page, and every other Autodarts tab with it, and so ends a
   * match that runs in any of them. Before it
   * spends a token, it asks the person, through the popup or the switcher, unless the
   * request carries their yes.
   */
  async function mustAskFirst(
    tab: Promise<BrowserTab | undefined>,
    message: PlayersRequest,
  ): Promise<boolean> {
    const all = await playTabs().catch(() => []);
    return [await tab, ...all].some((candidate) =>
      mustConfirm(candidate?.url, message.confirmed),
    );
  }

  /**
   * Whether the page may sign out now for a removal: not while a match runs there,
   * unless the request carries the person's yes, as for a switch.
   */
  async function mayLeave(
    tab: Promise<BrowserTab | undefined>,
    message: PlayersRequest,
  ): Promise<boolean> {
    return !(await mustAskFirst(tab, message));
  }

  /**
   * Deletes all that the extension keeps, once "Forget all accounts" has ended the
   * sessions: the accounts with the key of the vault, the state of the renewal, the
   * venue mode with its PINs, the settings, and the session storage with the count of
   * wrong PINs. The extension is then as after its install.
   */
  async function wipe(): Promise<void> {
    await store.clear();
    // The ring of events goes as well, and no event noted before lands after it.
    await journal.hold(() => api.storage.local.clear());
    await api.storage.session.clear();
  }

  /**
   * What "Copy diagnostics" puts into a report: how each account stands, without its
   * name, the renewal, the switches of the venue mode, the settings and the last events.
   * Accounts of a newer version say so, as they are what a report then needs to know.
   */
  async function diagnose(): Promise<Diagnostics> {
    const [health, venue, data, events] = await Promise.all([
      loadHealth(),
      loadVenue(),
      api.storage.local.get([SETTINGS_KEY]),
      journal.read(),
    ]);
    let format: Diagnostics["format"] = STATE_VERSION;
    let accounts: AccountDiagnosis[] = [];
    try {
      const state = await shared.queue(() => store.load());
      accounts = toView(state, false, platform.now()).profiles.map(
        (profile) => ({
          playing: profile.active,
          needsSignIn: profile.needsSignIn,
          remembersPassword: profile.remembersPassword,
          renewalFailingSince: profile.renewalFailingSince,
          unshared: profile.unshared,
        }),
      );
    } catch (error) {
      if (!(error instanceof UnknownStateError)) {
        throw error;
      }
      format = "unknown";
    }
    return {
      format,
      accounts,
      renewal: {
        lastRefreshAt: health.lastRefreshAt,
        lastAttemptAt: health.lastAttemptAt,
        suspectedChange: health.suspectedChange,
        requestRefused: health.requestRefused,
      },
      venue: {
        managerPin: venue.manager !== null,
        playerPins: Object.keys(venue.players).length,
        idleMinutes: venue.idleMinutes,
        houseAccount: venue.house !== null,
      },
      settings: parseSettings(data[SETTINGS_KEY]),
      events,
    };
  }

  /** The account that plays on the page, as the extension keeps it, or null. */
  async function playing(): Promise<string | null> {
    return (await shared.queue(() => store.load())).activeId;
  }

  /**
   * Whether a request of "Manage accounts" may go on: with the manager PIN while one is
   * set. A player looks after their own account without the manager (decision 0018):
   * the account that plays on the page gets a first PIN, and an account with a PIN goes
   * with that PIN, which counts towards the wrong PINs as at a switch. Answers the
   * refusal, or null when the request may go on.
   */
  async function permit(message: PlayersRequest): Promise<Refusal | null> {
    if (!MANAGER_ACTIONS.has(message.action)) {
      return null;
    }
    const venue = await loadVenue();
    if (
      message.action === "protect" &&
      protectsItself(venue, message.id, await playing())
    ) {
      return null;
    }
    // A request with the manager PIN, as from "Manage accounts", is the manager's.
    const own =
      message.action === "removeAccount" && message.managerPin === undefined
        ? ownRemovalPin(venue, message.id)
        : null;
    const check =
      own === null
        ? await guard(venue.manager, message.managerPin)
        : await guard(own, message.pin);
    if (check.kind !== "ok") {
      return refusal(check, own === null ? "manager" : "player");
    }
    // A PIN that the account has changes only with itself, unless the manager PIN set it
    // (decision 0019).
    if (message.action === "protect") {
      const current = await guard(
        currentPinFor(venue, message.id),
        message.pin,
      );
      return current.kind === "ok" ? null : refusal(current, "player");
    }
    return null;
  }

  async function runAction(
    message: PlayersRequest,
    tab: Promise<BrowserTab | undefined>,
  ): Promise<Outcome> {
    const deps = { ...shared, page: await pageFor(tab) };
    const refused = await permit(message);
    if (refused !== null) {
      return refused;
    }
    switch (message.action) {
      case "view": {
        // A new account that signed in before the page told the worker is saved now.
        const picked = await adoptNewSignIn(deps, noMatchRuns).catch(
          () => null,
        );
        // A missing page here is normal (the popup may be open with no Autodarts tab).
        try {
          await syncFromPage(deps);
        } catch (error) {
          if (!(error instanceof NoPageError)) {
            throw error;
          }
          return { ok: true, page: false };
        }
        return picked?.kind === "saved"
          ? { ok: true, page: true, saved: savedOf(picked.identity) }
          : { ok: true, page: true };
      }
      case "switch": {
        // The PIN of the account first: a wrong one never gets as far as the question.
        const check = await guard(
          pinOf(await loadVenue(), message.id),
          message.pin,
        );
        if (check.kind !== "ok") {
          return refusal(check, "player");
        }
        if (await mustAskFirst(tab, message)) {
          return { ok: false, reason: "match" };
        }
        // With no Autodarts tab that answers, the switch opens one and goes on there.
        const result = await withPage(
          tabs,
          () => switchTo(deps, message.id),
          (outcome) => outcome.ok,
        );
        return result.ok
          ? { ok: true, page: true }
          : { ok: false, reason: result.reason, page: true };
      }
      case "join": {
        // The lobby that the display shows, from the address that the browser reports
        // of the tab: a message of the page can't send a player to another lobby.
        const lobby = lobbyOf((await tab)?.url);
        if (lobby === null) {
          return { ok: false, reason: "noLobby" };
        }
        // The PIN of the account, as for a switch: the join plays under that account.
        const check = await guard(
          pinOf(await loadVenue(), message.id),
          message.pin,
        );
        if (check.kind !== "ok") {
          return refusal(check, "player");
        }
        const result = await joinLobbyAs(deps, message.id, lobby);
        if (result.ok) {
          if (result.seated === null) {
            return { ok: true };
          }
          // The tile says "In the lobby" from now on, in the popup and the switcher. The
          // seat is taken all the same when the note fails: the tile then offers the
          // join once more, which keeps the seat and sends no second one.
          await noteSeat(lobby, message.id).catch(
            logFailure("noting the seat in the lobby"),
          );
          return result.kept
            ? { ok: true, joined: result.seated.name, kept: true }
            : { ok: true, joined: result.seated.name };
        }
        return result.reason === "signin" || result.reason === "unreachable"
          ? { ok: false, reason: result.reason, page: true }
          : { ok: false, reason: result.reason };
      }
      case "fill": {
        // The page of the tab in front, as the browser reports it: a message can't send a
        // password to another page.
        const page = await signInTab();
        if (page === null) {
          return { ok: false, reason: "noSignInPage" };
        }
        // The PIN of the account, as for a switch: the page signs in as that account.
        const check = await guard(
          pinOf(await loadVenue(), message.id),
          message.pin,
        );
        if (check.kind !== "ok") {
          return refusal(check, "player");
        }
        const account = await signInOf(deps, message.id);
        if (account === null) {
          return { ok: false, reason: "noPassword" };
        }
        let result: string | undefined;
        try {
          const [injection] = await api.scripting.executeScript({
            target: { tabId: page.id },
            func: fillSignIn,
            args: [
              SIGN_IN_FORM,
              account.credentials.username,
              account.credentials.password,
            ],
          });
          result = injection?.result;
        } catch {
          // The tab closed, or left the page, and the browser took back the access.
          return { ok: false, reason: "noSignInPage" };
        }
        if (result === "sent") {
          return { ok: true, filled: account.name };
        }
        return {
          ok: false,
          reason: result === "noForm" ? "noForm" : "noSignInPage",
        };
      }
      case "adopt": {
        // Saving writes the fresh token into the page, which reloads every Autodarts tab
        // and so ends a match, as a switch does: it asks first in the same way.
        if (await mustAskFirst(tab, message)) {
          return { ok: false, reason: "match" };
        }
        const result = await adoptCurrentSession(deps);
        if (!result.ok) {
          return { ok: false, reason: result.reason, page: true };
        }
        // The status line names the account, as after a sign-in that was saved by itself.
        return result.identity === null
          ? { ok: true, page: true }
          : { ok: true, page: true, saved: savedOf(result.identity) };
      }
      case "signout": {
        if (await mustAskFirst(tab, message)) {
          return { ok: false, reason: "match" };
        }
        // The new player signs in on the page, so a page opens when none answers.
        const result = await withPage(
          tabs,
          () => signOutForNewAccount(deps),
          (outcome) => outcome.ok,
        );
        return result.ok
          ? { ok: true, page: true }
          : { ok: false, reason: result.reason, page: true };
      }
      case "openPage":
        await showPage(tabs);
        return { ok: true, page: true };
      case "stopAdding":
        await stopAddingAccount(deps);
        return { ok: true };
      case "remember": {
        // Autodarts checks the sign-in first, so a typo shows now and not when it's needed.
        const { id, username, password } = message;
        const result = await rememberPassword(deps, id, { username, password });
        return result.ok ? { ok: true } : { ok: false, reason: result.reason };
      }
      case "forgetPassword":
        await edit(deps, (state) => forgetCredentials(state, message.id));
        return { ok: true };
      case "removeAccount": {
        // A page opened for the removal stays in the background: in front, it would
        // close the popup before the popup could say how the removal ended.
        const removal = await withPage(
          tabs,
          () => removeAccount(deps, message.id, () => mayLeave(tab, message)),
          () => false,
        );
        if (removal.kind === "removed") {
          // Its PIN goes as well, and the display no longer returns to it.
          await changeVenue((venue) => forgetAccount(venue, message.id));
        }
        return removed(removal);
      }
      case "protect": {
        const { id } = message;
        const pin = await newPin(message.newPin);
        // Only a saved account gets a PIN, as on the options page.
        const { profiles } = await shared.queue(() => store.load());
        if (
          pin === undefined ||
          !profiles.some((profile) => profile.id === id)
        ) {
          return { ok: false, reason: "invalid" };
        }
        await changeVenue((venue) => setPlayerPin(venue, id, pin));
        return { ok: true };
      }
      case "forgetAll":
        return removed(
          await withPage(
            tabs,
            () => forgetAll(deps, wipe, () => mayLeave(tab, message)),
            () => false,
          ),
        );
      case "unlock":
        return { ok: true };
      case "diagnostics":
        return { ok: true, diagnostics: await diagnose() };
    }
  }

  /**
   * The view of the popup: whether it should suggest an update of the extension, and
   * the lobby that the tab shows, with the accounts seated there.
   */
  async function popupView(
    tab: Promise<BrowserTab | undefined>,
  ): Promise<PlayersView> {
    const [view, health, venue, lobby, settings, signIn] = await Promise.all([
      readView({ ...shared, page: await pageFor(tab) }),
      loadHealth(),
      loadVenue(),
      lobbyView(tab),
      api.storage.local.get([SETTINGS_KEY]),
      signInTab(),
    ]);
    const playingNow = view.profiles.find((profile) => profile.active);
    return {
      ...view,
      // Which accounts ask for a PIN, and whether "Manage accounts" does: never a hash.
      // The tiles come in the order that the options page sets.
      profiles: withPins(
        inOrder(view.profiles, parseSettings(settings[SETTINGS_KEY]).order),
        venue,
      ),
      venue: {
        manager: venue.manager !== null,
        protectable:
          playingNow !== undefined &&
          protectsItself(venue, playingNow.id, playingNow.id)
            ? playingNow.id
            : null,
        removable:
          playingNow !== undefined &&
          ownRemovalPin(venue, playingNow.id) !== null
            ? playingNow.id
            : null,
      },
      updateHint: suggestsUpdate(health, view.profiles),
      lobby,
      signIn: signIn !== null,
    };
  }

  /** The view of the popup after a failure: with no account when the accounts can't be read. */
  function viewAfter(
    tab: Promise<BrowserTab | undefined>,
  ): Promise<PlayersView> {
    return popupView(tab).catch(() => ({
      ...toView(EMPTY, false, 0),
      profiles: [],
      venue: { manager: false, protectable: null, removable: null },
      updateHint: false,
      lobby: null,
      signIn: false,
    }));
  }

  async function handlePopup(
    message: PlayersRequest,
    tab: Promise<BrowserTab | undefined>,
  ): Promise<PlayersReply> {
    try {
      const result = await runAction(message, tab);
      noteRequest(message, result);
      // The diagnostics go out also when the accounts can't be read, which they report.
      const view =
        message.action === "diagnostics"
          ? await viewAfter(tab)
          : await popupView(tab);
      return { ...result, view };
    } catch (error) {
      if (error instanceof NoPageError) {
        noteRequest(message, { error: "noPage" });
        return { error: "noPage", page: false, view: await viewAfter(tab) };
      }
      if (error instanceof UnknownStateError) {
        // The accounts of a newer version stay as they are, and the popup says why.
        noteRequest(message, { error: "unknownFormat" });
        return { error: "unknownFormat", view: await viewAfter(tab) };
      }
      logFailure(`the request "${message.action}"`)(error);
      noteRequest(message, { error: "error" });
      return { error: "error", view: await viewAfter(tab) };
    }
  }

  /** Notes how a request of the popup ended in the ring of events, if it is one to note. */
  function noteRequest(
    message: PlayersRequest,
    outcome: Outcome | { readonly error: Failure },
  ): void {
    const note = requestNote(message.action, outcome);
    if (note !== null) {
      void journal.note(note);
    }
  }

  /**
   * What the button in the page shows: the settings, and the player without a session.
   * And whether the content script tells the worker of the inputs on the page, which
   * only the return of the venue mode after a break needs.
   */
  async function buttonView(): Promise<PageButtonView> {
    const data = await api.storage.local.get([
      STORAGE_KEY,
      SETTINGS_KEY,
      VENUE_KEY,
    ]);
    return {
      ...toButtonView(accountsIn(data), data[SETTINGS_KEY]),
      reportActivity: returnsAfterBreak(parseVenue(data[VENUE_KEY])),
    };
  }

  /** What the options page shows of the venue mode: never a hash of a PIN. */
  async function venueStatus(): Promise<VenueStatus> {
    const [venue, view] = await Promise.all([loadVenue(), readView(anyPage())]);
    return {
      manager: venue.manager !== null,
      idleMinutes: venue.idleMinutes,
      house: venue.house,
      accounts: withPins(view.profiles, venue).map(
        ({ id, name, username, pin }) => ({ id, name, username, pin }),
      ),
    };
  }

  /** The hash of a new PIN, or null to take it away; undefined for a value that is no PIN. */
  async function newPin(
    pin: string | null,
  ): Promise<PinHash | null | undefined> {
    if (pin === null) {
      return null;
    }
    return isPin(pin) ? hashPin(pin) : undefined;
  }

  /**
   * The requests of the options page for the venue mode. Each one other than "status"
   * needs the manager PIN while one is set, also the one that changes it. A change of a
   * PIN that an account has needs that PIN as well, unless the manager PIN set it.
   */
  async function runVenue(message: VenueRequest): Promise<VenueOutcome> {
    if (message.action !== "status") {
      const check = await guard(
        (await loadVenue()).manager,
        message.managerPin,
      );
      if (check.kind !== "ok") {
        return refusal(check, "manager");
      }
    }
    switch (message.action) {
      case "managerPin": {
        const pin = await newPin(message.pin);
        if (pin === undefined) {
          return { ok: false, reason: "invalid" };
        }
        await changeVenue((venue) => setManagerPin(venue, pin));
        return { ok: true };
      }
      case "playerPin": {
        const { id } = message;
        // A PIN that the account has changes only with itself, unless the manager PIN
        // set it (decision 0019): a player PIN holds without a manager PIN, too.
        const current = await guard(
          currentPinFor(await loadVenue(), id),
          message.currentPin,
        );
        if (current.kind !== "ok") {
          return refusal(current, "player");
        }
        const pin = await newPin(message.pin);
        const { profiles } = await readView(anyPage());
        // Only a saved account gets a PIN.
        if (
          pin === undefined ||
          !profiles.some((profile) => profile.id === id)
        ) {
          return { ok: false, reason: "invalid" };
        }
        // The manager takes the account on: its player gives it no PIN by themselves now.
        await changeVenue((venue) =>
          forgetGuest(setPlayerPin(venue, id, pin), id),
        );
        return { ok: true };
      }
      case "idle": {
        const { minutes, house } = message;
        // The break counts from now, not from an input before the return was turned on.
        await noteActivity();
        await changeVenue((venue) => setIdle(venue, minutes, house));
        return { ok: true };
      }
      default:
        // "status", and "unlock", with which the options page opens.
        return { ok: true };
    }
  }

  async function handleVenue(message: VenueRequest): Promise<VenueReply> {
    try {
      const result = await runVenue(message);
      return { ...result, status: await venueStatus() };
    } catch (error) {
      logFailure(`the venue request "${message.action}"`)(error);
      return { error: "error", status: await venueStatus().catch(() => null) };
    }
  }

  /** Tells the content script of an Autodarts tab something; a tab without one has no say. */
  function tellPage(tabId: number, message: PageRequest): void {
    api.tabs.sendMessage(tabId, message, { frameId: 0 }).catch(() => {});
  }

  // Only a page of the extension, such as the popup or the switcher, may see the accounts
  // and change them; the content script in the Autodarts page may only ask what its
  // button shows, and tell of an input on the page.
  api.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const request = readRequest(message);
    if (request === null || !fromExtension(sender, api.runtime.id)) {
      return false;
    }
    const fromPage = fromExtensionPage(
      sender,
      api.runtime.id,
      api.runtime.getURL(""),
    );
    switch (request.type) {
      case "popup":
        if (!fromPage) {
          return false;
        }
        // A tap in the popup or the switcher is an input at the display, too.
        noteActivity().catch(logFailure("noting an input"));
        void handlePopup(request, tabOf(sender)).then(sendResponse);
        return true; // the answer comes later
      case "venue":
        if (!fromPage) {
          return false;
        }
        void handleVenue(request).then(sendResponse);
        return true;
      case "activity":
        // The content script saw an input on the Autodarts page, at most every few seconds.
        if (isPlayPage(sender.tab?.url)) {
          noteActivity().catch(logFailure("noting an input"));
        }
        return false;
      case "button":
        buttonView().then(sendResponse, () => sendResponse(null));
        return true;
      case "switcher":
        // The switcher asks to close; only its own tab hears it.
        if (fromPage && typeof sender.tab?.id === "number") {
          tellPage(sender.tab.id, { type: "page", action: "closeSwitcher" });
        }
        return false;
    }
  });

  /** Redraws the button in every Autodarts tab. */
  async function redrawButtons(): Promise<void> {
    const view = await buttonView();
    for (const tab of await playTabs()) {
      if (typeof tab.id === "number") {
        tellPage(tab.id, { type: "page", action: "button", view });
      }
    }
  }

  // A change of the settings or of the accounts redraws the button in every Autodarts
  // tab; one of the venue settings tells the content script as well whether to report
  // the inputs. Every change of the accounts, from the popup or the renewal, updates the
  // badge.
  api.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") {
      return;
    }
    if (
      SETTINGS_KEY in changes ||
      STORAGE_KEY in changes ||
      VENUE_KEY in changes
    ) {
      redrawButtons().catch(logFailure("redrawing the button in the page"));
    }
    if (STORAGE_KEY in changes) {
      showBadge().catch(logFailure("the badge"));
    }
    const venue = changes[VENUE_KEY];
    if (venue !== undefined) {
      syncIdleAlarm(parseVenue(venue.newValue)).catch(
        logFailure("the alarm of the venue mode"),
      );
    }
  });

  // The keyboard shortcut of the switcher opens or closes it in the Autodarts tab in front.
  api.commands.onCommand.addListener((command, tab) => {
    if (
      command === "toggle-switcher" &&
      typeof tab?.id === "number" &&
      isPlayPage(tab.url)
    ) {
      // A tab that was open before an update gets the content script of this version first.
      reach(tabs, tab.id, { type: "page", action: "toggleSwitcher" }).catch(
        () => {},
      );
    }
  });

  // Until when the check mark of a saved account shows, which the badge then waits for.
  let confirmingUntil = 0;
  // The text on the badge now, so that closing a tab looks again only after a "+".
  let badgeText = "";

  async function setBadge(text: string, color: string, title: string) {
    badgeText = text;
    await Promise.all([
      api.action.setBadgeText({ text }),
      api.action.setBadgeBackgroundColor({ color }),
      api.action.setTitle({ title }),
    ]);
  }

  /**
   * Shows on the toolbar icon a "+" while the Autodarts page holds a session that no
   * account keeps yet, and otherwise how many accounts have to sign in again; the tooltip
   * says who.
   */
  async function showBadge(): Promise<void> {
    if (platform.now() < confirmingUntil) {
      return;
    }
    const view = await readView(anyPage());
    // A new account was saved while the view was read: its check mark stays.
    if (platform.now() < confirmingUntil) {
      return;
    }
    const { text, names, kind } = badge(
      view.profiles,
      t("locale"),
      view.unsaved,
    );
    const lines: string[] = [];
    if (kind === "unsaved") {
      lines.push(t("badgeUnsaved"));
    }
    if (names !== "") {
      lines.push(t("badgeTitle", names));
    }
    await setBadge(
      text,
      BADGE_COLORS[kind],
      lines.length === 0 ? t("extName") : lines.join("\n"),
    );
  }

  /** Confirms on the toolbar icon, for a moment, that a new account was saved by itself. */
  async function confirmSaved(name: string): Promise<void> {
    confirmingUntil = platform.now() + SAVED_BADGE_MS;
    platform.later(SAVED_BADGE_MS, () => {
      confirmingUntil = 0;
      showBadge().catch(logFailure("the badge"));
    });
    // A check mark, white on green.
    await setBadge("✓", SAVED_COLOR, t("badgeSaved", name));
  }

  /**
   * Whether no match runs in any Autodarts tab: saving a session by itself reloads every
   * Autodarts tab, which would end a match without asking, as a switch asks first.
   */
  async function noMatchRuns(): Promise<boolean> {
    return !(await playTabs()).some((tab) => mustConfirm(tab.url, false));
  }

  /**
   * How the Autodarts tabs keep the display in use for the return after a break: a match
   * that runs, and a lobby that waits for players, which `venue.ts` lets stretch the break.
   */
  async function displayInUse(): Promise<{
    matchRunning: boolean;
    lobbyOpen: boolean;
  }> {
    const tabs = await playTabs();
    return {
      matchRunning: tabs.some((tab) => mustConfirm(tab.url, false)),
      lobbyOpen: tabs.some((tab) => lobbyOf(tab.url) !== null),
    };
  }

  /**
   * After an Autodarts tab has finished loading: saves the session of a new account that
   * signed in there while an account is being added, and keeps the badge current, also for
   * a session that Autodarts stores a moment after the load.
   */
  async function pickUp(tabId: number): Promise<void> {
    const deps = { ...shared, page: createPage(tabs, tabId) };
    // Autodarts renews the session it started with as the page loads: reading the token
    // before that would send it a second time, which ends the session. During a match
    // nothing is saved, so nothing waits for the page either: every tap would wait with it.
    const ready = async () => {
      if (!(await noMatchRuns())) {
        return false;
      }
      await settleTab(tabs, tabId);
      return noMatchRuns();
    };
    for (const delay of PICK_UP_DELAYS_MS) {
      await platform.wait(delay);
      const result = await adoptNewSignIn(deps, ready).catch(() => null);
      if (result?.kind === "saved") {
        await confirmSaved(result.identity.name);
        return;
      }
      await showBadge();
    }
  }

  /**
   * Looks once a minute, while the venue mode returns the display, whether its break is
   * over, as an alarm, which also wakes a sleeping worker; the alarm goes when the
   * return is turned off.
   */
  async function syncIdleAlarm(venue: Venue): Promise<void> {
    if (!returnsAfterBreak(venue)) {
      await api.alarms.clear(IDLE_ALARM);
    } else if ((await api.alarms.get(IDLE_ALARM)) === undefined) {
      await api.alarms.create(IDLE_ALARM, { periodInMinutes: 1 });
    }
  }

  // The look that is on its way, so that two alarms close together share one.
  let returning: Promise<void> | null = null;

  /**
   * Returns the display to the house account, or signs it out, once the break of the
   * venue mode is over: `venue.ts` decides, from the last input on the page and the
   * accounts, and a match that runs in any Autodarts tab counts as input, so the return
   * never ends one; a lobby in any Autodarts tab stretches the break. A switch or a
   * sign-out parks the session of the player before. With no Autodarts tab open there
   * is nothing to return; a house account that Autodarts can't reach now is tried again
   * at the next look, as is a sign-out while Autodarts can't say whose the session in
   * the page is, and one that has to sign in again signs the page out then.
   *
   * An account that someone signed out on the page plays no more, also the house account,
   * so each look first learns that from the page, as the popup does when it opens: the
   * display would count as returned for good otherwise.
   */
  function returnAfterBreak(): Promise<void> {
    returning ??= (async () => {
      try {
        const venue = await loadVenue();
        if (!returnsAfterBreak(venue)) {
          return;
        }
        const deps = anyPage();
        await syncFromPage(deps);
        const view = await readView(deps);
        const use = await displayInUse();
        // The last input comes last: the accounts wait for their turn, behind a renewal for
        // up to 20 seconds, and a player who taps meanwhile must not be sent away.
        const stored = await api.storage.session.get([ACTIVITY_KEY]);
        const before = parseActivity(stored[ACTIVITY_KEY]);
        const { step, lastActivity } = idleTick({
          venue,
          profiles: view.profiles,
          unsaved: view.unsaved,
          lastActivity: before,
          now: platform.now(),
          ...use,
        });
        if (lastActivity !== before) {
          await api.storage.session.set({ [ACTIVITY_KEY]: lastActivity });
        }
        if (step.kind !== "switch" && step.kind !== "signout") {
          return;
        }
        const { ok, reason } =
          step.kind === "switch"
            ? await switchTo(deps, step.id)
            : await leaveDisplay(deps);
        // A look that didn't reach Autodarts left its request in the ring already, and the
        // next one comes in a minute.
        if (reason !== "unreachable") {
          void journal.note({
            action: "return",
            outcome: ok ? "ok" : reason,
            status: null,
          });
        }
      } catch (error) {
        if (!(error instanceof NoPageError)) {
          throw error;
        }
      } finally {
        returning = null;
      }
    })();
    return returning;
  }

  /**
   * The first start after the install: waits for the first account, so that the session
   * that Autodarts signs in with next is saved by itself, and shows the welcome page, once.
   */
  async function welcome(): Promise<void> {
    await startAddingAccount(anyPage());
    await api.tabs.create({ url: api.runtime.getURL("welcome.html") });
  }

  function scheduleRefresh(when: number): Promise<void> {
    return api.alarms.create(REFRESH_ALARM, {
      when,
      periodInMinutes: REFRESH_PERIOD_MINUTES,
    });
  }

  // The run that is on its way, so that the alarm and a start that catches up share one.
  let refreshing: Promise<void> | null = null;

  /**
   * Renews the parked sessions and records how that went: the time, for the catch-up
   * after a restart, and whether Autodarts turned everyone away. Then it sets the alarm
   * for the next run, soon when Autodarts could not be reached for an account.
   */
  function refresh(): Promise<void> {
    refreshing ??= (async () => {
      try {
        const run = await refreshParked(anyPage());
        const now = platform.now();
        await api.storage.local.set({
          [HEALTH_KEY]: recordRun(await loadHealth(), run, now),
        });
        await journal.note(renewalNote(run));
        await scheduleRefresh(nextRunAt(run, now));
      } finally {
        refreshing = null;
      }
    })();
    return refreshing;
  }

  // The check of this start of the service worker, which runs once however it starts.
  let started: Promise<void> | null = null;

  /**
   * Makes sure that the renewal keeps running. Chrome may clear an alarm when the
   * browser restarts, and a computer that was off misses the run that was due, so each
   * start of the service worker sets the alarm again where it is missing and renews
   * straight away where the last run is a period ago. It also puts the badge back,
   * which a restart of the browser clears.
   */
  function ensureRenewal(): Promise<void> {
    started ??= (async () => {
      const [alarm, health] = await Promise.all([
        api.alarms.get(REFRESH_ALARM),
        loadHealth(),
      ]);
      // The badge must not hold up the renewal, nor a failure of it stop the renewal.
      showBadge().catch(logFailure("the badge"));
      // The alarm of the venue mode, which a restart of the browser may clear as well.
      loadVenue()
        .then(syncIdleAlarm)
        .catch(logFailure("the alarm of the venue mode"));
      const plan = planStart(alarm !== undefined, health, platform.now());
      if (plan.alarmAt !== null) {
        await scheduleRefresh(plan.alarmAt);
      }
      if (plan.refreshNow) {
        await refresh();
      }
    })().catch(logFailure("the check of the renewal at the start"));
    return started;
  }

  // An Autodarts page that finished loading may hold the session of a new sign-in.
  api.tabs.onUpdated.addListener((tabId, change, tab) => {
    if (change.status === "complete" && isPlayPage(tab.url)) {
      pickUp(tabId).catch(logFailure("saving a new sign-in"));
    }
  });

  // A closed tab may have held the session that the "+" stood for.
  api.tabs.onRemoved.addListener(() => {
    if (badgeText === "+") {
      showBadge().catch(logFailure("the badge"));
    }
  });

  api.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === REFRESH_ALARM) {
      refresh().catch(logFailure("the renewal of the parked sessions"));
    } else if (alarm.name === IDLE_ALARM) {
      returnAfterBreak().catch(logFailure("the return after a break"));
    }
  });

  // The browser starts, or the extension is installed or updated: these wake the
  // service worker, whose start then runs the check below. Only the install opens the
  // welcome page; an update stores the accounts in the format of the new version,
  // which seals the sessions and passwords that an earlier one kept in plain text.
  api.runtime.onStartup.addListener(() => {
    void ensureRenewal();
  });
  api.runtime.onInstalled.addListener((details) => {
    if (details.reason === "update") {
      shared
        .queue(() => store.migrate())
        .catch(logFailure("bringing the saved accounts up to date"));
    }
    void ensureRenewal();
    if (details.reason === "install" || details.reason === "update") {
      // Chrome runs the content script only in pages that load after an install or an
      // update, and the script of the version before loses its link to the extension. So
      // the open Autodarts tabs get the new script now, which takes over from the old one
      // without a reload: a display in kiosk mode keeps its button, a running match goes
      // on, and a tab that this misses gets the script at the next request (`tabs.ts`).
      injectAll(tabs).catch(
        logFailure("adding the button to the open Autodarts tabs"),
      );
    }
    if (welcomes(details.reason)) {
      welcome().catch(logFailure("the welcome"));
    }
  });

  api.action.setBadgeTextColor?.({ color: BADGE_TEXT_COLOR }).catch(() => {});
  return { ready: ensureRenewal() };
}
