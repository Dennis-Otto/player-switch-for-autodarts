/**
 * What happens after a break: the time of the last input at the display, and the look, once
 * a minute, whether a break is over. For the return of the venue mode, `venue.ts` decides
 * that and where the display returns to; this file asks the browser, has the Autodarts tabs
 * say a minute before that the display returns, and makes the change. For the question who
 * plays, `ask.ts` decides, and this file has the page open the players.
 */
import { ASKED_KEY, asksNow } from "../ask.ts";
import type { ReturnNotice } from "../messages.ts";
import { lobbyOf, mustConfirm } from "../page.ts";
import { leaveDisplay, readView, switchTo, syncFromPage } from "../switch.ts";
import { NoPageError } from "../tabs.ts";
import {
  ACTIVITY_KEY,
  idleTick,
  NOTICE_KEY,
  parseActivity,
  returnsAfterBreak,
} from "../venue.ts";
import { tellPage } from "./button.ts";
import type { Context } from "./context.ts";

/** The look, once a minute while anything happens after a break, whether one is over. */
export const IDLE_ALARM = "venue-idle";

/** The return of the display after a break, and the question who plays. */
export interface BreakReturn {
  /**
   * Notes an input at the display, from which a break counts, and takes back the notice that
   * the display returns.
   */
  noteActivity(): Promise<void>;
  /**
   * Turns the look on while the venue mode returns the display, or the page asks who plays,
   * as an alarm, which also wakes a sleeping worker, and off when neither is on.
   */
  syncAlarm(): Promise<void>;
  /** Looks whether a break is over, and returns the display, or asks who plays. */
  look(): Promise<void>;
}

export function createBreakReturn(context: Context): BreakReturn {
  const { api, platform, journal, playTabs, loadVenue, loadSettings } = context;

  /** What is set for after a break; null when nothing happens then. */
  async function afterBreak() {
    const [venue, { askMinutes }] = await Promise.all([
      loadVenue(),
      loadSettings(),
    ]);
    return returnsAfterBreak(venue) || askMinutes !== null
      ? { venue, askMinutes }
      : null;
  }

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

  /** Has every Autodarts tab say that the display returns in a minute, or take it back. */
  async function tellNotice(notice: ReturnNotice | null): Promise<void> {
    for (const { id } of await playTabs()) {
      if (typeof id === "number") {
        tellPage(context, id, { type: "page", action: "returning", notice });
      }
    }
  }

  /**
   * Has the players open in each Autodarts tab that its window shows, where they ask who
   * plays. With none, as while another page is in front, the next look tries again.
   */
  async function askWhoPlays(): Promise<void> {
    for (const { id, active } of await playTabs()) {
      if (active && typeof id === "number") {
        await api.storage.session.set({ [ASKED_KEY]: platform.now() });
        tellPage(context, id, { type: "page", action: "ask", open: true });
      }
    }
  }

  // The look that is on its way, so that two alarms close together share one.
  let returning: Promise<void> | null = null;

  /**
   * Returns the display to the house account, or signs it out, once the break of the
   * venue mode is over: `venue.ts` decides, from the last input on the page and the
   * accounts, and a match that runs in any Autodarts tab counts as input, so the return
   * never ends one; a lobby in any Autodarts tab stretches the break. A switch or a
   * sign-out parks the session of the player before. With no Autodarts tab open there
   * is nothing to return. A minute before, the Autodarts tabs say so, and an input at the
   * display takes that back (`noteActivity`). A house account that Autodarts can't reach now is tried again
   * at the next look, as is a sign-out while Autodarts can't say whose the session in
   * the page is, and one that has to sign in again signs the page out then.
   *
   * An account that someone signed out on the page plays no more, also the house account,
   * so each look first learns that from the page, as the popup does when it opens: the
   * display would count as returned for good otherwise.
   *
   * At any other look, the page may ask who plays, which changes no account (`ask.ts`).
   */
  function returnAfterBreak(): Promise<void> {
    returning ??= (async () => {
      try {
        const settings = await afterBreak();
        if (settings === null) {
          return;
        }
        const { venue, askMinutes } = settings;
        const deps = context.anyPage();
        await syncFromPage(deps);
        const view = await readView(deps);
        const use = await displayInUse();
        // The last input comes last: the accounts wait for their turn, behind a renewal for
        // up to 20 seconds, and a player who taps meanwhile must not be sent away.
        const stored = await api.storage.session.get([
          ACTIVITY_KEY,
          NOTICE_KEY,
          ASKED_KEY,
        ]);
        const before = parseActivity(stored[ACTIVITY_KEY]);
        const { step, lastActivity } = idleTick({
          venue,
          profiles: view.profiles,
          unsaved: view.unsaved,
          lastActivity: before,
          noticedAt: parseActivity(stored[NOTICE_KEY]),
          now: platform.now(),
          ...use,
        });
        if (lastActivity !== before) {
          await api.storage.session.set({ [ACTIVITY_KEY]: lastActivity });
        }
        if (step.kind === "notice") {
          const house = view.profiles.find(({ id }) => id === step.house);
          await api.storage.session.set({ [NOTICE_KEY]: platform.now() });
          await tellNotice({ house: house?.name ?? null });
          return;
        }
        if (step.kind !== "switch" && step.kind !== "signout") {
          if (
            asksNow({
              minutes: askMinutes,
              others: view.profiles.some(({ active }) => !active),
              lastActivity,
              askedAt: parseActivity(stored[ASKED_KEY]),
              now: platform.now(),
              ...use,
            })
          ) {
            await askWhoPlays();
          }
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
    async noteActivity() {
      const stored = await api.storage.session.get([NOTICE_KEY]);
      await api.storage.session.set({
        [ACTIVITY_KEY]: platform.now(),
        [NOTICE_KEY]: null,
      });
      if (parseActivity(stored[NOTICE_KEY]) !== null) {
        await tellNotice(null);
      }
    },
    async syncAlarm() {
      if ((await afterBreak()) === null) {
        await api.alarms.clear(IDLE_ALARM);
      } else if ((await api.alarms.get(IDLE_ALARM)) === undefined) {
        await api.alarms.create(IDLE_ALARM, { periodInMinutes: 1 });
      }
    },
    look: returnAfterBreak,
  };
}
