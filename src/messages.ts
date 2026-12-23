/**
 * The messages between the parts of the extension, as one set of types that all of them
 * share: the popup and the switcher (`pages/players.ts`), the options page
 * (`pages/options.ts`), the service worker (`worker.ts`) and the content script in the
 * Autodarts page (`content.ts`). A renamed action or a missing field fails the type
 * check, not a tap on the display.
 *
 * A message arrives as `unknown`, so the service worker reads each one with
 * `readRequest` before it acts: a message of a shape it doesn't know gets no answer.
 * The content script can't import a module, so it takes the types alone, which the
 * compiler leaves out of the script it writes.
 */
import type { Diagnostics } from "./diagnostics.ts";
import type { Line } from "./line.ts";
import type { ButtonView } from "./page.ts";
import type { ProfileView, View } from "./state.ts";

/**
 * What a request carries besides its action once the person answered a question of the
 * worker: the manager PIN that opened "Manage accounts", the PIN of the account, and the
 * yes to end the match that runs in the page.
 */
export interface Answers {
  readonly managerPin?: string;
  readonly pin?: string;
  readonly confirmed?: boolean;
}

/**
 * The same for a request of the options page: the manager PIN that opened the page, and
 * the PIN that an account has before it changes, which can't be `pin` here, as a request
 * for a new PIN names that one so.
 */
export interface VenueAnswers {
  readonly managerPin?: string;
  readonly currentPin?: string;
}

/** What the popup and the switcher ask the service worker to do with the accounts. */
export type PlayersAction =
  /**
   * The players as they are; also saves a new account that signed in meanwhile. `byItself`
   * says that they opened without a tap, as after a break: that is no input at the display.
   */
  | { readonly action: "view"; readonly byItself?: boolean }
  /** Brings an account onto the page. */
  | { readonly action: "switch"; readonly id: string }
  /**
   * Seats a parked account in the lobby that the Autodarts tab in front shows, at the
   * board of the display, while the page stays with the account that plays there.
   */
  | { readonly action: "join"; readonly id: string }
  /**
   * Fills in the sign-in page of Autodarts in the tab in front with the username and the
   * password that the extension remembers for an account, and sends it (decision 0384).
   */
  | { readonly action: "fill"; readonly id: string }
  /**
   * Saves the session on the page as an account, which reloads the page: during a match,
   * only with the person's yes.
   */
  | { readonly action: "adopt" }
  /**
   * Signs the page out for a new account, which is saved as it signs in, or for the player
   * `id`, who has to sign in again.
   */
  | { readonly action: "signout"; readonly id?: string }
  /** Opens Autodarts, or shows its tab. */
  | { readonly action: "openPage" }
  /** Stops waiting for a new account. */
  | { readonly action: "stopAdding" }
  /**
   * Lines an account up for the board, at the end of the line, or takes it out of the line
   * (`waits`); one that waits already moves to the end.
   */
  | { readonly action: "line"; readonly id: string; readonly waits: boolean }
  /**
   * Has an account that came on last play the next match as well, such as the winner's
   * (`stays`), or takes that back.
   */
  | { readonly action: "stays"; readonly id: string; readonly stays: boolean }
  /** Takes everybody out of the line at the board. */
  | { readonly action: "emptyLine" }
  /** Remembers the password of an account. */
  | {
      readonly action: "remember";
      readonly id: string;
      readonly username: string;
      readonly password: string;
    }
  | { readonly action: "forgetPassword"; readonly id: string }
  /**
   * Ends the session of an account at Autodarts and forgets the account. While a manager
   * PIN is set, it needs that PIN, or the PIN of the account itself (`pin`).
   */
  | { readonly action: "removeAccount"; readonly id: string }
  /**
   * Gives an account the PIN `newPin`. While a manager PIN is set, it needs that PIN,
   * except for the account that plays on the page and has no PIN yet, whose player
   * protects it themselves. An account that has a PIN already needs that PIN (`pin`)
   * as well, unless the manager PIN set it.
   */
  | {
      readonly action: "protect";
      readonly id: string;
      readonly newPin: string;
    }
  /** Ends every session at Autodarts and deletes all that the extension keeps. */
  | { readonly action: "forgetAll" }
  /** Opens "Manage accounts", which needs the manager PIN while one is set. */
  | { readonly action: "unlock" }
  /**
   * What "Copy diagnostics" in "Manage accounts" puts into a bug report: how the
   * accounts stand and the last events, never a name, a token or a password.
   */
  | { readonly action: "diagnostics" };

