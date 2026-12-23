/**
 * The talk of the players with the service worker: sends a request, asks the person what
 * the worker wants to know first, such as a PIN or the yes to end a match, shows the view
 * that it answers with, and says how it went in the status line. While one request runs,
 * the page takes no other tap. The parts of the page share what is here (`players.ts`).
 */
import { NO_LINE } from "../line.ts";
import type {
  PlayersAction,
  PlayersReply,
  PlayersRequest,
  PlayersView,
} from "../messages.ts";
import {
  type Ask,
  answered,
  keptManagerPin,
  type Manage,
  matchQuestion,
  pinQuestion,
  questionOf,
  type Status,
  statusAfter,
} from "../popup-model.ts";
import { confirmDialog, pinDialog } from "./dialogs.ts";
import { find, t } from "./dom.ts";
import { helpHref } from "./support.ts";

/**
 * Asks whether a request may end the match that runs in the page: a switch, or a
 * removal that signs the player out there.
 */
function confirmMatch(action: string): Promise<boolean> {
  return confirmDialog(matchQuestion(action, t));
}

// The controls that send a request to the service worker.
const REQUEST_CONTROLS =
  ".tile, .join, .fill, .sign-in, .own, .toggle-remember, .remove, .save-remember, #play-next, #later, #gone, .stay, #line, #empty-line, #join-group, #adopt, #add, #open-page, #stop-adding, #forget-all, #diagnostics";

/** Sets an ARIA state that is true or absent. */
function mark(element: Element, attribute: string, on: boolean): void {
  if (on) {
    element.setAttribute(attribute, "true");
  } else {
    element.removeAttribute(attribute);
  }
}

/** What the page shows before the first answer of the worker. */
const NO_VIEW: PlayersView = {
  profiles: [],
  unsaved: false,
  adding: false,
  addingFor: null,
  venue: { manager: false, protectable: null, removable: null },
  updateHint: false,
  lobby: null,
  signIn: false,
  line: NO_LINE,
};

/** The talk with the service worker, and what it said last. */
export interface Requests {
  /** The view that the worker sent last. */
  readonly view: PlayersView;
  /** True while a request is with the service worker: the page then takes no other tap. */
  readonly busy: boolean;
  /** Whether "Manage accounts" is open, and the manager PIN that opened it. */
  manage: Manage;
  /** Shows a message in the status line, or an error, which is read out at once. */
  showStatus(text: string, isError?: boolean, help?: Status["help"]): void;
  /** What the line of the errors and the status line say now, "" for nothing. */
  says(): { problem: string; status: string };
  /** Sends a request, unless another one runs, and shows the view that comes back. */
  send(
    action: PlayersAction,
    signInHint?: string | null,
  ): Promise<PlayersReply | undefined>;
}

/**
 * Starts the talk: `render` shows a view of the worker, and `itemOf` finds the entry of an
 * account among the tiles.
 */
