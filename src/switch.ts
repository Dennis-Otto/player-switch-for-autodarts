/**
 * Switching accounts, with the side effects passed in. The extension provides the
 * real page, storage, clock and `fetch`; a test provides fakes. So every path here
 * runs without a browser.
 *
 * The one rule that shapes this file: Autodarts rotates the refresh token, so the
 * token in the page belongs to the page. The extension reads it only to park it
 * when switching away, and writes a token only when a different account takes over.
 * It never renews the token that is live in the page behind the page's back: only
 * when the token is about to leave the page anyway, to learn whose session it is, or
 * when a person saves the session, and the fresh token then goes straight back.
 *
 * Whose session a token holds, only Autodarts can say: someone may have signed in as
 * another account right in the page, so a session goes to the account that Autodarts
 * names, never simply to the account that played last. The same holds while no account
 * plays: a saved player who signed in right on the page keeps that session when the next
 * one comes on (decision 0416).
 *
 * And because a token works only once, every operation here runs in the queue of
 * `deps.queue`, one at a time, and loads the accounts only when its turn has come:
 * a double tap or the background renewal can't spend a token twice or save over the
 * work of another.
 *
 * Adding an account needs no second visit to the popup: "Add account" opens a window
 * of ten minutes, and the first session that the page signs in with during it is
 * saved by itself, once. After the window, a sign-in on the page is never saved
 * without a tap.
 *
 * Removing an account ends its session at Autodarts before the extension forgets it,
 * so that no copy of its token, such as in a backup of the browser profile, keeps
 * working; "Forget all accounts" does so for every account and then deletes what else
 * the extension keeps. The session in the page ends with them only when Autodarts
 * names one of them as its owner, by the rule above.
 *
 * Joining a lobby seats a parked account at the board of the display with the session
 * that the extension keeps for it, while the page stays with the account that plays
 * there (decision 0016).
 *
 * Each time an account is saved and each time its session is renewed, the extension asks
 * the board service with the access token that it holds then anyway, after the turn, and
 * keeps whom the boards of that account are shared with (decision 0023). No other
 * operation waits for that answer, and nothing depends on it: a request that fails, or
 * that gets no answer within BOARD_TIMEOUT_MS, changes nothing but the chip "No board
 * shared", which then doesn't show.
 */
import {
  type AuthError,
  type Board,
  type Fetch,
  type Identity,
  type Join,
  joinLobby,
  readBoards,
  readIdentity,
  refreshSession,
  revokeSession,
  type Session,
  signIn,
} from "./autodarts.ts";
import type { RunCounts } from "./health.ts";
import type { Queue } from "./queue.ts";
import {
  activate,
  type Credentials,
  deactivate,
  EMPTY,
  endSession,
  failRenewal,
  find,
  forget,
  isAdding,
  loseSession,
  noteBoards,
  type Profile,
  park,
  played,
  rememberCredentials,
  renewable,
  type State,
  startAdding,
  stash,
  stopAdding,
  toView,
  type View,
} from "./state.ts";

/** How long after "Add account" a new sign-in on the page is saved by itself. */
export const ADD_WINDOW_MS = 10 * 60 * 1000;

/** The session in the page, where the Autodarts app reads and writes it. */
export interface PagePort {
  readToken(): Promise<string | null>;
  /**
   * Reads the session of the page to renew it. Until the next write, clear or
   * release, a page that loads starts without that token, which the renewal spends:
   * a page that a retry reloads, or that the person opens after a switch that lost
   * its page halfway, can't send a spent token a second time.
   */
  takeToken(): Promise<string | null>;
  /** The token of `takeToken` wasn't renewed after all: a page that loads keeps it. */
  releaseToken(): Promise<void>;
  writeToken(token: string): Promise<void>;
  clearToken(): Promise<void>;
}

/** Where the extension keeps the accounts between sessions. */
export interface Store {
  load(): Promise<State>;
  save(state: State): Promise<void>;
}

export interface Deps {
  fetcher: Fetch;
  page: PagePort;
  store: Store;
  now: () => number;
  /** Runs the operations that read or change the accounts one at a time. */
  queue: Queue;
}

/**
 * The outcome of trying to make a session for an account: a fresh one, a refusal
 * that won't pass (the account must sign in again), or a problem that may pass;
 * `requestRefused` when Autodarts refused the request itself, which an update of the
 * extension may need (see AuthError).
 */
type Renewal =
  | { kind: "ok"; session: Session }
  | { kind: "rejected" }
  | { kind: "unreachable"; requestRefused?: true };

async function commit(deps: Deps, state: State): Promise<State> {
  await deps.store.save(state);
  return state;
}

/** An account whose session a turn just renewed or made, with the access token of it. */
interface Renewed {
  id: string;
  accessToken: string;
}

/**
 * Runs an operation in the queue, which notes in `renewed` each account whose session it
 * renewed, and then reads the boards of all of them at once with their access tokens,
 * after the turn, so that no other operation waits for the board service; the answer to a
 * tap waits for it at most BOARD_TIMEOUT_MS, also when a switch renewed two accounts.
 * Answers with the operation's outcome and the accounts as they are after that.
 */
