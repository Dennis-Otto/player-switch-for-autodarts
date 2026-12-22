/**
 * What "Copy diagnostics" in "Manage accounts" puts into a bug report, read from all that
 * the service worker keeps; `diagnostics.ts` makes the text of it.
 */
import type { AccountDiagnosis, Diagnostics } from "../diagnostics.ts";
import { STATE_VERSION, toView } from "../state.ts";
import { UnknownStateError } from "../storage.ts";
import type { Context } from "./context.ts";

/**
 * What "Copy diagnostics" puts into a report: how each account stands, without its
 * name, the renewal, the switches of the venue mode, the settings and the last events.
 * Accounts of a newer version say so, as they are what a report then needs to know.
 */
export async function diagnose(context: Context): Promise<Diagnostics> {
  const { platform, journal, store, shared } = context;
  const [health, venue, settings, events] = await Promise.all([
    context.loadHealth(),
    context.loadVenue(),
    context.loadSettings(),
    journal.read(),
  ]);
  let format: Diagnostics["format"] = STATE_VERSION;
  let accounts: AccountDiagnosis[] = [];
  try {
    const state = await shared.queue(() => store.load());
    accounts = toView(state, false, platform.now()).profiles.map((profile) => ({
      playing: profile.active,
      needsSignIn: profile.needsSignIn,
      remembersPassword: profile.remembersPassword,
      renewalFailingSince: profile.renewalFailingSince,
      unshared: profile.unshared,
    }));
  } catch (error) {
    if (!(error instanceof UnknownStateError)) {
      throw error;
    }
    format = "unknown";
  }
  return {
    format,
    accounts,
    renewal: {
      lastRefreshAt: health.lastRefreshAt,
      lastAttemptAt: health.lastAttemptAt,
      suspectedChange: health.suspectedChange,
      requestRefused: health.requestRefused,
    },
    venue: {
      managerPin: venue.manager !== null,
      playerPins: Object.keys(venue.players).length,
      idleMinutes: venue.idleMinutes,
      houseAccount: venue.house !== null,
      guests: venue.guests.length,
      guestDays: venue.guestDays,
    },
    settings,
    events,
  };
}
