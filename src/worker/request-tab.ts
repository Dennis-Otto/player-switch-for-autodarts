/**
 * The tab that a request of the popup or the switcher is for, chosen once, so that the
 * check for a match and the change concern the same tab, and what the worker reads from
 * the address that the browser reports of it, never from a message of the page.
 */
import { isPlayPage, mustConfirm } from "../page.ts";
import { isSignInPage } from "../signin.ts";
import { rankTabs } from "../tabs.ts";
import type { BrowserTab, MessageSender } from "./browser.ts";
import type { Context } from "./context.ts";

/** The tab of one request, or undefined while no Autodarts tab is open. */
export type RequestTab = Promise<BrowserTab | undefined>;

/**
 * The tab of one request: the tab of the switcher in the page, where the person tapped,
 * or else, for the toolbar popup, the Autodarts tab that `tabs.ts` sends a switch to first,
 * the one in front in the window used last.
 */
export async function tabOf(
  { tabs }: Context,
  sender: MessageSender,
): RequestTab {
  const tab = sender.tab;
  if (typeof tab?.id === "number" && isPlayPage(tab.url)) {
    return tab;
  }
  const [all, focused] = await Promise.all([
    tabs.query(),
    tabs.focusedWindow(),
  ]);
  return rankTabs(all, focused)[0];
}

/**
 * The tab in front of the window used last, when it shows the sign-in page of
 * Autodarts: the browser reports its address only while the popup is open there, or
 * was opened there, until the tab leaves that page (`activeTab`).
 */
export async function signInTab({
  api,
}: Context): Promise<(BrowserTab & { id: number }) | null> {
  const [tab] = await api.tabs
    .query({ active: true, lastFocusedWindow: true })
    .catch(() => []);
  return typeof tab?.id === "number" && isSignInPage(tab.url)
    ? { ...tab, id: tab.id }
    : null;
}

/**
 * Whether a change has to ask first: a switch, the sign-out for a new account, or "Save
 * account", which writes the fresh token back, reloads the page, and every other Autodarts
 * tab with it, and so ends a match that runs in any of them. Before it spends a token, it
 * asks the person, through the popup or the switcher, unless the request carries their
 * yes (`confirmed`).
 */
export async function mustAskFirst(
  { playTabs }: Context,
  tab: RequestTab,
  confirmed: boolean | undefined,
): Promise<boolean> {
  const all = await playTabs().catch(() => []);
  return [await tab, ...all].some((candidate) =>
    mustConfirm(candidate?.url, confirmed),
  );
}