async function withBoards<T extends { state: State }>(
  deps: Deps,
  operation: (renewed: Renewed[]) => Promise<T>,
): Promise<T> {
  const renewed: Renewed[] = [];
  const result = await deps.queue(() => operation(renewed));
  const reads = renewed.map(({ id, accessToken }) => ({
    id,
    boards: askBoards(deps, id, accessToken),
  }));
  let { state } = result;
  for (const { id, boards } of reads) {
    state = await keepBoards(deps, id, await boards, state);
  }
  return state === result.state ? result : { ...result, state };
}

/** The boards that the account sees, asked with an access token of it, or `null` on a failure. */
function askBoards(
  deps: Deps,
  id: string,
  accessToken: string,
): Promise<Board[] | null> {
  return readBoards(deps.fetcher, accessToken, id).catch(() => null);
}

/** Asks the board service for the boards of one account and keeps the answer. */
async function learnBoards(
  deps: Deps,
  id: string,
  accessToken: string,
  state: State,
): Promise<State> {
  return keepBoards(deps, id, await askBoards(deps, id, accessToken), state);
}

/**
 * Keeps what the board service answered for the account, in a turn of its own. A request
 * that failed, or an answer of another shape, is `null` and leaves the account with no
 * known boards, so no tile shows a chip on a guess; and since nothing else depends on it,
 * not even a store that fails here fails the operation that renewed the session: it
 * answers with `state`, the accounts as that operation left them.
 */
async function keepBoards(
  deps: Deps,
  id: string,
  boards: Board[] | null,
  state: State,
): Promise<State> {
  return deps
    .queue(async () => {
      const loaded = await deps.store.load();
      const next = noteBoards(loaded, id, boards);
      return next === loaded ? loaded : commit(deps, next);
    })
    .catch(() => state);
}

/**
 * Turns a sign-in request into a renewal outcome, or null when Autodarts refused the
 * session or the password. Only AuthError is ever thrown here.
 */
async function attempt(
  request: Promise<Session>,
): Promise<Exclude<Renewal, { kind: "rejected" }> | null> {
  try {
    return { kind: "ok", session: await request };
  } catch (error) {
    // A problem that may pass is reported as such; a refusal falls through so the
    // next way of signing in can be tried.
    const { kind, requestRefused } = error as AuthError;
    if (kind === "rejected") {
      return null;
    }
    return requestRefused
      ? { kind: "unreachable", requestRefused }
      : { kind: "unreachable" };
  }
}

/**
 * Makes a fresh session for an account: from its parked token, or, when that no
 * longer works, from its stored sign-in.
 */
async function renew(deps: Deps, profile: Profile): Promise<Renewal> {
  if (profile.token !== null) {
    const result = await attempt(refreshSession(deps.fetcher, profile.token));
    if (result !== null) {
      return result;
    }
  }
  if (profile.credentials !== null) {
    const result = await attempt(
      signIn(
        deps.fetcher,
        profile.credentials.username,
        profile.credentials.password,
      ),
    );
    if (result?.kind === "ok") {
      return ownSession(deps, profile.id, result.session);
    }
    if (result !== null) {
      return result;
    }
  }
  return { kind: "rejected" };
}

/**
 * Lets the session of a stored sign-in count only for the account that stored it. The
 * form takes any username or email, so a sign-in remembered for one tile may belong to
 * another account; kept under the tile, its token would bring the wrong player onto the
 * page or into a lobby, and the next renewal would spend it twice. Such a session ends at
 * once, and the account has to sign in again, as after a refused password.
 */
async function ownSession(
  deps: Deps,
  id: string,
  session: Session,
): Promise<Renewal> {
  const identity = await whose(deps, session);
  if (identity === null) {
    return { kind: "unreachable" };
  }
  if (identity.id !== id) {
    await revokeSession(deps.fetcher, session.refreshToken);
    return { kind: "rejected" };
  }
  return { kind: "ok", session };
}

/**
 * The account of a session, or null when Autodarts sent claims that the extension can't
 * read, as after a change of its access tokens, which may pass with an update. The token
 * that made the session is spent by then, so the caller keeps the fresh one all the same.
 */
function ownerOf(session: Session): Identity | null {
  try {
    return readIdentity(session.accessToken);
  } catch {
    return null;
  }
}

/**
 * The account of a session that a sign-in just made, or null when the extension can't
 * read it (`ownerOf`). Nobody keeps such a session, so it ends at once.
 */
async function whose(deps: Deps, session: Session): Promise<Identity | null> {
  const identity = ownerOf(session);
  if (identity === null) {
    await revokeSession(deps.fetcher, session.refreshToken);
  }
  return identity;
}

/**
 * How "Remember password" ended: the sign-in is kept, or Autodarts refused the username
 * or the password ("password"), they sign in another account than the tile's
 * ("otherAccount"), or Autodarts couldn't be reached to check them ("unreachable"). A
 * sign-in that isn't kept changes nothing.
 */
export type Remembering =
  | { state: State; ok: true; reason?: undefined }
  | {
      state: State;
      ok: false;
      reason: "password" | "otherAccount" | "unreachable";
    };

/**
 * Remembers the sign-in of an account after signing in with it once, so that a typo
 * shows now and not weeks later, when the session has ended and the sign-in is needed.
 * The session of that sign-in isn't wasted: an account that waits keeps it as its fresh
 * session, which also ends "Sign in again", and the session that it held before ends at
 * Autodarts. The account that plays has its session in the page, so the new one ends.
 */
