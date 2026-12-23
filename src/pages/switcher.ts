/**
 * The switcher in the Autodarts page, in a frame that the content script lays over the
 * page: the players and their accounts from `players.ts`, as in the popup, in large
 * tiles for a touch screen. The keys 1 to 9 pick a player; Esc, the close button or a
 * tap beside the panel close it again, and so does a tap on the player who plays. A switch
 * reloads the page, which closes it as well. Left open, it closes by itself after two
 * minutes, as it lies over the score of the match, and says so before (decision 0428). After
 * a break, it may open by itself, to ask who plays, and then stays until someone comes
 * (decision 0434). Its foot shows which version of Player Switch runs, also on a touch
 * screen, which hides the hint of the keys.
 */
import type { WorkerRequest } from "../messages.ts";
import { find, showVersion } from "./dom.ts";
import { mountPlayers } from "./players.ts";

/** Asks the content script of this tab, through the service worker, to close the frame. */
function close(): void {
  const request: WorkerRequest = { type: "switcher", action: "close" };
  chrome.runtime.sendMessage(request).catch(() => {
    // The worker did not answer; the page's own reload or the next tap closes it.
  });
}

// Opened with a tap or a click, the switcher shows no ring around the focus that it
// sets itself until a key is pressed, as a browser does after a click: on the tile of
// the player who plays, the ring would be a second frame inside the one that marks
// them. The focus is there all the same, for a keyboard and a screen reader, and the
// first key shows where it is. Opened with a key, the ring shows at once. Opened by
// itself, to ask who plays after a break ("itself"), it shows none either.
const openedBy = new URLSearchParams(location.search).get("by");
if (openedBy !== null) {
  document.body.classList.add("by-pointer");
  document.addEventListener(
    "keydown",
    () => document.body.classList.remove("by-pointer"),
    { capture: true, once: true },
  );
}

// Once the players are there, the first of them takes the focus: the content script
// gives the frame the focus as it shows it, so a keyboard or a screen reader starts in
// the list.
let focused = false;
mountPlayers({
  numbered: true,
  asks: openedBy === "itself",
  onStay: close,
  onRender() {
    if (focused) {
      return;
    }
    focused = true;
    const start =
      document.querySelector<HTMLElement>("#profiles .tile") ??
      document.querySelector<HTMLElement>("#unsaved:not([hidden]) #adopt") ??
      find("#add");
    start.focus();
  },
});

showVersion(document);

find("#close").addEventListener("click", close);

// A tap on the dimmed page beside the panel closes the switcher.
document.body.addEventListener("click", (event) => {
  if (event.target === document.body) {
    close();
  }
});

document.addEventListener("keydown", (event) => {
  // Esc closes an open dialog first, the way the dialog does it, and the switcher next.
  if (
    event.key === "Escape" &&
    document.querySelector("dialog[open]") === null
  ) {
    event.preventDefault();
    close();
  }
});

/** How long nobody touches the switcher before it says that it closes, in milliseconds. */
const QUIET_MS = 100_000;
/** How long it says so, as the text of the notice has it. */
const CLOSES_AFTER_MS = 20_000;
const closing = find("#closing");
let timer: ReturnType<typeof setTimeout>;

/** Someone is there: the notice goes, and the time starts anew. */
function rest(): void {
  closing.hidden = true;
  clearTimeout(timer);
  timer = setTimeout(sayItCloses, QUIET_MS);
}

function sayItCloses(): void {
  // An open question, such as for a PIN, lies over the notice and waits for its answer.
  if (document.querySelector("dialog[open]") !== null) {
    rest();
    return;
  }
  closing.hidden = false;
  timer = setTimeout(close, CLOSES_AFTER_MS);
}

for (const type of [
  "pointerdown",
  "pointermove",
  "keydown",
  "wheel",
  "input",
  "click",
]) {
  document.addEventListener(
    type,
    (event) => {
      // The notice stays below a finger until it lifts: its tap would land on the player
      // behind it otherwise.
      if (type === "click" || !closing.contains(event.target as Node | null)) {
        rest();
      }
    },
    { capture: true, passive: true },
  );
}
// The question after a break stands until someone comes: the first touch starts the time.
if (openedBy !== "itself") {
  rest();
}
