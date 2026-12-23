/**
 * The venue mode, for a display in a club or a pub, where not everyone at the board
 * knows everyone else: a manager PIN that guards "Manage accounts" and the settings, a
 * PIN for each account that wants one, asked before a switch to it and with which its
 * player looks after the account without the manager (decision 0018), and the return to a
 * house account, or a sign-out, after a break without input on the Autodarts page. The
 * accounts of guests leave the display by themselves after some days without a game, when
 * the manager wants them to (decision 0416).
 * Everything is off until a person turns it on, on the options page.
 *
 * A PIN is a lock for the people at the display, not a protection against someone who
 * can use the computer: the extension keeps only a salted PBKDF2 hash of it, never the
 * PIN itself, but four digits are quickly tried by a program that reads the profile of
 * the browser (see docs/security.md). At the display, five wrong PINs in a row lock the
 * PINs for a minute.
 *
 * The service worker imports this file from lib/ and passes in the clock and what the
 * Autodarts tabs show; nothing here reaches the storage or the page. The hashing is
 * WebCrypto, `globalThis.crypto`, in the browser and in Node alike.
 */
import { fromBase64, toBase64 } from "./vault.ts";

/** The key under which the extension keeps the settings of the venue mode in its storage. */
export const VENUE_KEY = "venue";
/** The key of the wrong PINs in a row, in `chrome.storage.session`: see `Lockout`. */
export const LOCKOUT_KEY = "venueLockout";
/** The key of the last input on the Autodarts page, in `chrome.storage.session`. */
export const ACTIVITY_KEY = "venueActivity";
/**
 * The key of the notice before a return, in `chrome.storage.session`: when the display said
 * that it returns in a minute, until someone uses it.
 */
export const NOTICE_KEY = "venueNotice";

/** A PIN has 4 to 8 digits; the options page asks for 4 by default. */
export const PIN_PATTERN = /^\d{4,8}$/;
/** The rounds of PBKDF2 with SHA-256, as OWASP recommends them for 2023 and later. */
export const PBKDF2_ITERATIONS = 600_000;
/** The most rounds that a stored hash may ask for, so a broken value can't hold up a check. */
export const MAX_ITERATIONS = 10_000_000;
/** The bytes of the random salt of each PIN. */
export const SALT_BYTES = 16;
/** The bytes of the hash. */
export const HASH_BYTES = 32;

/**
 * The breaks after which the display returns, or asks who plays (`ask.ts`), in minutes, as
 * the options page offers them.
 */
export const IDLE_MINUTES: readonly number[] = [5, 10, 15, 30, 60];

/** After how many days without a game a guest leaves, as the options page offers them. */
export const GUEST_DAYS: readonly number[] = [3, 7, 14, 30, 90];

/**
 * How many times the set break a lobby that waits for players holds the display: long
 * enough for an opponent or the rest of a group to join without a tap, but not for ever,
 * so a lobby that everyone walked away from still returns the display.
 */
export const LOBBY_STRETCH = 3;

/**
 * How long a notice stands at least before the display returns: the worker looks once a
 * minute, so the next look but a few seconds.
 */
export const NOTICE_MS = 45_000;

/** How many wrong PINs in a row lock the PINs, and for how long. */
export const MAX_FAILURES = 5;
export const LOCKOUT_MS = 60_000;

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** A PIN as the extension keeps it: a salted hash, and the rounds that made it. */
export interface PinHash {
  salt: string;
  hash: string;
  iterations: number;
}

