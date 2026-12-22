/**
 * The button of the switcher in the Autodarts pages: what it shows, which the content
 * script asks for as a page loads, and which every Autodarts tab hears of when it changes.
 */
import type { PageButtonView, PageRequest } from "../messages.ts";
import { SETTINGS_KEY, toButtonView } from "../page.ts";
import { ACCOUNTS_KEY, accountsIn } from "../storage.ts";
import { parseVenue, returnsAfterBreak, VENUE_KEY } from "../venue.ts";
import type { Context } from "./context.ts";

/** Tells the content script of an Autodarts tab something; a tab without one has no say. */
export function tellPage(
  { api }: Context,
  tabId: number,
  message: PageRequest,
): void {
  api.tabs.sendMessage(tabId, message, { frameId: 0 }).catch(() => {});
}

/**
 * What the button in the page shows: the settings, and the player without a session.
 * And whether the content script tells the worker of the inputs on the page, which
 * only the return of the venue mode after a break needs.
 */
export async function buttonView({ api }: Context): Promise<PageButtonView> {
  const data = await api.storage.local.get([
    ACCOUNTS_KEY,
    SETTINGS_KEY,
    VENUE_KEY,
  ]);
  return {
    ...toButtonView(accountsIn(data), data[SETTINGS_KEY]),
    reportActivity: returnsAfterBreak(parseVenue(data[VENUE_KEY])),
  };
}

/** Redraws the button in every Autodarts tab. */
export async function redrawButtons(context: Context): Promise<void> {
  const view = await buttonView(context);
  for (const tab of await context.playTabs()) {
    if (typeof tab.id === "number") {
      tellPage(context, tab.id, { type: "page", action: "button", view });
    }
  }
}
