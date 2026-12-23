/**
 * What the popup and the switcher in the Autodarts page decide, apart from the page that
 * shows it: what the status line says after an answer of the service worker, which
 * question an answer asks of the person, what a tile shows, such as "Join the lobby" or
 * "Join again" on a page with a lobby, "Fill in sign-in" on the sign-in page of Autodarts,
 * "Sign in now" for a player who has to sign in again, or what a player at a venue display
 * does with their own account, whom a new lobby offers to seat again, who is next in the
 * line at the board and who stays on, and when "Manage accounts" opens. `pages/players.ts` draws it and sends
 * the taps; the end-to-end tests check the two together in the real extension.
 *
 * Every text comes from `t`, the texts of the extension, which a test passes in.
 */
import { failingSince, renewedAgo } from "./health.ts";
import { type Line, NO_LINE, nextOf } from "./line.ts";
import type {
  Answers,
  PlayersAction,
  PlayersReply,
  PlayersView,
  PlayerView,
} from "./messages.ts";

/**
 * The texts of the extension, as `chrome.i18n.getMessage` gives them: a placeholder such
 * as $NAME$ takes the substitution, or the one of its place in a list.
 */
export type Translate = (
  key: string,
  substitution?: string | readonly string[],
) => string;

/**
 * What the status line says: an error in the region that is read out at once. `help`
 * is a link after the text: the entry of the help that it leads to, and its words.
 */
export interface Status {
  text: string;
  error: boolean;
  help?: { anchor: string; label: string };
}

/** The entry of the help for a player who sees no board, which `savedAccount` links to. */
export const BOARD_HELP = "board-not-shared";

const SECOND = 1000;
const MINUTE = 60 * SECOND;

/**
 * What to say after too many wrong PINs: that every PIN waits, and for how long still, such
 * as "in 42 seconds", rounded up, so that a try after that time isn't refused again.
 */
export function lockedText(retryIn: number, t: Translate): string {
  const format = new Intl.RelativeTimeFormat(t("locale"));
  const wait =
    retryIn >= MINUTE
      ? format.format(Math.ceil(retryIn / MINUTE), "minute")
      : format.format(Math.max(1, Math.ceil(retryIn / SECOND)), "second");
  return t("pinLocked", wait);
}

/**
 * What to say when a request failed: `signInHint` when the account has to sign in again.
 * A join that took no seat, and a sign-in of another account at "Remember password", name
 * the account of the request, `name`.
 */
export function problemOf(
  reason: string,
  signInHint: string | null,
  t: Translate,
  name = "",
): string {
  switch (reason) {
    case "unreachable":
      return t("unreachable");
    // The Autodarts tab shows no lobby (any more), such as after the match began.
    case "noLobby":
      return t("joinNoLobby");
    // The account plays on the page: Autodarts seats it there, without the extension.
    case "playing":
      return t("joinPlaying", name);
    // Autodarts refused the seat: the lobby is full, started or closed.
    case "refused":
      return t("joinRefused", name);
    // "Remember password": Autodarts refused the sign-in, or it is the sign-in of another
    // account than the tile's, `name`.
    case "password":
      return t("rememberRefused");
    case "otherAccount":
      return t("rememberOtherAccount", name);
    // "Fill in sign-in": the tab in front no longer shows the sign-in page, the account
    // `name` remembers no password (any more), or the page holds no form that the
    // extension knows.
    case "noSignInPage":
      return t("fillNoPage");
    case "noPassword":
      return t("fillNoPassword", name);
    case "noForm":
      return t("fillNoForm");
    default:
      return signInHint ?? t("error");
  }
}

/** What a request was about, for the status line: its action and the name of its account. */
export interface About {
  action: string;
  name: string;
}

/**
 * What a removal says: that Autodarts ended the sessions, or couldn't be reached, in
 * which case a session lasts until it expires, which the person hears at once.
 */
