/**
 * The return of the venue mode after a break: the time of the last input at the display,
 * and the look, once a minute, whether the break is over. `venue.ts` decides that and
 * where the display returns to; this file asks the browser and makes the change.
 */
import { lobbyOf, mustConfirm } from "../page.ts";
import { leaveDisplay, readView, switchTo, syncFromPage } from "../switch.ts";
import { NoPageError } from "../tabs.ts";
import {
  ACTIVITY_KEY,
  idleTick,
  parseActivity,
  returnsAfterBreak,
  type Venue,
} from "../venue.ts";
import type { Context } from "./context.ts";

/** The look, once a minute while the venue mode returns the display, whether a break is over. */
export const IDLE_ALARM = "venue-idle";

/** The return of the display after a break. */
export interface BreakReturn {
  /** Notes an input at the display, from which the break of the venue mode counts. */
  noteActivity(): Promise<void>;
  /**
   * Turns the look on while the venue mode returns the display, as an alarm, which also
   * wakes a sleeping worker, and off when the return is turned off.
   */
  syncAlarm(venue: Venue): Promise<void>;
  /** Looks whether the break is over, and returns the display. */
  look(): Promise<void>;
}

export function createBreakReturn(context: Context): BreakReturn {
  const { api, platform, journal, playTabs, loadVenue } = context;

  /**
   * How the Autodarts tabs keep the display in use for the return after a break: a match
   * that runs, and a lobby that waits for players, which `venue.ts` lets stretch the break.
   */
  async function displayInUse(): Promise<{
    matchRunning: boolean;
    lobbyOpen: boolean;
  }> {
    const tabs = await playTabs();
    return {
      matchRunning: tabs.some((tab) => mustConfirm(tab.url, false)),
      lobbyOpen: tabs.some((tab) => lobbyOf(tab.url) !== null),
    };
  }

  // The look that is on its way, so that two alarms close together share one.
  let returning: Promise<void> | null = null;

  /**
   * Returns the display to the house account, or signs it out, once the break of the
   * venue mode is over: `venue.ts` decides, from the last input on the page and the
   * accounts, and a match that runs in any Autodarts tab counts as input, so the return
   * never ends one; a lobby in any Autodarts tab stretches the break. A switch or a
   * sign-out parks the session of the player before. With no Autodarts tab open there
   * is nothing to return; a house account that Autodarts can't reach now is tried again
   * at the next look, as is a sign-out while Autodarts can't say whose the session in
   * the page is, and one that has to sign in again signs the page out then.
   *
   * An account that someone signed out on the page plays no more, also the house account,
   * so each look first learns that from the page, as the popup does when it opens: the
   * display would count as returned for good otherwise.
   */
  function returnAfterBreak(): Promise<void> {
    returning ??= (async () => {
      try {
        const venue = await loadVenue();
        if (!returnsAfterBreak(venue)) {
          return;
        }
        const deps = context.anyPage();
        await syncFromPage(deps);
        const view = await readView(deps);
        const use = await displayInUse();
        // The last input comes last: the accounts wait for their turn, behind a renewal for
        // up to 20 seconds, and a player who taps meanwhile must not be sent away.
        const stored = await api.storage.session.get([ACTIVITY_KEY]);
        const before = parseActivity(stored[ACTIVITY_KEY]);
        const { step, lastActivity } = idleTick({
          venue,
          profiles: view.profiles,
          unsaved: view.unsaved,
          lastActivity: before,
          now: platform.now(),
          ...use,
        });
        if (lastActivity !== before) {
          await api.storage.session.set({ [ACTIVITY_KEY]: lastActivity });
        }
        if (step.kind !== "switch" && step.kind !== "signout") {
          return;
        }
        const { ok, reason } =
          step.kind === "switch"
            ? await switchTo(deps, step.id)
            : await leaveDisplay(deps);
        // A look that didn't reach Autodarts left its request in the ring already, and the
        // next one comes in a minute.
        if (reason !== "unreachable") {
          void journal.note({
            action: "return",
            outcome: ok ? "ok" : reason,
            status: null,
          });
        }
      } catch (error) {
        if (!(error instanceof NoPageError)) {
          throw error;
        }
      } finally {
        returning = null;
      }
    })();
    return returning;
  }

  return {
    noteActivity: () =>
      api.storage.session.set({ [ACTIVITY_KEY]: platform.now() }),
    async syncAlarm(venue) {
      if (!returnsAfterBreak(venue)) {
        await api.alarms.clear(IDLE_ALARM);
      } else if ((await api.alarms.get(IDLE_ALARM)) === undefined) {
        await api.alarms.create(IDLE_ALARM, { periodInMinutes: 1 });
      }
    },
    look: returnAfterBreak,
  };
}
