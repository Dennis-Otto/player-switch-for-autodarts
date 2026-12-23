/**
 * A browser for the service worker of `worker.ts`: the members of `chrome` that it uses,
 * as a fake that keeps what it was told and lets a test fire the events of the browser.
 * The Autodarts tabs share one session, as the tabs of one site share `localStorage`,
 * and each answers through its content script as `content.ts` does.
 */
import { IDBFactory as FakeIDBFactory } from "fake-indexeddb";

import type { PageRequest } from "../src/messages.ts";
import type { FillResult, SignInForm } from "../src/signin.ts";
import type { State } from "../src/state.ts";
import { createStore } from "../src/storage.ts";
import { createVault, keyStoreIn } from "../src/vault.ts";
import type {
  Alarm,
  BrowserTab,
  ChromeApi,
  MessageSender,
  Platform,
  StorageChange,
} from "../src/worker/browser.ts";
import { type StartedWorker, startWorker } from "../src/worker.ts";
import { FakeAutodarts } from "./helpers.ts";

export const EXTENSION_ID = "extension-id";
export const PLAY = "https://play.autodarts.com/";
export const POPUP = `chrome-extension://${EXTENSION_ID}/popup.html`;
export const SWITCHER = `chrome-extension://${EXTENSION_ID}/switcher.html`;
export const SIGN_IN =
  "https://auth.autodarts.io/login?next=%2Flink%3Fuser_code%3DBCDF-GHJK";

/** An event of the fake browser, which a test fires. */
export class FakeEvent<Listener extends (...args: never[]) => unknown> {
  readonly listeners: Listener[] = [];

  addListener(listener: Listener): void {
    this.listeners.push(listener);
  }

  fire(...args: Parameters<Listener>): ReturnType<Listener>[] {
    return this.listeners.map(
      (listener) => listener(...args) as ReturnType<Listener>,
    );
  }
}

/** A storage area of the fake browser, which tells `onChanged` of each change. */
class FakeArea {
  readonly data = new Map<string, unknown>();
  /** Makes each read or write fail, as a browser with a broken profile does. */
  failing = { get: false, set: false };
  /** A key whose reads and writes fail, while every other one works. */
  failingKey: string | null = null;
  accessLevel: string | null = null;
  setAccessLevel?:
    | ((options: { accessLevel: string }) => Promise<void>)
    | undefined = (options) => {
    this.accessLevel = options.accessLevel;
    return Promise.resolve();
  };

  private readonly name: string;
  private readonly changed: FakeEvent<
    (changes: Record<string, StorageChange>, area: string) => void
  >;

  constructor(
    name: string,
    changed: FakeEvent<
      (changes: Record<string, StorageChange>, area: string) => void
    >,
  ) {
    this.name = name;
    this.changed = changed;
  }

  get(keys: string[]): Promise<Record<string, unknown>> {
    if (this.failing.get || keys.some((key) => key === this.failingKey)) {
      return Promise.reject(new Error("storage broken"));
    }
    const found: Record<string, unknown> = {};
    for (const key of keys) {
      if (this.data.has(key)) {
        found[key] = structuredClone(this.data.get(key));
      }
    }
    return Promise.resolve(found);
  }

  set(items: Record<string, unknown>): Promise<void> {
    if (
      this.failing.set ||
      Object.keys(items).some((key) => key === this.failingKey)
    ) {
      return Promise.reject(new Error("storage broken"));
    }
    const changes: Record<string, StorageChange> = {};
    for (const [key, value] of Object.entries(items)) {
      changes[key] = { oldValue: this.data.get(key), newValue: value };
      this.data.set(key, structuredClone(value));
    }
    this.changed.fire(changes, this.name);
    return Promise.resolve();
  }

  clear(): Promise<void> {
    return this.remove([...this.data.keys()]);
  }

  remove(keys: string[]): Promise<void> {
    const changes: Record<string, StorageChange> = {};
    for (const key of keys) {
      changes[key] = { oldValue: this.data.get(key) };
      this.data.delete(key);
    }
    this.changed.fire(changes, this.name);
    return Promise.resolve();
  }
}