export function removalText(
  about: About,
  ended: boolean,
  t: Translate,
): string {
  if (about.action === "forgetAll") {
    return ended ? t("forgotAll") : t("forgotAllOffline");
  }
  return ended ? t("removed", about.name) : t("removedOffline", about.name);
}

/**
 * The question before a request ends the match that runs in the page: a switch, a
 * removal that signs the player out there, or "Save account", which reloads the page.
 */
export function matchQuestion(
  action: string,
  t: Translate,
): { title: string; text: string; confirm: string; cancel: string } {
  let text = t("matchText");
  let confirm = t("matchConfirm");
  if (action === "removeAccount" || action === "forgetAll") {
    text = t("matchSignOutText");
    confirm = t("matchSignOutConfirm");
  } else if (action === "adopt") {
    text = t("matchSaveText");
    confirm = t("matchSaveConfirm");
  }
  return { title: t("matchTitle"), text, confirm, cancel: t("matchCancel") };
}

/** Whether "Forget all accounts" shows: in "Manage accounts", while an account is saved. */
export function showsForgetAll(managing: boolean, accounts: number): boolean {
  return managing && accounts > 0;
}

/**
 * What the status line says once the service worker answered, or didn't (`undefined`):
 * a problem, the account that was saved by itself, how a removal ended, who joined the
 * lobby, or nothing, as the tiles show how it ended, so "Switching to …" goes. `about` names the request, and
 * its account as the tiles showed it before the removal.
 */
export function statusAfter(
  reply: PlayersReply | undefined,
  signInHint: string | null,
  t: Translate,
  about: About = { action: "", name: "" },
): Status {
  if (reply === undefined) {
    return { text: t("error"), error: true };
  }
  if ("error" in reply) {
    if (reply.error === "noPage") {
      return { text: t("noPage"), error: true };
    }
    if (reply.error === "unknownFormat") {
      return { text: t("unknownFormat"), error: true };
    }
    return { text: t("error"), error: true };
  }
  if (!reply.ok) {
    return {
      text:
        reply.reason === "locked"
          ? lockedText(reply.retryIn, t)
          : problemOf(reply.reason, signInHint, t, about.name),
      error: true,
    };
  }
  if (reply.saved !== undefined) {
    // An account was saved just now. Autodarts shows it a board of someone else only
    // once the owner shares it with its exact username, which nothing here can check:
    // the line says so each time, with the entry of the help.
    return {
      text: t("savedAccount", [reply.saved.name, reply.saved.username]),
      error: false,
      help: { anchor: BOARD_HELP, label: t("savedAccountHelp") },
    };
  }
  if (typeof reply.ended === "boolean") {
    return { text: removalText(about, reply.ended, t), error: !reply.ended };
  }
  if (about.action === "protect") {
    // The tile shows the lock from now on; the line says whose account it guards.
    return { text: t("protectedOwn", about.name), error: false };
  }
  if (typeof reply.filled === "string") {
    // The page got the sign-in and sends it; whether Autodarts takes it, the page says.
    return { text: t("filled", reply.filled), error: false };
  }
  if (typeof reply.joined === "string") {
    // A player who still sat in the lobby kept that seat, and nothing changed there.
    return {
      text:
        reply.kept === true
          ? t("joinKept", reply.joined)
          : t("joinedLobby", reply.joined),
      error: false,
    };
  }
  return { text: "", error: false };
}

/**
 * Whether "Remember password" kept nothing because of what the form held, or because
 * Autodarts couldn't check it: the form then opens again. A PIN that was asked for and
 * not given, or a worker that didn't answer, leaves it closed.
 */
export function rememberRefused(reply: PlayersReply | undefined): boolean {
  return (
    reply !== undefined &&
    !("error" in reply) &&
    !reply.ok &&
    (reply.reason === "password" ||
      reply.reason === "otherAccount" ||
      reply.reason === "unreachable")
  );
}

