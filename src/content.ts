// Runs inside the Autodarts Play page, and does two things there.
//
// It is the only code that touches the page's stored session: it reads, writes and
// clears the refresh token that Autodarts keeps in window.localStorage, on behalf of
// the service worker. And a page that starts with a token that the service worker has
// renewed, and so spent, starts without it (see RENEWING_KEY).
//
// And it shows the switcher in the page, for a display in fullscreen or kiosk mode
// where the toolbar of the browser is out of reach: a round button in a corner with
// the picture of the player, and on a tap the switcher itself, switcher.html, in a
// frame over the page. The frame is a page of the extension, of another origin than
// Autodarts, so the scripts of the page can't read the accounts out of it. The button
// and the frame sit in a closed shadow root, apart from the styles of the page.
//
// A content script can't be a module, so this file imports nothing and exports nothing:
// the compiler writes it as a classic script, lib/content.js, and takes the types of the
// messages from messages.ts alone. What the button shows (the settings of the options
// page, the player) comes from the service worker, which takes it from the other
// modules. The key of the session is the one of autodarts.ts, which a test checks.
//
// While the venue mode returns the display after a break, the service worker asks it to
// say when someone touches, clicks, scrolls or types on the page: only that it
// happened, never where or what, and at most every 15 seconds.
//
// After an update of the extension, the service worker runs this script again in the
// Autodarts tabs that are open, and the script of the version before loses its link to
// the extension. The new script then takes the page over without a reload, and the
// old one steps aside. Everything sits in a function, so a second run declares nothing
// twice.
(() => {
  type PageRequest = import("./messages.ts").PageRequest;
  type PageButtonView = import("./messages.ts").PageButtonView;
  type ButtonPlayer = import("./page.ts").ButtonPlayer;
  /** What opened the switcher: a tap or a click, or a key. */
  type OpenedBy = "pointer" | "keyboard";

  /** The parts of the switcher in the page, made on first use. */
  interface Ui {
    host: HTMLElement;
    root: ShadowRoot;
    button: HTMLButtonElement;
    frame: HTMLIFrameElement | null;
  }

  // The service worker can also run this script itself, in a tab that it picked by its
  // address just before; a tab that went to another site in between gets nothing here.
  if (location.origin !== "https://play.autodarts.com") {
    return;
  }
  const SESSION_KEY = "autodarts_refresh_token";
  // The session that the page started with, or null for none, which Autodarts renews as it
  // starts: "read" and "take" tell the service worker, so that it waits for that renewal
  // while it is still to come, and not once it is over. Unknown to a script that came into
  // a page that runs already.
  let startedWith: string | null | undefined;
  // The token of the page that the service worker takes to renew it ("take"), until it
  // writes the next one, clears the session or gives the token back ("release"). It sits
  // beside the session in localStorage, which every Autodarts tab shares and which a page
  // can read before any script of Autodarts runs.
  const RENEWING_KEY = "player_switch_renewing";
  // A page that starts while that token is still in localStorage starts after a renewal
  // whose next step never reached a page, as when the tab closed in between, or during
  // one. The token is spent then, and Autodarts, which renews its session as it starts,
  // would send it a second time: it takes such a token for a stolen one and ends the
  // session of its account, the fresh one that the extension has just kept for it too.
  // So the page starts without it, before Autodarts can read it; only a page that
  // loads, since a page that runs has read its session already.
  if (document.readyState === "loading") {
    const renewing = window.localStorage.getItem(RENEWING_KEY);
    if (renewing !== null) {
      window.localStorage.removeItem(RENEWING_KEY);
      if (renewing === window.localStorage.getItem(SESSION_KEY)) {
        window.localStorage.removeItem(SESSION_KEY);
      }
    }
    startedWith = window.localStorage.getItem(SESSION_KEY);
  }
  // The first part of the address of a match, MATCH_ROUTE of page.ts, which a test compares.
  const MATCH_ROUTE = "matches";
  // Marks the elements of the page that the open switcher made inert, so that the script
  // of a later version can make them usable again when it takes over.
  const INERT_MARK = "data-player-switch-inert";
  // The inputs on the page that the venue mode counts, and how often it hears of them.
  const INPUTS = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
  const ACTIVITY_EVERY_MS = 15_000;

  const t = (key: string, substitution?: string) =>
    chrome.i18n.getMessage(key, substitution);
  // False once an update or a removal of the extension cut this script off from it.
  const alive = () => chrome.runtime?.id !== undefined;

  // What the scripts of this extension leave in the isolated world of the page, which the
  // scripts of the page don't share.
  const world = globalThis as typeof globalThis & {
    playerSwitchAlive?: () => boolean;
  };
  // A script of this extension that is still linked to it runs here already, as when a
  // tab that was still loading got the script twice: that one stays.
  if (
    typeof world.playerSwitchAlive === "function" &&
    world.playerSwitchAlive()
  ) {
    return;
  }
  world.playerSwitchAlive = alive;

  // The browser may keep a page that the person left and show it again as it was, once they
  // go back: with the player from before a switch, which reached the other tabs meanwhile.
  // Such a page loads anew when the session changed while it was away.
  let leftWith: string | null = null;
  window.addEventListener("pagehide", () => {
    leftWith = window.localStorage.getItem(SESSION_KEY);
  });
  window.addEventListener("pageshow", (event) => {
    if (
      event.persisted &&
      window.localStorage.getItem(SESSION_KEY) !== leftWith
    ) {
      window.location.reload();
    }
  });

  // The button of a script that was cut off steps aside, and the page it made inert works again.
  for (const old of document.querySelectorAll("player-switch-ui")) {
    old.remove();
  }
  for (const element of document.querySelectorAll<HTMLElement>(
    `[${INERT_MARK}]`,
  )) {
    element.inert = false;
    element.removeAttribute(INERT_MARK);
  }
  // Asked when the button of a script that was cut off is tapped; read now, while the
  // texts of the extension can still be read.
  const reloadQuestion = t("reloadAfterUpdate");

  const STYLE = `
:host {
  all: initial;
}
.button {
  position: fixed;
  z-index: 2147483646;
  display: grid;
  place-items: center;
  box-sizing: border-box;
  width: 56px;
  height: 56px;
  margin: 0;
  padding: 0;
  overflow: hidden;
  border: 2px solid #ffffff;
  border-radius: 50%;
  background: #4f66f6;
  color: #ffffff;
  box-shadow: 0 4px 14px rgb(0 0 0 / 0.35);
  font: 600 22px/1 system-ui, -apple-system, "Segoe UI", sans-serif;
  cursor: pointer;
  opacity: 0.88;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}
.button[hidden] {
  display: none;
}
.button:hover,
.button:focus-visible {
  opacity: 1;
}
.button:focus-visible {
  outline: 3px solid #ffffff;
  outline-offset: 2px;
}
.bottom-right {
  right: max(16px, env(safe-area-inset-right));
  bottom: max(16px, env(safe-area-inset-bottom));
}
.bottom-left {
  left: max(16px, env(safe-area-inset-left));
  bottom: max(16px, env(safe-area-inset-bottom));
}
.top-right {
  right: max(16px, env(safe-area-inset-right));
  top: max(16px, env(safe-area-inset-top));
}
.top-left {
  left: max(16px, env(safe-area-inset-left));
  top: max(16px, env(safe-area-inset-top));
}
.button img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.button svg {
  width: 28px;
  height: 28px;
}
.frame {
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  /* The same as the page in the frame, so that the browser keeps the frame see-through. */
  color-scheme: light dark;
}
@media (prefers-reduced-motion: no-preference) {
  .button {
    transition: opacity 0.15s ease, transform 0.15s ease;
  }
  .button:active {
    transform: scale(0.94);
  }
}
  `;

  // The button, the frame while it is open, and the shadow root that holds them.
  let ui: Ui | null = null;
  // What the button shows, as the service worker last said; hidden until it has.
  let view: PageButtonView = {
    settings: { showButton: false, corner: "bottom-right" },
    player: null,
    reportActivity: false,
  };
  // When the page last told the worker of an input.
  let reportedAt = 0;
  // The elements of the page that the open switcher made inert, and where the focus was.
  let inerted: HTMLElement[] = [];
  let opener: Element | null = null;

  /** The button and its shadow root, made on first use. */
  function ensureUi(): Ui {
    if (ui === null) {
      const host = document.createElement("player-switch-ui");
      const root = host.attachShadow({ mode: "closed" });
      const style = document.createElement("style");
      style.textContent = STYLE;
      const button = document.createElement("button");
      button.type = "button";
      button.hidden = true;
      button.setAttribute("aria-haspopup", "dialog");
      button.setAttribute("aria-expanded", "false");
      // A click of a key, Enter or Space, has no count of clicks; one of a mouse or a
      // finger has.
      button.addEventListener("click", (event) =>
        toggleSwitcher(event.detail > 0 ? "pointer" : "keyboard"),
      );
      root.append(style, button);
      ui = { host, root, button, frame: null };
    }
    place();
    return ui;
  }

  /**
   * Puts the button where it shows: into the element that the page shows in fullscreen,
   * which hides everything outside it, or else at the end of the body. An open switcher
   * moves along: what it made inert works again first, since the page may show in
   * fullscreen the very element that would make the switcher inert with it, and then the
   * elements beside its new place take no tap.
   */
  function place(): void {
    if (!alive()) {
      retire();
      return;
    }
    const full = document.fullscreenElement;
    const parent =
      full !== null && full !== document.documentElement ? full : document.body;
    const current = ui as Ui;
    if (parent === null || current.host.parentNode === parent) {
      return;
    }
    restorePage();
    parent.append(current.host);
    if (current.frame !== null) {
      makePageInert(current);
    }
  }

  /** A symbol of two arrows that swap, for the button while none of the saved accounts plays. */
  function swapIcon(): SVGSVGElement {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", "M4 8h14m-4-4 4 4-4 4M20 16H6m4-4-4 4 4 4");
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "2");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.append(path);
    return svg;
  }

  function letter(initial: string): HTMLSpanElement {
    const span = document.createElement("span");
    span.textContent = initial;
    span.setAttribute("aria-hidden", "true");
    return span;
  }

  /** The face of the button: the picture of the player, their initial, or the symbol. */
  function face(player: ButtonPlayer | null): Element {
    if (player === null) {
      return swapIcon();
    }
    if (player.picture === null) {
      return letter(player.initial);
    }
    const image = document.createElement("img");
    image.alt = "";
    image.src = player.picture;
    image.addEventListener(
      "error",
      () => image.replaceWith(letter(player.initial)),
      { once: true },
    );
    return image;
  }

  function drawButton(): void {
    const { button } = ensureUi();
    const { settings, player } = view;
    const label =
      player === null
        ? t("switchButton")
        : t("switchButtonPlaying", player.name);
    button.className = `button ${settings.corner}`;
    button.hidden = !settings.showButton;
    button.title = label;
    button.setAttribute("aria-label", label);
    button.replaceChildren(face(player));
  }

  /** While the switcher is open, the rest of the page takes no focus and no tap. */
  function makePageInert(current: Ui): void {
    for (const element of (current.host.parentNode as ParentNode).children) {
      if (
        element !== current.host &&
        element instanceof HTMLElement &&
        !element.inert
      ) {
        element.inert = true;
        element.setAttribute(INERT_MARK, "");
        inerted.push(element);
      }
    }
  }

  function restorePage(): void {
    for (const element of inerted) {
      element.inert = false;
      element.removeAttribute(INERT_MARK);
    }
    inerted = [];
  }

  /**
   * Opens the switcher. Opened with a tap or a click, it shows the ring of the focus that
   * it sets itself only once a key is pressed (pages/switcher.ts), as a browser does after
   * a click: the ring would be a second frame on the tile of the player who plays.
   */
  function openSwitcher(by: OpenedBy): void {
    const current = ensureUi();
    if (current.frame !== null || current.host.parentNode === null) {
      return;
    }
    opener = document.activeElement;
    const frame = document.createElement("iframe");
    frame.className = "frame";
    frame.title = t("title");
    frame.src = chrome.runtime.getURL(
      by === "pointer" ? "switcher.html?by=pointer" : "switcher.html",
    );
    // The keyboard and the screen reader go on inside the switcher, also when a change of
    // fullscreen moves it (`place`), which loads it anew.
    frame.addEventListener("load", () => frame.focus());
    current.root.append(frame);
    current.frame = frame;
    current.button.setAttribute("aria-expanded", "true");
    makePageInert(current);
  }

  function closeSwitcher(): void {
    if (ui === null || ui.frame === null) {
      return;
    }
    ui.frame.remove();
    ui.frame = null;
    ui.button.setAttribute("aria-expanded", "false");
    restorePage();
    // The focus goes back to where it was in the page, or else to the button, such as
    // when the button opened the switcher (the page then sees the focus on the host).
    const back = opener;
    opener = null;
    if (
      back !== null &&
      "focus" in back &&
      back !== ui.host &&
      back !== document.body &&
      back.isConnected
    ) {
      (back as HTMLElement | SVGElement).focus();
    } else if (!ui.button.hidden) {
      ui.button.focus();
    }
  }

  /** Tells the worker that someone used the page, when the venue mode asks for it. */
  function reportActivity(): void {
    const now = Date.now();
    if (
      !view.reportActivity ||
      now - reportedAt < ACTIVITY_EVERY_MS ||
      !alive()
    ) {
      return;
    }
    reportedAt = now;
    chrome.runtime.sendMessage({ type: "activity" }).catch(() => {
      // The worker did not answer; the next input tells it again.
      reportedAt = 0;
    });
  }

  /** Takes the button and the switcher of this script, which was cut off, off the page. */
  function retire(): void {
    for (const type of INPUTS) {
      window.removeEventListener(type, reportActivity, true);
    }
    document.removeEventListener("fullscreenchange", place);
    if (ui !== null) {
      ui.host.remove();
    }
    restorePage();
  }

  function toggleSwitcher(by: OpenedBy): void {
    if (!alive()) {
      // The extension was updated and this tab didn't get the new script. Only a reload
      // brings it, and on a match page that ends the match, so it asks first there.
      retire();
      if (
        !new RegExp(`^/${MATCH_ROUTE}/[^/]+`).test(window.location.pathname) ||
        window.confirm(reloadQuestion)
      ) {
        window.location.reload();
      }
      return;
    }
    if (ui !== null && ui.frame !== null) {
      closeSwitcher();
    } else {
      openSwitcher(by);
    }
  }

  function start(): void {
    ensureUi();
    document.addEventListener("fullscreenchange", place);
    // Seen before the page itself sees them, and never held up: the page stays as fast.
    for (const type of INPUTS) {
      window.addEventListener(type, reportActivity, {
        capture: true,
        passive: true,
      });
    }
    chrome.runtime
      .sendMessage({ type: "button" })
      .then((reply: PageButtonView | null | undefined) => {
        if (
          reply !== undefined &&
          reply !== null &&
          typeof reply.settings === "object"
        ) {
          view = reply;
          drawButton();
        }
      })
      .catch(() => {
        // No answer from the service worker: the button stays hidden until the next one.
      });
  }

  /**
   * The session of the page, and, where this script saw the page start, the one that it
   * started with and how long ago that was.
   */
  function session(): import("./messages.ts").TokenReply {
    const token = window.localStorage.getItem(SESSION_KEY);
    return startedWith === undefined
      ? { token }
      : { token, startedWith, age: performance.now() };
  }

  /** Does what the service worker asks, and answers it. */
  function answer(
    message: PageRequest,
    sendResponse: (response: unknown) => void,
  ): void {
    switch (message.action) {
      case "read":
        sendResponse(session());
        return;
      case "take": {
        const reply = session();
        if (reply.token !== null) {
          window.localStorage.setItem(RENEWING_KEY, reply.token);
        }
        sendResponse(reply);
        return;
      }
      case "release":
        window.localStorage.removeItem(RENEWING_KEY);
        sendResponse({ ok: true });
        return;
      case "write":
        // Only a token goes into the session of the page, never another value.
        if (typeof message.token !== "string" || message.token === "") {
          sendResponse({ ok: false });
          return;
        }
        window.localStorage.setItem(SESSION_KEY, message.token);
        window.localStorage.removeItem(RENEWING_KEY);
        sendResponse({ ok: true });
        // Let Autodarts pick up the new session.
        window.location.reload();
        return;
      case "clear":
        window.localStorage.removeItem(SESSION_KEY);
        window.localStorage.removeItem(RENEWING_KEY);
        sendResponse({ ok: true });
        window.location.reload();
        return;
      case "button":
        // The settings or the player changed.
        view = message.view;
        drawButton();
        sendResponse({ ok: true });
        return;
      case "toggleSwitcher":
        // The keyboard shortcut, which works with the button hidden as well.
        toggleSwitcher("keyboard");
        sendResponse({ ok: true });
        return;
      case "closeSwitcher":
        closeSwitcher();
        sendResponse({ ok: true });
        return;
    }
  }

  // Only the service worker of this extension talks to the page; a request of a shape
  // that it doesn't know gets no answer.
  chrome.runtime.onMessage.addListener(
    (message: unknown, sender, sendResponse) => {
      if (
        message === null ||
        typeof message !== "object" ||
        (message as { type?: unknown }).type !== "page" ||
        sender.id !== chrome.runtime.id
      ) {
        return false;
      }
      answer(message as PageRequest, sendResponse);
      return false;
    },
  );

  if (document.body === null) {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
