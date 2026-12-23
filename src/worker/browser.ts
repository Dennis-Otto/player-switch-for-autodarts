/**
 * The browser as the service worker sees it: `ChromeApi`, the members of `chrome` that
 * it calls, and `Platform`, what it takes from its global scope. `background.ts` passes
 * in the real ones, which the compiler checks against these types; a test passes fakes.
 */
import type { PageRequest } from "../messages.ts";
import type { StorageArea } from "../storage.ts";
import type { RestrictableArea, Sender } from "../trust.ts";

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

/** A storage area that the browser can empty, as "Forget all accounts" does. */
export interface ClearableArea {
  clear(): Promise<void>;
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
      (
        tabId: number,
        change: { status?: string; url?: string },
        tab: BrowserTab,
      ) => void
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
