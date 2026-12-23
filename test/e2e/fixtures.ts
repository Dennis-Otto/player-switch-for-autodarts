/**
 * The fixtures of the end-to-end tests: a real Chromium with the built extension
 * loaded from `extension/`, as `chrome://extensions` loads it unpacked, against a
 * fake Autodarts. Every test gets a browser profile of its own, so each starts from
 * a fresh install.
 *
 * Nothing leaves this computer: `--host-resolver-rules` maps play.autodarts.com,
 * api.autodarts.com and auth.autodarts.io to the fake server of `fake/server.ts`, on
 * 127.0.0.1, and resolves no other host at all. The mapping holds for every request of the
 * browser, the page's, the service worker's and that of a tab which the extension
 * opens. A request that the fake has no answer for fails the test, and so do a
 * refresh token that reaches the fake sign-in service a second time and an error in
 * the console of the service worker.
 */
import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  type BrowserContext,
  test as base,
  chromium,
  expect,
  type Frame,
  type Locator,
  type Page,
  type Worker,
} from "@playwright/test";
import { type Account, FakeAutodarts } from "./fake/autodarts.ts";
import {
  AUTH_HOST,
  type FakeServer,
  PLAY_HOST,
  SIGN_IN_HOST,
  startFakeServer,
} from "./fake/server.ts";

export { ALICE, BOB, CAROL } from "./fake/autodarts.ts";
export { expect };

const EXTENSION = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../extension",
);
const PLAY = `https://${PLAY_HOST}`;

/** Another Chrome for Testing to run the tests in, such as the next version, Beta. */
const CHROME = process.env.E2E_CHROME_PATH || undefined;

export type Language = "en" | "de";

interface Message {
  message: string;
  placeholders?: Record<string, { content: string }>;
}

/** The texts of the extension in one language, from `extension/_locales/`. */
function messagesOf(language: Language): Record<string, Message> {
  return JSON.parse(
    readFileSync(
      path.join(EXTENSION, "_locales", language, "messages.json"),
      "utf8",
    ),
  );
}

/** A text of the extension, with its placeholders filled in as chrome.i18n does. */
export type Translate = (key: string, ...substitutions: string[]) => string;

function translator(language: Language): Translate {
  const messages = messagesOf(language);
  return (key, ...substitutions) => {
    const entry = messages[key];
    if (entry === undefined) {
      throw new Error(
        `extension/_locales/${language}/messages.json has no message "${key}"`,
      );
    }
    let text = entry.message;
    for (const [name, { content }] of Object.entries(
      entry.placeholders ?? {},
    )) {
      const filled = content.replace(
        /\$(\d)/g,
        (_, index: string) => substitutions[Number(index) - 1] ?? "",
      );
      text = text.replaceAll(new RegExp(`\\$${name}\\$`, "gi"), filled);
    }
    return text;
  };
}

/** The toolbar popup, opened in a tab of its own: popup.html as the toolbar shows it. */
export class Popup {
  readonly page: Page;
  private readonly t: Translate;

  constructor(page: Page, t: Translate) {
    this.page = page;
    this.t = t;
  }

  /** The tile of an account, by the name it shows. */
  tile(account: Account): Locator {
    return this.page.locator("#profiles .profile").filter({
      has: this.page.locator(".name", {
        hasText: new RegExp(`^${account.name}$`),
      }),
    });
  }

  /**
   * Waits until the popup has its answer from the service worker. A request that has
   * to open Autodarts first waits for the page to start, so it may take longer.
   */
  async ready(timeout?: number): Promise<void> {
    await expect(this.page.locator("#profiles")).not.toHaveAttribute(
      "aria-busy",
      "true",
      timeout === undefined ? {} : { timeout },
    );
  }

  /** Taps the tile of an account and waits until the service worker has answered. */
  async tap(account: Account, timeout?: number): Promise<void> {
    await this.tile(account).locator(".tile").click();
    await this.ready(timeout);
  }

