/**
 * Who took a seat in which lobby, as the service worker notes it in
 * `chrome.storage.session` (`lobby.ts`), so that the tiles of the accounts seated there
 * say "In the lobby" and offer "Join again".
 */
import { parseSeats, SEATS_KEY, seatsIn, withSeat } from "../lobby.ts";
import { createQueue } from "../queue.ts";
import type { Context } from "./context.ts";

/** The record of the seats. */
export interface SeatRecord {
  /** Notes that an account sits in a lobby now, for "In the lobby" on its tile. */
  note(lobby: string, id: string): Promise<void>;
  /** The accounts that the extension seated in a lobby. */
  in(lobby: string): Promise<readonly string[]>;
}

export function createSeats({ api, logFailure }: Context): SeatRecord {
  // One change at a time, so that two joins at once both stay in the record.
  const seatQueue = createQueue();

  async function loadSeats() {
    const stored = await api.storage.session.get([SEATS_KEY]);
    return parseSeats(stored[SEATS_KEY]);
  }

  return {
    note: (lobby, id) =>
      seatQueue(async () => {
        const seats = withSeat(await loadSeats(), lobby, id);
        await api.storage.session.set({ [SEATS_KEY]: seats });
      }),
    async in(lobby) {
      // A record that can't be read costs a tap at most: the tiles offer the join again,
      // which keeps a seat that the account already has, and the view still lists them.
      const seats = await loadSeats().catch((error: unknown) => {
        logFailure("reading the seats in the lobby")(error);
        return [];
      });
      return seatsIn(seats, lobby);
    },
  };
}
