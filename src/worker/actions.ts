/**
 * What each request of the popup and the switcher does with the accounts: `switch.ts`
 * holds the logic of a change, and this file asks the browser for what it needs first,
 * such as the PIN of the account or the yes to end a match, and says how it ended.
 */
import type { Identity } from "../autodarts.ts";
import type { Outcome, PlayersRequest } from "../messages.ts";
import { lobbyOf } from "../page.ts";
import { fillSignIn, SIGN_IN_FORM } from "../signin.ts";
import { forgetCredentials, type State } from "../state.ts";
import {
  adoptCurrentSession,
  adoptNewSignIn,
  type Deps,
  edit,
  forgetAll,
  joinLobbyAs,
  type Removal,
  rememberPassword,
  removeAccount,
  signInOf,
  signOutForNewAccount,
  stopAddingAccount,
  switchTo,
  syncFromPage,
} from "../switch.ts";
import { NoPageError, showPage, withPage } from "../tabs.ts";
import { forgetAccount, setPlayerPin } from "../venue.ts";
import type { Context } from "./context.ts";
import { diagnose } from "./diagnosis.ts";
import type { LineRecord } from "./line.ts";
import { newPin, type Pins } from "./pins.ts";
import { mustAskFirst, type RequestTab, signInTab } from "./request-tab.ts";
import type { SeatRecord } from "./seats.ts";

/** What an action works with: the parts of the worker, and the tab of its request. */
export interface Scope {
  readonly context: Context;
  readonly pins: Pins;
  readonly seats: SeatRecord;
  readonly line: LineRecord;
  readonly tab: RequestTab;
}

/** The request of one action, with what it carries. */
type Request<Action extends PlayersRequest["action"]> = Extract<
  PlayersRequest,
  { action: Action }
>;

/**
 * The answer to a removal: the sessions end at Autodarts first. While an account plays,
 * the page signs out for it, which needs a page that answers, so one opens when none
 * does, and asks first while a match runs. `ended` tells the popup whether Autodarts
 * ended every session or could not be reached.
 */
function removed(removal: Removal): Outcome {
  return removal.kind === "match"
    ? { ok: false, reason: "match" }
    : { ok: true, ended: removal.ended };
}

/** What the status line names of an account that was saved just now. */
function savedOf(identity: Identity): { name: string; username: string } {
  return { name: identity.name, username: identity.username };
}

/** Runs a request of the popup or the switcher, and says how it ended. */
export async function runAction(
  scope: Scope,
  message: PlayersRequest,
): Promise<Outcome> {
  const { context, pins, tab } = scope;
  const deps = context.pageOf((await tab)?.id);
  const refused = await pins.refuseManaging(message);
  if (refused !== null) {
    return refused;
  }
  switch (message.action) {
    case "view":
      return view(scope, deps);
    case "switch":
      return switchPlayer(scope, deps, message);
    case "join":
      return join(scope, deps, message);
    case "fill":
      return fill(scope, deps, message);
    case "adopt":
      return adopt(scope, deps, message);
    case "signout":
      return signOut(scope, deps, message);
    case "openPage":
      await showPage(context.tabs);
      return { ok: true, page: true };
    case "stopAdding":
      await stopAddingAccount(deps);
      return { ok: true };
    case "line": {
      const { id, waits } = message;
      const accounts = await savedAccounts(context);
      await (waits
        ? scope.line.linesUp(id, accounts)
        : scope.line.leaves(id, accounts));
      return { ok: true };
    }
    case "stays":
      await scope.line.staysOn(
        message.id,
        message.stays,
        await savedAccounts(context),
      );
      return { ok: true };
    case "emptyLine":
      await scope.line.empty();
      return { ok: true };
    case "remember": {
      // Autodarts checks the sign-in first, so a typo shows now and not when it's needed.
      const { id, username, password } = message;
      const result = await rememberPassword(deps, id, { username, password });
      return result.ok ? { ok: true } : { ok: false, reason: result.reason };
    }
    case "forgetPassword":
      await edit(deps, (state) => forgetCredentials(state, message.id));
      return { ok: true };
    case "removeAccount":
      return remove(scope, deps, message);
    case "protect":
      return protect(scope, message);
    case "forgetAll":
      return removed(
        await withPage(
          context.tabs,
          () =>
            forgetAll(
              deps,
              () => wipe(context),
              () => mayLeave(scope, message),
            ),
          () => false,
        ),
      );
    case "unlock":
      return { ok: true };
    case "diagnostics":
      return { ok: true, diagnostics: await diagnose(context) };
  }
}