/** A tab of the fake browser, and whether its content script answers. */
export interface FakeTab extends BrowserTab {
  id: number;
  /** Whether the content script answers; one that the worker runs again does. */
  answers: boolean;
  /** Whether the browser refuses to run a script there, as in a discarded tab. */
  blocked?: boolean;
  /**
   * Whether the person opened the popup on this page, which lets the extension see its
   * address and run a function there (`activeTab`); the Autodarts tabs need no such grant.
   */
  granted?: boolean;
  /** What `fillSignIn` answers in this page, or "nothing" for a frame that answered nothing. */
  fills?: FillResult | "nothing";
}

/** What the worker ran in a page: `fillSignIn` with its arguments. */
export interface Filled {
  tabId: number;
  form: SignInForm;
  username: string;
  password: string;
}

type MessageListener = Parameters<
  ChromeApi["runtime"]["onMessage"]["addListener"]
>[0];

/** The fake browser, with what the worker did in it. */
export class FakeBrowser implements ChromeApi {
  readonly autodarts = new FakeAutodarts();
  /** The session that Autodarts keeps in the `localStorage` of its tabs. */
  pageToken: string | null = null;
  /** The token that the worker took to renew, beside it, as `content.ts` marks it. */
  renewing: string | null = null;
  tabs_: FakeTab[] = [];
  focusedWindow: number | undefined = 1;
  readonly told: { tabId: number; message: PageRequest }[] = [];
  readonly injected: number[] = [];
  readonly filled: Filled[] = [];
  readonly reloaded: number[] = [];
  readonly opened: string[] = [];
  readonly focused: number[] = [];
  readonly badge = { text: "", color: "", title: "", textColor: "" };
  readonly alarmsSet = new Map<
    string,
    { when?: number; periodInMinutes?: number }
  >();
  readonly logs: string[] = [];
  readonly waits: number[] = [];
  readonly later: { ms: number; task: () => void }[] = [];
  readonly idb = new FakeIDBFactory();
  clock = Date.UTC(2026, 9, 25, 12);
  /** Makes the next calls of a member fail, by name. */
  readonly broken = new Set<string>();
  private nextTab = 1;

  readonly changed = new FakeEvent<
    (changes: Record<string, StorageChange>, area: string) => void
  >();
  readonly local = new FakeArea("local", this.changed);
  readonly sessionArea = new FakeArea("session", this.changed);

  readonly runtime = {
    id: EXTENSION_ID,
    getURL: (path: string) => `chrome-extension://${EXTENSION_ID}/${path}`,
    onMessage: new FakeEvent<MessageListener>(),
    onStartup: new FakeEvent<() => void>(),
    onInstalled: new FakeEvent<(details: { reason: string }) => void>(),
  };

  readonly storage = {
    local: this.local,
    session: this.sessionArea,
    onChanged: this.changed,
  };

  readonly tabs = {
    query: (
      info: { url: string[] } | { active: true; lastFocusedWindow: true },
    ) => {
      if (
        this.broken.has("tabs.query") ||
        this.broken.delete("tabs.query.once")
      ) {
        return Promise.reject(new Error("no tabs"));
      }
      if (!("url" in info)) {
        return this.broken.has("tabs.query.active")
          ? Promise.reject(new Error("no tab in front"))
          : Promise.resolve(this.inFront());
      }
      return Promise.resolve(
        this.tabs_.filter((tab) =>
          info.url.some((pattern) =>
            (tab.url ?? "").startsWith(
              pattern.endsWith("*") ? pattern.slice(0, -1) : pattern,
            ),
          ),
        ),
      );
    },
    sendMessage: (tabId: number, message: PageRequest) => {
      this.told.push({ tabId, message });
      const tab = this.tabs_.find((candidate) => candidate.id === tabId);
      if (tab === undefined || !tab.answers) {
        return Promise.reject(
          new Error(
            "Could not establish connection. Receiving end does not exist.",
          ),
        );
      }
      return Promise.resolve(this.answer(message));
    },
    reload: (tabId: number) => {
      this.reloaded.push(tabId);
      this.load();
      return Promise.resolve();
    },
    create: (properties: { url: string; active?: boolean }) => {
      this.opened.push(properties.url);
      this.load();
      if (this.broken.has("tabs.create")) {
        return Promise.resolve({ windowId: 1, active: true } as BrowserTab);
      }
      return Promise.resolve(this.addTab({ url: properties.url }));
    },
    update: (tabId: number) => {
      this.focused.push(tabId);
      return Promise.resolve(undefined);
    },
    onUpdated: new FakeEvent<
      (
        tabId: number,
        change: { status?: string; url?: string },
        tab: BrowserTab,
      ) => void
    >(),
    onRemoved: new FakeEvent<() => void>(),
  };