export type PlayersRequest = { readonly type: "popup" } & PlayersAction &
  Answers;

/** What the options page asks the service worker to do with the venue mode. */
export type VenueAction =
  | { readonly action: "status" }
  | { readonly action: "unlock" }
  /** A new manager PIN, or null to take it away. */
  | { readonly action: "managerPin"; readonly pin: string | null }
  /**
   * A new PIN of an account, or null to take it away. A PIN that the account has goes
   * only with that PIN (`currentPin`), unless the manager PIN set it.
   */
  | {
      readonly action: "playerPin";
      readonly id: string;
      readonly pin: string | null;
    }
  /** The return after a break: after how many minutes, and to which account. */
  | {
      readonly action: "idle";
      readonly minutes: number | null;
      readonly house: string | null;
    }
  /** After how many days without a game the account of a guest leaves; null for never. */
  | { readonly action: "guestDays"; readonly days: number | null }
  /** The manager keeps the account of a guest: it is a regular's from now on. */
  | { readonly action: "keepGuest"; readonly id: string };

export type VenueRequest = { readonly type: "venue" } & VenueAction &
  VenueAnswers;

/** Every request that the service worker takes. */
export type WorkerRequest =
  | PlayersRequest
  | VenueRequest
  /** The content script asks what its button shows. */
  | { readonly type: "button" }
  /** The content script saw an input on the page, which the venue mode counts. */
  | { readonly type: "activity" }
  /** The switcher in the page asks to close. */
  | { readonly type: "switcher"; readonly action: "close" };

/** What the service worker tells or asks the content script of an Autodarts tab. */
export type PageRequest =
  | { readonly type: "page"; readonly action: "read" }
  /**
   * Reads the session to renew it: until the next "write", "clear" or "release", a page
   * that loads starts without that token, which the renewal spends.
   */
  | { readonly type: "page"; readonly action: "take" }
  /** The token of "take" wasn't renewed: a page that loads keeps it. */
  | { readonly type: "page"; readonly action: "release" }
  | { readonly type: "page"; readonly action: "write"; readonly token: string }
  | { readonly type: "page"; readonly action: "clear" }
  | { readonly type: "page"; readonly action: "toggleSwitcher" }
  | { readonly type: "page"; readonly action: "closeSwitcher" }
  /**
   * After a break: opens the switcher, which asks who plays (`ask.ts`), or, with `open`
   * false, closes it again if that is what opened it, as once a match begins on the page.
   */
  | { readonly type: "page"; readonly action: "ask"; readonly open: boolean }
  | {
      readonly type: "page";
      readonly action: "button";
      readonly view: PageButtonView;
    }
  /**
   * The display returns after a break in a minute: the page says so and offers "I'm still
   * here", or, with null, takes that back, once someone used the display.
   */
  | {
      readonly type: "page";
      readonly action: "returning";
      readonly notice: ReturnNotice | null;
    };

/** Where the display returns to: the name of the house account, or null for a sign-out. */
export interface ReturnNotice {
  readonly house: string | null;
}

/** What the content script answers to "read" and "take": the session of the page, or null. */
export interface TokenReply {
  readonly token: string | null;
  /**
   * From a script that saw the page start: the session that the page started with, or null
   * for none. The same one in `token` says that the page has yet to renew it, another one
   * that it has, or that someone signed in since.
   */
  readonly startedWith?: string | null;
  /** With `startedWith`: how long ago the page started, in milliseconds. */
  readonly age?: number;
}

/** What the content script answers to any other request: whether it did it. */
export interface DoneReply {
  readonly ok: boolean;
}

/**
 * What the button in the page shows, with the name of the next player in the line at the
 * board beside it, or null while nobody waits, and whether the content script tells the
 * worker of the inputs on the page, which only the return of the venue mode after a break
 * needs.
 */
export interface PageButtonView extends ButtonView {
  readonly next: string | null;
  readonly reportActivity: boolean;
}

/** An account as the popup shows it: whether it asks for a PIN, never the hash. */
export interface PlayerView extends ProfileView {
  pin: boolean;
}

