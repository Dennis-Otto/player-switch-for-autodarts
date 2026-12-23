// Runs inside the Autodarts Play page, and does two things there.
//
// It is the only code that touches the page's stored session: it reads, writes and
// clears the refresh token that Autodarts keeps in window.localStorage, on behalf of
// the service worker. A page that starts with a token that the service worker has renewed,
// and so spent, starts without it (see RENEWING_KEY), and the token that the service worker
// writes waits for the page that starts next (see NEXT_KEY).
//
// And it shows the switcher in the page, for a display in fullscreen or kiosk mode
// where the toolbar of the browser is out of reach: a round button in a corner with
// the picture of the player, the name of the next one beside it while players wait for the
// board, and on a tap the switcher itself, switcher.html, in a frame over the page. The frame is a page of the extension, of another origin than
// Autodarts, so the scripts of the page can't read the accounts out of it. The button
// and the frame sit in a closed shadow root, apart from the styles of the page.
//
// A content script can't be a module, so this file imports nothing and exports nothing:
// the compiler writes it as a classic script, lib/content.js, and takes the types of the
// messages from messages.ts alone. What the button shows (the settings of the options
// page, the player) comes from the service worker, which takes it from the other
// modules. The key of the session is the one of autodarts.ts, which a test checks.
//
// While the venue mode returns the display after a break, or the page asks who plays then,
// which opens the switcher by itself, the service worker asks it to say when someone touches, clicks, scrolls or types on the page: only that it
// happened, never where or what, and at most every 15 seconds. A minute before the display
// returns, the worker has it show a notice with the button "I'm still here", in the same
// shadow root; any input on the page takes the notice away, and so does the worker once
// someone used the display elsewhere, such as in the popup.
//
// After an update of the extension, the service worker runs this script again in the
// Autodarts tabs that are open, and the script of the version before loses its link to
// the extension. The new script then takes the page over without a reload, and the
// old one steps aside. Everything sits in a function, so a second run declares nothing
// twice.
(() => {
  type PageRequest = import("./messages.ts").PageRequest;
  type PageButtonView = import("./messages.ts").PageButtonView;
  type ReturnNotice = import("./messages.ts").ReturnNotice;
  type ButtonPlayer = import("./page.ts").ButtonPlayer;
  /** What opened the switcher: a tap or a click, a key, or the page itself, to ask who plays. */
  type OpenedBy = "pointer" | "keyboard" | "itself";

  /** The parts of the switcher in the page, made on first use. */
  interface Ui {
    host: HTMLElement;
    root: ShadowRoot;
    button: HTMLButtonElement;
    next: HTMLElement;
    frame: HTMLIFrameElement | null;
    /** The open switcher is the page's own question who plays, after a break. */
    asks: boolean;
    notice: HTMLElement | null;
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
  // The token that the service worker wrote ("write"), for the page that starts next. The
  // page that is there goes on running until the server has sent the next one, and one that
  // has just started reads its session only once its code has loaded: a token that lay in the
  // session already would go to Autodarts from both, which takes it for a stolen one and ends
  // the session. So it gets there as the next page starts, before Autodarts can read it.
  const NEXT_KEY = "player_switch_next";
  // A page that starts while that token is still in localStorage starts after a renewal
  // whose next step never reached a page, as when the tab closed in between, or during
  // one. The token is spent then, and Autodarts, which renews its session as it starts,
  // would send it a second time: it takes such a token for a stolen one and ends the
  // session of its account, the fresh one that the extension has just kept for it too.
  // So the page starts without it, before Autodarts can read it; only a page that
  // loads, since a page that runs has read its session already.
  if (document.readyState === "loading") {
    const next = window.localStorage.getItem(NEXT_KEY);
    if (next !== null) {
      window.localStorage.setItem(SESSION_KEY, next);
      window.localStorage.removeItem(NEXT_KEY);
    }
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
  // How long the notice of a return stays at most: the display returns after a minute, and
  // when it couldn't, as while Autodarts is out of reach, the notice goes all the same.
  const NOTICE_LASTS_MS = 90_000;
  // How long the notice still takes the taps after it went: a finger that lands on it lifts
  // a moment later, and would press what lies below it on the page otherwise.
  const NOTICE_LEAVES_MS = 500;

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
  --size: clamp(56px, 6vmin, 88px);
  --right: max(16px, env(safe-area-inset-right));
  --bottom: max(16px, env(safe-area-inset-bottom));
  --left: max(16px, env(safe-area-inset-left));
  --top: max(16px, env(safe-area-inset-top));
}
.button {
  position: fixed;
  z-index: 2147483646;
  display: grid;
  place-items: center;
  box-sizing: border-box;
  width: var(--size);
  height: var(--size);
  margin: 0;
  padding: 0;
  overflow: hidden;
  border: 2px solid #ffffff;
  border-radius: 50%;
  background: #4f66f6;
  color: #ffffff;
  box-shadow: 0 4px 14px rgb(0 0 0 / 0.35);
  font: 600 clamp(22px, 2.4vmin, 36px)/1 system-ui, -apple-system, "Segoe UI", sans-serif;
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
  right: var(--right);
  bottom: var(--bottom);
}
.bottom-left {
  left: var(--left);
  bottom: var(--bottom);
}
.top-right {
  right: var(--right);
  top: var(--top);
}
.top-left {
  left: var(--left);
  top: var(--top);
}
/* Who is next at the board, beside the button and as quiet, where the page is wide enough
   to spare the room. A tap on it opens the players as well. */
.next {
  position: fixed;
  z-index: 2147483645;
  display: none;
  box-sizing: border-box;
  max-width: min(34vw, 20em);
  padding: 0.35em 0.9em;
  overflow: hidden;
  border: 2px solid #8ea2ff;
  border-radius: 999px;
  background: #14161d;
  color: #eceef4;
  font: 600 clamp(15px, 2vmin, 30px)/1.35 system-ui, -apple-system, "Segoe UI", sans-serif;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
  opacity: 0.88;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}
.next:hover {
  opacity: 1;
}
.next.bottom-right,
.next.top-right {
  right: calc(var(--right) + var(--size) + 10px);
}
.next.bottom-left,
.next.top-left {
  left: calc(var(--left) + var(--size) + 10px);
}
.next.bottom-right,
.next.bottom-left {
  bottom: calc(var(--bottom) + var(--size) / 2);
  transform: translateY(50%);
}
.next.top-right,
.next.top-left {
  top: calc(var(--top) + var(--size) / 2);
  transform: translateY(-50%);
}
@media (min-width: 1000px) {
  .next:not([hidden]) {
    display: block;
  }
}
.button img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.button svg {
  width: 50%;
  height: 50%;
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
/* In the middle of the edge that the button leaves free, above an open switcher as well,
   and large enough to read and to hit from the board. */
.notice {
  position: fixed;
  z-index: 2147483647;
  left: 50%;
  transform: translateX(-50%);
  box-sizing: border-box;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px 28px;
  width: max-content;
  max-width: calc(100% - 32px);
  padding: 20px 24px 24px;
  overflow: hidden;
  border: 2px solid #8ea2ff;
  border-radius: 20px;
  background: #14161d;
  color: #eceef4;
  box-shadow: 0 16px 48px rgb(0 0 0 / 0.55);
  font: 400 clamp(17px, 2.4vmin, 32px)/1.4 system-ui, -apple-system, "Segoe UI", sans-serif;
}
.notice.top {
  top: max(16px, env(safe-area-inset-top));
}
.notice.bottom {
  bottom: max(16px, env(safe-area-inset-bottom));
}
.notice.gone {
  opacity: 0;
}
.notice p {
  margin: 0;
}
.notice .question {
  font-size: 1.25em;
  font-weight: 650;
}
.notice button {
  flex: 1 0 auto;
  box-sizing: border-box;
  max-width: 100%;
  min-height: clamp(56px, 8vmin, 96px);
  padding: 8px 28px;
  border: 2px solid transparent;
  border-radius: 14px;
  background: #8ea2ff;
  color: #14161d;
  font: inherit;
  font-weight: 650;
  cursor: pointer;
  touch-action: manipulation;
}
.notice button:focus-visible {
  outline: 3px solid #ffffff;
  outline-offset: 2px;
}
/* The minute as it runs out: a picture only, which a system without motion leaves out. */
.notice .minute {
  display: none;
}
@media (prefers-reduced-motion: no-preference) {
  .notice {
    transition: opacity 0.2s ease;
  }
  .notice .minute {
    display: block;
    position: absolute;
    inset: auto 0 0;
    height: 6px;
    background: #8ea2ff;
    transform-origin: left;
    animation: minute 60s linear forwards;
  }
  @keyframes minute {
    to {
      transform: scaleX(0);
    }
  }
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
    next: null,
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
      // A screen reader has the name in that of the button, which does the same.
      const next = document.createElement("div");
      next.hidden = true;
      next.setAttribute("aria-hidden", "true");
      next.addEventListener("click", () => toggleSwitcher("pointer"));
      root.append(style, button, next);
      ui = { host, root, button, next, frame: null, asks: false, notice: null };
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
    const { button, next } = ensureUi();
    const { settings, player } = view;
    const playing =
      player === null
        ? t("switchButton")
        : t("switchButtonPlaying", player.name);
    const upNext = view.next === null ? "" : t("buttonNext", view.next);
    const label = upNext === "" ? playing : `${playing}. ${upNext}`;
    next.className = `next ${settings.corner}`;
    next.hidden = !settings.showButton || upNext === "";
    next.textContent = upNext;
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
   * a click: the ring would be a second frame on the tile of the player who plays. The same
   * holds when it opens by itself, to ask who plays.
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
      by === "keyboard" ? "switcher.html" : `switcher.html?by=${by}`,
    );
    // The keyboard and the screen reader go on inside the switcher, also when a change of
    // fullscreen moves it (`place`), which loads it anew.
    frame.addEventListener("load", () => frame.focus());
    current.root.append(frame);
    current.frame = frame;
    current.asks = by === "itself";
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

  /**
   * Says that the display returns in a minute, and offers "I'm still here". It takes no
   * focus: whoever types on the page goes on, and that input answers it. A screen reader
   * reads it out at once.
   */
  function showNotice(notice: ReturnNotice): void {
    const current = ensureUi();
    current.notice?.remove();
    const question = document.createElement("p");
    question.className = "question";
    question.textContent = t("returnQuestion");
    const text = document.createElement("p");
    text.textContent =
      notice.house === null ? t("returnSignOut") : t("returnTo", notice.house);
    const words = document.createElement("div");
    words.append(question, text);
    const stay = document.createElement("button");
    stay.type = "button";
    stay.textContent = t("stillHere");
    // A tap or a key was seen on its way here (`noteInput`); the click of a screen reader
    // comes without either.
    stay.addEventListener("click", () => {
      reportActivity();
      hideNotice();
    });
    const minute = document.createElement("div");
    minute.className = "minute";
    const box = document.createElement("div");
    box.className = `notice ${view.settings.corner.startsWith("bottom") ? "top" : "bottom"}`;
    box.setAttribute("role", "alert");
    box.append(words, stay, minute);
    current.root.append(box);
    current.notice = box;
    setTimeout(() => {
      if (ui?.notice === box) {
        hideNotice();
      }
    }, NOTICE_LASTS_MS);
  }

  /** Takes the notice away; it still catches the tap that did it. */
  function hideNotice(): void {
    if (ui === null || ui.notice === null) {
      return;
    }
    const box = ui.notice;
    ui.notice = null;
    // Out of sight and out of reach of a keyboard and a screen reader at once.
    box.classList.add("gone");
    box.setAttribute("aria-hidden", "true");
    for (const button of box.querySelectorAll("button")) {
      button.disabled = true;
    }
    setTimeout(() => box.remove(), NOTICE_LEAVES_MS);
  }

  /** An input on the page: someone is there, whatever the notice says. */
  function noteInput(event: Event): void {
    reportActivity();
    // The button of the notice answers its own tap, once the finger lifts.
    if (ui === null || event.target !== ui.host) {
      hideNotice();
    }
  }

  /** Tells the worker that someone used the page, while anything happens after a break. */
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
      window.removeEventListener(type, noteInput, true);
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
      window.addEventListener(type, noteInput, {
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
   * The session of the page, or the one that waits for the next page, and, where this script
   * saw the page start, the one that it started with and how long ago that was.
   */
  function session(): import("./messages.ts").TokenReply {
    const token =
      window.localStorage.getItem(NEXT_KEY) ??
      window.localStorage.getItem(SESSION_KEY);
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
        window.localStorage.setItem(NEXT_KEY, message.token);
        window.localStorage.removeItem(RENEWING_KEY);
        sendResponse({ ok: true });
        // The page that loads now starts with the new session.
        window.location.reload();
        return;
      case "clear":
        window.localStorage.removeItem(SESSION_KEY);
        window.localStorage.removeItem(NEXT_KEY);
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
      case "returning":
        if (message.notice === null) {
          hideNotice();
        } else {
          showNotice(message.notice);
        }
        sendResponse({ ok: true });
        return;
      case "toggleSwitcher":
        // The keyboard shortcut, which works with the button hidden as well.
        toggleSwitcher("keyboard");
        sendResponse({ ok: true });
        return;
      case "ask":
        if (message.open) {
          openSwitcher("itself");
        } else if (ui?.asks === true) {
          closeSwitcher();
        }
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