  /** Expects the tiles of these accounts, in this order, with the one playing marked. */
  async expectAccounts(
    accounts: readonly Account[],
    playing: Account | null,
  ): Promise<void> {
    await expect(this.page.locator("#profiles .profile .name")).toHaveText(
      accounts.map((account) => account.name),
    );
    const active = this.page.locator("#profiles .profile.active .name");
    if (playing === null) {
      await expect(active).toHaveCount(0);
    } else {
      await expect(active).toHaveText(playing.name);
      await expect(this.tile(playing).locator(".chip")).toHaveText(
        this.t("playing"),
      );
    }
  }

  /**
   * Expects the popup to say this: an error in its alert, which a screen reader
   * reads out at once, anything else in its status line; the other one stays empty.
   */
  async expectStatus(text: string, error = false): Promise<void> {
    const [shown, empty] = error
      ? (["alert", "status"] as const)
      : (["status", "alert"] as const);
    await expect(this.page.getByRole(shown)).toHaveText(text);
    await expect(this.page.getByRole(empty)).toHaveText("");
  }

  /** Opens the popup anew, as a second click on the toolbar button does. */
  async reopen(): Promise<void> {
    await this.page.reload();
    await this.ready();
  }

  /** Turns "Manage accounts" on or off. */
  async manage(): Promise<void> {
    await this.page.locator("#manage").click();
  }
}

/**
 * The options page, opened in a tab of its own: options.html as Chrome opens it from
 * the menu of the extension. It talks to the service worker of the extension, which
 * keeps the venue mode, and saves the settings of the button to chrome.storage.
 */
export class OptionsPage {
  readonly page: Page;
  private readonly t: Translate;

  constructor(page: Page, t: Translate) {
    this.page = page;
    this.t = t;
  }

  /**
   * Waits until the page has its answer from the service worker: it shows the
   * settings, or that a manager PIN locks them.
   */
  async ready(): Promise<void> {
    await expect(
      this.page.locator("#settings, #locked").filter({ visible: true }),
    ).toHaveCount(1);
  }

  /** Expects the settings to be open, or locked by the manager PIN. */
  async expectOpen(open: boolean): Promise<void> {
    const [shown, hidden] = open
      ? (["#settings", "#locked"] as const)
      : (["#locked", "#settings"] as const);
    await expect(this.page.locator(shown)).toBeVisible();
    await expect(this.page.locator(hidden)).toBeHidden();
  }

  /** The open PIN dialog of the page. */
  pinDialog(): Locator {
    return this.page.locator("dialog.pin[open]");
  }

  /**
   * Expects the PIN dialog with this title, and the problem it reads out, such as a
   * wrong PIN, then types the PIN on its number pad, as a finger does, and taps OK.
   */
  async enterPin(title: string, pin: string, problem = ""): Promise<void> {
    const dialog = this.pinDialog();
    await expect(dialog.locator("h2")).toHaveText(title);
    await expect(dialog.locator(".pin-problem")).toHaveText(problem);
    for (const digit of pin) {
      await dialog.locator(".pad-key", { hasText: digit }).click();
    }
    await expect(dialog.locator(".pin-input")).toHaveValue(pin);
    await dialog.locator(".pad-ok").click();
  }

  /** Chooses a new PIN, as the page asks for it: once, and again to repeat it. */
  async choosePin(title: string, pin: string, repeat = pin): Promise<void> {
    await this.enterPin(title, pin);
    await this.enterPin(this.t("repeatPinTitle"), repeat);
  }

  /** The row of an account in the list of the PINs of the players. */
  pinRow(account: Account): Locator {
    return this.page.locator("#player-pins .player").filter({
      has: this.page.locator(".name", {
        hasText: new RegExp(`^${account.name}$`),
      }),
    });
  }

  /** Expects the page to say this in its status line, such as that it saved a change. */
  async expectStatus(text: string): Promise<void> {
    await expect(this.page.locator("#saved")).toHaveText(text);
  }