/** What the popup and the switcher show. */
export interface PlayersView extends View {
  profiles: PlayerView[];
  /**
   * While `adding` waits for a sign-in after "Sign in now": the name of that player, or null
   * for a new one.
   */
  addingFor: string | null;
  /**
   * Whether a manager PIN guards "Manage accounts"; the account whose player may give it
   * a PIN of their own without the manager, below its tile: the one that plays on the
   * page, if it is a guest's and has no PIN yet; and the account whose player may remove
   * it with its own PIN: the one that plays, if it has a PIN and isn't the house account
   * (decision 0018). Each is null when there is none, or no manager PIN is set.
   */
  venue: {
    manager: boolean;
    protectable: string | null;
    removable: string | null;
  };
  /** Whether to suggest an update of the extension. */
  updateHint: boolean;
  /**
   * The lobby that the Autodarts tab of the request shows, with the accounts that the
   * extension seated there, and the players of the lobby before it (`group`), or null on
   * any other page: the tiles then offer no join.
   */
  lobby: {
    readonly seated: readonly string[];
    readonly group: readonly string[];
  } | null;
  /**
   * Whether the tab in front is the sign-in page of Autodarts, which the browser lets the
   * extension see only while the popup is open there: the tiles of the accounts with a
   * remembered password then offer to fill it in (decision 0384).
   */
  signIn: boolean;
  /**
   * The line at the board: who waits, the next one first, who came on last, and who of them
   * plays the next match as well.
   */
  line: Line;
}

/** Which PIN the worker waits for: the one of the account, or the manager PIN. */
export type PinKind = "player" | "manager";

/** A request that a PIN guards and that carries none, a wrong one, or one too many. */
export type Refusal =
  | {
      readonly ok: false;
      readonly reason: "pin";
      readonly pin: PinKind;
      readonly wrong: boolean;
    }
  | { readonly ok: false; readonly reason: "locked"; readonly retryIn: number };

/**
 * How a request of the popup ended, before the view goes with it. `page` says whether
 * an Autodarts tab answered, when the action asked one, so the popup knows when to
 * offer "Open Autodarts".
 */
export type Outcome =
  | {
      readonly ok: true;
      readonly page?: boolean;
      /**
       * An account that was saved just now: its name, and the username that the owner
       * of the board shares the board with in Autodarts.
       */
      readonly saved?: { readonly name: string; readonly username: string };
      /** After a removal: whether Autodarts ended the sessions, or couldn't be reached. */
      readonly ended?: boolean;
      /** After a join: the name of the account that sits in the lobby now. */
      readonly joined?: string;
      /**
       * After a join: the account sat in the lobby already, such as at "Join again"
       * while the host kept it there, so Autodarts got no second seat.
       */
      readonly kept?: true;
      /** After "Copy diagnostics": what goes into the report. */
      readonly diagnostics?: Diagnostics;
      /** After "Fill in sign-in": the name of the account whose sign-in the page got. */
      readonly filled?: string;
    }
  /** A match runs in the page: the worker spent no token yet and waits for a yes. */
  | { readonly ok: false; readonly reason: "match" }
  /** The account has to sign in again, or Autodarts could not be reached. */
  | {
      readonly ok: false;
      readonly reason: "signin" | "unreachable";
      readonly page: true;
    }
  /**
   * A join found no lobby in the Autodarts tab in front, the account plays on the page
   * already, or Autodarts refused the seat: the lobby is gone, full or started.
   */
  | { readonly ok: false; readonly reason: "noLobby" | "playing" | "refused" }
  /**
   * "Fill in sign-in" filled in nothing: the tab in front doesn't show the sign-in page
   * of Autodarts (any more), or the browser no longer lets the extension into it
   * ("noSignInPage"); the account remembers no password ("noPassword"); or the page
   * holds no form that the extension knows ("noForm"), such as after Autodarts changed it.
   */
  | {
      readonly ok: false;
      readonly reason: "noSignInPage" | "noPassword" | "noForm";
    }
  /** "protect" kept nothing: the PIN has not 4 to 8 digits, or the account is not saved. */
  | { readonly ok: false; readonly reason: "invalid" }
  /**
   * "Remember password" kept nothing: Autodarts refused the username or the password,
   * they sign in another account than the tile's, or Autodarts couldn't be reached to
   * check them. No Autodarts tab takes part, so it says nothing about one.
   */
  | {
      readonly ok: false;
      readonly reason: "password" | "otherAccount" | "unreachable";
      readonly page?: undefined;
    }
  | Refusal;

/** What a page of the extension can't get past, and the popup says. */
export type Failure = "noPage" | "unknownFormat" | "error";

/** The answer to a request of the popup or the switcher. */
export type PlayersReply =
  | (Outcome & { readonly view: PlayersView })
  | {
      readonly error: Failure;
      readonly page?: false;
      readonly view: PlayersView;
    };