/** What a person set for the venue mode. */
export interface Venue {
  /** The manager PIN, which guards "Manage accounts" and the settings; null when none is set. */
  manager: PinHash | null;
  /** The PIN of each account that has one, by the id of the account. */
  players: Readonly<Record<string, PinHash>>;
  /** After how many minutes without input the display returns; null when it never does. */
  idleMinutes: number | null;
  /** The account that the display returns to, or null when it signs out instead. */
  house: string | null;
  /**
   * The accounts that were saved at the display while a manager PIN was set, and that
   * the manager hasn't taken on since (decision 0018): only their players give them a
   * first PIN without the manager.
   */
  guests: readonly string[];
  /** After how many days without a game a guest leaves the display; null when none does. */
  guestDays: number | null;
  /**
   * When the manager last set those days, in milliseconds, or null: they count from then
   * at the earliest, so that a slip of the finger removes nobody at once.
   */
  guestDaysSetAt: number | null;
  /**
   * The accounts whose PIN was set while the manager PIN guarded the display, since that
   * manager PIN was first set: the manager PIN changes or takes away only these. Every
   * other PIN, such as one set while no manager PIN was set, changes and goes only with
   * itself, so that it holds by itself (decision 0019).
   */
  managed: readonly string[];
}

/** The venue mode is off until a person turns it on. */
export const NO_VENUE: Venue = {
  manager: null,
  players: {},
  idleMinutes: null,
  house: null,
  guests: [],
  guestDays: null,
  guestDaysSetAt: null,
  managed: [],
};

/** Whether a value is a PIN: 4 to 8 digits. */
export function isPin(value: unknown): value is string {
  return typeof value === "string" && PIN_PATTERN.test(value);
}

const encoder = new TextEncoder();

async function derive(
  pin: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
  crypto: Crypto,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(pin),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    key,
    HASH_BYTES * 8,
  );
  return new Uint8Array(bits);
}

/** Makes the hash of a PIN, with a salt of its own. Fails for a value that is no PIN. */
export async function hashPin(
  pin: string,
  crypto: Crypto = globalThis.crypto,
  iterations: number = PBKDF2_ITERATIONS,
): Promise<PinHash> {
  if (!isPin(pin)) {
    throw new RangeError("A PIN has 4 to 8 digits.");
  }
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const hash = await derive(pin, salt, iterations, crypto);
  return { salt: toBase64(salt), hash: toBase64(hash), iterations };
}

/** Compares two hashes of the same length in a time that doesn't tell how many bytes agree. */
function same(a: Uint8Array, b: Uint8Array): boolean {
  return (
    a.reduce(
      (difference, byte, index) => difference | (byte ^ (b[index] as number)),
      0,
    ) === 0
  );
}

/** Whether a value is the PIN of a hash. */
export async function verifyPin(
  pin: unknown,
  stored: PinHash,
  crypto: Crypto = globalThis.crypto,
): Promise<boolean> {
  const salt = fromBase64(stored.salt);
  const hash = fromBase64(stored.hash);
  if (!isPin(pin) || salt === null || hash?.length !== HASH_BYTES) {
    return false;
  }
  return same(await derive(pin, salt, stored.iterations, crypto), hash);
}

/** A stored hash, or null when the value is none, such as one that was changed by hand. */
export function parsePinHash(value: unknown): PinHash | null {
  if (value === null || typeof value !== "object") {
    return null;
  }
  const { salt, hash, iterations } = value as Record<string, unknown>;
  if (
    typeof salt !== "string" ||
    typeof hash !== "string" ||
    fromBase64(salt) === null ||
    fromBase64(hash)?.length !== HASH_BYTES ||
    typeof iterations !== "number" ||
    !Number.isInteger(iterations) ||
    iterations < 1 ||
    iterations > MAX_ITERATIONS
  ) {
    return null;
  }
  return { salt, hash, iterations };
}

/**
 * Reads the stored settings of the venue mode, and takes the default for each one that
 * is missing or that it doesn't know, such as one an older or newer version wrote.
 */
