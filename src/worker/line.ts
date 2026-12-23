/**
 * The line at the board, as the service worker keeps it in `chrome.storage.local`:
 * `line.ts` says how it moves, and this file stores it. A line that can't be read or
 * written costs a tap at most and never holds up a switch or a seat.
 */
import {
  among,
  cameOn,
  isEmpty,
  LINE_KEY,
  type Line,
  leaves,
  linesUp,
  NO_LINE,
  namedIn,
  parseLine,
  staysOn,
  tookSeat,
} from "../line.ts";
import { createQueue } from "../queue.ts";
import type { State } from "../state.ts";
import type { Context } from "./context.ts";

/** The saved accounts and the one that plays on the page, as far as the line needs them. */
type Accounts = Pick<State, "activeId"> & {
  readonly profiles: readonly { readonly id: string }[];
};

/** The line at the board. */
export interface LineRecord {
  /**
   * The line as it is, with the saved accounts alone. What another evening or an account
   * that is gone left in the storage goes from there as well.
   */
  of(profiles: Accounts["profiles"]): Promise<Line>;
  /** A player lines up at the end. */
  linesUp(id: string, accounts: Accounts): Promise<void>;
  /** A player leaves the line. */
  leaves(id: string, accounts: Accounts): Promise<void>;
  /** A player who came on last plays the next match as well, or doesn't after all. */
  staysOn(id: string, stays: boolean, accounts: Accounts): Promise<void>;
  /** Everybody leaves the line. */
  empty(): Promise<void>;
  /** A switch brought `id` onto the page; `before` are the accounts as they were. */
  cameOn(id: string, before: Accounts): Promise<void>;
  /**
   * `id` signed in on the page, where `before` played until then, such as the next player
   * whose session had ended: that is their turn just the same.
   */
  signedIn(
    id: string,
    saved: { readonly state: Accounts; readonly before: string | null },
  ): Promise<void>;
  /** `id` took a seat in the lobby of the display, where the accounts of `seated` sit. */
  tookSeat(
    id: string,
    accounts: Accounts,
    seated: readonly string[],
  ): Promise<void>;
}

export function createLine(context: Context): LineRecord {
  const { api, platform, logFailure } = context;
  // One change at a time, so that two taps at once both count.
  const queue = createQueue();

  async function load(profiles: Accounts["profiles"]): Promise<Line> {
    const { [LINE_KEY]: stored } = await api.storage.local.get([LINE_KEY]);
    const line = among(
      parseLine(stored, platform.now()),
      profiles.map(({ id }) => id),
    );
    if (isEmpty(line) && namedIn(stored) > 0) {
      await empty();
    } else if (namedIn(line) < namedIn(stored)) {
      // Not a change of the players: the line lasts no longer for it.
      await api.storage.local.set({
        [LINE_KEY]: { ...(stored as object), ...line },
      });
    }
    return line;
  }

  const empty = (): Promise<void> => api.storage.local.remove([LINE_KEY]);

  const save = (line: Line): Promise<void> =>
    isEmpty(line)
      ? empty()
      : api.storage.local.set({
          [LINE_KEY]: { ...line, changedAt: platform.now() },
        });

  const change = (
    { profiles }: Accounts,
    next: (line: Line) => Line,
  ): Promise<void> => queue(async () => save(next(await load(profiles))));

  // A switch and a seat have happened already: the line only notes them, if there is one.
  const note = (
    { profiles }: Accounts,
    next: (line: Line) => Line,
  ): Promise<void> =>
    queue(async () => {
      const line = await load(profiles);
      if (!isEmpty(line)) {
        await save(next(line));
      }
    }).catch(logFailure("moving the line at the board"));

  /**
   * The one who plays on the page, if the line is for them too: the house account of the
   * venue mode only keeps the display between two players.
   */
  async function playerOf({ activeId }: Accounts): Promise<string | null> {
    return (await context.loadVenue()).house === activeId ? null : activeId;
  }

  return {
    of: (profiles) =>
      queue(() => load(profiles)).catch((error: unknown) => {
        logFailure("reading the line at the board")(error);
        return NO_LINE;
      }),
    async linesUp(id, accounts) {
      const playing = await playerOf(accounts);
      await change(accounts, (line) => linesUp(line, id, playing));
    },
    leaves: (id, accounts) => change(accounts, (line) => leaves(line, id)),
    staysOn: (id, stays, accounts) =>
      change(accounts, (line) => staysOn(line, id, stays)),
    empty: () => queue(empty),
    cameOn: (id, before) =>
      note(before, (line) => cameOn(line, id, before.activeId)),
    signedIn: (id, { state, before }) =>
      note(state, (line) => cameOn(line, id, before)),
    tookSeat: (id, accounts, seated) =>
      note(accounts, (line) =>
        tookSeat(
          line,
          id,
          accounts.activeId === null ? seated : [accounts.activeId, ...seated],
        ),
      ),
  };
}