export function createRequests({
  render,
  itemOf,
}: {
  render: (view: PlayersView) => void;
  itemOf: (id: string) => HTMLElement | undefined;
}): Requests {
  const profiles = find("#profiles");
  // What happens, read out politely, and what went wrong, read out at once. Both stay
  // in the page, empty and out of sight when there is nothing to say, so that a screen
  // reader already knows them when a message arrives.
  const statusBar = find("#status");
  const problemBar = find("#problem");
  // "Open Autodarts", which only the popup has: the switcher is in an Autodarts page.
  const openPageButton = document.querySelector<HTMLElement>("#open-page");

  let view = NO_VIEW;
  let busy = false;
  let manage: Manage = { managing: false, managerPin: null };

  function show(next: PlayersView): void {
    view = next;
    render(next);
  }

  /**
   * Shows a message, an error in the region that is read out at once; "" clears both.
   * A link to the help follows it when `help` names an entry, in a tab of its own.
   */
  function showStatus(
    text: string,
    isError = false,
    help?: Status["help"],
  ): void {
    statusBar.textContent = isError ? "" : text;
    problemBar.textContent = isError ? text : "";
    if (help !== undefined) {
      const link = document.createElement("a");
      link.href = helpHref(help.anchor);
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = help.label;
      (isError ? problemBar : statusBar).append(" ", link);
    }
  }

  /**
   * Marks the accounts and their actions as busy, or as ready again. They stay
   * focusable (aria-disabled, not disabled), so the focus stays where it was and a
   * screen reader reads them as unavailable while the request runs.
   */
  function setBusy(value: boolean): void {
    busy = value;
    mark(profiles, "aria-busy", value);
    for (const control of document.querySelectorAll(REQUEST_CONTROLS)) {
      mark(control, "aria-disabled", value);
    }
  }

  /**
   * Sends one request to the service worker and renders the view it answers with.
   * `signInHint` is what to say when the account has to sign in again. While one
   * request runs, another is ignored: a double tap switches once.
   */
  async function send(
    action: PlayersAction,
    signInHint: string | null = null,
  ): Promise<PlayersReply | undefined> {
    if (busy) {
      return undefined;
    }
    setBusy(true);
    // The tile of the player who comes on stands out from across the room meanwhile.
    const item = action.action === "switch" ? itemOf(action.id) : undefined;
    item?.classList.add("pending");
    try {
      return await request(action, signInHint);
    } finally {
      item?.classList.remove("pending");
      setBusy(false);
    }
  }

  async function ask(message: Ask): Promise<PlayersReply | undefined> {
    const request: PlayersRequest = { type: "popup", ...message };
    try {
      return await chrome.runtime.sendMessage(request);
    } catch {
      // The service worker did not answer, as when it stopped on the way.
      return undefined;
    }
  }

  /** The name of the account that a request is about, for the question for its PIN. */
  function nameOf(message: Ask): string {
    const id = "id" in message ? message.id : undefined;
    return view.profiles.find((profile) => profile.id === id)?.name ?? "";
  }

  /** Asks the service worker and shows what it answers, which it also returns. */
  async function request(
    action: PlayersAction,
    signInHint: string | null,
  ): Promise<PlayersReply | undefined> {
    let message: Ask =
      manage.managerPin === null
        ? action
        : { ...action, managerPin: manage.managerPin };
    let reply = await ask(message);
    // The worker spent no token yet: it waits for a PIN, or for a yes to end the match
    // that runs in the page. A cancel leaves everything as it was.
    for (
      let question = questionOf(reply);
      question !== null;
      question = questionOf(reply)
    ) {
      const { view: shown } = reply as PlayersReply;
      if (question.kind === "match") {
        if (!(await confirmMatch(message.action))) {
          showStatus("");
          show(shown);
          return reply;
        }
        message = answered(message, question);
      } else {
        const pin = await pinDialog(
          pinQuestion(question, nameOf(message), t, message.action),
        );
        if (pin === null) {
          showStatus("");
          show(shown);
          return reply;
        }
        message = answered(message, question, pin);
      }
      reply = await ask(message);
    }
    // The manager PIN that worked opens "Manage accounts" until it closes.
    manage = {
      ...manage,
      managerPin: keptManagerPin(manage.managerPin, message, reply),
    };
    // The accounts that show are still those before a removal.
    const status = statusAfter(reply, signInHint, t, {
      action: message.action,
      name: nameOf(message),
    });
    showStatus(status.text, status.error, status.help);
    if (reply === undefined) {
      return reply;
    }
    // "Open Autodarts" shows while no Autodarts tab answers; an answer that doesn't say
    // leaves it as it is. It stays hidden for an account that has to sign in again: the
    // page there is still signed in as the player before, and signing out in it would end
    // that session, which "Add account" parks first.
    if (
      openPageButton !== null &&
      "page" in reply &&
      reply.page !== undefined
    ) {
      openPageButton.hidden = reply.page;
    }
    show(reply.view);
    return reply;
  }

  return {
    get view() {
      return view;
    },
    get busy() {
      return busy;
    },
    get manage() {
      return manage;
    },
    set manage(next) {
      manage = next;
    },
    showStatus,
    says: () => ({
      problem: problemBar.textContent ?? "",
      status: statusBar.textContent ?? "",
    }),
    send,
  };
}