export function parseVenue(stored: unknown): Venue {
  if (stored === null || typeof stored !== "object") {
    return NO_VENUE;
  }
  const {
    manager,
    players,
    idleMinutes,
    house,
    guests,
    guestDays,
    guestDaysSetAt,
    managed,
  } = stored as Record<string, unknown>;
  const pins: Record<string, PinHash> = {};
  if (players !== null && typeof players === "object") {
    for (const [id, value] of Object.entries(players)) {
      const pin = parsePinHash(value);
      if (pin !== null) {
        pins[id] = pin;
      }
    }
  }
  const guard = parsePinHash(manager);
  // Days without the time they were set at count from no known moment: nobody leaves.
  const setAt = parseActivity(guestDaysSetAt);
  const days = setAt === null ? null : offered(guestDays, GUEST_DAYS);
  return {
    manager: guard,
    players: pins,
    idleMinutes: offered(idleMinutes, IDLE_MINUTES),
    house: typeof house === "string" && house !== "" ? house : null,
    guests: ids(guests),
    guestDays: days,
    guestDaysSetAt: days === null ? null : setAt,
    // Settings of a version before decision 0019 note no such accounts: their manager
    // PIN changed every PIN, as it still does for the PINs that it set.
    managed: Array.isArray(managed)
      ? ids(managed)
      : guard === null
        ? []
        : Object.keys(pins),
  };
}

/** A number of those that the options page offers, or null for anything else. */
export function offered(
  value: unknown,
  choices: readonly number[],
): number | null {
  return typeof value === "number" && choices.includes(value) ? value : null;
}

/** The ids of accounts that a stored list holds, without what isn't one. */
function ids(stored: unknown): string[] {
  return Array.isArray(stored)
    ? stored.filter((id: unknown): id is string => typeof id === "string")
    : [];
}

/**
 * Sets the manager PIN, or takes it away with null. Without a manager PIN, nobody is a
 * guest, and none leaves by themselves: the accounts saved until then were saved while
 * anyone could manage them. A
 * first manager PIN, which anyone at the display may set, and taking it away leave the
 * manager no PIN of a player to change: only a new manager PIN, which the one before
 * opened, keeps those that it set (decision 0019).
 */
export function setManagerPin(venue: Venue, pin: PinHash | null): Venue {
  if (pin === null) {
    return {
      ...venue,
      manager: pin,
      guests: [],
      guestDays: null,
      guestDaysSetAt: null,
      managed: [],
    };
  }
  return venue.manager === null
    ? { ...venue, manager: pin, managed: [] }
    : { ...venue, manager: pin };
}

/**
 * Notes the accounts `ids`, just saved at the display, as guests, while a manager PIN is
 * set; without one, nothing changes.
 */
export function addGuests(venue: Venue, ids: readonly string[]): Venue {
  const added = ids.filter((id) => !venue.guests.includes(id));
  return venue.manager === null || added.length === 0
    ? venue
    : { ...venue, guests: [...venue.guests, ...added] };
}

/**
 * Takes an account off the guests: the manager took it on with "Keep for good", or by
 * setting or clearing its PIN under "PINs of the players", or it was removed.
 */
export function forgetGuest(venue: Venue, id: string): Venue {
  return venue.guests.includes(id)
    ? { ...venue, guests: venue.guests.filter((guest) => guest !== id) }
    : venue;
}

/**
 * Sets the PIN of an account, or takes it away with null. A PIN set while a manager PIN
 * guards the display is one that the manager PIN may change later; any other is not.
 */
export function setPlayerPin(
  venue: Venue,
  id: string,
  pin: PinHash | null,
): Venue {
  const players = { ...venue.players };
  const managed = venue.managed.filter((other) => other !== id);
  if (pin === null) {
    delete players[id];
  } else {
    players[id] = pin;
    if (venue.manager !== null) {
      managed.push(id);
    }
  }
  return { ...venue, players, managed };
}

/**
 * Sets the return after a break: after how many minutes, of those the options page
 * offers, or never with null, and to which account, or a sign-out with null. A value
 * that the options page doesn't offer turns the return off.
 */
export function setIdle(venue: Venue, minutes: unknown, house: unknown): Venue {
  return {
    ...venue,
    idleMinutes: offered(minutes, IDLE_MINUTES),
    house: typeof house === "string" && house !== "" ? house : null,
  };
}

