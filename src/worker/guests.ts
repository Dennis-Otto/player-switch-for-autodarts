/**
 * The accounts of guests that leave the display by themselves: those saved while a manager
 * PIN was set, once they haven't played for the days that the manager chose (decision
 * 0416). `venue.ts` decides who leaves; the renewal of the parked sessions looks before
 * each of its runs, at each start of a computer that was off and twice a day.
 */
import { removeByItself } from "../switch.ts";
import { forgetAccount, guestLeaves } from "../venue.ts";
import type { Context } from "./context.ts";

/**
 * Removes each guest whose days are over, with an end of their session at Autodarts; one
 * whose session Autodarts can't end now stays until the next look.
 */
export async function removeGuests(context: Context): Promise<void> {
  const { platform, shared, journal, loadVenue, changeVenue } = context;
  for (const id of (await loadVenue()).guests) {
    // What the manager set last counts, such as "Keep for good" a moment ago.
    const departure = await removeByItself(shared, id, async (account) =>
      guestLeaves(await loadVenue(), account, platform.now()),
    );
    if (departure === "removed") {
      await changeVenue((current) => forgetAccount(current, id));
    }
    if (departure !== "kept") {
      await journal.note({
        action: "guest",
        outcome: departure === "removed" ? "ok" : departure,
        status: null,
      });
    }
  }
}
