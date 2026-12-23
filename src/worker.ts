/**
 * The service worker: it wires the browser (storage, the Autodarts tabs, the clock and
 * fetch) to the logic of the other modules. It holds no account logic of its own, only
 * the wiring, and it reaches the browser only through the `ChromeApi` that
 * `background.ts` passes in, the real `chrome`, or a test a fake one.
 *
 * This file listens to the browser and hands each event to the part that it is for; the
 * parts are in `worker/`, one for each of the worker's tasks, and share what
 * `worker/context.ts` makes: the accounts, the tabs, the venue settings and the ring of
 * events.
 *
 * Every read and change of the accounts goes through `switch.ts`, which runs them one at
 * a time in one queue, so a double tap or the background renewal can't spend a
 * token twice. When to renew, and what the toolbar icon says, `health.ts` decides; when
 * the welcome page opens, `onboarding.ts`. `storage.ts` keeps the accounts, and never
 * saves over accounts in a format that this version doesn't know; `vault.ts` seals their
 * sessions and passwords with a key that only this worker uses, kept in the IndexedDB of
 * the extension, so chrome.storage.local holds none in plain text.
 *
 * Removing an account ends its session at Autodarts before the worker forgets it, and
 * "Forget all accounts" does so for every account and then deletes all that the
 * extension keeps, the key of the vault as well, so that a display can change hands.
 *
 * The popup and the switcher in the Autodarts page (switcher.html) send it the same
 * requests (`messages.ts`, `worker/actions.ts`); the content script asks it what the
 * button in the page shows, and it relays the keyboard shortcut and the close of the
 * switcher to the page. `trust.ts` decides who may send which request, and keeps the
 * storage out of the reach of the content script.
 *
 * A join seats a parked account in the lobby that the Autodarts tab in front shows,
 * which the worker reads from the address of the tab, with the session that it keeps
 * for that account; the token never reaches the page (decision 0016). It notes each
 * seat in `chrome.storage.session` (`lobby.ts`), and the view of a lobby names the
 * accounts seated there, so that their tiles say "In the lobby" and offer "Join again".
 *
 * While the popup is open on the sign-in page of Autodarts, the browser lets the worker
 * see that tab (`activeTab`), and the view says so: a tap on "Fill in sign-in" has the
 * worker open the remembered password of the account and fill in that page with it,
 * which the popup itself never sees (decision 0384).
 *
 * The players who wait for the board line up in the popup or the switcher (`line.ts`,
 * decision 0423): the worker keeps the line in `chrome.storage.local`, and a switch to the
 * next one, their join or their sign-in on the page moves it on (`worker/line.ts`).
 *
 * The venue mode, which the options page turns on, comes from `venue.ts`: the worker
 * checks the PIN of every switch to an account that has one, and of its join, and of
 * every change in "Manage accounts" while a manager PIN is set, so neither the popup
 * nor the switcher can go around it (`worker/pins.ts`). A player looks after their own
 * account without the manager: a first PIN for the account that plays, and a removal with
 * the PIN of the account (decision 0018). It returns the display to the house account
 * after a break that the content script measures, never during a match
 * (`worker/break.ts`).
 */
import { LINE_KEY } from "./line.ts";
import { readRequest } from "./messages.ts";
import { welcomes } from "./onboarding.ts";
import { isMatchPage, isPlayPage, SETTINGS_KEY } from "./page.ts";
import { ACCOUNTS_KEY } from "./storage.ts";
import { injectAll, reach } from "./tabs.ts";
import {
  fromExtension,
  fromExtensionPage,
  keepFromContentScripts,
} from "./trust.ts";
import { VENUE_KEY } from "./venue.ts";
import { BADGE_TEXT_COLOR, createBadge } from "./worker/badge.ts";
import { createBreakReturn, IDLE_ALARM } from "./worker/break.ts";
import type { ChromeApi, Platform } from "./worker/browser.ts";
import { buttonView, redrawButtons, tellPage } from "./worker/button.ts";
import { createContext } from "./worker/context.ts";
import { createLine } from "./worker/line.ts";
import { pickUp, welcome } from "./worker/pick-up.ts";
import { createPins } from "./worker/pins.ts";
import { createPlayers } from "./worker/players.ts";
import { createRenewal, REFRESH_ALARM } from "./worker/renewal.ts";
import { tabOf } from "./worker/request-tab.ts";
import { createSeats } from "./worker/seats.ts";
import { createVenueRequests } from "./worker/venue-requests.ts";