/**
 * Sets after how many days without a game a guest leaves the display, of those the
 * options page offers, or never with null or any other value. Only a display with a
 * manager PIN knows who is a guest.
 */
export function setGuestDays(venue: Venue, days: unknown, now: number): Venue {
  const guestDays = venue.manager === null ? null : offered(days, GUEST_DAYS);
  return {
    ...venue,
    guestDays,
    guestDaysSetAt: guestDays === null ? null : now,
  };
}

/**
 * Whether an account is a guest's who leaves the display now: it hasn't played for the
 * days that the manager set, which count from the last game, and from when the manager
 * set them at the earliest. The house account never leaves.
 */
export function guestLeaves(
  venue: Venue,
  account: { readonly id: string; readonly lastPlayedAt: number | null },
  now: number,
): boolean {
  const { guestDays, guestDaysSetAt } = venue;
  return (
    guestDays !== null &&
    guestDaysSetAt !== null &&
    venue.guests.includes(account.id) &&
    venue.house !== account.id &&
    now - Math.max(account.lastPlayedAt ?? 0, guestDaysSetAt) >= guestDays * DAY
  );
}

/**
 * Forgets what the venue mode keeps of a removed account: its PIN, it as a guest, and it
 * as the house account.
 */
export function forgetAccount(venue: Venue, id: string): Venue {
  const without = forgetGuest(setPlayerPin(venue, id, null), id);
  return venue.house === id ? { ...without, house: null } : without;
}

/** Whether the venue mode returns the display after a break. */
export function returnsAfterBreak(venue: Venue): boolean {
  return venue.idleMinutes !== null;
}

/** The PIN that guards a switch to an account, or null when it has none. */
export function pinOf(venue: Venue, id: unknown): PinHash | null {
  return typeof id === "string" && Object.hasOwn(venue.players, id)
    ? (venue.players[id] as PinHash)
    : null;
}

/**
 * Whether the player of the account `id` may give it a PIN of their own, without the
 * manager PIN (decision 0018): while a manager PIN is set, for a guest account, one that
 * was saved at the display while the manager PIN was set, while it plays on the page
 * (`playing`, or null when none does) and only while it has no PIN, so that nobody
 * replaces the PIN of another. An account that the manager keeps, such as one saved
 * before the manager PIN, never gets a PIN from whoever plays under it at the moment:
 * with that PIN, they could remove it. The house account is the manager's as well.
 */
export function protectsItself(
  venue: Venue,
  id: string,
  playing: string | null,
): boolean {
  return (
    venue.manager !== null &&
    id === playing &&
    pinOf(venue, id) === null &&
    venue.guests.includes(id) &&
    venue.house !== id
  );
}

/**
 * The PIN with which a player removes their own account without the manager PIN
 * (decision 0018): the PIN of the account, while a manager PIN is set. Null when the
 * account has none, is the house account, which belongs to the manager, or no manager
 * PIN is set: the removal then takes the manager PIN, as every change of "Manage
 * accounts" does.
 */
export function ownRemovalPin(venue: Venue, id: string): PinHash | null {
  return venue.manager === null || venue.house === id ? null : pinOf(venue, id);
}

/**
 * The PIN that a change of the PIN of the account `id`, or taking it away, asks for
 * besides the manager PIN (decision 0019): the PIN that the account has, unless the
 * manager PIN that guards the display now set it (`managed`). Null when the account has
 * none, since a first PIN asks for no other, or when the manager PIN, which the request
 * then carries, may change it. So a player PIN holds by itself, also without a manager
 * PIN, and a manager PIN that someone sets later doesn't open it.
 */
export function currentPinFor(venue: Venue, id: string): PinHash | null {
  return venue.manager !== null && venue.managed.includes(id)
    ? null
    : pinOf(venue, id);
}

/** The time of the last input on the page as the worker keeps it, or null when it has none. */
export function parseActivity(stored: unknown): number | null {
  return typeof stored === "number" && Number.isFinite(stored) ? stored : null;
}