export function rememberPassword(
  deps: Deps,
  id: string,
  credentials: Credentials,
): Promise<Remembering> {
  return withBoards(deps, async (renewed): Promise<Remembering> => {
    const state = await deps.store.load();
    const profile = find(state, id);
    if (profile === undefined) {
      return { state, ok: true };
    }
    let session: Session;
    try {
      session = await signIn(
        deps.fetcher,
        credentials.username,
        credentials.password,
      );
    } catch (error) {
      // signIn throws nothing but AuthError.
      return {
        state,
        ok: false,
        reason:
          (error as AuthError).kind === "rejected" ? "password" : "unreachable",
      };
    }
    const identity = await whose(deps, session);
    if (identity === null) {
      return { state, ok: false, reason: "unreachable" };
    }
    if (identity.id !== id) {
      await revokeSession(deps.fetcher, session.refreshToken);
      return { state, ok: false, reason: "otherAccount" };
    }
    const remembered = rememberCredentials(state, id, credentials);
    if (state.activeId === id) {
      const saved = await commit(deps, remembered);
      await revokeSession(deps.fetcher, session.refreshToken);
      return { state: saved, ok: true };
    }
    // The new session is kept before the old one ends, so the account always has one.
    const saved = await commit(
      deps,
      park(remembered, identity, session.refreshToken, deps.now()),
    );
    renewed.push({ id, accessToken: session.accessToken });
    if (profile.token !== null) {
      await revokeSession(deps.fetcher, profile.token);
    }
    return { state: saved, ok: true };
  });
}

/**
 * The accounts once the page holds no session of the account that played: it no longer
 * plays, and its session is gone. An account that remembers its password stays ready,
 * since the next renewal or tap signs it in with it, and one without is marked as needing
 * a new sign-in (`loseSession`): its tile would seem ready otherwise and fail at the tap.
 */
function leavePage(state: State): State {
  return state.activeId === null ? state : loseSession(state, state.activeId);
}

/** Saves the accounts once the page let go of who played; nothing to save while nobody did. */
async function commitLeft(deps: Deps, state: State): Promise<State> {
  const left = leavePage(state);
  return left === state ? state : commit(deps, left);
}

/**
 * Reflects, without the network, whether a session is in the page. When the active
 * account's session has vanished (a sign-out in the page), it no longer plays.
 */
export function syncFromPage(deps: Deps): Promise<State> {
  return deps.queue(async () => {
    const state = await deps.store.load();
    const token = await deps.page.readToken();
    return token !== null || state.activeId === null
      ? state
      : commit(deps, leavePage(state));
  });
}

/**
 * What the popup shows: the saved accounts, and whether a session is in the page. A
 * missing page simply counts as no session there.
 */
export function readView(deps: Deps): Promise<View> {
  return deps.queue(async () => {
    const state = await deps.store.load();
    const hasSession = await deps.page.readToken().then(
      (token) => token !== null,
      () => false,
    );
    return toView(state, hasSession, deps.now());
  });
}

/**
 * The name and the remembered sign-in of an account, for the sign-in page of Autodarts
 * that the popup fills in (decision 0384), or null for an account that remembers no
 * password, or that is gone. It reads the accounts in their turn, as every change does.
 */
export function signInOf(
  deps: Deps,
  id: string,
): Promise<{ name: string; credentials: Credentials } | null> {
  return deps.queue(async () => {
    const profile = find(await deps.store.load(), id);
    return profile?.credentials
      ? { name: profile.name, credentials: profile.credentials }
      : null;
  });
}

/**
 * Changes the saved accounts without the page or the network, such as remembering a
 * password or removing an account.
 */
export function edit(
  deps: Deps,
  change: (state: State) => State,
): Promise<State> {
  return deps.queue(async () => commit(deps, change(await deps.store.load())));
}

/**
 * How "Save this account" ended: done, with the account that was saved, or none when
 * the page held no session that Autodarts took, or nobody could say whose the session in
 * the page is, since Autodarts couldn't be reached or named no account that the extension
 * can read, which leaves the page signed in and saves nothing.
 */
export type AdoptResult =
  | {
      state: State;
      ok: true;
      identity: Identity | null;
      /** The account that played before, or null. */
      before: string | null;
      reason?: undefined;
    }
  | { state: State; ok: false; reason: "unreachable" };

/**
 * Claims the session currently signed in on the page as an account of the
 * extension. Because reading who it is rotates the token, the fresh token is
 * written straight back, so the page stays signed in.
 */
export function adoptCurrentSession(deps: Deps): Promise<AdoptResult> {
  return withBoards(deps, async (renewed): Promise<AdoptResult> => {
    const state = await deps.store.load();
    const token = await deps.page.takeToken();
    if (token === null) {
      return {
        state: await commit(deps, leavePage(state)),
        ok: true,
        identity: null,
        before: state.activeId,
      };
    }
    const claimed = await claim(deps, state, token, renewed);
    return claimed.kind === "unknown"
      ? { state: claimed.state, ok: false, reason: "unreachable" }
      : {
          state: claimed.state,
          ok: true,
          identity: claimed.identity,
          before: state.activeId,
        };
  });
}