/** An account in the venue settings of the options page. */
export interface VenueAccount {
  readonly id: string;
  readonly name: string;
  readonly username: string;
  readonly pin: boolean;
  /** Saved while a manager PIN was set, and not kept by the manager since. */
  readonly guest: boolean;
}

/** What the options page shows of the venue mode: never a hash of a PIN. */
export interface VenueStatus {
  readonly manager: boolean;
  readonly idleMinutes: number | null;
  readonly house: string | null;
  readonly guestDays: number | null;
  readonly accounts: readonly VenueAccount[];
}

/** How a request of the options page ended, before the status goes with it. */
export type VenueOutcome =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: "invalid" }
  | Refusal;

/** The answer to a request of the options page. */
export type VenueReply =
  | (VenueOutcome & { readonly status: VenueStatus })
  | { readonly error: "error"; readonly status: VenueStatus | null };

type Fields = Readonly<Record<string, unknown>>;

const isString = (value: unknown): value is string => typeof value === "string";
const isBoolean = (value: unknown): value is boolean =>
  typeof value === "boolean";
const isStringOrNull = (value: unknown): value is string | null =>
  value === null || isString(value);
const isNumberOrNull = (value: unknown): value is number | null =>
  value === null || typeof value === "number";

/** Whether a field is absent, or present with a value that passes the check. */
function optional(
  fields: Fields,
  name: string,
  check: (value: unknown) => boolean,
): boolean {
  return fields[name] === undefined || check(fields[name]);
}

/** Whether what a request may carry besides its fields has the right types. */
function extrasFit(fields: Fields): boolean {
  return (
    optional(fields, "managerPin", isString) &&
    optional(fields, "pin", isString) &&
    optional(fields, "confirmed", isBoolean) &&
    optional(fields, "byItself", isBoolean) &&
    // Of a "signout"; every other action that names an account needs it.
    optional(fields, "id", isString)
  );
}

/** The fields that each action of the popup needs, and the check of each. */
const PLAYERS_FIELDS: Readonly<
  Record<
    PlayersAction["action"],
    Readonly<Record<string, (value: unknown) => boolean>>
  >
> = {
  view: {},
  switch: { id: isString },
  join: { id: isString },
  fill: { id: isString },
  adopt: {},
  signout: {},
  openPage: {},
  stopAdding: {},
  line: { id: isString, waits: isBoolean },
  stays: { id: isString, stays: isBoolean },
  emptyLine: {},
  remember: { id: isString, username: isString, password: isString },
  forgetPassword: { id: isString },
  removeAccount: { id: isString },
  protect: { id: isString, newPin: isString },
  forgetAll: {},
  unlock: {},
  diagnostics: {},
};

/** The fields that each action of the options page needs, and the check of each. */
const VENUE_FIELDS: Readonly<
  Record<
    VenueAction["action"],
    Readonly<Record<string, (value: unknown) => boolean>>
  >
> = {
  status: {},
  unlock: {},
  managerPin: { pin: isStringOrNull },
  playerPin: { id: isString, pin: isStringOrNull },
  idle: { minutes: isNumberOrNull, house: isStringOrNull },
  guestDays: { days: isNumberOrNull },
  keepGuest: { id: isString },
};

/** Whether an action is one of the table, and the message has each field it needs. */
function fits(
  table: Readonly<
    Record<string, Readonly<Record<string, (value: unknown) => boolean>>>
  >,
  fields: Fields,
): boolean {
  const action = fields.action;
  if (!isString(action) || !Object.hasOwn(table, action)) {
    return false;
  }
  const needs = table[action] as Readonly<
    Record<string, (value: unknown) => boolean>
  >;
  return Object.entries(needs).every(([name, check]) => check(fields[name]));
}

/**
 * Reads a message that the service worker received: the request it stands for, or null
 * for a message of a shape that the worker doesn't know, which then gets no answer.
 */
export function readRequest(message: unknown): WorkerRequest | null {
  if (message === null || typeof message !== "object") {
    return null;
  }
  const fields = message as Fields;
  switch (fields.type) {
    case "popup":
      return fits(PLAYERS_FIELDS, fields) && extrasFit(fields)
        ? (message as PlayersRequest)
        : null;
    case "venue":
      return fits(VENUE_FIELDS, fields) &&
        optional(fields, "managerPin", isString) &&
        optional(fields, "currentPin", isString)
        ? (message as VenueRequest)
        : null;
    case "button":
    case "activity":
      return message as WorkerRequest;
    case "switcher":
      return fields.action === "close" ? (message as WorkerRequest) : null;
    default:
      return null;
  }
}