  /** Opens the page anew, as a person who comes back to it later. */
  async reopen(): Promise<void> {
    await this.page.reload();
    await this.ready();
  }
}

/** The corners where the button of the switcher can sit, as the options page names them. */
export type Corner = "top-left" | "top-right" | "bottom-left" | "bottom-right";

const CORNERS: readonly Corner[] = [
  "top-left",
  "top-right",
  "bottom-left",
  "bottom-right",
];

/**
 * The middle of the button of the switcher in this corner of the page: 56 pixels
 * wide, 16 pixels from both edges.
 */
function cornerPoint(page: Page, corner: Corner): { x: number; y: number } {
  const viewport = page.viewportSize() ?? { width: 0, height: 0 };
  const inset = 16 + 28;
  return {
    x: corner.endsWith("left") ? inset : viewport.width - inset,
    y: corner.startsWith("top") ? inset : viewport.height - inset,
  };
}

/**
 * The corner of an Autodarts page where the button of the switcher shows, or null
 * when it shows in none. The button sits in a closed shadow root that no selector
 * reaches, so this asks what a finger would tap in each corner.
 */
export async function buttonCorner(page: Page): Promise<Corner | null> {
  for (const corner of CORNERS) {
    const tapped = await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.localName,
      cornerPoint(page, corner),
    );
    if (tapped === "player-switch-ui") {
      return corner;
    }
  }
  return null;
}

/** The display: the browser with the extension, its Autodarts tabs and its popup. */
export class Display {
  readonly context: BrowserContext;
  readonly worker: Worker;
  readonly extensionId: string;
  /** The texts of the extension in the language of the browser. */
  readonly t: Translate;

  constructor(
    context: BrowserContext,
    worker: Worker,
    extensionId: string,
    t: Translate,
  ) {
    this.context = context;
    this.worker = worker;
    this.extensionId = extensionId;
    this.t = t;
  }

  /** Opens Autodarts Play in a new tab and waits until the page has started. */
  async openAutodarts(address = "/"): Promise<Page> {
    const page = await this.context.newPage();
    await page.goto(new URL(address, PLAY).href);
    await expect(page.locator("body")).not.toHaveAttribute(
      "data-state",
      "starting",
    );
    return page;
  }

  /**
   * The Autodarts tab that the extension opened, such as for a tap with no Autodarts
   * tab, once its page has started.
   */
  async openedAutodarts(): Promise<Page> {
    let opened: Page | undefined;
    await expect
      .poll(
        () => {
          opened = this.context
            .pages()
            .find((page) => page.url().startsWith(`${PLAY}/`));
          return opened !== undefined;
        },
        { message: "an Autodarts tab that the extension opened" },
      )
      .toBe(true);
    const page = opened as Page;
    await expect(page.locator("body")).not.toHaveAttribute(
      "data-state",
      "starting",
    );
    return page;
  }

  /** Signs an account in on an Autodarts page, as the player does there. */
  async signIn(page: Page, account: Account): Promise<void> {
    await expect(page.locator("#sign-in")).toBeVisible();
    await page.locator("#sign-in [name=username]").fill(account.username);
    await page.locator("#sign-in [name=password]").fill(account.password);
    await page.locator("#sign-in button[type=submit]").click();
    await expectPlayer(page, account);
  }

  /** The welcome page that the install opened in a tab of its own, once it has loaded. */
  async welcome(): Promise<Page> {
    const address = `chrome-extension://${this.extensionId}/welcome.html`;
    let opened: Page | undefined;
    await expect
      .poll(
        () => {
          opened = this.context.pages().find((page) => page.url() === address);
          return opened !== undefined;
        },
        { message: "the welcome page that the install opened" },
      )
      .toBe(true);
    const page = opened as Page;
    await page.waitForLoadState();
    return page;
  }

  /** Opens the sign-in page of Autodarts in a new tab, at this address, once it shows. */
  async openSignIn(address: string): Promise<Page> {
    const page = await this.context.newPage();
    await page.goto(new URL(address, `https://${SIGN_IN_HOST}`).href);
    await expect(page.locator("body")).not.toHaveAttribute(
      "data-state",
      "starting",
    );
    return page;
  }