  readonly windows = {
    getLastFocused: () =>
      this.focusedWindow === undefined
        ? Promise.reject(new Error("no window"))
        : Promise.resolve({ id: this.focusedWindow }),
    update: () => Promise.resolve(undefined),
  };

  readonly scripting: ChromeApi["scripting"] = {
    executeScript: (
      injection:
        | { target: { tabId: number }; files: string[] }
        | {
            target: { tabId: number };
            func: (...args: never[]) => unknown;
            args: unknown[];
          },
    ) => {
      const tab = this.tabs_.find(
        (candidate) => candidate.id === injection.target.tabId,
      );
      if ("func" in injection) {
        return this.runIn(tab, injection.args);
      }
      this.injected.push(injection.target.tabId);
      if (tab === undefined || tab.blocked === true) {
        return Promise.reject(new Error("Cannot access contents of the page."));
      }
      tab.answers = true;
      return Promise.resolve([]);
    },
  } as ChromeApi["scripting"];

  readonly alarms = {
    create: (
      name: string,
      info: { when?: number; periodInMinutes?: number },
    ) => {
      this.alarmsSet.set(name, info);
      return Promise.resolve();
    },
    get: (name: string): Promise<Alarm | undefined> => {
      if (
        this.broken.has("alarms.get") ||
        this.broken.has(`alarms.get:${name}`)
      ) {
        return Promise.reject(new Error("no alarms"));
      }
      return Promise.resolve(this.alarmsSet.has(name) ? { name } : undefined);
    },
    clear: (name: string) => Promise.resolve(this.alarmsSet.delete(name)),
    onAlarm: new FakeEvent<(alarm: Alarm) => void>(),
  };

  readonly action: ChromeApi["action"] & {
    setBadgeTextColor?:
      | ((details: { color: string }) => Promise<void>)
      | undefined;
  } = {
    setBadgeText: (details: { text: string }) => {
      this.badge.text = details.text;
      return this.broken.has("badge")
        ? Promise.reject(new Error("no badge"))
        : Promise.resolve();
    },
    setBadgeBackgroundColor: (details: { color: string }) => {
      this.badge.color = details.color;
      return Promise.resolve();
    },
    setTitle: (details: { title: string }) => {
      this.badge.title = details.title;
      return Promise.resolve();
    },
    setBadgeTextColor: (details: { color: string }) => {
      this.badge.textColor = details.color;
      return Promise.resolve();
    },
  };

  readonly commands = {
    onCommand: new FakeEvent<(command: string, tab?: BrowserTab) => void>(),
  };

  readonly i18n = {
    getMessage: (key: string, substitutions?: string | string[]) =>
      key === "locale"
        ? "en"
        : substitutions === undefined
          ? key
          : `${key}: ${String(substitutions)}`,
  };