/** What the worker asks of the person before it goes on: a yes, or a PIN. */
export type Question =
  /** A match runs in the page, which the request would end. */
  | { kind: "match" }
  /** A PIN guards the request: the one of the account, or the manager PIN. */
  | { kind: "pin"; manager: boolean; wrong: boolean };

/** The question that an answer of the worker asks, or null when it asks none. */
export function questionOf(reply: PlayersReply | undefined): Question | null {
  if (reply === undefined || "error" in reply || reply.ok) {
    return null;
  }
  if (reply.reason === "match") {
    return { kind: "match" };
  }
  if (reply.reason === "pin") {
    return {
      kind: "pin",
      manager: reply.pin === "manager",
      wrong: reply.wrong,
    };
  }
  return null;
}

/** A request of the popup, as it goes to the worker, without its type. */
export type Ask = PlayersAction & Answers;

/**
 * The request once more, with the answer of the person to the question: their yes to
 * end the match, or the `pin` that they entered.
 */
export function answered(message: Ask, question: Question, pin = ""): Ask {
  if (question.kind === "match") {
    return { ...message, confirmed: true };
  }
  return question.manager
    ? { ...message, managerPin: pin }
    : { ...message, pin };
}

/**
 * The texts of the question for a PIN: of the account `name`, or the manager PIN. The
 * PIN of an account before a removal (`action`) says that it removes the account, and
 * before a new PIN of the account, that it changes the PIN that the account has.
 */
export function pinQuestion(
  question: { manager: boolean; wrong: boolean },
  name: string,
  t: Translate,
  action = "",
): { title: string; text: string; error: string } {
  let text = t("pinText");
  if (question.manager) {
    text = t("managerPinText");
  } else if (action === "removeAccount") {
    text = t("removeOwnPinText");
  } else if (action === "protect") {
    text = t("changePinText");
  }
  return {
    title: question.manager ? t("managerPinTitle") : t("pinTitle", name),
    text,
    error: question.wrong ? t("pinWrong") : "",
  };
}

/** The manager PIN to keep: the one of a request that worked, or the one before. */
export function keptManagerPin(
  before: string | null,
  message: Ask,
  reply: PlayersReply | undefined,
): string | null {
  return reply !== undefined &&
    !("error" in reply) &&
    reply.ok &&
    typeof message.managerPin === "string"
    ? message.managerPin
    : before;
}

/**
 * From how many saved accounts a field above the tiles finds a player: at a club with
 * more regulars than fit at a glance. With fewer, the tiles alone are quicker.
 */
export const FILTER_FROM = 9;

/** Whether the field that finds a player shows above `accounts` tiles. */
export function showsFilter(accounts: number): boolean {
  return accounts >= FILTER_FROM;
}

/**
 * Letters of names that carry no accent for Unicode, so that `normalize` leaves them as
 * they are, and what a person types for them on a keyboard without them.
 */
const PLAIN_LETTERS: Readonly<Record<string, string>> = {
  ß: "ss",
  æ: "ae",
  œ: "oe",
  ø: "o",
  ł: "l",
  đ: "d",
  ð: "d",
  þ: "th",
  ı: "i",
};
const SPECIAL_LETTER = new RegExp(
  `[${Object.keys(PLAIN_LETTERS).join("")}]`,
  "g",
);

/**
 * A text as the filter compares it: in small letters, without accents and with the plain
 * letters for those of `PLAIN_LETTERS`. The same in every language of the browser: the
 * small letters of Turkish would keep "igor" from finding "Igor".
 */
function folded(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(SPECIAL_LETTER, (letter) => PLAIN_LETTERS[letter] as string);
}

/**
 * The accounts whose name or username holds what was typed into the field, in their
 * order, without regard to capitals and accents: "zoe" finds "Zoë", and "michal" finds
 * "Michał". An empty field shows every account.
 */
export function filterTiles<T extends { name: string; username: string }>(
  profiles: readonly T[],
  query: string,
): T[] {
  const wanted = folded(query.trim());
  return wanted === ""
    ? [...profiles]
    : profiles.filter(
        (profile) =>
          folded(profile.name).includes(wanted) ||
          folded(profile.username).includes(wanted),
      );
}