  /**
   * Clicks the icon of the extension in the toolbar while this tab is in front, as a
   * person does: Chrome opens the popup and lets the extension see this tab and run
   * its code in it (activeTab). Needs the option `iconClicks`. The popup that the click
   * opens is no page of Playwright; a test works with one that `popup()` opened.
   *
   * A Chrome whose DevTools protocol has no command for the click yet, such as the
   * oldest one that the manifest allows (140) in the workflow Upstream, skips the rest
   * of the test here, with the version in the reason: no test can click the toolbar
   * there, and the click is the only way that a page gives the extension activeTab.
   */
  async clickIcon(page: Page): Promise<void> {
    await page.bringToFront();
    const browser = this.context.browser();
    if (browser === null) {
      throw new Error(
        "The context of the tests has no browser to send the click",
      );
    }
    const session = await browser.newBrowserCDPSession();
    try {
      const { targetInfos } = await session.send("Target.getTargets", {
        filter: [{}],
      });
      // Chrome takes the click on a tab, not on the page inside it.
      const tab = targetInfos.find(
        (target) => target.type === "tab" && target.url === page.url(),
      );
      if (tab === undefined) {
        throw new Error(`No tab shows ${page.url()}`);
      }
      const clicked = await session
        .send("Extensions.triggerAction", {
          id: this.extensionId,
          targetId: tab.targetId,
        })
        .then(
          () => true,
          (error: unknown) => {
            if (
              String(error).includes("'Extensions.triggerAction' wasn't found")
            ) {
              return false;
            }
            throw error;
          },
        );
      test.skip(
        !clicked,
        `Chrome ${browser.version()} has no command of the DevTools protocol that clicks the icon of an extension (Extensions.triggerAction)`,
      );
    } finally {
      await session.detach();
    }
  }

  /** Opens the toolbar popup in a new tab. */
  async popup(): Promise<Popup> {
    const page = await this.context.newPage();
    await page.goto(`chrome-extension://${this.extensionId}/popup.html`);
    const popup = new Popup(page, this.t);
    await popup.ready();
    return popup;
  }

  /** Opens the options page of the extension in a new tab. */
  async options(): Promise<OptionsPage> {
    const page = await this.context.newPage();
    await page.goto(`chrome-extension://${this.extensionId}/options.html`);
    const options = new OptionsPage(page, this.t);
    await options.ready();
    return options;
  }

  /**
   * Saves the accounts on the display, one after another, the way a new display
   * does it: the first one by itself after the install, every other one with
   * "Add account" and a sign-in. The last one plays.
   */
  async saveAccounts(page: Page, accounts: readonly Account[]): Promise<Popup> {
    const popup = await this.popup();
    for (const [index, account] of accounts.entries()) {
      if (index > 0) {
        await popup.page.locator("#add").click();
        await popup.ready();
        await expect(page.locator("#sign-in")).toBeVisible();
      }
      await this.signIn(page, account);
      await popup.reopen();
      await popup.expectAccounts(accounts.slice(0, index + 1), account);
    }
    return popup;
  }

  /**
   * Opens the switcher over an Autodarts page with a tap on the button in its bottom
   * right corner, and answers with its frame once it shows the players. The button
   * sits in a closed shadow root that no selector reaches, so the tap lands where it
   * shows, as a finger does.
   */
  async openSwitcher(page: Page): Promise<Frame> {
    await expect.poll(() => buttonCorner(page)).toBe("bottom-right");
    const corner = cornerPoint(page, "bottom-right");
    await page.mouse.click(corner.x, corner.y);
    return this.openedSwitcher(page);
  }