/**
 * What became of the session in the page: its account plays on, saved (`identity`), or
 * Autodarts took no session from it (null); or nobody could say whose it is ("unknown"),
 * and the page stays signed in.
 */
type Claim =
  | { kind: "known"; state: State; identity: Identity | null }
  | { kind: "unknown"; state: State };

/**
 * Saves the account of a session in the page and lets it play on. Because reading who
 * it is rotates the token, the fresh token is written straight back. A session that
 * Autodarts turns away leaves the page. The caller took the token with `takeToken`; when
 * Autodarts can't be reached, the page gets it back. `saves` says whose session may count;
 * the page of anyone else goes on with the fresh token, and nothing is saved.
 */
async function claim(
  deps: Deps,
  loaded: State,
  token: string,
  renewed: Renewed[],
  saves: (identity: Identity) => boolean = () => true,
): Promise<Claim> {
  const renewal = await attempt(refreshSession(deps.fetcher, token));
  if (renewal === null) {
    if ((await deps.page.readToken()) !== token) {
      // The page renewed the token while it was read, so Autodarts turned the old one
      // away: the page holds a fresh session, which must stay.
      return { kind: "known", state: loaded, identity: null };
    }
    await deps.page.clearToken();
    return {
      kind: "known",
      state: await commit(deps, leavePage(loaded)),
      identity: null,
    };
  }
  if (renewal.kind === "unreachable") {
    await release(deps);
    return { kind: "unknown", state: loaded };
  }
  const { session } = renewal;
  const identity = ownerOf(session);
  if (identity === null) {
    // No new account is waited for any more: the write reloads the page, whose load would
    // try again, over and over.
    const state = await commit(deps, stopAdding(loaded));
    await deps.page.writeToken(session.refreshToken);
    return { kind: "unknown", state };
  }
  if (!saves(identity)) {
    await deps.page.writeToken(session.refreshToken);
    return { kind: "known", state: loaded, identity: null };
  }
  // The page's token is spent now: keep the fresh one before the page can fail.
  const left = identity.id === loaded.activeId ? loaded : leavePage(loaded);
  const state = await commit(
    deps,
    park(left, identity, session.refreshToken, deps.now()),
  );
  renewed.push({ id: identity.id, accessToken: session.accessToken });
  await deps.page.writeToken(session.refreshToken);
  return {
    kind: "known",
    state: await commit(deps, activate(state, identity.id, deps.now())),
    identity,
  };
}

/**
 * What became of a page that finished loading: the new account it signed in with was
 * saved, where `before` played until then, an account is being added but no session is there
 * to save yet, or no account is being added.
 */
export type PickUp =
  | {
      kind: "saved";
      state: State;
      identity: Identity;
      before: string | null;
    }
  | { kind: "waiting"; state: State }
  | { kind: "idle"; state: State };

/**
 * Saves the session that a new account signed in with on the page, while an account is
 * being added: the service worker asks each time an Autodarts page has finished
 * loading. Outside the window it changes nothing and spends no token, so a sign-in
 * later on is never saved by itself; a window that has run out is closed for good.
 *
 * Inside the window, `ready` runs first and says whether the page may be read now: the
 * service worker waits there until a page that just loaded has renewed the session it
 * started with, since a token sent a second time ends the session, and answers false
 * while a match runs, which saving the session would end with a reload.
 */
export function adoptNewSignIn(
  deps: Deps,
  ready: () => Promise<boolean> = () => Promise.resolve(true),
): Promise<PickUp> {
  return withBoards(deps, async (renewed): Promise<PickUp> => {
    const state = await deps.store.load();
    if (!isAdding(state, deps.now())) {
      return {
        kind: "idle",
        state:
          state.addingUntil === null
            ? state
            : await commit(deps, stopAdding(state)),
      };
    }
    if (!(await ready())) {
      return { kind: "waiting", state };
    }
    // A page that is still loading, or on the sign-in form, has no session yet.
    const token = await deps.page.takeToken().catch(() => null);
    if (token === null) {
      return { kind: "waiting", state };
    }
    // While Autodarts can't be reached, the next load of the page tries again.
    const claimed = await claim(deps, state, token, renewed);
    return claimed.kind === "unknown" || claimed.identity === null
      ? { kind: "waiting", state: claimed.state }
      : {
          kind: "saved",
          state: claimed.state,
          identity: claimed.identity,
          before: state.activeId,
        };
  });
}

/**
 * Waits for a new account from now on, as after the install, without signing anyone
 * out: the next session that the page signs in with is saved by itself.
 */
export function startAddingAccount(deps: Deps): Promise<State> {
  return edit(deps, (state) => startAdding(state, deps.now() + ADD_WINDOW_MS));
}

/** No longer waits for a new account, as when the person cancels "Add account". */
export function stopAddingAccount(deps: Deps): Promise<State> {
  return edit(deps, stopAdding);
}

/**
 * How a switch or a sign-out ended, for the popup to show: done in the page, or not,
 * and then why: the account must sign in again, or Autodarts was unreachable.
 */
export type SwitchResult =
  | { state: State; ok: true; reason?: undefined }
  | { state: State; ok: false; reason: "signin" | "unreachable" };

/**
 * Brings an account onto the page. The account playing now, if any, keeps its
 * session parked, so a tap can bring it back without a new sign-in. A second tap on
 * the same account waits for the first and then finds it playing, so it spends no
 * token.
 */
