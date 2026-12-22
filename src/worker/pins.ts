/**
 * The PINs of the venue mode as the service worker checks them: the one of an account, at
 * a switch, a join and a sign-in, and the manager PIN, at every change in "Manage
 * accounts" and of the settings, so neither the popup nor the switcher can go around them.
 * `venue.ts` decides what guards what, and how many wrong PINs lock them all.
 */
import type { PinKind, PlayersRequest, Refusal } from "../messages.ts";
import { createQueue } from "../queue.ts";
import {
  checkPin,
  currentPinFor,
  hashPin,
  isPin,
  LOCKOUT_KEY,
  ownRemovalPin,
  type PinCheck,
  type PinHash,
  parseLockout,
  pinOf,
  protectsItself,
} from "../venue.ts";
import type { Context } from "./context.ts";

/**
 * The requests that change an account in "Manage accounts", and "unlock", with which
 * the popup or the switcher opens it: each needs the manager PIN while one is set,
 * apart from what a player does with their own account (see `refuseManaging`).
 */
const MANAGER_ACTIONS: ReadonlySet<string> = new Set([
  "unlock",
  "remember",
  "forgetPassword",
  "removeAccount",
  "protect",
  "forgetAll",
  "diagnostics",
]);

/** The checks of the PINs. */
export interface Pins {
  /**
   * Checks the PIN that a request carries against the hash that guards it: null when the
   * request may go on, or else the refusal, which asks for the PIN of the account
   * (`player`) or of the manager.
   */
  refuse(
    hash: PinHash | null,
    pin: unknown,
    kind: PinKind,
  ): Promise<Refusal | null>;
  /** The same for the PIN of an account, as before it plays. */
  refusePlayer(id: string, pin: unknown): Promise<Refusal | null>;
  /** The same for a request of "Manage accounts". */
  refuseManaging(message: PlayersRequest): Promise<Refusal | null>;
}

/** The hash of a new PIN, or null to take it away; undefined for a value that is no PIN. */
export async function newPin(
  pin: string | null,
): Promise<PinHash | null | undefined> {
  if (pin === null) {
    return null;
  }
  return isPin(pin) ? hashPin(pin) : undefined;
}

export function createPins(context: Context): Pins {
  const { api, platform, shared, store, loadVenue } = context;
  // The checks of a PIN with their count of wrong ones, each one at a time, so that two at
  // once try no PIN twice as fast.
  const pinQueue = createQueue();

  /**
   * Checks the PIN that a request carries against the hash that guards it, and keeps the
   * count of wrong PINs in the session storage, which outlives a sleep of the worker but
   * not a restart of the browser, and which the content script can't reach.
   */
  function guard(hash: PinHash | null, pin: unknown): Promise<PinCheck> {
    if (hash === null) {
      return Promise.resolve({ kind: "ok" });
    }
    return pinQueue(async () => {
      const stored = await api.storage.session.get([LOCKOUT_KEY]);
      const { check, lockout } = await checkPin(
        hash,
        pin,
        parseLockout(stored[LOCKOUT_KEY]),
        platform.now(),
      );
      await api.storage.session.set({ [LOCKOUT_KEY]: lockout });
      return check;
    });
  }

  /**
   * The answer to a request that a PIN guards and that carries none or a wrong one: the
   * popup and the switcher then ask for the PIN, of the account (`player`) or the
   * manager, and send the request again. After too many wrong PINs they only say how
   * long to wait.
   */
  function refusal(
    check: Exclude<PinCheck, { kind: "ok" }>,
    kind: PinKind,
  ): Refusal {
    return check.kind === "locked"
      ? { ok: false, reason: "locked", retryIn: check.retryInMs }
      : { ok: false, reason: "pin", pin: kind, wrong: check.kind === "wrong" };
  }

  async function refuse(
    hash: PinHash | null,
    pin: unknown,
    kind: PinKind,
  ): Promise<Refusal | null> {
    const check = await guard(hash, pin);
    return check.kind === "ok" ? null : refusal(check, kind);
  }

  /** The account that plays on the page, as the extension keeps it, or null. */
  async function playing(): Promise<string | null> {
    return (await shared.queue(() => store.load())).activeId;
  }

  /**
   * Whether a request of "Manage accounts" may go on: with the manager PIN while one is
   * set. A player looks after their own account without the manager (decision 0018):
   * the account that plays on the page gets a first PIN, and an account with a PIN goes
   * with that PIN, which counts towards the wrong PINs as at a switch. Answers the
   * refusal, or null when the request may go on.
   */
  async function refuseManaging(
    message: PlayersRequest,
  ): Promise<Refusal | null> {
    if (!MANAGER_ACTIONS.has(message.action)) {
      return null;
    }
    const venue = await loadVenue();
    if (
      message.action === "protect" &&
      protectsItself(venue, message.id, await playing())
    ) {
      return null;
    }
    // A request with the manager PIN, as from "Manage accounts", is the manager's.
    const own =
      message.action === "removeAccount" && message.managerPin === undefined
        ? ownRemovalPin(venue, message.id)
        : null;
    const refused =
      own === null
        ? await refuse(venue.manager, message.managerPin, "manager")
        : await refuse(own, message.pin, "player");
    // A PIN that the account has changes only with itself, unless the manager PIN set it
    // (decision 0019).
    return refused === null && message.action === "protect"
      ? refuse(currentPinFor(venue, message.id), message.pin, "player")
      : refused;
  }

  return {
    refuse,
    refusePlayer: async (id, pin) =>
      refuse(pinOf(await loadVenue(), id), pin, "player"),
    refuseManaging,
  };
}