  /** The frame of the switcher over an Autodarts page, once it shows the players. */
  async openedSwitcher(page: Page): Promise<Frame> {
    // A tap opens it as switcher.html?by=pointer, a key as switcher.html, and the page
    // itself, to ask who plays, as switcher.html?by=itself.
    const isSwitcher = (frame: Frame) =>
      URL.canParse(frame.url()) &&
      new URL(frame.url()).pathname.endsWith("/switcher.html");
    await expect.poll(() => page.frames().some(isSwitcher)).toBe(true);
    const switcher = page.frames().find(isSwitcher);
    if (switcher === undefined) {
      throw new Error("The switcher closed again");
    }
    await expect(switcher.locator("#profiles .tile").first()).toBeVisible();
    return switcher;
  }

  /** What the extension keeps in chrome.storage.local, as the service worker reads it. */
  stored(): Promise<Record<string, unknown>> {
    return this.worker.evaluate(() => chrome.storage.local.get(null));
  }
}

/** Expects an Autodarts page to have started, signed in as this account or as nobody. */
export async function expectPlayer(
  page: Page,
  account: Account | null,
): Promise<void> {
  await expect(page.locator("body")).toHaveAttribute(
    "data-state",
    account === null ? "signed-out" : "signed-in",
  );
  await expect(page.locator("#who")).toHaveText(account?.name ?? "");
}

interface Options {
  /** The language of the browser, which chrome.i18n gives the extension. */
  language: Language;
  /**
   * Lets the test click the icon of the extension in the toolbar, with
   * `Display.clickIcon`: Chrome takes the command of the DevTools protocol for it only
   * with --enable-unsafe-extension-debugging.
   */
  iconClicks: boolean;
  /**
   * Lets the browser keep a page that the person left and show it again as it was, as it
   * does for everyone: Playwright turns that back/forward cache off otherwise.
   */
  keepsPages: boolean;
}

interface Fixtures {
  autodarts: FakeAutodarts;
  /** The fake Autodarts on the network. */
  server: FakeServer;
  /** The requests of the browser that failed for a host that the tests don't serve. */
  strayRequests: string[];
  /** The errors in the console of the service worker. */
  workerErrors: string[];
  /**
   * Starts the browser with the extension and the profile of this test: a second start, once
   * the first browser is closed, finds what the first one kept, as after a crash.
   */
  launch: () => Promise<BrowserContext>;
  context: BrowserContext;
  /** The display in a browser that `launch` started. */
  displayIn: (context: BrowserContext) => Promise<Display>;
  display: Display;
}