export function switchTo(deps: Deps, id: string): Promise<SwitchResult> {
  return withBoards(deps, (renewed) => bringOn(deps, id, renewed));
}

async function bringOn(
  deps: Deps,
  id: string,
  renewed: Renewed[],
): Promise<SwitchResult> {
  let state = await deps.store.load();
  const target = find(state, id);
  if (target === undefined || state.activeId === id) {
    return { state, ok: true };
  }
  // Reading the page first: without a page, the switch fails before a token is spent.
  await deps.page.readToken();
  const renewal = await renew(deps, target);
  if (renewal.kind === "unreachable") {
    return { state, ok: false, reason: "unreachable" };
  }
  if (renewal.kind === "rejected") {
    return signedInOnPage(deps, state, id, renewed);
  }
  // The old token is spent now: keep the fresh one before the page can fail.
  const identity = ownerOf(renewal.session);
  if (identity === null) {
    return {
      state: await commit(
        deps,
        stash(state, id, renewal.session.refreshToken, deps.now()),
      ),
      ok: false,
      reason: "unreachable",
    };
  }
  state = await commit(
    deps,
    park(state, identity, renewal.session.refreshToken, deps.now()),
  );
  renewed.push({ id: identity.id, accessToken: renewal.session.accessToken });
  const kept = await keepOutgoing(deps, state, renewed);
  if (kept === null) {
    return { state, ok: false, reason: "unreachable" };
  }
  await deps.page.writeToken(renewal.session.refreshToken);
  return {
    state: await commit(deps, activate(kept, identity.id, deps.now())),
    ok: true,
  };
}

/**
 * Brings on an account that has no session of its own any more: while no account plays,
 * its player may have signed in right on the page, as "Sign in again" invites them to.
 * The page then keeps that session, which plays under their tile from now on. The session
 * of another player with a tile plays on under theirs, and that of anyone else stays in
 * the page as it is; the account then has to sign in again. While another account seems to
 * play, a tap that fails spends no token of the page.
 */
async function signedInOnPage(
  deps: Deps,
  state: State,
  id: string,
  renewed: Renewed[],
): Promise<SwitchResult> {
  const token = state.activeId === null ? await deps.page.takeToken() : null;
  const claimed: Claim =
    token === null
      ? { kind: "known", state, identity: null }
      : await claim(
          deps,
          state,
          token,
          renewed,
          (owner) => find(state, owner.id) !== undefined,
        );
  if (claimed.kind === "unknown") {
    return { state: claimed.state, ok: false, reason: "unreachable" };
  }
  if (claimed.identity?.id === id) {
    return { state: claimed.state, ok: true };
  }
  return {
    state: await commit(deps, endSession(claimed.state, id)),
    ok: false,
    reason: "signin",
  };
}

/**
 * Keeps the session of the page with the account it belongs to, as the page is about
 * to let go of it. Renewing it is the only way to learn whose it is, and no renewal
 * behind the page's back: the page gets another token, or none, right after. So this
 * runs last, once nothing can stop the change any more, and reads the token as late
 * as it can, since a token that the page renewed in the meantime would count as stolen
 * when it comes a second time.
 *
 * The account that played last needs a new session when the page holds none, or one that
 * isn't its own: it was signed out in the page. Its remembered password isn't tried here,
 * so an account with one stays ready for the next renewal or tap (`leavePage`). A session
 * of an account without a tile leaves with the page: a sign-in is saved only with a tap,
 * and nobody holds its token any more. It is the same while no account plays: a player
 * with a tile who signed in right on the page, such as after a break that signed the
 * display out, finds their session under it (decision 0416).
 *
 * Answers with the accounts, of which none plays, or with null when nobody can say whose
 * the session is, since Autodarts can't be reached or names no account that the extension
 * can read: then no account changed, and the page stays signed in.
 */
async function keepOutgoing(
  deps: Deps,
  state: State,
  renewed: Renewed[],
): Promise<State | null> {
  const token = await deps.page.takeToken();
  if (token === null) {
    return commitLeft(deps, state);
  }
  const renewal = await renewOutgoing(deps, token);
  if (renewal.kind === "unreachable") {
    await release(deps);
    return null;
  }
  if (renewal.kind === "rejected") {
    return commitLeft(deps, state);
  }
  // The page's token is spent now: keep the fresh one before the page can fail.
  const identity = ownerOf(renewal.session);
  if (identity === null) {
    await deps.page.writeToken(renewal.session.refreshToken);
    return null;
  }
  const left = identity.id === state.activeId ? state : leavePage(state);
  if (find(left, identity.id) === undefined) {
    return commitLeft(deps, state);
  }
  renewed.push({ id: identity.id, accessToken: renewal.session.accessToken });
  return commit(
    deps,
    park(left, identity, renewal.session.refreshToken, deps.now()),
  );
}

/**
 * Renews the session of the page, whose token the caller took with `takeToken`. A
 * token that Autodarts refuses may be one that the page renewed while it was on its
 * way, so it counts as refused only when the page still holds it or holds none.
 */
async function renewOutgoing(deps: Deps, token: string): Promise<Renewal> {
  const result = await attempt(refreshSession(deps.fetcher, token));
  if (result !== null) {
    return result;
  }
  const current = await deps.page.takeToken();
  return current === null || current === token
    ? { kind: "rejected" }
    : renewOutgoing(deps, current);
}