  /**
   * The tab in front of the window used last, as the browser reports it: with its
   * address only on an Autodarts site or where the popup opened (`activeTab`).
   */
  private inFront(): BrowserTab[] {
    const [tab] = this.tabs_
      .filter((tab) => tab.active && tab.windowId === this.focusedWindow)
      .sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0));
    if (tab === undefined) {
      return [];
    }
    const visible = tab.granted === true || (tab.url ?? "").startsWith(PLAY);
    return [visible ? tab : { ...tab, url: undefined }];
  }

  /**
   * Runs `fillSignIn` in a page, as `scripting.executeScript` does with a function: only
   * where the person opened the popup, and with the answer that the test gave the page.
   */
  private runIn(
    tab: FakeTab | undefined,
    args: unknown[],
  ): Promise<{ result?: unknown }[]> {
    if (tab === undefined || tab.granted !== true || tab.blocked === true) {
      return Promise.reject(new Error("Cannot access contents of the page."));
    }
    const [form, username, password] = args as [SignInForm, string, string];
    this.filled.push({ tabId: tab.id, form, username, password });
    return Promise.resolve(
      tab.fills === "nothing" ? [] : [{ result: tab.fills ?? "sent" }],
    );
  }

  /** What the content script of an Autodarts tab answers, as `content.ts` does. */
  private answer(message: PageRequest): unknown {
    switch (message.action) {
      case "read":
        return { token: this.pageToken };
      case "take":
        this.renewing = this.pageToken;
        return { token: this.pageToken };
      case "release":
        this.renewing = null;
        return { ok: true };
      case "write":
        this.pageToken = message.token;
        this.renewing = null;
        return { ok: true };
      case "clear":
        this.pageToken = null;
        this.renewing = null;
        return { ok: true };
      default:
        return { ok: true };
    }
  }

  /**
   * A page that loads, as `content.ts` starts it: without the token that the worker
   * took to renew and neither replaced nor gave back.
   */
  private load(): void {
    if (this.renewing !== null && this.renewing === this.pageToken) {
      this.pageToken = null;
    }
    this.renewing = null;
  }

  /** Opens an Autodarts tab, or another page, in front of its window. */
  addTab(options: Partial<FakeTab> = {}): FakeTab {
    const tab: FakeTab = {
      id: this.nextTab,
      windowId: 1,
      active: true,
      url: PLAY,
      answers: true,
      lastAccessed: this.nextTab,
      ...options,
    };
    this.nextTab += 1;
    this.tabs_.push(tab);
    return tab;
  }

  /** The platform of the worker: the IndexedDB, the network and the clock of this browser. */
  platform(): Platform {
    return {
      indexedDB: this.idb,
      fetch: (url, init) =>
        this.broken.has("fetch")
          ? Promise.reject(new TypeError("Failed to fetch"))
          : this.autodarts.fetch(url, init),
      now: () => this.clock,
      wait: (ms) => {
        this.waits.push(ms);
        return Promise.resolve();
      },
      later: (ms, task) => {
        this.later.push({ ms, task });
      },
      log: (text) => {
        this.logs.push(text);
      },
    };
  }

  /** The store of the accounts, as the worker keeps them in this browser. */
  store() {
    return createStore(this.local, createVault(keyStoreIn(this.idb)));
  }

  /** Saves accounts as the worker would have before. */
  async seed(state: State): Promise<void> {
    await this.store().save(state);
  }

  /** Starts the service worker in this browser. */
  start(): StartedWorker {
    return startWorker(this, this.platform());
  }

  /**
   * Sends the worker a message, as a page of the extension or a content script does, and
   * answers whether it takes it and what it answers.
   */
  async send(
    message: unknown,
    sender: MessageSender = { id: EXTENSION_ID, url: POPUP },
  ): Promise<{ handled: boolean; reply: unknown }> {
    let respond: (reply: unknown) => void = () => {};
    const replied = new Promise<unknown>((resolve) => {
      respond = resolve;
    });
    const [handled] = this.runtime.onMessage.fire(message, sender, respond);
    return {
      handled: handled === true,
      reply: handled ? await replied : undefined,
    };
  }
}

/** Waits until a condition holds, while the work of the worker goes on in the background. */
export async function until(
  condition: () => boolean,
  what = "the condition",
): Promise<void> {
  for (let attempt = 0; attempt < 400; attempt += 1) {
    if (condition()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error(`Timed out waiting for ${what}.`);
}

/** Lets the work that the worker started in the background run for a moment. */
export function settle(ms = 40): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