export const test = base.extend<Options & Fixtures>({
  language: ["en", { option: true }],
  iconClicks: [false, { option: true }],
  keepsPages: [false, { option: true }],

  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads the fixtures that a fixture needs from its first argument.
  autodarts: async ({}, use) => {
    const autodarts = new FakeAutodarts();
    await use(autodarts);
    expect(
      autodarts.reused,
      "refresh tokens that reached Autodarts a second time",
    ).toEqual([]);
  },

  server: async ({ autodarts }, use) => {
    const server = await startFakeServer(autodarts);
    await use(server);
    await server.close();
    expect(
      server.stray,
      "requests that the fake Autodarts has no answer for",
    ).toEqual([]);
  },

  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads the fixtures that a fixture needs from its first argument.
  strayRequests: async ({}, use) => {
    const stray: string[] = [];
    await use(stray);
    expect(stray, "requests to a host that the tests don't serve").toEqual([]);
  },

  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads the fixtures that a fixture needs from its first argument.
  workerErrors: async ({}, use) => {
    const errors: string[] = [];
    await use(errors);
    expect(errors, "errors in the console of the service worker").toEqual([]);
  },

  launch: async (
    {
      server,
      strayRequests,
      headless,
      language,
      colorScheme,
      iconClicks,
      keepsPages,
    },
    use,
  ) => {
    const profile = await mkdtemp(path.join(tmpdir(), "player-switch-"));
    const started: BrowserContext[] = [];
    await use(async () => {
      const context = await chromium.launchPersistentContext(profile, {
        // Playwright's own Chromium: Google Chrome no longer loads an unpacked
        // extension from the command line since version 137. E2E_CHROME_PATH runs
        // the tests in another Chrome for Testing instead, such as the Beta of the
        // workflow Upstream, which loads it as well.
        ...(CHROME === undefined
          ? { channel: "chromium" }
          : { executablePath: CHROME }),
        headless,
        colorScheme,
        locale: language,
        viewport: { width: 1280, height: 800 },
        ...(keepsPages
          ? { ignoreDefaultArgs: ["--disable-back-forward-cache"] }
          : {}),
        // chrome.i18n follows the language of the browser: --lang on Windows and
        // macOS, LANGUAGE on Linux.
        env: { ...process.env, LANGUAGE: language },
        args: [
          `--disable-extensions-except=${EXTENSION}`,
          `--load-extension=${EXTENSION}`,
          `--lang=${language}`,
          // The three hosts of Autodarts go to the fake server, and no other host
          // resolves, so nothing can reach the real Autodarts or anywhere else.
          `--host-resolver-rules=MAP ${PLAY_HOST} 127.0.0.1:${server.port}, MAP ${AUTH_HOST} 127.0.0.1:${server.port}, MAP ${SIGN_IN_HOST} 127.0.0.1:${server.port}, MAP * ~NOTFOUND`,
          // The certificate of the fake server, and no other, passes without a CA.
          `--ignore-certificate-errors-spki-list=${server.spki}`,
          ...(iconClicks ? ["--enable-unsafe-extension-debugging"] : []),
        ],
      });
      context.on("requestfailed", (request) => {
        const url = new URL(request.url());
        if (
          url.protocol !== "chrome-extension:" &&
          url.hostname !== PLAY_HOST &&
          url.hostname !== AUTH_HOST &&
          url.hostname !== SIGN_IN_HOST
        ) {
          strayRequests.push(request.url());
        }
      });
      started.push(context);
      return context;
    });
    for (const context of started) {
      await context.close();
    }
    await rm(profile, { recursive: true, force: true, maxRetries: 5 });
  },

  context: async ({ launch }, use) => {
    await use(await launch());
  },

  displayIn: async ({ language, workerErrors }, use) => {
    await use(async (context) => {
      const worker = await startedWorker(context);
      worker.on("console", (message) => {
        // A test that closes the browser may do so while the worker still looks at a page
        // that just loaded: Chrome then refuses the look with these words, which says
        // nothing of the extension.
        if (
          message.type() === "error" &&
          !message.text().includes("The browser is shutting down.")
        ) {
          workerErrors.push(message.text());
        }
      });
      const extensionId = new URL(worker.url()).host;
      return new Display(context, worker, extensionId, translator(language));
    });
  },

  display: async ({ context, displayIn }, use) => {
    await use(await displayIn(context));
  },
});

/**
 * The service worker of the extension, once its script has run: it has loaded every
 * module of lib/ and set its listeners. Chrome starts no worker for a manifest that
 * it refuses, and stops one whose script throws, such as for a wrong import path or
 * a permission that the manifest lacks.
 */
async function startedWorker(context: BrowserContext): Promise<Worker> {
  const isBackground = (candidate: Worker) =>
    candidate.url().endsWith("/background.js");
  const worker =
    context.serviceWorkers().find(isBackground) ??
    (await context
      .waitForEvent("serviceworker", {
        predicate: isBackground,
        timeout: 10_000,
      })
      .catch(() => null));
  const listening =
    worker !== null &&
    (await expect
      .poll(
        () =>
          worker
            .evaluate(() => chrome.runtime.onMessage.hasListeners())
            .catch(() => false),
        {
          timeout: 10_000,
        },
      )
      .toBe(true)
      .then(
        () => true,
        () => false,
      ));
  if (worker === null || !listening) {
    throw new Error(
      "The service worker of the extension didn't start: Chrome refused the manifest, or background.js " +
        "or a module it imports failed. Load extension/ in chrome://extensions to see the error.",
    );
  }
  return worker;
}