/**
 * What the field holds after a key that was pressed outside it, while it shows: a
 * letter, or any other character, joins what it holds, and Backspace takes the last one
 * away again. Null for a key that is no part of a name, and for the keys 1 to 9, which
 * pick a player among the tiles that show, and the space, which presses the tile that
 * has the focus.
 */
export function typedInto(query: string, key: string): string | null {
  if (key === "Backspace") {
    return query === "" ? null : [...query].slice(0, -1).join("");
  }
  if ([...key].length !== 1 || /^[1-9\s]$/.test(key)) {
    return null;
  }
  return query + key;
}

/**
 * From how many players of the lobby before a new lobby offers to seat them all with one
 * tap: a single one has that tap below their tile already.
 */
export const GROUP_FROM = 2;

/**
 * The players whom a new lobby offers to seat again: those of the lobby before who can
 * take a seat now. None plays on the page, has to sign in again or sits there already, and
 * a single one is no group. While players wait for the board, the next of them takes the
 * seat instead (`nextUp`).
 */
export function groupToSeat(
  view: Pick<PlayersView, "profiles" | "lobby" | "line">,
): PlayerView[] {
  const { profiles, lobby } = view;
  if (lobby === null || nextUp(view) !== null) {
    return [];
  }
  const free = profiles.filter(
    ({ id, active, needsSignIn }) =>
      lobby.group.includes(id) &&
      !active &&
      !needsSignIn &&
      !lobby.seated.includes(id),
  );
  return free.length < GROUP_FROM ? [] : free;
}

/**
 * From how many saved accounts the players can line up for the board: with two, the next
 * one is the other one.
 */
export const LINE_FROM = 3;

/** Whether "Who's next?" shows: with enough accounts, or while a line of fewer is left. */
export function offersLine(
  view: Pick<PlayersView, "profiles" | "line">,
): boolean {
  return view.profiles.length >= LINE_FROM || view.line.waiting.length > 0;
}

/** The next player in the line at the board, and those who wait behind them, in order. */
export interface NextUp {
  readonly next: PlayerView;
  readonly behind: readonly PlayerView[];
}

/**
 * Who is next at the board, or null while nobody waits for it. Whoever plays on the page or
 * sits in its lobby is there already.
 */
export function nextUp(
  view: Pick<PlayersView, "profiles" | "lobby" | "line">,
): NextUp | null {
  const { profiles, lobby, line } = view;
  const there = [
    ...profiles.filter(({ active }) => active).map(({ id }) => id),
    ...(lobby?.seated ?? []),
  ];
  const first = nextOf(line, there);
  const waiting = line.waiting
    .filter((id) => !there.includes(id))
    .flatMap((id) => profiles.filter((profile) => profile.id === id));
  const next = waiting.find(({ id }) => id === first);
  return next === undefined
    ? null
    : { next, behind: waiting.filter((player) => player !== next) };
}

/** A player who came on last, and whether they play the next match as well. */
export interface MayStay {
  readonly player: PlayerView;
  readonly stays: boolean;
}

/**
 * The players of whom one may stay on for the next match, such as the winner (decision 0428):
 * those who came on last, once at least two of them played together while someone waits.
 * While all of them sit in the lobby that the page shows, their match is still to come.
 */
export function mayStay(
  view: Pick<PlayersView, "profiles" | "lobby" | "line">,
): MayStay[] {
  const { profiles, lobby, line } = view;
  const on = line.on.flatMap((id) =>
    profiles.filter((profile) => profile.id === id),
  );
  const toCome =
    lobby !== null &&
    on.every(({ id, active }) => active || lobby.seated.includes(id));
  return on.length < 2 || toCome || nextUp(view) === null
    ? []
    : on.map((player) => ({ player, stays: line.stays.includes(player.id) }));
}

