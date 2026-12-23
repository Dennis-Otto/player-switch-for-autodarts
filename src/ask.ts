/**
 * "Ask who's playing": after a break, the players open by themselves on the Autodarts page,
 * so that the next one doesn't play on under the account of the one before
 * (decision 0434). It is off until a person turns it on, on the options page.
 *
 * It changes no account: a tap on the player who plays goes on as before, and the match, the
 * lobby and the last input count as for the return of the venue mode (`venue.ts`), which
 * goes its own way beside it.
 */
import { breakLasts } from "./venue.ts";

/** The key of the time at which the page last asked, in `chrome.storage.session`. */
export const ASKED_KEY = "askedAt";

/** What the question needs to know of the display. */
export interface AskInput {
  /** After how many minutes without input the page asks; null when it never does. */
  readonly minutes: number | null;
  /** Whether there is anybody else to choose than the one who plays. */
  readonly others: boolean;
  /** The last input at the display, as `lastInput` of `venue.ts` has it. */
  readonly lastActivity: number;
  /** When the page last asked, or null when it didn't. */
  readonly askedAt: number | null;
  readonly now: number;
  /** A match runs in an Autodarts tab. */
  readonly matchRunning: boolean;
  /** An Autodarts tab shows a lobby, which waits for players to join. */
  readonly lobbyOpen: boolean;
}

/**
 * Whether the page asks now who plays: once the break is over, once for each break, and
 * never during a match. A question of a time still to come, from a clock that went back,
 * counts as none.
 */
export function asksNow(input: AskInput): boolean {
  const { minutes, lastActivity, askedAt, now } = input;
  return (
    minutes !== null &&
    input.others &&
    !input.matchRunning &&
    now - lastActivity >= breakLasts(minutes, input.lobbyOpen) &&
    (askedAt === null || askedAt < lastActivity || askedAt > now)
  );
}