/**
 * Gives the page back the token that a renewal took and didn't spend, as when Autodarts
 * couldn't be reached. A page that went away in the meantime fails nothing more: the
 * renewal failed already, and the next page starts without that token, since nobody can
 * say whether Autodarts spent it.
 */
async function release(deps: Deps): Promise<void> {
  await deps.page.releaseToken().catch(() => undefined);
}

/**
 * Signs the page out so that a new account can sign in, and waits for it: the session
 * that the page signs in with next, within the window, is saved by itself. The account
 * playing now keeps its session parked first, so it is not lost; while Autodarts can't
 * say whose the session in the page is, the page stays as it is.
 */
export function signOutForNewAccount(deps: Deps): Promise<SwitchResult> {
  return withBoards(deps, (renewed) => signOut(deps, true, renewed));
}

/**
 * Signs the page out after a break on the display of a venue, so that the next games
 * count for nobody: the account that played keeps its session parked, as at a switch,
 * and no new account is waited for, not even after an "Add account" that nobody
 * finished, so the next sign-in on the page is no account of the extension until a
 * person saves it. While Autodarts can't say whose the session in the page is, the
 * page stays as it is, and the next look tries again.
 */
export function leaveDisplay(deps: Deps): Promise<SwitchResult> {
  return withBoards(deps, (renewed) => signOut(deps, false, renewed));
}

async function signOut(
  deps: Deps,
  waitForNew: boolean,
  renewed: Renewed[],
): Promise<SwitchResult> {
  const state = await deps.store.load();
  // Keep the session before the page lets go of it.
  const kept = await keepOutgoing(deps, state, renewed);
  if (kept === null) {
    return { state, ok: false, reason: "unreachable" };
  }
  await deps.page.clearToken();
  const signedOut = deactivate(kept);
  return {
    state: await commit(
      deps,
      waitForNew
        ? startAdding(signedOut, deps.now() + ADD_WINDOW_MS)
        : stopAdding(signedOut),
    ),
    ok: true,
  };
}

/**
 * Why a parked account took no seat in a lobby: it plays on the page, it has to sign
 * in again, Autodarts couldn't be reached, or Autodarts refused the seat, because the
 * lobby is gone, full or started, or has no board.
 */
export type JoinFailure = "playing" | "signin" | "unreachable" | "refused";

/**
 * How a join ended: the account that sits in the lobby now, or null for an account
 * that the extension doesn't know (any more), and whether it had that seat already,
 * so that nothing was sent; or why it took none.
 */
export type JoinResult =
  | { state: State; ok: true; seated: Identity | null; kept: boolean }
  | { state: State; ok: false; reason: JoinFailure };

/**
 * Seats a parked account in a lobby at the board of the display, the one where the
 * account that plays on the page sits (or else the board of the host), as if the player had
 * joined from their phone, so the match counts for their own account too. The page
 * stays as it is: the account that plays there keeps playing, and the session of the
 * joined account stays parked. No token reaches the page.
 *
 * The renewal takes its turn in the queue, as every renewal does, and keeps the rotated
 * refresh token before anything else. The join needs only the access token of that
 * renewal and changes no account, so it runs after the turn, and a slow lobby doesn't
 * hold up a tap.
 *
 * The account that plays on the page has no parked session: its token belongs to the
 * page, which the extension never renews behind the page's back, so it isn't seated
 * this way.
 */
export async function joinLobbyAs(
  deps: Deps,
  id: string,
  lobbyId: string,
): Promise<JoinResult> {
  const turn = await deps.queue(() => sessionToJoin(deps, id));
  if (!("session" in turn)) {
    return turn;
  }
  const { accessToken } = turn.session;
  const player = ownerOf(turn.session);
  if (player === null) {
    // The lobby takes a player by name, which the access token didn't give.
    return { state: turn.state, ok: false, reason: "unreachable" };
  }
  let join: Join;
  try {
    join = await joinLobby(
      deps.fetcher,
      accessToken,
      lobbyId,
      player,
      turn.state.activeId,
    );
  } catch (error) {
    // joinLobby throws nothing but AuthError. The boards are read after the join, which
    // waits for nothing else.
    return {
      state: await learnBoards(deps, id, accessToken, turn.state),
      ok: false,
      reason:
        (error as AuthError).kind === "rejected" ? "refused" : "unreachable",
    };
  }
  // A player who still sits in the lobby, such as after a second tap, keeps that seat:
  // the lobby was read first, and no second seat was asked for. Either way the account
  // plays now, which the order of the tiles by the last game takes up.
  const state = await deps.queue(async () =>
    commit(deps, played(await deps.store.load(), id, deps.now())),
  );
  return {
    state: await learnBoards(deps, id, accessToken, state),
    ok: true,
    seated: player,
    kept: join === "seated",
  };
}