/** What the button beside the next player does, its text, and whether it steps back. */
export interface NextStep {
  readonly kind: "switch" | "join" | "signIn";
  readonly text: string;
  readonly quiet: boolean;
}

/**
 * Whether as many players sit in the lobby as in the one before, such as both of a singles:
 * the next one in the line then most likely waits for the match after it. Autodarts doesn't
 * say how many are to play, and for the first lobby of an evening nobody knows it.
 */
function lobbyLooksFull({
  profiles,
  lobby,
}: Pick<PlayersView, "profiles" | "lobby">): boolean {
  if (lobby === null || lobby.group.length === 0) {
    return false;
  }
  const there = profiles.filter(
    ({ id, active }) => active || lobby.seated.includes(id),
  );
  return there.length >= lobby.group.length;
}

/**
 * How the next player comes on: with a switch, or on a page with a lobby with a seat in it,
 * since a switch would leave it; that button steps back once the lobby looks full. One whose
 * session has ended signs in first, as below their tile, or can't come on now, while the tab
 * in front is the sign-in page already.
 */
export function nextStep(
  { next }: NextUp,
  view: Pick<PlayersView, "profiles" | "lobby" | "signIn">,
  t: Translate,
): NextStep | null {
  if (next.needsSignIn) {
    return view.signIn
      ? null
      : { kind: "signIn", text: t("signInNow"), quiet: false };
  }
  if (view.lobby === null) {
    return { kind: "switch", text: t("playNow"), quiet: false };
  }
  return lobbyLooksFull(view)
    ? { kind: "join", text: t("joinToo"), quiet: true }
    : { kind: "join", text: t("joinLobby"), quiet: false };
}

/**
 * What the status line says after a tap on a tile while the players line up: the place of
 * the account, or that it left the line. The one who plays has no place yet: they go to the
 * end once the next one comes on.
 */
export function linedUpText(
  { id, name }: { id: string; name: string },
  line: Line,
  t: Translate,
): string {
  const place = line.waiting.indexOf(id) + 1;
  if (place > 0) {
    return t("lineWaits", [name, String(place)]);
  }
  return line.on.includes(id) ? t("lineOn", name) : t("lineLeft", name);
}

/** The names of players as a list in the language of the texts, such as "Bob and Cy". */
export function namesOf(
  players: readonly { name: string }[],
  language: string,
): string {
  return new Intl.ListFormat(language, { type: "conjunction" }).format(
    players.map(({ name }) => name),
  );
}

/** Whether a join ended with the player in the lobby, so that the next one can follow. */
export function seated(reply: PlayersReply | undefined): boolean {
  return (
    reply !== undefined &&
    !("error" in reply) &&
    reply.ok &&
    typeof reply.joined === "string"
  );
}

