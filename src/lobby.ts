/**
 * Who took a seat in which lobby: the parked accounts that the extension seated in a
 * lobby of Autodarts Play (decision 0016), so that the popup and the switcher show
 * "In the lobby" on their tiles, where they showed "Join the lobby" before.
 *
 * The service worker keeps this record in `chrome.storage.session`, which the browser
 * empties as it closes, since a lobby lasts a match or two. It holds the ids of the
 * accounts and of the lobbies alone, never a token, and only for the last few lobbies.
 * It says what the extension did, not what Autodarts shows now: reading the lobby
 * again would need a fresh access token of each player, and so a renewal of every
 * parked session, each time the popup opens. So a seated tile offers "Join again" as
 * well, for a player whom the host or Autodarts took out of the lobby since: that join
 * reads the lobby first and asks for no second seat while the player still has one.
 *
 * A group mostly plays more than one match, each in a lobby of its own. So the record also
 * keeps who played on the page meanwhile, and the next lobby offers to seat the players of
 * the one before again, with one tap (`groupBefore`).
 */

/** The key of the record, in `chrome.storage.session`. */
export const SEATS_KEY = "lobbySeats";
/** How many lobbies the record keeps; the one used longest ago goes first. */
export const KEPT_LOBBIES = 8;

/** The accounts that took a seat in one lobby, in the order in which they took it. */
export interface LobbySeats {
  readonly lobby: string;
  readonly accounts: readonly string[];
  /** The account that played on the page as the last of them took a seat, or null. */
  readonly player: string | null;
}

/** The record of every lobby, the one used last at the end. */
export type Seats = readonly LobbySeats[];

const isString = (value: unknown): value is string => typeof value === "string";

/**
 * Reads the record as the storage gives it. Anything that isn't a record counts as
 * none, and an entry that isn't one is left out: the record only decides which button
 * a tile shows, so a broken one costs a tap at most.
 */
export function parseSeats(stored: unknown): Seats {
  if (!Array.isArray(stored)) {
    return [];
  }
  const seats: LobbySeats[] = [];
  for (const entry of stored as unknown[]) {
    if (entry === null || typeof entry !== "object") {
      continue;
    }
    const { lobby, accounts, player } = entry as Record<string, unknown>;
    if (
      isString(lobby) &&
      Array.isArray(accounts) &&
      accounts.every(isString)
    ) {
      seats.push({
        lobby,
        accounts: [...accounts],
        player: isString(player) ? player : null,
      });
    }
  }
  return seats.slice(-KEPT_LOBBIES);
}

/** The accounts that the record seats in a lobby, or none for a lobby it doesn't know. */
export function seatsIn(seats: Seats, lobby: string): readonly string[] {
  return seats.find((entry) => entry.lobby === lobby)?.accounts ?? [];
}

/**
 * The players at the display in the lobby before this one, whom a new lobby offers to seat
 * again: the one who played on the page then and those whom the extension seated, in that
 * order. None when the record knows of no other lobby.
 */
export function groupBefore(seats: Seats, lobby: string): readonly string[] {
  const before = seats.findLast((entry) => entry.lobby !== lobby);
  if (before === undefined) {
    return [];
  }
  const { player, accounts } = before;
  return player === null
    ? accounts
    : [player, ...accounts.filter((account) => account !== player)];
}

/**
 * The record once an account took a seat in a lobby while `player` played on the page:
 * that lobby moves to the end, and the one used longest ago goes once there are more than
 * `KEPT_LOBBIES`.
 */
export function withSeat(
  seats: Seats,
  lobby: string,
  account: string,
  player: string | null,
): Seats {
  const before = seatsIn(seats, lobby);
  const accounts = before.includes(account) ? before : [...before, account];
  return [
    ...seats.filter((entry) => entry.lobby !== lobby),
    { lobby, accounts, player },
  ].slice(-KEPT_LOBBIES);
}