/** Marks each account of a view that asks for a PIN, without the hash. */
export function withPins<Profile extends { id: string }>(
  profiles: readonly Profile[],
  venue: Venue,
): (Profile & { pin: boolean })[] {
  return profiles.map((profile) => ({
    ...profile,
    pin: pinOf(venue, profile.id) !== null,
  }));
}

/**
 * The wrong PINs in a row, the time of the last one, and until when the PINs are
 * locked after too many. The row is shared by every PIN of the display and ends only
 * when a minute passes without a wrong PIN, not with a right one: otherwise a person
 * with a PIN of their own could clear the count between guesses at another PIN.
 */
export interface Lockout {
  failures: number;
  last: number;
  until: number;
}

export const NO_LOCKOUT: Lockout = { failures: 0, last: 0, until: 0 };

/** Reads the stored lockout; anything it doesn't know counts as none. */
export function parseLockout(stored: unknown): Lockout {
  if (stored === null || typeof stored !== "object") {
    return NO_LOCKOUT;
  }
  const { failures, last, until } = stored as Record<string, unknown>;
  return {
    failures:
      typeof failures === "number" && Number.isInteger(failures) && failures > 0
        ? failures
        : 0,
    last: typeof last === "number" && Number.isFinite(last) ? last : 0,
    until: typeof until === "number" && Number.isFinite(until) ? until : 0,
  };
}

/** How the check of a PIN came out. */
export type PinCheck =
  | { kind: "ok" }
  /** The request carries no PIN: the person is asked for it. */
  | { kind: "ask" }
  /** The PIN is wrong; the person may try again. */
  | { kind: "wrong" }
  /** Too many wrong PINs in a row: no PIN is checked for a while. */
  | { kind: "locked"; retryInMs: number };

/**
 * Checks the PIN that a request carries against the hash that guards it, and counts the
 * wrong ones: the fifth in a row locks every PIN for a minute. A right PIN passes but
 * leaves the count alone; the row ends a minute after its last wrong PIN. A request that
 * nothing guards passes, and one that carries no PIN asks for it, either without a check
 * or a count. A clock that went back starts the minute of a lock again: it would last
 * until the clock catches up otherwise.
 */
export async function checkPin(
  guard: PinHash | null,
  pin: unknown,
  lockout: Lockout,
  now: number,
  crypto: Crypto = globalThis.crypto,
): Promise<{ check: PinCheck; lockout: Lockout }> {
  if (guard === null) {
    return { check: { kind: "ok" }, lockout };
  }
  const locked = lockout.until - now;
  if (locked > LOCKOUT_MS) {
    return {
      check: { kind: "locked", retryInMs: LOCKOUT_MS },
      lockout: { failures: 0, last: now, until: now + LOCKOUT_MS },
    };
  }
  if (locked > 0) {
    return { check: { kind: "locked", retryInMs: locked }, lockout };
  }
  if (pin === undefined || pin === null) {
    return { check: { kind: "ask" }, lockout };
  }
  if (await verifyPin(pin, guard, crypto)) {
    return { check: { kind: "ok" }, lockout };
  }
  const row = now - lockout.last < LOCKOUT_MS ? lockout.failures : 0;
  const failures = row + 1;
  if (failures >= MAX_FAILURES) {
    return {
      check: { kind: "locked", retryInMs: LOCKOUT_MS },
      lockout: { failures: 0, last: now, until: now + LOCKOUT_MS },
    };
  }
  return {
    check: { kind: "wrong" },
    lockout: { failures, last: now, until: 0 },
  };
}

/** What the return after a break needs to know of each account. */
export interface IdleAccount {
  id: string;
  active: boolean;
  needsSignIn: boolean;
}

