/**
 * The button of the switcher in the Autodarts pages: what it shows, which the content
 * script asks for as a page loads, and which every Autodarts tab hears of when it changes.
 */
import { among, LINE_KEY, nextOf, parseLine } from "../line.ts";
import type { PageButtonView, PageRequest } from "../messages.ts";
import { parseSettings, SETTINGS_KEY, toButtonView } from "../page.ts";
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
 * What the button in the page shows: the settings, the player without a session, and the
 * name of the one who is next at the board. And whether the content script tells the worker
 * of the inputs on the page, which only the return of the venue mode after a break and the
 * question who plays need.
 */
export async function buttonView({
  api,
  platform,
}: Context): Promise<PageButtonView> {
  const data = await api.storage.local.get([
    ACCOUNTS_KEY,
    SETTINGS_KEY,
    VENUE_KEY,
    LINE_KEY,
  ]);
  const state = accountsIn(data);
  const line = among(
    parseLine(data[LINE_KEY], platform.now()),
    state.profiles.map(({ id }) => id),
  );
  const next = nextOf(line, state.activeId === null ? [] : [state.activeId]);
  return {
    ...toButtonView(state, data[SETTINGS_KEY]),
    next: state.profiles.find(({ id }) => id === next)?.name ?? null,
    reportActivity:
      returnsAfterBreak(parseVenue(data[VENUE_KEY])) ||
      parseSettings(data[SETTINGS_KEY]).askMinutes !== null,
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