/** A fresh session of a parked account, which is saved first, or why there is none. */
async function sessionToJoin(
  deps: Deps,
  id: string,
): Promise<JoinResult | { state: State; session: Session }> {
  const state = await deps.store.load();
  const profile = find(state, id);
  if (profile === undefined) {
    return { state, ok: true, seated: null, kept: false };
  }
  if (state.activeId === id) {
    return { state, ok: false, reason: "playing" };
  }
  const renewal = await renew(deps, profile);
  if (renewal.kind === "unreachable") {
    return { state, ok: false, reason: "unreachable" };
  }
  if (renewal.kind === "rejected") {
    return {
      state: await commit(deps, endSession(state, id)),
      ok: false,
      reason: "signin",
    };
  }
  // The old token is spent now: keep the fresh one before the join can fail.
  return {
    state: await commit(
      deps,
      stash(state, id, renewal.session.refreshToken, deps.now()),
    ),
    session: renewal.session,
  };
}

/**
 * How a removal ended. "removed": the accounts are forgotten, and `ended` says whether
 * Autodarts ended every session of them; false when it couldn't be reached, and each
 * session it didn't end lasts until it expires by itself. "match": the account plays
 * on the page, which may not sign out now, as while a match runs; nothing changed.
 */
export type Removal =
  | { kind: "removed"; state: State; ended: boolean }
  | { kind: "match"; state: State };

/**
 * Removes an account and ends its session at Autodarts first: the parked one, or,
 * while the account plays, the one in the page, which signs out for it. `mayLeave`
 * runs only then and says whether the page may sign out now, which reloads it and
 * ends a match that runs there. Without a page that answers, it fails before anything
 * changes, so the service worker can open one and try again. The account is forgotten
 * also when Autodarts can't be reached: `ended` then says so.
 *
 * The session in the page ends only when Autodarts names the removed account as its
 * owner: someone may have signed in as another account right in the page since, and
 * that session stays there, fresh, and plays on (`pageSession`).
 */
export function removeAccount(
  deps: Deps,
  id: string,
  mayLeave: () => Promise<boolean> = () => Promise.resolve(true),
): Promise<Removal> {
  return deps.queue(async (): Promise<Removal> => {
    const state = await deps.store.load();
    const profile = find(state, id);
    if (profile === undefined) {
      return { kind: "removed", state, ended: true };
    }
    const tokens = profile.token === null ? [] : [profile.token];
    let page: PageSession = { kind: "none" };
    if (state.activeId === id) {
      if (!(await mayLeave())) {
        return { kind: "match", state };
      }
      page = await pageSession(deps, (owner) => owner === id);
    }
    const ended = await endSessions(deps, tokens, page);
    const left = forget(state, id);
    return {
      kind: "removed",
      // The account whose session stays in the page plays on, if it has a tile.
      state: await commit(
        deps,
        page.kind === "theirs" ? activate(left, page.owner) : left,
      ),
      ended,
    };
  });
}

/**
 * How the removal of an account by itself ended: it left, it stays, since it plays or
 * played in the meantime, or it stays until Autodarts can be reached to end its session.
 */
export type Departure = "removed" | "kept" | "unreachable";

/**
 * Removes a parked account by itself, such as of a guest who didn't play for some days,
 * and ends its session at Autodarts first. `leaves` decides in the turn of the removal,
 * on the account as it is then, so that a player who came on meanwhile stays. Unlike a
 * removal that a person asks for, it waits for Autodarts: nobody is there to read that
 * the session outlives the account.
 */
export function removeByItself(
  deps: Omit<Deps, "page">,
  id: string,
  leaves: (profile: Profile) => Promise<boolean>,
): Promise<Departure> {
  return deps.queue(async (): Promise<Departure> => {
    const state = await deps.store.load();
    const profile = find(state, id);
    if (
      profile === undefined ||
      state.activeId === id ||
      !(await leaves(profile))
    ) {
      return "kept";
    }
    if (
      profile.token !== null &&
      !(await revokeSession(deps.fetcher, profile.token))
    ) {
      return "unreachable";
    }
    await deps.store.save(forget(state, id));
    return "removed";
  });
}

/**
 * Forgets every account, as before a display changes hands: ends the session of each
 * one at Autodarts, the one in the page too while an account of the extension plays
 * there, which signs the page out, and then runs `wipe`, which deletes what else the
 * extension keeps. A session in the page that no account keeps stays: it was never the
 * extension's, also when someone signed in with it while an account of the extension
 * seemed to play. `mayLeave` and the outcome work as for `removeAccount`.
 */
export function forgetAll(
  deps: Deps,
  wipe: () => Promise<void>,
  mayLeave: () => Promise<boolean> = () => Promise.resolve(true),
): Promise<Removal> {
  return deps.queue(async (): Promise<Removal> => {
    const state = await deps.store.load();
    const tokens = state.profiles.flatMap((profile) =>
      profile.token === null ? [] : [profile.token],
    );
    let page: PageSession = { kind: "none" };
    if (state.activeId !== null) {
      if (!(await mayLeave())) {
        return { kind: "match", state };
      }
      page = await pageSession(
        deps,
        (owner) => find(state, owner) !== undefined,
      );
    }
    const ended = await endSessions(deps, tokens, page);
    // The accounts go first, so that none is left over should the wipe fail.
    const cleared = await commit(deps, EMPTY);
    await wipe();
    return { kind: "removed", state: cleared, ended };
  });
}

/**
 * The session of the page, as a removal finds it: one of the accounts that go ("ours",
 * with its fresh token, for the removal to end), one of somebody else ("theirs"), none
 * (or one that is over already), or one whose owner nobody could say, since Autodarts
 * couldn't be reached or named no account that the extension can read.
 */