/** The saved accounts as they are, once the changes before this request are through. */
function savedAccounts({ shared, store }: Context): Promise<State> {
  return shared.queue(() => store.load());
}

/** The players as they are, once a new account that signed in meanwhile is saved. */
async function view({ context, line }: Scope, deps: Deps): Promise<Outcome> {
  // A new account that signed in before the page told the worker is saved now.
  const picked = await adoptNewSignIn(deps, context.noMatchRuns).catch(
    () => null,
  );
  if (picked?.kind === "saved") {
    await line.signedIn(picked.identity.id, picked);
  }
  // A missing page here is normal (the popup may be open with no Autodarts tab).
  try {
    await syncFromPage(deps);
  } catch (error) {
    if (!(error instanceof NoPageError)) {
      throw error;
    }
    return { ok: true, page: false };
  }
  return picked?.kind === "saved"
    ? { ok: true, page: true, saved: savedOf(picked.identity) }
    : { ok: true, page: true };
}

/** Brings an account onto the page. */
async function switchPlayer(
  { context, pins, line, tab }: Scope,
  deps: Deps,
  message: Request<"switch">,
): Promise<Outcome> {
  // The PIN of the account first: a wrong one never gets as far as the question.
  const refused = await pins.refusePlayer(message.id, message.pin);
  if (refused !== null) {
    return refused;
  }
  if (await mustAskFirst(context, tab, message.confirmed)) {
    return { ok: false, reason: "match" };
  }
  const before = await savedAccounts(context);
  // With no Autodarts tab that answers, the switch opens one and goes on there.
  const result = await withPage(
    context.tabs,
    () => switchTo(deps, message.id),
    (outcome) => outcome.ok,
  );
  if (!result.ok) {
    return { ok: false, reason: result.reason, page: true };
  }
  await line.cameOn(message.id, before);
  return { ok: true, page: true };
}

/** Seats a parked account in the lobby that the display shows. */
async function join(
  { context, pins, seats, line, tab }: Scope,
  deps: Deps,
  message: Request<"join">,
): Promise<Outcome> {
  // The lobby that the display shows, from the address that the browser reports
  // of the tab: a message of the page can't send a player to another lobby.
  const lobby = lobbyOf((await tab)?.url);
  if (lobby === null) {
    return { ok: false, reason: "noLobby" };
  }
  // The PIN of the account, as for a switch: the join plays under that account.
  const refused = await pins.refusePlayer(message.id, message.pin);
  if (refused !== null) {
    return refused;
  }
  const result = await joinLobbyAs(deps, message.id, lobby);
  if (result.ok) {
    if (result.seated === null) {
      return { ok: true };
    }
    // The tile says "In the lobby" from now on, in the popup and the switcher. The
    // seat is taken all the same when the note fails: the tile then offers the
    // join once more, which keeps the seat and sends no second one.
    await seats
      .note(lobby, message.id, result.state.activeId)
      .catch(context.logFailure("noting the seat in the lobby"));
    const { seated } = await seats.of(lobby);
    await line.tookSeat(message.id, result.state, seated);
    return result.kept
      ? { ok: true, joined: result.seated.name, kept: true }
      : { ok: true, joined: result.seated.name };
  }
  return result.reason === "signin" || result.reason === "unreachable"
    ? { ok: false, reason: result.reason, page: true }
    : { ok: false, reason: result.reason };
}