/** The started worker: `ready` settles once the check of the renewal at its start has run. */
export interface StartedWorker {
  readonly ready: Promise<void>;
}

/**
 * Starts the service worker on a browser: it listens to the events of the browser and
 * makes sure that the renewal of the parked sessions keeps running.
 */
export function startWorker(api: ChromeApi, platform: Platform): StartedWorker {
  const context = createContext(api, platform);
  const { logFailure } = context;
  const pins = createPins(context);
  const badge = createBadge(context);
  const breaks = createBreakReturn(context);
  const renewal = createRenewal(context);
  const line = createLine(context);
  const answerPlayers = createPlayers(
    context,
    pins,
    createSeats(context),
    line,
  );
  const answerVenue = createVenueRequests(context, pins, breaks);

  // The saved accounts hold tokens and remembered passwords: only the service worker and
  // the pages of the extension may read them, not the content script in the Autodarts
  // page. Firefox can't do that (decision 0012), at any of the many starts of the worker,
  // so the failure stays out of the ring, whose events it would push out one by one.
  keepFromContentScripts(api.storage.local).catch((error: unknown) =>
    platform.log(
      "Player Switch: keeping the saved accounts from the Autodarts page failed.",
      error,
    ),
  );

  const noteActivity = () =>
    breaks.noteActivity().catch(logFailure("noting an input"));
  const showBadge = () => badge.show().catch(logFailure("the badge"));

  // Only a page of the extension, such as the popup or the switcher, may see the accounts
  // and change them; the content script in the Autodarts page may only ask what its
  // button shows, and tell of an input on the page.
  api.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const request = readRequest(message);
    if (request === null || !fromExtension(sender, api.runtime.id)) {
      return false;
    }
    const fromPage = fromExtensionPage(
      sender,
      api.runtime.id,
      api.runtime.getURL(""),
    );
    switch (request.type) {
      case "popup":
        if (!fromPage) {
          return false;
        }
        // A tap in the popup or the switcher is an input at the display, too; players that
        // opened by themselves are none.
        if (request.action !== "view" || request.byItself !== true) {
          void noteActivity();
        }
        void answerPlayers(request, tabOf(context, sender)).then(sendResponse);
        return true; // the answer comes later
      case "venue":
        if (!fromPage) {
          return false;
        }
        void answerVenue(request).then(sendResponse);
        return true;
      case "activity":
        // The content script saw an input on the Autodarts page, at most every few seconds.
        if (isPlayPage(sender.tab?.url)) {
          void noteActivity();
        }
        return false;
      case "button":
        buttonView(context).then(sendResponse, () => sendResponse(null));
        return true;
      case "switcher":
        // The switcher asks to close; only its own tab hears it.
        if (fromPage && typeof sender.tab?.id === "number") {
          tellPage(context, sender.tab.id, {
            type: "page",
            action: "closeSwitcher",
          });
        }
        return false;
    }
  });

  // A change of the settings, of the accounts or of the line at the board redraws the button
  // in every Autodarts tab; one of the venue settings tells the content script as well
  // whether to report the inputs. Every change of the accounts, from the popup or the renewal, updates the
  // badge.
  api.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") {
      return;
    }
    if (
      SETTINGS_KEY in changes ||
      ACCOUNTS_KEY in changes ||
      LINE_KEY in changes ||
      VENUE_KEY in changes
    ) {
      redrawButtons(context).catch(
        logFailure("redrawing the button in the page"),
      );
    }
    if (ACCOUNTS_KEY in changes) {
      void showBadge();
    }
    if (SETTINGS_KEY in changes) {
      // The break before the question who plays counts from now, not from an input before
      // it was turned on.
      void noteActivity();
    }
    if (SETTINGS_KEY in changes || VENUE_KEY in changes) {
      breaks.syncAlarm().catch(logFailure("the alarm of the break"));
    }
  });

  // The keyboard shortcut of the switcher opens or closes it in the Autodarts tab in front.
  api.commands.onCommand.addListener((command, tab) => {
    if (
      command === "toggle-switcher" &&
      typeof tab?.id === "number" &&
      isPlayPage(tab.url)
    ) {
      // A tab that was open before an update gets the content script of this version first.
      reach(context.tabs, tab.id, {
        type: "page",
        action: "toggleSwitcher",
      }).catch(() => {});
    }
  });

  // An Autodarts page that finished loading may hold the session of a new sign-in. And a
  // match that begins on the page, such as from a phone, shows its score, whatever the
  // players that opened by themselves still ask.
  api.tabs.onUpdated.addListener((tabId, change, tab) => {
    if (isMatchPage(change.url)) {
      tellPage(context, tabId, { type: "page", action: "ask", open: false });
    }
    if (change.status === "complete" && isPlayPage(tab.url)) {
      pickUp(context, badge, line, tabId).catch(
        logFailure("saving a new sign-in"),
      );
    }
  });

  // A closed tab may have held the session that the "+" stood for.
  api.tabs.onRemoved.addListener(() => {
    badge.tabClosed().catch(logFailure("the badge"));
  });

  api.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === REFRESH_ALARM) {
      renewal.run().catch(logFailure("the renewal of the parked sessions"));
    } else if (alarm.name === IDLE_ALARM) {
      breaks.look().catch(logFailure("the return after a break"));
    }
  });

  // The check of this start of the service worker, which runs once however it starts.
  let started: Promise<void> | null = null;

  /**
   * What each start of the service worker checks: that the renewal keeps running, which
   * renews straight away what a computer that was off missed, and what a restart of the
   * browser clears, the badge and the alarm of the break. Neither the badge nor that
   * alarm holds up the renewal, nor does a failure of one stop it.
   */
  function start(): Promise<void> {
    started ??= (async () => {
      void showBadge();
      breaks.syncAlarm().catch(logFailure("the alarm of the break"));
      await renewal.check();
    })().catch(logFailure("the check of the renewal at the start"));
    return started;
  }

  // The browser starts, or the extension is installed or updated: these wake the
  // service worker, whose start then runs the check above. Only the install opens the
  // welcome page; an update stores the accounts in the format of the new version,
  // which seals the sessions and passwords that an earlier one kept in plain text.
  api.runtime.onStartup.addListener(() => {
    void start();
  });
  api.runtime.onInstalled.addListener((details) => {
    if (details.reason === "update") {
      context.shared
        .queue(() => context.store.migrate())
        .catch(logFailure("bringing the saved accounts up to date"));
    }
    void start();
    if (details.reason === "install" || details.reason === "update") {
      // Chrome runs the content script only in pages that load after an install or an
      // update, and the script of the version before loses its link to the extension. So
      // the open Autodarts tabs get the new script now, which takes over from the old one
      // without a reload: a display in kiosk mode keeps its button, a running match goes
      // on, and a tab that this misses gets the script at the next request (`tabs.ts`).
      injectAll(context.tabs).catch(
        logFailure("adding the button to the open Autodarts tabs"),
      );
    }
    if (welcomes(details.reason)) {
      welcome(context).catch(logFailure("the welcome"));
    }
  });

  api.action.setBadgeTextColor?.({ color: BADGE_TEXT_COLOR }).catch(() => {});
  return { ready: start() };
}
