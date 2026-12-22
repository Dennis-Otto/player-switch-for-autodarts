/**
 * The renewal of the parked sessions in the background: its alarm, a run of it with the
 * record of how it went, and the check at each start of the service worker that it keeps
 * running. `health.ts` decides when the next run is due.
 */
import { renewalNote } from "../diagnostics.ts";
import {
  nextRunAt,
  planStart,
  REFRESH_PERIOD_MINUTES,
  recordRun,
} from "../health.ts";
import { refreshParked } from "../switch.ts";
import { type Context, HEALTH_KEY } from "./context.ts";
import { removeGuests } from "./guests.ts";

/** The alarm that wakes the service worker for the next run. */
export const REFRESH_ALARM = "refresh-parked";

/** The renewal of the parked sessions. */
export interface Renewal {
  /** Renews the parked sessions; a run that is on its way already counts for this one. */
  run(): Promise<void>;
  /** The check of this start of the worker: sets a missing alarm and catches up a missed run. */
  check(): Promise<void>;
}

export function createRenewal(context: Context): Renewal {
  const { api, platform, journal, loadHealth, logFailure } = context;

  function scheduleRefresh(when: number): Promise<void> {
    return api.alarms.create(REFRESH_ALARM, {
      when,
      periodInMinutes: REFRESH_PERIOD_MINUTES,
    });
  }

  // The run that is on its way, so that the alarm and a start that catches up share one.
  let refreshing: Promise<void> | null = null;

  /**
   * Renews the parked sessions and records how that went: the time, for the catch-up
   * after a restart, and whether Autodarts turned everyone away. Then it sets the alarm
   * for the next run, soon when Autodarts could not be reached for an account. A guest
   * whose days are over leaves first, so that no session is renewed for them once more.
   */
  function refresh(): Promise<void> {
    refreshing ??= (async () => {
      try {
        await removeGuests(context).catch(
          logFailure("removing the guests who no longer play"),
        );
        const run = await refreshParked(context.anyPage());
        const now = platform.now();
        await api.storage.local.set({
          [HEALTH_KEY]: recordRun(await loadHealth(), run, now),
        });
        await journal.note(renewalNote(run));
        await scheduleRefresh(nextRunAt(run, now));
      } finally {
        refreshing = null;
      }
    })();
    return refreshing;
  }

  /**
   * Makes sure that the renewal keeps running. Chrome may clear an alarm when the
   * browser restarts, and a computer that was off misses the run that was due, so each
   * start of the service worker sets the alarm again where it is missing and renews
   * straight away where the last run is a period ago.
   */
  async function check(): Promise<void> {
    const [alarm, health] = await Promise.all([
      api.alarms.get(REFRESH_ALARM),
      loadHealth(),
    ]);
    const plan = planStart(alarm !== undefined, health, platform.now());
    if (plan.alarmAt !== null) {
      await scheduleRefresh(plan.alarmAt);
    }
    if (plan.refreshNow) {
      await refresh();
    }
  }

  return { run: refresh, check };
}