/** What a tile shows of an account. */
export interface Tile {
  /** The key that picks it, "1" to "9", or null. */
  key: string | null;
  /**
   * The chip of the player who plays, of an account that has to sign in again, of one
   * that the extension seated in the lobby that the page shows, or of one that waits for
   * the board, with its place in the line.
   */
  chip: { text: string; kind: "playing" | "warn" | "lobby" | "line" } | null;
  /** While the players line up: whether the account is in the line; null otherwise. */
  inLine: boolean | null;
  /**
   * The button below the tile that seats the account in the lobby, on a page with a
   * lobby, for a parked account, or null: "Join the lobby" for one that takes no seat
   * there yet, and the quieter "Join again" (`again`) for one that the extension seated,
   * since the host or Autodarts may have taken it out since. `label` is its name for a
   * screen reader, with the name of the account.
   */
  join: { text: string; label: string; again: boolean } | null;
  /**
   * The button below the tile of an account with a remembered password, while the tab
   * in front is the sign-in page of Autodarts, that fills in that page with its sign-in
   * (decision 0384), or null; `label` is its name for a screen reader, with the name of
   * the account.
   */
  fill: { text: string; label: string } | null;
  /**
   * The button "Sign in now" below the tile of an account that has to sign in again: a tap
   * signs the page out, which parks the player there, and the sign-in that follows is
   * saved by itself, as after "Add account". Null for every other tile, and on the sign-in
   * page of Autodarts. `label` is its name for a screen reader, with the name of the account.
   */
  signInNow: { text: string; label: string } | null;
  /**
   * The button below the tile of the player who plays, at a display with a manager PIN,
   * with which that player looks after their own account (decision 0018): "Protect with
   * a PIN" for the account that the view names as `protectable`, and "Remove my account"
   * for the one it names as `removable`, which asks for its PIN. `label` is its name for a screen reader:
   * its text and the name of the account, as the options page names its buttons. Null
   * for every other tile.
   */
  own: { text: string; label: string; kind: "protect" | "remove" } | null;
  /**
   * The chip "No board shared" below the tile of an account that, by the answers of the
   * board service, sees no board of a saved account (`unshared` of `state.ts`), as a link
   * to the help on sharing a board; `label` is its name for a screen reader, with the
   * name of the account. Null for every other tile, also when nothing is known.
   */
  unshared: { text: string; label: string } | null;
  /** In "Manage accounts": when the account last came on to play. */
  played: string | null;
  /** In "Manage accounts": when the renewal of the parked session last worked. */
  renewed: string | null;
  /** In "Manage accounts": since when the renewal fails, while the extension keeps trying. */
  failing: string | null;
  /** The text of the toggle that remembers or forgets the password. */
  toggle: string;
}

/** The own action of the player who plays on the tile of `profile`, as `Tile.own` says. */
function ownOf(
  profile: PlayerView,
  venue: PlayersView["venue"] | undefined,
  t: Translate,
): Tile["own"] {
  if (venue === undefined || !venue.manager || !profile.active) {
    return null;
  }
  let kind: "protect" | "remove";
  if (venue.protectable === profile.id) {
    kind = "protect";
  } else if (venue.removable === profile.id) {
    kind = "remove";
  } else {
    return null;
  }
  const text = kind === "protect" ? t("protectOwn") : t("removeOwn");
  return { text, label: `${text}: ${profile.name}`, kind };
}

/**
 * What the tile of an account shows, the `index`-th of the list. `lobby` is the lobby
 * that the page shows, from the view, or null on any other page, `venue` the venue
 * mode of the view, `signIn` whether the tab in front is the sign-in page, and `line` the
 * line at the board. While the players line up (`liningUp`), the chip of a tile is its place
 * alone.
 */