/** Fills in the sign-in page in the tab in front with the remembered sign-in of an account. */
async function fill(
  { context, pins }: Scope,
  deps: Deps,
  message: Request<"fill">,
): Promise<Outcome> {
  // The page of the tab in front, as the browser reports it: a message can't send a
  // password to another page.
  const page = await signInTab(context);
  if (page === null) {
    return { ok: false, reason: "noSignInPage" };
  }
  // The PIN of the account, as for a switch: the page signs in as that account.
  const refused = await pins.refusePlayer(message.id, message.pin);
  if (refused !== null) {
    return refused;
  }
  const account = await signInOf(deps, message.id);
  if (account === null) {
    return { ok: false, reason: "noPassword" };
  }
  let result: string | undefined;
  try {
    const [injection] = await context.api.scripting.executeScript({
      target: { tabId: page.id },
      func: fillSignIn,
      args: [
        SIGN_IN_FORM,
        account.credentials.username,
        account.credentials.password,
      ],
    });
    result = injection?.result;
  } catch {
    // The tab closed, or left the page, and the browser took back the access.
    return { ok: false, reason: "noSignInPage" };
  }
  if (result === "sent") {
    return { ok: true, filled: account.name };
  }
  return {
    ok: false,
    reason: result === "noForm" ? "noForm" : "noSignInPage",
  };
}

/** Saves the session on the page as an account. */
async function adopt(
  { context, line, tab }: Scope,
  deps: Deps,
  message: Request<"adopt">,
): Promise<Outcome> {
  // Saving writes the fresh token into the page, which reloads every Autodarts tab
  // and so ends a match, as a switch does: it asks first in the same way.
  if (await mustAskFirst(context, tab, message.confirmed)) {
    return { ok: false, reason: "match" };
  }
  const result = await adoptCurrentSession(deps);
  if (!result.ok) {
    return { ok: false, reason: result.reason, page: true };
  }
  if (result.identity === null) {
    return { ok: true, page: true };
  }
  await line.signedIn(result.identity.id, result);
  // The status line names the account, as after a sign-in that was saved by itself.
  return { ok: true, page: true, saved: savedOf(result.identity) };
}

/** Signs the page out for a new account, which is saved as it signs in. */
async function signOut(
  { context, tab }: Scope,
  deps: Deps,
  message: Request<"signout">,
): Promise<Outcome> {
  if (await mustAskFirst(context, tab, message.confirmed)) {
    return { ok: false, reason: "match" };
  }
  // The new player signs in on the page, so a page opens when none answers.
  const result = await withPage(
    context.tabs,
    () => signOutForNewAccount(deps),
    (outcome) => outcome.ok,
  );
  if (!result.ok) {
    return { ok: false, reason: result.reason, page: true };
  }
  await context
    .noteSigningIn(message.id ?? null)
    .catch(context.logFailure("noting who signs in"));
  return { ok: true, page: true };
}

/** Ends the session of an account at Autodarts and forgets the account. */
async function remove(
  scope: Scope,
  deps: Deps,
  message: Request<"removeAccount">,
): Promise<Outcome> {
  const { context } = scope;
  // A page opened for the removal stays in the background: in front, it would
  // close the popup before the popup could say how the removal ended.
  const removal = await withPage(
    context.tabs,
    () => removeAccount(deps, message.id, () => mayLeave(scope, message)),
    () => false,
  );
  if (removal.kind === "removed") {
    // Its PIN goes as well, and the display no longer returns to it.
    await context.changeVenue((venue) => forgetAccount(venue, message.id));
  }
  return removed(removal);
}

/** Gives an account a PIN. */
async function protect(
  { context }: Scope,
  message: Request<"protect">,
): Promise<Outcome> {
  const { id } = message;
  const pin = await newPin(message.newPin);
  // Only a saved account gets a PIN, as on the options page.
  const { profiles } = await savedAccounts(context);
  if (pin === undefined || !profiles.some((profile) => profile.id === id)) {
    return { ok: false, reason: "invalid" };
  }
  await context.changeVenue((venue) => setPlayerPin(venue, id, pin));
  return { ok: true };
}

/**
 * Whether the page may sign out now for a removal: not while a match runs there,
 * unless the request carries the person's yes, as for a switch.
 */
async function mayLeave(
  { context, tab }: Scope,
  message: PlayersRequest,
): Promise<boolean> {
  return !(await mustAskFirst(context, tab, message.confirmed));
}

/**
 * Deletes all that the extension keeps, once "Forget all accounts" has ended the
 * sessions: the accounts with the key of the vault, the state of the renewal, the
 * venue mode with its PINs, the settings, and the session storage with the count of
 * wrong PINs. The extension is then as after its install.
 */
async function wipe({ api, store, journal }: Context): Promise<void> {
  await store.clear();
  // The ring of events goes as well, and no event noted before lands after it.
  await journal.hold(() => api.storage.local.clear());
  await api.storage.session.clear();
}