/** What the display shows when the worker looks whether a break is over. */
export interface IdleInput {
  venue: Venue;
  profiles: readonly IdleAccount[];
  /** The page holds a session that no saved account keeps. */
  unsaved: boolean;
  /** The last input on the Autodarts page, or null when the worker knows of none yet. */
  lastActivity: number | null;
  /** When the display said that it returns in a minute, or null when it didn't. */
  noticedAt: number | null;
  now: number;
  /** A match runs in an Autodarts tab. */
  matchRunning: boolean;
  /** An Autodarts tab shows a lobby, which waits for players to join. */
  lobbyOpen: boolean;
}

/** What to do now. */
export type IdleStep =
  /** The venue mode doesn't return the display. */
  | { kind: "off" }
  /** A match runs: it never ends by a return, and counts as input. */
  | { kind: "match" }
  /** The break isn't long enough yet, or the notice stands too short a time. */
  | { kind: "wait" }
  /**
   * The break is over in a minute: the display says so, and where it returns to, the
   * account `house`, or null for a sign-out. Whoever is still there has a minute to say so.
   */
  | { kind: "notice"; house: string | null }
  /** The display is where it returns to already. */
  | { kind: "home" }
  /** Switch to the house account, which parks the session of the player before. */
  | { kind: "switch"; id: string }
  /** Sign the page out, which parks the session of the player before. */
  | { kind: "signout" };

/**
 * The time of the last input at the display, from which a break counts. A match that runs
 * counts as input, so a break starts only once the match has ended. With no input known
 * yet, as after a restart of the browser, the break starts now, and so it does when the
 * clock went back behind the last input.
 */
export function lastInput({
  lastActivity,
  now,
  matchRunning,
}: Pick<IdleInput, "lastActivity" | "now" | "matchRunning">): number {
  return matchRunning ? now : Math.min(lastActivity ?? now, now);
}

/**
 * How long a break of so many minutes lasts, in milliseconds. A lobby that waits for
 * players stretches it to `LOBBY_STRETCH` times its length, so that nobody has to tap the
 * screen while an opponent joins, and a lobby left alone still ends it.
 */
export function breakLasts(minutes: number, lobbyOpen: boolean): number {
  return minutes * (lobbyOpen ? LOBBY_STRETCH : 1) * MINUTE;
}

/**
 * Decides, each time the worker looks, whether the break on the display is over and
 * where it returns to, and gives the time of the last input to keep (`lastInput`). A match
 * that runs is never interrupted. A house account that has to sign in again can't take over the
 * page, so the page signs out instead.
 *
 * No return comes without a notice a minute before: at the look before the break is over,
 * or, when a computer slept through that one or a lobby closed, at the first look after it.
 * An input takes the notice back, and the next break has one of its own.
 */
export function idleTick(input: IdleInput): {
  step: IdleStep;
  lastActivity: number;
} {
  const { venue, profiles, unsaved, now } = input;
  const lastActivity = lastInput(input);
  if (venue.idleMinutes === null) {
    return { step: { kind: "off" }, lastActivity };
  }
  if (input.matchRunning) {
    return { step: { kind: "match" }, lastActivity };
  }
  const left =
    lastActivity + breakLasts(venue.idleMinutes, input.lobbyOpen) - now;
  if (left > MINUTE) {
    return { step: { kind: "wait" }, lastActivity };
  }
  const house = profiles.find(
    (profile) => profile.id === venue.house && !profile.needsSignIn,
  );
  const someone = unsaved || profiles.some((profile) => profile.active);
  if (house === undefined ? !someone : house.active) {
    return { step: { kind: left > 0 ? "wait" : "home" }, lastActivity };
  }
  const { noticedAt } = input;
  if (noticedAt === null || noticedAt < lastActivity || noticedAt > now) {
    return {
      step: { kind: "notice", house: house?.id ?? null },
      lastActivity,
    };
  }
  if (left > 0 || now - noticedAt < NOTICE_MS) {
    return { step: { kind: "wait" }, lastActivity };
  }
  return {
    step:
      house === undefined
        ? { kind: "signout" }
        : { kind: "switch", id: house.id },
    lastActivity,
  };
}
