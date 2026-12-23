/**
 * What the options page decides, apart from the page that shows it: the corners of the
 * button in the order in which they lie on the screen, what the page says after a
 * request of the venue mode, and what it shows of the manager PIN, of each account and
 * of the return after a break. `pages/options.ts` draws it; the end-to-end tests check
 * the two together in the real extension.
 */
import type {
  PinKind,
  VenueAccount,
  VenueReply,
  VenueStatus,
} from "./messages.ts";
import { type Corner, ORDERS, type TileOrder } from "./page.ts";
import { lockedText, type Translate } from "./popup-model.ts";
import { GUEST_DAYS, IDLE_MINUTES } from "./venue.ts";

/** A choice of a list, with its value and its text. */
export interface Choice {
  value: string;
  text: string;
}

/** The corners as they lie on the screen, in two rows: the top ones first. */
const SCREEN_ORDER: readonly Corner[] = [
  "top-left",
  "top-right",
  "bottom-left",
  "bottom-right",
];

/** The corners of the button, each with its name, in the order of the screen. */
export function cornerChoices(t: Translate): Choice[] {
  const names: Record<Corner, string> = {
    "top-left": t("cornerTopLeft"),
    "top-right": t("cornerTopRight"),
    "bottom-left": t("cornerBottomLeft"),
    "bottom-right": t("cornerBottomRight"),
  };
  return SCREEN_ORDER.map((corner) => ({ value: corner, text: names[corner] }));
}

/** The orders of the tiles in the popup and the switcher, each with its name. */
export function orderChoices(t: Translate): Choice[] {
  const names: Record<TileOrder, string> = {
    name: t("orderName"),
    recent: t("orderRecent"),
  };
  return ORDERS.map((order) => ({ value: order, text: names[order] }));
}

/**
 * What the status line of the page says after a request of the venue mode: a problem,
 * "Saved", or nothing when the person cancelled the question for the manager PIN.
 */
export function venueReport(
  reply: VenueReply | undefined,
  t: Translate,
): string {
  if (reply === undefined || "error" in reply) {
    return t("error");
  }
  if (reply.ok) {
    return t("saved");
  }
  if (reply.reason === "locked") {
    return lockedText(reply.retryIn, t);
  }
  if (reply.reason === "invalid") {
    return t("pinInvalid");
  }
  return "";
}

/**
 * The question for the PIN that a request of the venue mode waits for: the manager PIN,
 * or the PIN that the account `name` has, before that PIN changes or goes (decision
 * 0019). `field` is where the answer goes when the page sends the request again.
 */
export function venuePinQuestion(
  question: { pin: PinKind; wrong: boolean },
  name: string,
  t: Translate,
): {
  field: "managerPin" | "currentPin";
  title: string;
  text: string;
  error: string;
} {
  const error = question.wrong ? t("pinWrong") : "";
  return question.pin === "manager"
    ? {
        field: "managerPin",
        title: t("managerPinTitle"),
        text: t("managerPinText"),
        error,
      }
    : {
        field: "currentPin",
        title: t("pinTitle", name),
        text: t("changePinText"),
        error,
      };
}

/** What the page shows of the manager PIN. */
export function managerView(
  status: VenueStatus,
  t: Translate,
): { state: string; set: string; removable: boolean } {
  return status.manager
    ? {
        state: t("managerPinOn"),
        set: t("changeManagerPin"),
        removable: true,
      }
    : { state: t("managerPinOff"), set: t("setManagerPin"), removable: false };
}

/** What the row of an account in the list of the PINs shows. */
export function playerRowView(
  account: VenueAccount,
  t: Translate,
): { state: string; change: string; removable: boolean } {
  const words = [account.username, account.pin ? t("pinSet") : t("noPin")];
  if (account.guest) {
    words.push(t("guest"));
  }
  return {
    state: words.join(" · "),
    change: account.pin ? t("changePin") : t("setPin"),
    removable: account.pin,
  };
}

/** The choices of a break after which the display returns, or asks who plays, "" for never. */
export function idleChoices(t: Translate): Choice[] {
  return [
    { value: "", text: t("idleNever") },
    ...IDLE_MINUTES.map((count) => ({
      value: String(count),
      text: t("idleMinutes", String(count)),
    })),
  ];
}

/** The choices of where the display returns: a sign-out, "", or one of the accounts. */
export function houseChoices(status: VenueStatus, t: Translate): Choice[] {
  return [
    { value: "", text: t("idleSignOut") },
    ...status.accounts.map((account) => ({
      value: account.id,
      text: account.name,
    })),
  ];
}

/** The choices of the days without a game after which a guest leaves, "" for never. */
export function guestChoices(t: Translate): Choice[] {
  return [
    { value: "", text: t("idleNever") },
    ...GUEST_DAYS.map((count) => ({
      value: String(count),
      text: t("guestsDays", String(count)),
    })),
  ];
}

/** The request that saves the days after which a guest leaves, from the value of the list. */
export function guestRequest(days: string): {
  action: "guestDays";
  days: number | null;
} {
  return { action: "guestDays", days: days === "" ? null : Number(days) };
}

/** The request that saves the return after a break, from the values of the two lists. */
export function idleRequest(
  minutes: string,
  house: string,
): { action: "idle"; minutes: number | null; house: string | null } {
  return {
    action: "idle",
    minutes: minutes === "" ? null : Number(minutes),
    house: house === "" ? null : house,
  };
}
