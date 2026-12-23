/**
 * Saving a new account by itself: after an Autodarts tab has finished loading, the worker
 * looks for the session that a new player signed in with there, while an account is being
 * added (decision 0004), and the install waits for the first one.
 */
import { adoptNewSignIn, startAddingAccount } from "../switch.ts";
import { settleTab } from "../tabs.ts";
import type { IconBadge } from "./badge.ts";
import type { Context } from "./context.ts";
import type { LineRecord } from "./line.ts";

/**
 * When to look for the session of a new sign-in after an Autodarts page has finished
 * loading: Autodarts stores it a moment after the page has loaded, so the extension
 * looks again a few times. Within 15 seconds, while the service worker is awake.
 */
export const PICK_UP_DELAYS_MS: readonly number[] = [0, 1000, 2000, 4000, 8000];

/**
 * After an Autodarts tab has finished loading: saves the session of a new account that
 * signed in there while an account is being added, which moves the line at the board on when
 * it is the next one's, and keeps the badge current, also for a session that Autodarts
 * stores a moment after the load.
 */
export async function pickUp(
  context: Context,
  badge: IconBadge,
  line: LineRecord,
  tabId: number,
): Promise<void> {
  const { platform, tabs, noMatchRuns } = context;
  const deps = context.pageOf(tabId);
  // Autodarts renews the session it started with as the page loads: reading the token
  // before that would send it a second time, which ends the session. During a match
  // nothing is saved, so nothing waits for the page either: every tap would wait with it.
  const ready = async () => {
    if (!(await noMatchRuns())) {
      return false;
    }
    await settleTab(tabs, tabId);
    return noMatchRuns();
  };
  for (const delay of PICK_UP_DELAYS_MS) {
    await platform.wait(delay);
    const result = await adoptNewSignIn(deps, ready).catch(() => null);
    if (result?.kind === "saved") {
      await line.signedIn(result.identity.id, result);
      await badge.confirmSaved(result.identity.name);
      return;
    }
    await badge.show();
  }
}

/**
 * The first start after the install: waits for the first account, so that the session
 * that Autodarts signs in with next is saved by itself, and shows the welcome page, once.
 */
export async function welcome(context: Context): Promise<void> {
  const { api } = context;
  await startAddingAccount(context.anyPage());
  await api.tabs.create({ url: api.runtime.getURL("welcome.html") });
}
