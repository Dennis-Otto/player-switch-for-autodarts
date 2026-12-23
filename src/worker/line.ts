/**
 * The line at the board, as the service worker keeps it in `chrome.storage.session`:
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
  parseLine,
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
  /** The line as it is, with the saved accounts alone. */
  of(profiles: Accounts["profiles"]): Promise<Line>;
  /** A player lines up at the end. */
  linesUp(id: string, accounts: Accounts): Promise<void>;
  /** A player leaves the line. */
  leaves(id: string, accounts: Accounts): Promise<void>;
  /** Everybody leaves the line. */
  empty(): Promise<void>;
  /** A switch brought `id` onto the page; `before` are the accounts as they were. */
  cameOn(id: string, before: Accounts): Promise<void>;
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
    const stored = await api.storage.session.get([LINE_KEY]);
    return among(
      parseLine(stored[LINE_KEY], platform.now()),
      profiles.map(({ id }) => id),
    );
  }

  const save = (line: Line): Promise<void> =>
    api.storage.session.set({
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
      load(profiles).catch((error: unknown) => {
        logFailure("reading the line at the board")(error);
        return NO_LINE;
      }),
    async linesUp(id, accounts) {
      const playing = await playerOf(accounts);
      await change(accounts, (line) => linesUp(line, id, playing));
    },
    leaves: (id, accounts) => change(accounts, (line) => leaves(line, id)),
    empty: () => queue(() => save(NO_LINE)),
    cameOn: (id, before) =>
      note(before, (line) => cameOn(line, id, before.activeId)),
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