type PageSession =
  | { kind: "ours"; token: string }
  | { kind: "theirs"; owner: string }
  | { kind: "none" }
  | { kind: "unknown" };

/**
 * Learns whose the session in the page is, as `keepOutgoing` does: by renewing it, the
 * only way to ask Autodarts. A session that `ours` doesn't claim gets its fresh token
 * written straight back, as at `claim`, and stays in the page. While Autodarts can't be
 * reached, the page keeps its token and stays as it is.
 */
async function pageSession(
  deps: Deps,
  ours: (owner: string) => boolean,
): Promise<PageSession> {
  const live = await deps.page.takeToken();
  if (live === null) {
    return { kind: "none" };
  }
  const renewal = await renewOutgoing(deps, live);
  if (renewal.kind === "unreachable") {
    await release(deps);
    return { kind: "unknown" };
  }
  if (renewal.kind === "rejected") {
    // Over already: Autodarts has nothing more to end. The page still holds that spent
    // token (`renewOutgoing` checked it), so it signs out of it, as `claim` does.
    await deps.page.clearToken();
    return { kind: "none" };
  }
  const owner = ownerOf(renewal.session)?.id;
  if (owner !== undefined && ours(owner)) {
    return { kind: "ours", token: renewal.session.refreshToken };
  }
  await deps.page.writeToken(renewal.session.refreshToken);
  return owner === undefined ? { kind: "unknown" } : { kind: "theirs", owner };
}

/**
 * Ends the sessions of a removal at Autodarts, that of the page too when it is one of
 * them, and only then signs the page out of it: should the page fail and the removal
 * run again, its session is over already. True when every one is over; false too when
 * nobody could say whose the session in the page is, which then lasts.
 */
async function endSessions(
  deps: Deps,
  tokens: string[],
  page: PageSession,
): Promise<boolean> {
  if (page.kind !== "ours") {
    const ended = await revokeAll(deps, tokens);
    return ended && page.kind !== "unknown";
  }
  const ended = await revokeAll(deps, [...tokens, page.token]);
  await deps.page.clearToken();
  return ended;
}

/**
 * Ends sessions at Autodarts, all at once: each has a token of its own, so none waits
 * for another. True when every one is over.
 */
async function revokeAll(deps: Deps, tokens: string[]): Promise<boolean> {
  const results = await Promise.all(
    tokens.map((token) => revokeSession(deps.fetcher, token)),
  );
  return results.every(Boolean);
}

/** How a renewal of the parked sessions ended: the accounts, and how each one went. */
export interface RefreshRun extends RunCounts {
  state: State;
}

/**
 * What became of one account in a renewal; "skipped" when a switch took it meanwhile,
 * and "requestRefused" when Autodarts refused the request itself, which counts as
 * unreachable as well.
 */
type Outcome = keyof RunCounts | "skipped";

/**
 * Keeps every parked session fresh, so a stored account can play at any time, and signs
 * in with its remembered password each account whose session is gone but whose password
 * nothing refused yet, such as after a sign-out on the page. An account whose token has
 * died and whose stored sign-in is refused, or that has none, is marked as needing one;
 * a temporary problem keeps its session for the next run and marks since when its
 * renewal fails, until a renewal works again.
 *
 * Each account takes a turn of its own in the queue, so a tap waits for one renewal at
 * most, and each fresh token is saved as soon as it arrives. The counts tell the
 * service worker whether to try again soon and whether Autodarts turned everyone away.
 */
export async function refreshParked(deps: Deps): Promise<RefreshRun> {
  const run: RefreshRun = {
    state: await deps.queue(() => deps.store.load()),
    renewed: 0,
    rejected: 0,
    unreachable: 0,
    requestRefused: 0,
  };
  for (const { id } of renewable(run.state)) {
    const { state, outcome } = await withBoards(deps, (renewed) =>
      refreshOne(deps, id, renewed),
    );
    run.state = state;
    if (outcome === "requestRefused") {
      run.unreachable += 1;
    }
    if (outcome !== "skipped") {
      run[outcome] += 1;
    }
  }
  return run;
}

async function refreshOne(
  deps: Deps,
  id: string,
  renewed: Renewed[],
): Promise<{ state: State; outcome: Outcome }> {
  const state = await deps.store.load();
  // A switch may have run since the list was made: renew only what still waits for it.
  const profile = renewable(state).find((candidate) => candidate.id === id);
  if (profile === undefined) {
    return { state, outcome: "skipped" };
  }
  const renewal = await renew(deps, profile);
  if (renewal.kind === "ok") {
    renewed.push({ id, accessToken: renewal.session.accessToken });
    return {
      state: await commit(
        deps,
        stash(state, id, renewal.session.refreshToken, deps.now()),
      ),
      outcome: "renewed",
    };
  }
  if (renewal.kind === "rejected") {
    return {
      state: await commit(deps, endSession(state, id)),
      outcome: "rejected",
    };
  }
  // The session stays for the next try, and the account shows since when renewing fails.
  const failing = failRenewal(state, id, deps.now());
  return {
    state: failing === state ? state : await commit(deps, failing),
    outcome: renewal.requestRefused ? "requestRefused" : "unreachable",
  };
}