export function tileOf(
  profile: PlayerView,
  index: number,
  options: {
    numbered: boolean;
    now: number;
    language: string;
    t: Translate;
    lobby?: PlayersView["lobby"];
    venue?: PlayersView["venue"];
    signIn?: boolean;
    line?: Line;
    liningUp?: boolean;
  },
): Tile {
  const { t, language, lobby = null, line = NO_LINE } = options;
  const { liningUp = false } = options;
  let chip: Tile["chip"] = null;
  let join: Tile["join"] = null;
  if (profile.active) {
    chip = { text: t("playing"), kind: "playing" };
  } else if (profile.needsSignIn) {
    // Without a parked session, the account can't take a seat until it signs in again.
    chip = { text: t("needsSignIn"), kind: "warn" };
  } else if (lobby?.seated.includes(profile.id)) {
    // The chip says what the extension did, not what Autodarts shows now (`lobby.ts`):
    // a host may have taken the player out since. A join again reads the lobby first
    // and keeps a seat that the player still has.
    chip = { text: t("inLobby"), kind: "lobby" };
    join = {
      text: t("joinAgain"),
      label: t("joinAgainAs", profile.name),
      again: true,
    };
  } else if (lobby !== null) {
    join = {
      text: t("joinLobby"),
      label: t("joinLobbyAs", profile.name),
      again: false,
    };
  }
  const place = line.waiting.indexOf(profile.id) + 1;
  if (!profile.active && (liningUp || chip === null)) {
    chip =
      place > 0 ? { text: t("linePlace", String(place)), kind: "line" } : null;
  }
  return {
    key: options.numbered && index < 9 ? String(index + 1) : null,
    chip,
    inLine: liningUp ? place > 0 || line.on.includes(profile.id) : null,
    join,
    fill:
      options.signIn === true && profile.remembersPassword
        ? { text: t("fillSignIn"), label: t("fillSignInAs", profile.name) }
        : null,
    signInNow:
      profile.needsSignIn && !profile.active && options.signIn !== true
        ? { text: t("signInNow"), label: t("signInNowAs", profile.name) }
        : null,
    own: ownOf(profile, options.venue, t),
    unshared: profile.unshared
      ? {
          text: t("boardNotShared"),
          label: t("boardNotSharedAs", profile.name),
        }
      : null,
    played:
      profile.active || profile.lastPlayedAt === null
        ? null
        : t(
            "lastPlayed",
            renewedAgo(profile.lastPlayedAt, options.now, language),
          ),
    renewed:
      profile.renewedAt === null
        ? null
        : t("renewed", renewedAgo(profile.renewedAt, options.now, language)),
    failing:
      profile.renewalFailingSince === null
        ? null
        : t(
            "renewalFailing",
            failingSince(profile.renewalFailingSince, language),
          ),
    toggle: profile.remembersPassword
      ? t("forgetPassword")
      : t("rememberPassword"),
  };
}

/**
 * Whether the popup says that there is no account yet: with nothing else to show or
 * say, such as a message that every account is forgotten.
 */
export function showsEmpty(
  view: PlayersView,
  problem: string,
  status = "",
): boolean {
  return (
    view.profiles.length === 0 &&
    !view.unsaved &&
    !view.adding &&
    status === "" &&
    problem === ""
  );
}

/**
 * What the notice says while the extension waits for a sign-in on the page: whose it is, for
 * a player who has to sign in again, or that of any new player.
 */
export function addingText(
  { addingFor }: Pick<PlayersView, "addingFor">,
  t: Translate,
): string {
  return addingFor === null ? t("addingText") : t("addingFor", addingFor);
}

/**
 * What the players say below their heading when they opened by themselves, to ask who plays:
 * how the one who plays goes on, or null while none of the saved accounts does.
 */
export function stayText(
  { profiles }: Pick<PlayersView, "profiles">,
  t: Translate,
): string | null {
  const playing = profiles.find(({ active }) => active);
  return playing === undefined ? null : t("stillYou", playing.name);
}

/**
 * Whether the popup says, on the sign-in page of Autodarts, that it fills in that page
 * only with a remembered password: while accounts are saved and none remembers one, so
 * no tile offers "Fill in sign-in".
 */
export function showsFillHint(view: PlayersView): boolean {
  return (
    view.signIn &&
    view.profiles.length > 0 &&
    !view.profiles.some((profile) => profile.remembersPassword)
  );
}

/** Whether "Fill in sign-in" went through, after which the popup closes, to show the page. */
export function filledIn(reply: PlayersReply | undefined): boolean {
  return (
    reply !== undefined &&
    !("error" in reply) &&
    reply.ok &&
    typeof reply.filled === "string"
  );
}

/** "Manage accounts": whether it is open, and the manager PIN that opened it. */
export interface Manage {
  managing: boolean;
  managerPin: string | null;
}

/**
 * Whether a tap on "Manage accounts" has to ask the worker first: while a manager PIN
 * guards it, it opens only with that PIN.
 */
export function mustUnlock(manage: Manage, guarded: boolean): boolean {
  return !manage.managing && guarded && manage.managerPin === null;
}

/** "Manage accounts" after a tap: open or closed, and the manager PIN forgotten as it closes. */
export function toggled(manage: Manage): Manage {
  const managing = !manage.managing;
  return { managing, managerPin: managing ? manage.managerPin : null };
}
