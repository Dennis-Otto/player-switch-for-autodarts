import assert from "node:assert/strict";
import { test } from "node:test";

import type { Identity } from "../src/autodarts.ts";
import {
  DIAGNOSTICS_KEY,
  type DiagnosticEvent,
  type Diagnostics,
} from "../src/diagnostics.ts";
import { REFRESH_PERIOD_MINUTES, RETRY_MS } from "../src/health.ts";
import { LINE_KEY, LINE_LASTS_MS, NO_LINE } from "../src/line.ts";
import { SEATS_KEY } from "../src/lobby.ts";
import type {
  PageButtonView,
  PlayersView,
  VenueAccount,
} from "../src/messages.ts";
import { SETTINGS_KEY } from "../src/page.ts";
import { SIGN_IN_FORM } from "../src/signin.ts";
import {
  deactivate,
  EMPTY,
  endSession,
  find,
  park,
  played,
  rememberCredentials,
  STATE_VERSION,
  type State,
  setActive,
  startAdding,
  stash,
} from "../src/state.ts";
import { ACCOUNTS_KEY } from "../src/storage.ts";
import { ADD_WINDOW_MS } from "../src/switch.ts";
import { PLAY_URL } from "../src/tabs.ts";
import {
  ACTIVITY_KEY,
  hashPin,
  LOCKOUT_KEY,
  MAX_FAILURES,
  NOTICE_KEY,
  type PinHash,
  VENUE_KEY,
} from "../src/venue.ts";
import {
  BADGE_COLORS,
  BADGE_TEXT_COLOR,
  SAVED_BADGE_MS,
  SAVED_COLOR,
} from "../src/worker/badge.ts";
import { IDLE_ALARM } from "../src/worker/break.ts";
import { HEALTH_KEY, REQUEST_TIMEOUT_MS } from "../src/worker/context.ts";
import { PICK_UP_DELAYS_MS } from "../src/worker/pick-up.ts";
import { REFRESH_ALARM } from "../src/worker/renewal.ts";
import {
  EXTENSION_ID,
  FakeBrowser,
  type FakeTab,
  PLAY,
  POPUP,
  SIGN_IN,
  SWITCHER,
  settle,
  until,
} from "./browser.ts";
import { REFRESH_WITHOUT_TOKEN } from "./e2e/fake/recorded.ts";
import { counting, jsonResponse } from "./helpers.ts";

const ada: Identity = {
  id: "ada",
  username: "ada",
  name: "ada",
  picture: null,
};
const bob: Identity = {
  id: "bob",
  username: "bob",
  name: "bob",
  picture: null,
};
const MATCH = "https://play.autodarts.com/matches/42";
const MINUTE = 60_000;

/** A browser whose renewal ran just now, so that the start of the worker renews nothing. */
function browser(): FakeBrowser {
  const fake = new FakeBrowser();
  fake.local.data.set(HEALTH_KEY, {
    lastRefreshAt: fake.clock,
    lastAttemptAt: fake.clock,
    suspectedChange: false,
  });
  fake.alarmsSet.set(REFRESH_ALARM, {});
  return fake;
}

/** Ada plays on the page, and Bob's session is parked. */
async function twoPlayers(
  fake: FakeBrowser,
  extra: (state: State) => State = (s) => s,
) {
  fake.pageToken = fake.autodarts.issue("ada");
  const parked = park(
    setActive(EMPTY, ada),
    bob,
    fake.autodarts.issue("bob"),
    fake.clock,
  );
  await fake.seed(extra(parked));
}

/** Nobody used the display for ten minutes, which it has said for a minute already. */
function nobodyThere(fake: FakeBrowser): void {
  fake.sessionArea.data.set(ACTIVITY_KEY, fake.clock - 10 * MINUTE);
  fake.sessionArea.data.set(NOTICE_KEY, fake.clock - MINUTE);
}

/** What the Autodarts tabs were told of a return, the names of the house account or null. */
function notices(fake: FakeBrowser): [number, unknown][] {
  return fake.told.flatMap(({ tabId, message }) =>
    message.action === "returning" ? [[tabId, message.notice]] : [],
  );
}

/** Starts the worker and waits for the check of its start. */
async function started(fake: FakeBrowser) {
  await fake.start().ready;
  await settle();
}

/** Any answer to a request of the popup, with each of its fields that a test reads. */
interface Reply {
  ok?: boolean;
  reason?: string;
  pin?: string;
  wrong?: boolean;
  retryIn?: number;
  page?: boolean;
  saved?: { name: string; username: string };
  joined?: string;
  kept?: boolean;
  filled?: string;
  error?: string;
  diagnostics?: Diagnostics;
  view: PlayersView;
}

/** Any answer to a request of the options page. */
interface Venue {
  ok?: boolean;
  reason?: string;
  pin?: string;
  wrong?: boolean;
  error?: string;
  status: {
    manager: boolean;
    idleMinutes: number | null;
    house: string | null;
    guestDays: number | null;
    accounts: VenueAccount[];
  } | null;
}

/** A request of the popup, and its answer. */
async function popup(
  fake: FakeBrowser,
  message: Record<string, unknown>,
  sender: object = { id: EXTENSION_ID, url: POPUP },
): Promise<Reply> {
  const { handled, reply } = await fake.send(
    { type: "popup", ...message },
    sender,
  );
  assert.equal(handled, true, JSON.stringify(message));
  return reply as Reply;
}

async function venue(
  fake: FakeBrowser,
  message: Record<string, unknown>,
): Promise<Venue> {
  const { handled, reply } = await fake.send({ type: "venue", ...message });
  assert.equal(handled, true);
  return reply as Venue;
}

/** A hash of a PIN that is quick to check, as a stored one may be. */
const quickHash = (pin: string): Promise<PinHash> => hashPin(pin, crypto, 1);

async function accounts(fake: FakeBrowser): Promise<State> {
  return fake.store().load();
}

test("the worker keeps the accounts from the content scripts and sets the color of the badge text", async () => {
  const fake = browser();
  await started(fake);
  assert.equal(fake.local.accessLevel, "TRUSTED_CONTEXTS");
  assert.equal(fake.badge.textColor, BADGE_TEXT_COLOR);
  assert.deepEqual(fake.logs, []);
});

test("a browser that can't keep the storage from the content scripts leaves a trace, and an old one without a badge text color still starts", async () => {
  const fake = browser();
  fake.local.setAccessLevel = undefined;
  fake.action.setBadgeTextColor = undefined;
  await started(fake);
  assert.deepEqual(fake.logs, [
    "Player Switch: keeping the saved accounts from the Autodarts page failed.",
  ]);
  // Firefox fails so at each start of the worker, once a minute while the venue mode
  // returns the display: its ring of events would soon hold nothing else.
  assert.equal(fake.local.data.has(DIAGNOSTICS_KEY), false);

  const failing = browser();
  failing.action.setBadgeTextColor = () => Promise.reject(new Error("old"));
  await started(failing);
  assert.deepEqual(failing.logs, []);
});

test("a start without the alarm and a renewal long ago renews the parked sessions and sets the alarm", async () => {
  const fake = new FakeBrowser();
  await twoPlayers(fake);
  const bobBefore = find(await accounts(fake), "bob")?.token;
  await started(fake);

  assert.deepEqual(fake.autodarts.refreshes, [bobBefore]);
  const health = fake.local.data.get(HEALTH_KEY) as { lastRefreshAt: number };
  assert.equal(health.lastRefreshAt, fake.clock);
  assert.deepEqual(fake.alarmsSet.get(REFRESH_ALARM), {
    when: fake.clock + REFRESH_PERIOD_MINUTES * MINUTE,
    periodInMinutes: REFRESH_PERIOD_MINUTES,
  });
  // The badge is back, with nobody who has to sign in again.
  assert.equal(fake.badge.title, "extName");
  assert.equal(fake.badge.color, BADGE_COLORS.none);
});

test("a start that tried a moment ago sets the alarm for the retry and renews nothing", async () => {
  const fake = new FakeBrowser();
  fake.local.data.set(HEALTH_KEY, {
    lastRefreshAt: null,
    lastAttemptAt: fake.clock - MINUTE,
    suspectedChange: false,
  });
  await twoPlayers(fake);
  await started(fake);
  assert.deepEqual(fake.autodarts.refreshes, []);
  assert.equal(
    fake.alarmsSet.get(REFRESH_ALARM)?.when,
    fake.clock - MINUTE + RETRY_MS,
  );
});

test("the renewal runs once however often the browser wakes the worker, and a failure of the start leaves a trace", async () => {
  const fake = browser();
  const worker = fake.start();
  fake.runtime.onStartup.fire();
  fake.runtime.onInstalled.fire({ reason: "chrome_update" });
  await worker.ready;
  assert.deepEqual(fake.opened, []);
  assert.deepEqual(fake.injected, []);

  const broken = browser();
  broken.broken.add("alarms.get");
  await started(broken);
  assert.deepEqual(broken.logs, [
    "Player Switch: the check of the renewal at the start failed.",
  ]);
});

test("the alarm renews the parked sessions, and two alarms close together share one run", async () => {
  const fake = browser();
  await twoPlayers(fake);
  await started(fake);
  fake.alarms.onAlarm.fire({ name: REFRESH_ALARM });
  fake.alarms.onAlarm.fire({ name: REFRESH_ALARM });
  fake.alarms.onAlarm.fire({ name: "something-else" });
  await until(() => fake.autodarts.refreshes.length === 1, "the renewal");
  await settle();
  assert.equal(fake.autodarts.refreshes.length, 1);
  assert.equal(fake.autodarts.reuses, 0);

  fake.local.failing.set = true;
  fake.alarms.onAlarm.fire({ name: REFRESH_ALARM });
  await until(() => fake.logs.length > 0, "the trace");
  assert.ok(
    fake.logs.includes(
      "Player Switch: the renewal of the parked sessions failed.",
    ),
  );
});

test("a renewal whose request Autodarts refuses itself keeps the sessions, retries soon and suggests an update at once", async () => {
  const fake = browser();
  await twoPlayers(fake);
  const parked = find(await accounts(fake), "bob")?.token;
  const platform = fake.platform();
  const fetcher = counting((url, init) =>
    url.endsWith("/refresh")
      ? Promise.resolve(
          jsonResponse(
            REFRESH_WITHOUT_TOKEN.body,
            REFRESH_WITHOUT_TOKEN.status,
          ),
        )
      : fake.autodarts.fetch(url, init),
  );
  const { startWorker } = await import("../src/worker.ts");
  await startWorker(fake, { ...platform, fetch: fetcher }).ready;
  fake.alarms.onAlarm.fire({ name: REFRESH_ALARM });
  await until(
    () =>
      (fake.local.data.get(HEALTH_KEY) as { requestRefused?: boolean })
        .requestRefused === true,
    "the record of the run",
  );
  await settle();
  const bobNow = find(await accounts(fake), "bob");
  assert.equal(bobNow?.token, parked, "the parked session is kept");
  assert.equal(bobNow?.needsSignIn, false);
  assert.equal(
    fake.alarmsSet.get(REFRESH_ALARM)?.when,
    fake.clock + RETRY_MS,
    "the next run comes soon",
  );
  const reply = await popup(fake, { action: "view" });
  assert.equal(reply.view.updateHint, true);
});

test("Autodarts gets at most 20 seconds for a request", async (t) => {
  const fake = browser();
  await twoPlayers(fake);
  const timeout = t.mock.method(AbortSignal, "timeout");
  const signals: (AbortSignal | null | undefined)[] = [];
  const platform = fake.platform();
  const fetcher = counting((url, init) => {
    signals.push(init.signal);
    return fake.autodarts.fetch(url, init);
  });
  const { startWorker } = await import("../src/worker.ts");
  await startWorker(fake, { ...platform, fetch: fetcher }).ready;
  fake.alarms.onAlarm.fire({ name: REFRESH_ALARM });
  await until(() => fetcher.calls === 1, "the request");
  assert.equal(REQUEST_TIMEOUT_MS, 20_000);
  const [limit] = timeout.mock.calls;
  assert.deepEqual(limit?.arguments, [REQUEST_TIMEOUT_MS]);
  assert.ok(signals[0] instanceof AbortSignal);
  assert.equal(signals[0], limit?.result);
});

test("a request with a shorter limit of its own, as that of the boards, ends at the sooner one", async () => {
  const { limitOf } = await import("../src/worker/context.ts");
  assert.equal(limitOf(undefined).aborted, false);
  assert.equal(limitOf(null).aborted, false);
  const own = new AbortController();
  const limit = limitOf(own.signal);
  assert.equal(limit.aborted, false);
  own.abort();
  assert.equal(limit.aborted, true);
});

test("the install waits for the first account, opens the welcome page and gives the open Autodarts tabs the content script", async () => {
  const fake = browser();
  await started(fake);
  const tab = fake.addTab({ answers: false });
  fake.runtime.onInstalled.fire({ reason: "install" });
  await until(() => fake.opened.length === 1, "the welcome page");

  assert.deepEqual(fake.opened, [
    `chrome-extension://${EXTENSION_ID}/welcome.html`,
  ]);
  assert.ok(fake.injected.includes(tab.id));
  assert.equal(tab.answers, true);
  const state = await accounts(fake);
  assert.equal(state.addingUntil, fake.clock + ADD_WINDOW_MS);
});

test("an update seals the accounts in the format of this version and gives the open tabs the new script, without a welcome", async () => {
  const fake = browser();
  // A version up to 0.2.0 kept each session and password in plain text.
  fake.local.data.set(ACCOUNTS_KEY, {
    profiles: [
      {
        ...bob,
        token: "rt-in-plain-text",
        credentials: { username: "bob", password: "pw-in-plain-text" },
      },
    ],
    activeId: null,
  });
  await started(fake);
  const tab = fake.addTab({ blocked: true, answers: false });
  fake.runtime.onInstalled.fire({ reason: "update" });
  await until(() => fake.injected.includes(tab.id), "the injection");
  await settle();
  assert.deepEqual(fake.opened, []);
  assert.deepEqual(fake.logs, []);
  const stored = fake.local.data.get(ACCOUNTS_KEY) as { version?: number };
  assert.equal(stored.version, STATE_VERSION);
  assert.ok(!JSON.stringify(stored).includes("in-plain-text"));
  const sealed = find(await accounts(fake), "bob");
  assert.equal(sealed?.token, "rt-in-plain-text");
  assert.equal(sealed?.credentials?.password, "pw-in-plain-text");
});

test("failures of an install or an update leave a trace", async () => {
  const fake = browser();
  await started(fake);
  fake.broken.add("tabs.query");
  fake.local.failing.get = true;
  fake.runtime.onInstalled.fire({ reason: "install" });
  fake.runtime.onInstalled.fire({ reason: "update" });
  await until(() => fake.logs.length >= 3, "the traces");
  assert.deepEqual(
    new Set(fake.logs),
    new Set([
      "Player Switch: adding the button to the open Autodarts tabs failed.",
      "Player Switch: the welcome failed.",
      "Player Switch: bringing the saved accounts up to date failed.",
    ]),
  );
});

test("the worker answers only messages of its own extension of a shape it knows", async () => {
  const fake = browser();
  await started(fake);
  for (const [message, sender] of [
    [
      { type: "popup", action: "view" },
      { id: "another-extension", url: POPUP },
    ],
    [
      { type: "popup", action: "steal" },
      { id: EXTENSION_ID, url: POPUP },
    ],
    [null, { id: EXTENSION_ID, url: POPUP }],
  ] as const) {
    assert.deepEqual(await fake.send(message, sender), {
      handled: false,
      reply: undefined,
    });
  }
});

test("the content script may ask what its button shows, but never sees or changes the accounts", async () => {
  const fake = browser();
  await twoPlayers(fake);
  await started(fake);
  const tab = fake.addTab();
  const content = { id: EXTENSION_ID, url: PLAY, tab };
  for (const message of [
    { type: "popup", action: "view" },
    { type: "popup", action: "removeAccount", id: "ada" },
    { type: "venue", action: "status" },
    { type: "switcher", action: "close" },
  ]) {
    assert.equal((await fake.send(message, content)).handled, false);
  }
  assert.equal((await accounts(fake)).profiles.length, 2);
  assert.ok(
    !fake.told.some(({ message }) => message.action === "closeSwitcher"),
  );

  const { handled, reply } = await fake.send({ type: "button" }, content);
  assert.equal(handled, true);
  assert.deepEqual(reply, {
    settings: { showButton: true, corner: "bottom-right" },
    player: { name: "ada", picture: null, initial: "A" },
    next: null,
    reportActivity: false,
  });
});

test("a button that the worker can't read the accounts for is answered with nothing", async () => {
  const fake = browser();
  await started(fake);
  fake.local.failing.get = true;
  assert.deepEqual(
    await fake.send({ type: "button" }, { id: EXTENSION_ID, url: PLAY }),
    {
      handled: true,
      reply: null,
    },
  );
});

test("the view of the popup says when no Autodarts tab answers", async () => {
  const fake = browser();
  await twoPlayers(fake);
  await started(fake);
  const reply = await popup(fake, { action: "view" });
  assert.equal("error" in reply, false);
  assert.deepEqual(
    { ok: reply.ok, page: reply.page },
    { ok: true, page: false },
  );
  assert.deepEqual(
    reply.view.profiles.map((profile) => [
      profile.id,
      profile.active,
      profile.pin,
    ]),
    [
      ["ada", true, false],
      ["bob", false, false],
    ],
  );
  assert.deepEqual(reply.view.venue, {
    manager: false,
    protectable: null,
    removable: null,
  });
  assert.equal(reply.view.updateHint, false);
});

test("the view of the popup saves a new account that signed in while one is being added, and ends a session the page lost", async () => {
  const fake = browser();
  // Ada's session is parked, and the page waits for a new account.
  await fake.seed(
    startAdding(
      park(EMPTY, ada, fake.autodarts.issue("ada"), fake.clock),
      fake.clock + ADD_WINDOW_MS,
    ),
  );
  fake.addTab();
  await started(fake);
  fake.pageToken = fake.autodarts.issue("bob");
  const saved = await popup(fake, { action: "view" });
  assert.deepEqual(saved.saved, { name: "bob", username: "bob" });
  assert.equal(saved.page, true);

  fake.pageToken = null;
  const lost = await popup(fake, { action: "view" });
  assert.equal(lost.page, true);
  assert.equal((await accounts(fake)).activeId, null);
});

test("a tap on a tile switches players in the tab of the switcher, and parks the session of the one before", async () => {
  const fake = browser();
  await twoPlayers(fake);
  await started(fake);
  const other = fake.addTab({ active: false });
  const tab = fake.addTab();
  const reply = await popup(
    fake,
    { action: "switch", id: "bob" },
    {
      id: EXTENSION_ID,
      url: SWITCHER,
      tab,
    },
  );

  assert.deepEqual(
    { ok: reply.ok, page: reply.page },
    { ok: true, page: true },
  );
  const state = await accounts(fake);
  assert.equal(state.activeId, "bob");
  assert.ok(find(state, "ada")?.token);
  assert.equal(
    fake.told.find(({ message }) => message.action === "write")?.tabId,
    tab.id,
  );
  assert.ok(fake.reloaded.includes(other.id));
  // A tap in the switcher is an input at the display, too.
  assert.equal(fake.sessionArea.data.get(ACTIVITY_KEY), fake.clock);
});

test("the tiles come by name, or with the account that played last first, as the options page sets", async () => {
  const fake = browser();
  // Zoe's username comes first, but the tile shows her name, which comes last.
  const zoe = { id: "zoe", username: "aaa", name: "Zoe", picture: null };
  await twoPlayers(fake, (state) =>
    park(state, zoe, fake.autodarts.issue("zoe"), fake.clock),
  );
  fake.addTab();
  await started(fake);
  const order = async () =>
    (await popup(fake, { action: "view" })).view.profiles.map(
      (profile) => profile.id,
    );
  assert.deepEqual(await order(), ["ada", "bob", "zoe"]);

  // Zoe plays, then Bob: with the order by the last game, Bob comes first.
  assert.equal((await popup(fake, { action: "switch", id: "zoe" })).ok, true);
  fake.clock += MINUTE;
  assert.equal((await popup(fake, { action: "switch", id: "bob" })).ok, true);
  assert.deepEqual(await order(), ["ada", "bob", "zoe"]);
  fake.local.data.set(SETTINGS_KEY, { order: "recent" });
  assert.deepEqual(await order(), ["bob", "zoe", "ada"]);
  assert.equal(find(await accounts(fake), "bob")?.lastPlayedAt, fake.clock);
});

test("a switch says when Autodarts can't be reached and when the account has to sign in again", async () => {
  const fake = browser();
  await twoPlayers(fake);
  fake.addTab();
  await started(fake);
  fake.broken.add("fetch");
  const unreachable = await popup(fake, { action: "switch", id: "bob" });
  assert.deepEqual(
    [unreachable.reason, unreachable.page],
    ["unreachable", true],
  );
  fake.broken.delete("fetch");
  fake.autodarts.live.clear();
  const rejected = await popup(fake, { action: "switch", id: "bob" });
  assert.equal(rejected.reason, "signin");
});

test("with no Autodarts tab, a switch opens one, goes on there and shows it", async () => {
  const fake = browser();
  await twoPlayers(fake);
  await started(fake);
  const reply = await popup(fake, { action: "switch", id: "bob" });
  assert.equal(reply.ok, true);
  assert.deepEqual(fake.opened, [PLAY_URL]);
  assert.equal(fake.focused.length, 1);
  assert.equal((await accounts(fake)).activeId, "bob");
});

test("a switch or a sign-out during a match asks first, and spends no token before the yes", async () => {
  const fake = browser();
  await twoPlayers(fake);
  fake.addTab({ url: MATCH });
  await started(fake);
  const before = fake.autodarts.refreshes.length;

  const asked = await popup(fake, { action: "switch", id: "bob" });
  assert.deepEqual(asked.reason, "match");
  assert.equal(
    ((await popup(fake, { action: "signout" })) as { reason?: string }).reason,
    "match",
  );
  assert.equal(fake.autodarts.refreshes.length, before);

  const yes = await popup(fake, {
    action: "switch",
    id: "bob",
    confirmed: true,
  });
  assert.equal(yes.ok, true);
});

test("the tabs that the browser can't list don't stop a switch", async () => {
  const fake = browser();
  await twoPlayers(fake);
  const tab = fake.addTab();
  await started(fake);
  fake.broken.add("tabs.query.once");
  const reply = await popup(
    fake,
    { action: "switch", id: "bob" },
    {
      id: EXTENSION_ID,
      url: SWITCHER,
      tab,
    },
  );
  assert.equal(reply.ok, true);
});

test("Save account keeps the session of the page, and Add account signs the page out for the next player", async () => {
  const fake = browser();
  fake.addTab();
  fake.pageToken = fake.autodarts.issue("ada");
  await started(fake);
  // The status line names the account it saved, as after a sign-in saved by itself.
  const saved = await popup(fake, { action: "adopt" });
  assert.deepEqual(saved.saved, { name: "ada", username: "ada" });
  assert.equal((await accounts(fake)).activeId, "ada");

  const out = await popup(fake, { action: "signout" });
  assert.equal(out.page, true);
  assert.equal(fake.pageToken, null);
  const state = await accounts(fake);
  assert.equal(state.addingUntil, fake.clock + ADD_WINDOW_MS);
  assert.ok(find(state, "ada")?.token);

  await popup(fake, { action: "stopAdding" });
  assert.equal((await accounts(fake)).addingUntil, null);
});

test("Save account names no account when the page holds no session", async () => {
  const fake = browser();
  fake.addTab();
  await started(fake);
  const reply = await popup(fake, { action: "adopt" });
  assert.deepEqual([reply.ok, reply.saved], [true, undefined]);
  assert.equal((await accounts(fake)).profiles.length, 0);
});

test("Save account says when Autodarts can't be reached, and the page keeps its session", async () => {
  const fake = browser();
  fake.addTab();
  fake.pageToken = fake.autodarts.issue("ada");
  await started(fake);
  const inPage = fake.pageToken;
  fake.broken.add("fetch");
  const reply = await popup(fake, { action: "adopt" });
  assert.deepEqual(
    [reply.ok, reply.reason, reply.page],
    [false, "unreachable", true],
  );
  assert.equal(fake.pageToken, inPage);
  assert.equal(reply.saved, undefined);
  assert.equal((await accounts(fake)).profiles.length, 0);
  assert.ok(!fake.logs.some((line) => line.includes('"adopt" failed')));
});

test("Save account during a match asks first, and spends no token before the yes", async () => {
  const fake = browser();
  fake.addTab({ url: MATCH });
  fake.pageToken = fake.autodarts.issue("ada");
  await started(fake);
  const before = fake.autodarts.refreshes.length;
  const asked = await popup(fake, { action: "adopt" });
  assert.deepEqual([asked.ok, asked.reason], [false, "match"]);
  assert.equal(fake.autodarts.refreshes.length, before);
  assert.equal((await accounts(fake)).profiles.length, 0);

  const yes = await popup(fake, { action: "adopt", confirmed: true });
  assert.equal(yes.ok, true);
  assert.equal((await accounts(fake)).activeId, "ada");
});

test("Add account says when Autodarts can't be reached, and the page stays signed in", async () => {
  const fake = new FakeBrowser();
  fake.addTab();
  fake.pageToken = fake.autodarts.issue("ada");
  await started(fake);
  await popup(fake, { action: "adopt" });
  const inPage = fake.pageToken;

  fake.broken.add("fetch");
  const out = await popup(fake, { action: "signout" });
  assert.deepEqual(
    [out.ok, out.reason, out.page],
    [false, "unreachable", true],
  );
  assert.equal(fake.pageToken, inPage);
  const state = await accounts(fake);
  assert.equal(state.activeId, "ada");
  assert.equal(state.addingUntil, null);
});

test("the notice of a sign-in names whoever signs in again, until they have, and nobody after Add account", async () => {
  const fake = browser();
  await twoPlayers(fake);
  fake.addTab();
  await started(fake);
  const waitsFor = async (request: Record<string, unknown>) => {
    const { view } = (await popup(fake, request)) as Reply & {
      view: { adding: boolean; addingFor: string | null };
    };
    return [view.adding, view.addingFor];
  };
  assert.deepEqual(await waitsFor({ action: "signout", id: "bob" }), [
    true,
    "bob",
  ]);
  // The popup closed for the sign-in and opens again: it still knows who.
  assert.deepEqual(await waitsFor({ action: "view" }), [true, "bob"]);
  assert.deepEqual(await waitsFor({ action: "stopAdding" }), [false, null]);
  assert.deepEqual(await waitsFor({ action: "signout" }), [true, null]);

  // A record that can't be read or written costs the name alone.
  fake.sessionArea.failing.set = true;
  assert.deepEqual(await waitsFor({ action: "signout", id: "bob" }), [
    true,
    null,
  ]);
  fake.sessionArea.failing.set = false;
  fake.sessionArea.failing.get = true;
  assert.deepEqual(await waitsFor({ action: "view" }), [true, null]);
});

test("with no Autodarts tab and no answer, Add account leaves the popup open with the reason", async () => {
  const fake = browser();
  await twoPlayers(fake);
  await started(fake);
  fake.broken.add("fetch");
  const out = await popup(fake, { action: "signout" });
  assert.deepEqual([out.ok, out.reason], [false, "unreachable"]);
  assert.deepEqual(fake.opened, [PLAY_URL]);
  assert.deepEqual(fake.focused, []);
});

test("Open Autodarts opens a tab, or shows the one there is", async () => {
  const fake = browser();
  // The browser may not know a window that was used last.
  fake.focusedWindow = undefined;
  await started(fake);
  await popup(fake, { action: "openPage" });
  assert.deepEqual(fake.opened, [PLAY_URL]);
  const [tab] = fake.tabs_;
  await popup(fake, { action: "openPage" });
  assert.deepEqual(fake.focused, [tab?.id]);
});

test("a password is remembered and forgotten, and a removed account takes its PIN along", async () => {
  const fake = browser();
  await twoPlayers(fake);
  fake.local.data.set(VENUE_KEY, { players: { bob: await quickHash("1234") } });
  fake.autodarts.passwords.set("bob", { id: "bob", password: "secret" });
  const parkedBefore = fake.autodarts.live.get("bob");
  await started(fake);

  const remembered = await popup(fake, {
    action: "remember",
    id: "bob",
    username: "bob",
    password: "secret",
  });
  assert.equal(remembered.ok, true);
  assert.deepEqual(find(await accounts(fake), "bob")?.credentials, {
    username: "bob",
    password: "secret",
  });
  // The check signed Bob in once: he keeps that session, and the one before ends.
  assert.deepEqual(fake.autodarts.logins, ["bob"]);
  assert.equal(
    find(await accounts(fake), "bob")?.token,
    fake.autodarts.live.get("bob"),
  );
  assert.deepEqual(fake.autodarts.logouts, [parkedBefore]);
  await popup(fake, { action: "forgetPassword", id: "bob" });
  assert.equal(find(await accounts(fake), "bob")?.credentials, null);
  const removed = await popup(fake, { action: "removeAccount", id: "bob" });
  assert.deepEqual(
    removed.view.profiles.map((profile) => profile.id),
    ["ada"],
  );
  assert.deepEqual(
    (fake.local.data.get(VENUE_KEY) as { players: object }).players,
    {},
  );
});

test("Remember password keeps no sign-in that Autodarts refuses, that belongs to another account, or that it can't check", async () => {
  const fake = browser();
  await twoPlayers(fake);
  fake.autodarts.passwords.set("bob", { id: "bob", password: "secret" });
  fake.autodarts.passwords.set("cy", { id: "cy", password: "pw-cy" });
  const bobToken = fake.autodarts.live.get("bob");
  await started(fake);

  const typo = await popup(fake, {
    action: "remember",
    id: "bob",
    username: "bob",
    password: "secrte",
  });
  assert.deepEqual([typo.ok, typo.reason], [false, "password"]);

  // Cy's sign-in in the form of Bob: Autodarts names Cy, whose session ends at once.
  const other = await popup(fake, {
    action: "remember",
    id: "bob",
    username: "cy",
    password: "pw-cy",
  });
  assert.deepEqual([other.ok, other.reason], [false, "otherAccount"]);
  assert.equal(fake.autodarts.live.has("cy"), false);
  assert.equal(
    other.view.profiles.some((profile) => profile.id === "cy"),
    false,
  );

  fake.broken.add("fetch");
  const offline = await popup(fake, {
    action: "remember",
    id: "bob",
    username: "bob",
    password: "secret",
  });
  assert.deepEqual([offline.ok, offline.reason], [false, "unreachable"]);
  assert.equal(offline.page, undefined);

  // Nothing was remembered, and Bob's parked session is as it was.
  const bob = find(await accounts(fake), "bob");
  assert.equal(bob?.credentials, null);
  assert.equal(bob?.token, bobToken);
  assert.equal(fake.autodarts.live.get("bob"), bobToken);
  assert.equal(
    offline.view.profiles.find((profile) => profile.id === "bob")
      ?.remembersPassword,
    false,
  );
});

test("a removal ends the session at Autodarts, asks first during a match, and Forget all wipes everything", async () => {
  const fake = browser();
  await twoPlayers(fake);
  const bobToken = fake.autodarts.live.get("bob");
  fake.addTab({ url: MATCH });
  fake.local.data.set(VENUE_KEY, { players: { ada: await quickHash("1234") } });
  fake.sessionArea.data.set("other", 1);
  fake.local.data.set(DIAGNOSTICS_KEY, [
    { at: 1, action: "switch", outcome: "ok", status: null },
  ]);
  await started(fake);

  const bob = await popup(fake, { action: "removeAccount", id: "bob" });
  assert.equal(bob.ok, true);
  assert.equal((bob as { ended?: boolean }).ended, true);
  assert.deepEqual(fake.autodarts.logouts, [bobToken]);

  // Ada plays on the page, in a match: removing her signs the page out, so it asks.
  const asked = await popup(fake, { action: "removeAccount", id: "ada" });
  assert.equal(asked.reason, "match");
  const all = await popup(fake, { action: "forgetAll" });
  assert.equal(all.reason, "match");
  assert.equal((await accounts(fake)).profiles.length, 1);
  assert.ok(fake.local.data.has(VENUE_KEY));

  const gone = await popup(fake, { action: "forgetAll", confirmed: true });
  assert.equal(gone.ok, true);
  assert.equal((gone as { ended?: boolean }).ended, true);
  assert.deepEqual(gone.view.profiles, []);
  assert.equal(fake.pageToken, null);
  assert.equal(fake.local.data.has(VENUE_KEY), false);
  assert.equal(fake.sessionArea.data.has("other"), false);
  // The ring of events goes too, with what the removal of Bob noted.
  await settle();
  assert.equal(fake.local.data.has(DIAGNOSTICS_KEY), false);
});

test("removing the player on the page, or forgetting all, opens a page in the background when none answers", async () => {
  for (const message of [
    { action: "removeAccount", id: "ada" },
    { action: "forgetAll" },
  ]) {
    const fake = browser();
    await twoPlayers(fake);
    await started(fake);
    const reply = await popup(fake, message);
    assert.equal(reply.ok, true, JSON.stringify(message));
    assert.deepEqual(fake.opened, [PLAY_URL]);
    assert.deepEqual(fake.focused, []);
    assert.equal(fake.pageToken, null);
  }
});

test("an account with a PIN switches only with its PIN, and too many wrong ones lock the PINs for a while", async () => {
  const fake = browser();
  await twoPlayers(fake);
  fake.local.data.set(VENUE_KEY, { players: { bob: await quickHash("1234") } });
  fake.addTab();
  await started(fake);
  const before = fake.autodarts.refreshes.length;

  const ask = await popup(fake, { action: "switch", id: "bob" });
  assert.deepEqual([ask.reason, ask.pin, ask.wrong], ["pin", "player", false]);
  assert.equal(
    ask.view.profiles.find((profile) => profile.id === "bob")?.pin,
    true,
  );
  for (let attempt = 1; attempt < MAX_FAILURES; attempt += 1) {
    const wrong = await popup(fake, {
      action: "switch",
      id: "bob",
      pin: "0000",
    });
    assert.equal(wrong.wrong, true);
  }
  const locked = await popup(fake, {
    action: "switch",
    id: "bob",
    pin: "0000",
  });
  assert.equal(locked.reason, "locked");
  assert.equal(locked.retryIn, 60_000);
  assert.ok(fake.sessionArea.data.has(LOCKOUT_KEY));
  assert.equal(fake.autodarts.refreshes.length, before);

  fake.clock += 60_000;
  const right = await popup(fake, { action: "switch", id: "bob", pin: "1234" });
  assert.equal(right.ok, true);
});

test("while a manager PIN is set, Manage accounts and its changes need it", async () => {
  const fake = browser();
  await twoPlayers(fake);
  fake.local.data.set(VENUE_KEY, { manager: await quickHash("9999") });
  await started(fake);

  for (const message of [
    { action: "unlock" },
    { action: "remember", id: "bob", username: "bob", password: "x" },
    { action: "forgetPassword", id: "bob" },
    { action: "removeAccount", id: "bob" },
  ]) {
    const refused = await popup(fake, message);
    assert.deepEqual(
      [refused.reason, refused.pin],
      ["pin", "manager"],
      JSON.stringify(message),
    );
    // Ada plays without a PIN, but her account was saved before the manager PIN: it is
    // the manager's, so whoever plays under it now gets no PIN for it.
    assert.deepEqual(refused.view.venue, {
      manager: true,
      protectable: null,
      removable: null,
    });
  }
  assert.equal((await accounts(fake)).profiles.length, 2);
  const open = await popup(fake, { action: "unlock", managerPin: "9999" });
  assert.equal(open.ok, true);
});

test("the player who plays protects their account with a first PIN without the manager, and no other account", async () => {
  const fake = browser();
  await twoPlayers(fake);
  fake.local.data.set(VENUE_KEY, {
    manager: await quickHash("9999"),
    guests: ["ada", "bob"],
  });
  await started(fake);
  const players = (): Record<string, object> =>
    (fake.local.data.get(VENUE_KEY) as { players?: Record<string, object> })
      .players ?? {};

  const view = await popup(fake, { action: "view" });
  assert.deepEqual(view.view.venue, {
    manager: true,
    protectable: "ada",
    removable: null,
  });

  // Bob is parked: his account is the manager's to protect, and his PIN stays unset.
  const parked = await popup(fake, {
    action: "protect",
    id: "bob",
    newPin: "1234",
  });
  assert.deepEqual([parked.reason, parked.pin], ["pin", "manager"]);
  const invalid = await popup(fake, {
    action: "protect",
    id: "ada",
    newPin: "12",
  });
  assert.equal(invalid.reason, "invalid");
  assert.deepEqual(players(), {});

  const protectedAda = await popup(fake, {
    action: "protect",
    id: "ada",
    newPin: "1234",
  });
  assert.equal(protectedAda.ok, true);
  assert.deepEqual(protectedAda.view.venue, {
    manager: true,
    protectable: null,
    removable: "ada",
  });
  assert.equal(
    protectedAda.view.profiles.find((profile) => profile.id === "ada")?.pin,
    true,
  );
  const first = players().ada;
  assert.ok(first !== undefined);
  assert.ok(!JSON.stringify(fake.local.data.get(VENUE_KEY)).includes("1234"));

  // A PIN of its own is never replaced without the manager, who still may.
  const again = await popup(fake, {
    action: "protect",
    id: "ada",
    newPin: "5555",
  });
  assert.deepEqual([again.reason, again.pin], ["pin", "manager"]);
  assert.equal(players().ada, first);
  const byManager = await popup(fake, {
    action: "protect",
    id: "ada",
    newPin: "5555",
    managerPin: "9999",
  });
  assert.equal(byManager.ok, true);
  assert.notDeepEqual(players().ada, first);
  // Only a saved account gets a PIN.
  const unknown = await popup(fake, {
    action: "protect",
    id: "carl",
    newPin: "1234",
    managerPin: "9999",
  });
  assert.equal(unknown.reason, "invalid");
  assert.deepEqual(Object.keys(players()), ["ada"]);
});

test("the house account and a display without a manager PIN offer no PIN of one's own", async () => {
  const fake = browser();
  await twoPlayers(fake);
  fake.local.data.set(VENUE_KEY, {
    manager: await quickHash("9999"),
    idleMinutes: 10,
    house: "ada",
  });
  await started(fake);
  const house = await popup(fake, {
    action: "protect",
    id: "ada",
    newPin: "1234",
  });
  assert.deepEqual([house.reason, house.pin], ["pin", "manager"]);
  assert.deepEqual(house.view.venue, {
    manager: true,
    protectable: null,
    removable: null,
  });

  const home = browser();
  await twoPlayers(home);
  await started(home);
  const view = await popup(home, { action: "view" });
  assert.deepEqual(view.view.venue, {
    manager: false,
    protectable: null,
    removable: null,
  });
});

test("an account that the manager keeps gets no PIN from whoever plays under it, and so can't be removed without the manager", async () => {
  const fake = browser();
  // Ada's account was saved before the manager PIN; anyone may switch to it, as it has no PIN.
  await twoPlayers(fake);
  fake.local.data.set(VENUE_KEY, { manager: await quickHash("9999") });
  await started(fake);
  const protect = await popup(fake, {
    action: "protect",
    id: "ada",
    newPin: "1234",
  });
  assert.deepEqual([protect.reason, protect.pin], ["pin", "manager"]);
  const remove = await popup(fake, {
    action: "removeAccount",
    id: "ada",
    pin: "1234",
  });
  assert.deepEqual([remove.reason, remove.pin], ["pin", "manager"]);
  assert.equal((await accounts(fake)).profiles.length, 2);
  assert.deepEqual(
    (fake.local.data.get(VENUE_KEY) as { players?: object }).players ?? {},
    {},
  );
});

test("an account saved at the display while a manager PIN is set is a guest's, until the manager takes it on", async () => {
  const fake = browser();
  fake.local.data.set(VENUE_KEY, { manager: await quickHash("9999") });
  fake.addTab();
  fake.pageToken = fake.autodarts.issue("ada");
  await started(fake);
  const saved = await popup(fake, { action: "adopt" });
  assert.equal(saved.ok, true);
  const guests = () =>
    (fake.local.data.get(VENUE_KEY) as { guests: string[] }).guests;
  assert.deepEqual(guests(), ["ada"]);
  const view = await popup(fake, { action: "view" });
  assert.deepEqual(view.view.venue, {
    manager: true,
    protectable: "ada",
    removable: null,
  });
  // Saving the account again adds nothing.
  await popup(fake, { action: "adopt" });
  assert.deepEqual(guests(), ["ada"]);

  // The manager sets a PIN for it, or clears its PIN, under "PINs of the players".
  const kept = await venue(fake, {
    action: "playerPin",
    id: "ada",
    pin: null,
    managerPin: "9999",
  });
  assert.equal(kept.ok, true);
  assert.deepEqual(guests(), []);
  const after = await popup(fake, { action: "view" });
  assert.equal(after.view.venue.protectable, null);
});

test("the house account is removed only with the manager PIN, whatever PIN it has", async () => {
  const fake = browser();
  await twoPlayers(fake);
  fake.local.data.set(VENUE_KEY, {
    manager: await quickHash("9999"),
    players: { ada: await quickHash("1234") },
    idleMinutes: 10,
    house: "ada",
  });
  await started(fake);
  const view = await popup(fake, { action: "view" });
  assert.equal(view.view.venue.removable, null);
  const own = await popup(fake, {
    action: "removeAccount",
    id: "ada",
    pin: "1234",
  });
  assert.deepEqual([own.reason, own.pin], ["pin", "manager"]);
  assert.equal((await accounts(fake)).profiles.length, 2);
});

test("a player removes their own account with its PIN, which opens no other account", async () => {
  const fake = browser();
  await twoPlayers(fake);
  fake.local.data.set(VENUE_KEY, {
    manager: await quickHash("9999"),
    players: { bob: await quickHash("1234") },
  });
  await started(fake);

  const ask = await popup(fake, { action: "removeAccount", id: "bob" });
  assert.deepEqual([ask.reason, ask.pin, ask.wrong], ["pin", "player", false]);
  const wrong = await popup(fake, {
    action: "removeAccount",
    id: "bob",
    pin: "0000",
  });
  assert.deepEqual(
    [wrong.reason, wrong.pin, wrong.wrong],
    ["pin", "player", true],
  );
  // Ada has no PIN: Bob's PIN removes only Bob's account, hers takes the manager.
  const other = await popup(fake, {
    action: "removeAccount",
    id: "ada",
    pin: "1234",
  });
  assert.deepEqual([other.reason, other.pin], ["pin", "manager"]);
  // A request with a manager PIN is the manager's, whatever account PIN it carries.
  const manager = await popup(fake, {
    action: "removeAccount",
    id: "bob",
    pin: "1234",
    managerPin: "0000",
  });
  assert.deepEqual([manager.reason, manager.pin], ["pin", "manager"]);
  assert.equal((await accounts(fake)).profiles.length, 2);

  const removed = await popup(fake, {
    action: "removeAccount",
    id: "bob",
    pin: "1234",
  });
  assert.equal(removed.ok, true);
  assert.deepEqual(
    removed.view.profiles.map((profile) => profile.id),
    ["ada"],
  );
  assert.deepEqual(
    (fake.local.data.get(VENUE_KEY) as { players: object }).players,
    {},
  );
});

test("the popup says when the accounts are of a newer version, and leaves them as they are", async () => {
  const fake = browser();
  fake.local.data.set(ACCOUNTS_KEY, { version: 99, profiles: [] });
  await started(fake);
  const reply = await popup(fake, { action: "view" });
  assert.deepEqual([reply.error, reply.view.profiles], ["unknownFormat", []]);
  assert.deepEqual(fake.local.data.get(ACCOUNTS_KEY), {
    version: 99,
    profiles: [],
  });
});

test("a request that fails leaves a trace and still shows the accounts", async () => {
  const fake = browser();
  await twoPlayers(fake);
  await started(fake);
  fake.local.failing.set = true;
  const reply = await popup(fake, { action: "stopAdding" });
  assert.equal(reply.error, "error");
  assert.equal(reply.view.profiles.length, 2);
  assert.ok(
    fake.logs.includes('Player Switch: the request "stopAdding" failed.'),
  );
});

test("a request that needs a page and finds none says so", async () => {
  const fake = browser();
  await started(fake);
  const reply = await popup(fake, { action: "adopt" });
  assert.deepEqual([reply.error, reply.page], ["noPage", false]);
});

test("a request with a tab that opens without an id says there is no page", async () => {
  const fake = browser();
  await twoPlayers(fake);
  await started(fake);
  fake.broken.add("tabs.create");
  const reply = await popup(fake, { action: "switch", id: "bob" });
  assert.equal(reply.error, "noPage");
});

test("the options page sees the venue mode without a hash, and changes it with the manager PIN", async () => {
  const fake = browser();
  await twoPlayers(fake);
  await started(fake);

  const status = await venue(fake, { action: "status" });
  assert.deepEqual("status" in status && status.status, {
    manager: false,
    idleMinutes: null,
    house: null,
    guestDays: null,
    accounts: [
      { id: "ada", name: "ada", username: "ada", pin: false, guest: false },
      { id: "bob", name: "bob", username: "bob", pin: false, guest: false },
    ],
  });
  assert.deepEqual(await venue(fake, { action: "managerPin", pin: "12" }), {
    ok: false,
    reason: "invalid",
    status: status.status,
  });
  const set = await venue(fake, { action: "managerPin", pin: "123456" });
  assert.equal(set.ok, true);
  assert.equal((set as { status: { manager: boolean } }).status.manager, true);
  assert.ok(!JSON.stringify(set).includes("hash"));

  const refused = await venue(fake, {
    action: "idle",
    minutes: 5,
    house: "ada",
  });
  assert.deepEqual([refused.reason, refused.pin], ["pin", "manager"]);
  const idle = await venue(fake, {
    action: "idle",
    minutes: 5,
    house: "ada",
    managerPin: "123456",
  });
  assert.deepEqual(idle.status, {
    manager: true,
    idleMinutes: 5,
    house: "ada",
    guestDays: null,
    accounts: (set as { status: { accounts: object } }).status.accounts,
  });
  assert.equal(fake.sessionArea.data.get(ACTIVITY_KEY), fake.clock);
  assert.equal(
    (
      (await venue(fake, { action: "unlock", managerPin: "123456" })) as {
        ok: boolean;
      }
    ).ok,
    true,
  );
  const removed = await venue(fake, {
    action: "managerPin",
    pin: null,
    managerPin: "123456",
  });
  assert.equal(
    (removed as { status: { manager: boolean } }).status.manager,
    false,
  );
});

test("a PIN goes only to a saved account, and goes again with null", async () => {
  const fake = browser();
  await twoPlayers(fake);
  await started(fake);
  assert.equal(
    (
      (await venue(fake, { action: "playerPin", id: "carl", pin: "1234" })) as {
        reason?: string;
      }
    ).reason,
    "invalid",
  );
  assert.equal(
    (
      (await venue(fake, { action: "playerPin", id: "bob", pin: "12" })) as {
        reason?: string;
      }
    ).reason,
    "invalid",
  );
  const set = await venue(fake, {
    action: "playerPin",
    id: "bob",
    pin: "1234",
  });
  assert.deepEqual(
    set.status?.accounts.map((account) => account.pin),
    [false, true],
  );
  // The PIN that the account has now goes only with itself (decision 0019).
  const gone = await venue(fake, {
    action: "playerPin",
    id: "bob",
    pin: null,
    currentPin: "1234",
  });
  assert.deepEqual(
    gone.status?.accounts.map((account) => account.pin),
    [false, false],
  );
});

test("without a manager PIN, a player's PIN changes and goes only with that PIN", async () => {
  const fake = browser();
  await twoPlayers(fake);
  await started(fake);
  const pins = async () =>
    (await venue(fake, { action: "status" })).status?.accounts.map(
      (account) => account.pin,
    );
  // A first PIN asks for no other.
  await venue(fake, { action: "playerPin", id: "bob", pin: "1234" });
  assert.deepEqual(await pins(), [false, true]);

  for (const pin of ["5678", null]) {
    const asked = await venue(fake, { action: "playerPin", id: "bob", pin });
    assert.deepEqual(
      [asked.ok, asked.reason, asked.pin],
      [false, "pin", "player"],
    );
    const wrong = await venue(fake, {
      action: "playerPin",
      id: "bob",
      pin,
      currentPin: "0000",
    });
    assert.equal(wrong.wrong, true);
    assert.deepEqual(await pins(), [false, true]);
  }
  // Nor does the popup give the account another PIN without the one it has.
  const protect = await popup(fake, {
    action: "protect",
    id: "bob",
    newPin: "5678",
  });
  assert.deepEqual([protect.reason, protect.pin], ["pin", "player"]);
  // The wrong PINs count towards the lockout, as at a switch: two so far.
  for (let attempt = 3; attempt < MAX_FAILURES; attempt += 1) {
    await venue(fake, {
      action: "playerPin",
      id: "bob",
      pin: null,
      currentPin: "0000",
    });
  }
  const locked = await venue(fake, {
    action: "playerPin",
    id: "bob",
    pin: null,
    currentPin: "0000",
  });
  assert.equal(locked.reason, "locked");
  fake.clock += 60_000;

  const changed = await popup(fake, {
    action: "protect",
    id: "bob",
    newPin: "5678",
    pin: "1234",
  });
  assert.equal(changed.ok, true);
  const removed = await venue(fake, {
    action: "playerPin",
    id: "bob",
    pin: null,
    currentPin: "5678",
  });
  assert.equal(removed.ok, true);
  assert.deepEqual(await pins(), [false, false]);
});

test("a manager PIN changes the PINs that it set, but no PIN that a player set without one", async () => {
  const fake = browser();
  await twoPlayers(fake);
  await started(fake);
  await venue(fake, { action: "playerPin", id: "bob", pin: "1234" });
  // Anyone at the display may set a first manager PIN: it opens no PIN of a player.
  await venue(fake, { action: "managerPin", pin: "9999" });
  const asked = await venue(fake, {
    action: "playerPin",
    id: "bob",
    pin: null,
    managerPin: "9999",
  });
  assert.deepEqual([asked.reason, asked.pin], ["pin", "player"]);
  const viaPopup = await popup(fake, {
    action: "protect",
    id: "bob",
    newPin: "5678",
    managerPin: "9999",
  });
  assert.deepEqual([viaPopup.reason, viaPopup.pin], ["pin", "player"]);

  // Once the manager PIN set it, with the player's yes, the manager changes it alone, as
  // for a player who forgot it, and a first PIN that it gives is the manager's too.
  const taken = await venue(fake, {
    action: "playerPin",
    id: "bob",
    pin: "4321",
    managerPin: "9999",
    currentPin: "1234",
  });
  assert.equal(taken.ok, true);
  for (const [id, pin] of [
    ["bob", "2468"],
    ["ada", "1357"],
  ] as const) {
    const reply = await venue(fake, {
      action: "playerPin",
      id,
      pin,
      managerPin: "9999",
    });
    assert.equal(reply.ok, true, id);
  }
  const again = await popup(fake, {
    action: "protect",
    id: "ada",
    newPin: "8642",
    managerPin: "9999",
  });
  assert.equal(again.ok, true);

  // Taking the manager PIN away ends that: a manager PIN set after it opens nothing.
  await venue(fake, { action: "managerPin", pin: null, managerPin: "9999" });
  await venue(fake, { action: "managerPin", pin: "1111" });
  const reopened = await venue(fake, {
    action: "playerPin",
    id: "bob",
    pin: null,
    managerPin: "1111",
  });
  assert.deepEqual([reopened.reason, reopened.pin], ["pin", "player"]);
});

test("a venue request that fails leaves a trace, with the status where it can still be read", async () => {
  const fake = browser();
  await started(fake);
  fake.local.failing.set = true;
  const failed = await venue(fake, { action: "managerPin", pin: null });
  assert.deepEqual([failed.error, failed.status !== null], ["error", true]);
  fake.local.failing.get = true;
  const blind = await venue(fake, { action: "status" });
  assert.deepEqual(blind, { error: "error", status: null });
  assert.ok(
    fake.logs.includes('Player Switch: the venue request "managerPin" failed.'),
  );
});

test("an input on an Autodarts page counts for the return after a break; one from elsewhere doesn't", async () => {
  const fake = browser();
  await started(fake);
  const tab = fake.addTab();
  assert.equal(
    (
      await fake.send(
        { type: "activity" },
        { id: EXTENSION_ID, url: PLAY, tab },
      )
    ).handled,
    false,
  );
  assert.equal(fake.sessionArea.data.get(ACTIVITY_KEY), fake.clock);

  fake.sessionArea.data.clear();
  await fake.send(
    { type: "activity" },
    { id: EXTENSION_ID, url: "https://example.com/" },
  );
  assert.equal(fake.sessionArea.data.has(ACTIVITY_KEY), false);

  fake.sessionArea.failing.set = true;
  await fake.send({ type: "activity" }, { id: EXTENSION_ID, url: PLAY, tab });
  await fake.send({ type: "popup", action: "stopAdding" });
  await until(() => fake.logs.length >= 2, "the traces");
  assert.deepEqual(fake.logs, [
    "Player Switch: noting an input failed.",
    "Player Switch: noting an input failed.",
  ]);
});

test("the switcher asks to close, and only its own tab hears it", async () => {
  const fake = browser();
  await started(fake);
  const tab = fake.addTab();
  assert.equal(
    (
      await fake.send(
        { type: "switcher", action: "close" },
        { id: EXTENSION_ID, url: SWITCHER, tab },
      )
    ).handled,
    false,
  );
  assert.deepEqual(fake.told, [
    { tabId: tab.id, message: { type: "page", action: "closeSwitcher" } },
  ]);
  // From the popup, without a tab, there is nothing to close; a tab that doesn't answer has no say.
  await fake.send({ type: "switcher", action: "close" });
  tab.answers = false;
  await fake.send(
    { type: "switcher", action: "close" },
    { id: EXTENSION_ID, url: SWITCHER, tab },
  );
  assert.equal(fake.told.length, 2);
});

test("a change of the settings, the accounts or the venue mode redraws the button in every Autodarts tab", async () => {
  const fake = browser();
  await started(fake);
  const one = fake.addTab();
  fake.addTab({ url: "https://example.com/" });
  // A tab that the browser gives no id has no content script to tell.
  fake.tabs_.push({
    windowId: 1,
    active: false,
    url: PLAY,
    answers: true,
  } as never);
  await fake.local.set({
    [SETTINGS_KEY]: { showButton: false, corner: "top-left" },
  });
  await until(() => fake.told.length === 1, "the redraw");
  assert.deepEqual(fake.told[0], {
    tabId: one.id,
    message: {
      type: "page",
      action: "button",
      view: {
        settings: { showButton: false, corner: "top-left" },
        player: null,
        next: null,
        reportActivity: false,
      },
    },
  });
  // Another value, or the session storage, redraws nothing.
  await fake.local.set({ [HEALTH_KEY]: {} });
  await fake.sessionArea.set({ [ACTIVITY_KEY]: 1 });
  await settle();
  assert.equal(fake.told.length, 1);

  fake.local.failing.get = true;
  await fake.local.remove([SETTINGS_KEY]);
  await until(() => fake.logs.length === 2, "the traces");
  assert.deepEqual(fake.logs.toSorted(), [
    "Player Switch: redrawing the button in the page failed.",
    "Player Switch: the alarm of the break failed.",
  ]);
});

test("the return after a break keeps its alarm while it is on, and clears it as it goes off", async () => {
  const fake = browser();
  await twoPlayers(fake);
  fake.local.data.set(VENUE_KEY, { idleMinutes: 5 });
  await started(fake);
  // The start sets the alarm that a restart of the browser may have cleared.
  assert.deepEqual(fake.alarmsSet.get(IDLE_ALARM), { periodInMinutes: 1 });

  fake.alarmsSet.set(IDLE_ALARM, { periodInMinutes: 7 });
  await fake.local.set({ [VENUE_KEY]: { idleMinutes: 10 } });
  await settle();
  assert.deepEqual(fake.alarmsSet.get(IDLE_ALARM), { periodInMinutes: 7 });
  await fake.local.set({ [VENUE_KEY]: { idleMinutes: null } });
  await until(() => !fake.alarmsSet.has(IDLE_ALARM), "the clear");

  fake.broken.add("alarms.get");
  await fake.local.set({ [VENUE_KEY]: { idleMinutes: 5 } });
  await until(() => fake.logs.length === 1, "the trace");
  assert.deepEqual(fake.logs, [
    "Player Switch: the alarm of the break failed.",
  ]);
});

test("a start that can't read the venue mode leaves a trace", async () => {
  const fake = browser();
  fake.local.data.set(VENUE_KEY, { idleMinutes: 5 });
  fake.broken.add(`alarms.get:${IDLE_ALARM}`);
  await started(fake);
  assert.ok(
    fake.logs.includes("Player Switch: the alarm of the break failed."),
  );
});

test("after a break the display returns to the house account, never during a match", async () => {
  const fake = browser();
  await twoPlayers(fake);
  fake.local.data.set(VENUE_KEY, { idleMinutes: 5, house: "bob" });
  const tab = fake.addTab({ url: MATCH });
  await started(fake);

  // A match counts as input: the break starts once it is over.
  fake.alarms.onAlarm.fire({ name: IDLE_ALARM });
  await until(
    () => fake.sessionArea.data.get(ACTIVITY_KEY) === fake.clock,
    "the input",
  );
  tab.url = PLAY;
  fake.clock += 4 * MINUTE;
  fake.alarms.onAlarm.fire({ name: IDLE_ALARM });
  await settle();
  assert.equal((await accounts(fake)).activeId, "ada");

  fake.clock += 2 * MINUTE;
  fake.alarms.onAlarm.fire({ name: IDLE_ALARM });
  fake.alarms.onAlarm.fire({ name: IDLE_ALARM });
  await until(() => fake.pageToken?.startsWith("bob") === true, "the return");
  await settle();
  assert.equal((await accounts(fake)).activeId, "bob");
  assert.equal(fake.autodarts.reuses, 0);
  // A report of a display that changed by itself says when it returned, once.
  assert.deepEqual(fake.local.data.get(DIAGNOSTICS_KEY), [
    { at: fake.clock, action: "return", outcome: "ok", status: null },
  ]);
});

test("a minute before the display returns, every Autodarts tab says so, and an input takes it back", async () => {
  const fake = browser();
  await twoPlayers(fake);
  fake.local.data.set(VENUE_KEY, { idleMinutes: 5, house: "bob" });
  fake.sessionArea.data.set(ACTIVITY_KEY, fake.clock);
  const one = fake.addTab();
  const two = fake.addTab();
  // A tab that the browser gives no id has no content script to tell.
  fake.tabs_.push({
    windowId: 1,
    active: false,
    url: PLAY,
    answers: true,
  } as never);
  await started(fake);

  fake.clock += 4 * MINUTE;
  fake.alarms.onAlarm.fire({ name: IDLE_ALARM });
  await until(() => notices(fake).length === 2, "the notice");
  assert.deepEqual(notices(fake), [
    [one.id, { house: "bob" }],
    [two.id, { house: "bob" }],
  ]);
  assert.equal(fake.sessionArea.data.get(NOTICE_KEY), fake.clock);

  // Someone in the popup counts as well, and every tab hears of it.
  fake.clock += MINUTE / 2;
  await popup(fake, { action: "view" });
  await until(() => notices(fake).length === 4, "the end of the notice");
  assert.deepEqual(notices(fake).slice(2), [
    [one.id, null],
    [two.id, null],
  ]);
  fake.clock += MINUTE / 2;
  fake.alarms.onAlarm.fire({ name: IDLE_ALARM });
  await settle();
  assert.equal((await accounts(fake)).activeId, "ada");

  // An input without a notice before it tells no tab anything.
  await fake.send(
    { type: "activity" },
    { id: EXTENSION_ID, url: PLAY, tab: one },
  );
  await settle();
  assert.equal(notices(fake).length, 4);
});

/** What each tab heard of the question who plays, in order: whether it opens or closes. */
function questions(fake: FakeBrowser): [number, boolean][] {
  return fake.told.flatMap(({ tabId, message }) =>
    message.action === "ask" ? [[tabId, message.open]] : [],
  );
}

/** Whether the content script tells the worker of the inputs on the page. */
async function reports(fake: FakeBrowser): Promise<unknown> {
  const { reply } = await fake.send(
    { type: "button" },
    { id: EXTENSION_ID, url: PLAY },
  );
  return (reply as { reportActivity?: unknown }).reportActivity;
}

test("after a break, the page asks once who plays, until the next input, and changes no account", async () => {
  const fake = browser();
  await twoPlayers(fake);
  await started(fake);
  const tab = fake.addTab();
  const hidden = fake.addTab({ active: false });
  // The break counts from the choice on the options page, whatever came before it.
  fake.sessionArea.data.set(ACTIVITY_KEY, fake.clock - 60 * MINUTE);
  await fake.local.set({ [SETTINGS_KEY]: { askMinutes: 10 } });
  await until(() => fake.alarmsSet.has(IDLE_ALARM), "the alarm");
  const look = async (minutes: number) => {
    fake.clock += minutes * MINUTE;
    fake.alarms.onAlarm.fire({ name: IDLE_ALARM });
    await settle();
  };
  await look(9);
  assert.deepEqual(questions(fake), []);

  // Only the tab that its window shows asks, and nobody plays anything else for it.
  await look(1);
  await until(() => questions(fake).length === 1, "the question");
  await look(30);
  assert.deepEqual(questions(fake), [[tab.id, true]]);
  assert.equal(hidden.active, false);
  assert.equal((await accounts(fake)).activeId, "ada");
  assert.deepEqual(fake.local.data.get(DIAGNOSTICS_KEY), undefined);

  // The players that opened by themselves are no input at the display, a tap in them is.
  await popup(fake, { action: "view", byItself: true });
  await look(30);
  assert.equal(questions(fake).length, 1);
  await popup(fake, { action: "view" });
  await look(9);
  assert.equal(questions(fake).length, 1);
  await look(1);
  await until(() => questions(fake).length === 2, "the next question");

  // The content script reports the inputs for it, until the question is turned off.
  assert.equal(await reports(fake), true);
  await fake.local.set({ [SETTINGS_KEY]: { askMinutes: null } });
  await until(() => !fake.alarmsSet.has(IDLE_ALARM), "the end of the alarm");
  await look(60);
  assert.equal(questions(fake).length, 2);
  assert.equal(await reports(fake), false);
});

test("the page asks who plays once its tab is shown, and a match that begins there ends the question", async () => {
  const fake = browser();
  await twoPlayers(fake);
  fake.local.data.set(SETTINGS_KEY, { askMinutes: 5 });
  const tab = fake.addTab({ active: false });
  await started(fake);
  const look = async (minutes: number) => {
    fake.clock += minutes * MINUTE;
    fake.alarms.onAlarm.fire({ name: IDLE_ALARM });
    await settle();
  };
  await look(0);
  await look(6);
  assert.deepEqual(questions(fake), []);
  tab.active = true;
  await look(1);
  await until(() => questions(fake).length === 1, "the question");

  tab.url = MATCH;
  fake.tabs.onUpdated.fire(tab.id, { url: MATCH }, tab);
  assert.deepEqual(questions(fake), [
    [tab.id, true],
    [tab.id, false],
  ]);
  // Another address of the page leaves the players open.
  fake.tabs.onUpdated.fire(tab.id, { url: PLAY }, tab);
  assert.equal(questions(fake).length, 2);
});

test("a display that signs out after a break says so without a name", async () => {
  const fake = browser();
  await twoPlayers(fake);
  fake.local.data.set(VENUE_KEY, { idleMinutes: 5 });
  fake.sessionArea.data.set(ACTIVITY_KEY, fake.clock - 10 * MINUTE);
  const tab = fake.addTab();
  await started(fake);
  // The computer slept through the minute before: the notice comes first all the same.
  fake.alarms.onAlarm.fire({ name: IDLE_ALARM });
  await until(() => notices(fake).length === 1, "the notice");
  assert.deepEqual(notices(fake), [[tab.id, { house: null }]]);
  assert.equal((await accounts(fake)).activeId, "ada");
  fake.clock += MINUTE;
  fake.alarms.onAlarm.fire({ name: IDLE_ALARM });
  await until(() => fake.pageToken === null, "the sign-out");
});

test("a house account that Autodarts turns away leaves its trace in the ring, and one that it can't reach only its request", async () => {
  const fake = browser();
  await twoPlayers(fake);
  fake.local.data.set(VENUE_KEY, { idleMinutes: 5, house: "bob" });
  nobodyThere(fake);
  fake.addTab();
  await started(fake);
  const events = () =>
    ((fake.local.data.get(DIAGNOSTICS_KEY) ?? []) as DiagnosticEvent[]).map(
      ({ action, outcome }) => [action, outcome],
    );

  fake.broken.add("fetch");
  fake.alarms.onAlarm.fire({ name: IDLE_ALARM });
  await until(() => events().length > 0, "the request");
  await settle();
  assert.deepEqual(events(), [["request", "TypeError"]]);

  fake.broken.delete("fetch");
  fake.autodarts.live.delete("bob");
  fake.alarms.onAlarm.fire({ name: IDLE_ALARM });
  await until(() => events().length > 2, "the return");
  assert.deepEqual(events().slice(1), [
    ["request", "http"],
    ["return", "signin"],
  ]);
  assert.equal(find(await accounts(fake), "bob")?.needsSignIn, true);
});

test("a lobby that waits for players holds the display past the break, and the list of lobbies doesn't", async () => {
  const LOBBY =
    "https://play.autodarts.com/lobby/0b6f5c1e-7d1a-4a52-9e0f-3c2d8a9b1f47";
  for (const [url, held] of [
    [LOBBY, true],
    [
      "https://play.autodarts.com/lobbies/0b6f5c1e-7d1a-4a52-9e0f-3c2d8a9b1f47",
      true,
    ],
    ["https://play.autodarts.com/lobbies", false],
    ["https://play.autodarts.com/lobbies/new/x01", false],
  ] as const) {
    const fake = browser();
    await twoPlayers(fake);
    fake.local.data.set(VENUE_KEY, { idleMinutes: 5, house: "bob" });
    // Ten minutes without a tap: twice the set break.
    nobodyThere(fake);
    fake.addTab({ url });
    await started(fake);

    fake.alarms.onAlarm.fire({ name: IDLE_ALARM });
    if (held) {
      await settle();
      assert.equal((await accounts(fake)).activeId, "ada", url);
      // Three times the break returns even a lobby that everyone walked away from.
      fake.clock += 5 * MINUTE;
      fake.alarms.onAlarm.fire({ name: IDLE_ALARM });
    }
    await until(() => fake.pageToken?.startsWith("bob") === true, url);
    await settle();
    assert.equal((await accounts(fake)).activeId, "bob", url);
  }
});

test("after a break, a sign-out waits while Autodarts can't be reached and works at the next look", async () => {
  const fake = browser();
  await twoPlayers(fake);
  fake.local.data.set(VENUE_KEY, { idleMinutes: 5 });
  nobodyThere(fake);
  fake.addTab();
  await started(fake);
  const inPage = fake.pageToken;

  fake.broken.add("fetch");
  fake.alarms.onAlarm.fire({ name: IDLE_ALARM });
  await settle();
  assert.equal(fake.pageToken, inPage);
  assert.notEqual((await accounts(fake)).activeId, null);

  fake.broken.delete("fetch");
  fake.alarms.onAlarm.fire({ name: IDLE_ALARM });
  await until(() => fake.pageToken === null, "the sign-out");
  await settle();
  assert.equal((await accounts(fake)).activeId, null);
});

test("after a break without a house account the display signs out, and with nobody on it nothing happens", async () => {
  const fake = browser();
  await twoPlayers(fake);
  fake.local.data.set(VENUE_KEY, { idleMinutes: 5 });
  nobodyThere(fake);
  fake.addTab();
  await started(fake);
  fake.alarms.onAlarm.fire({ name: IDLE_ALARM });
  await until(() => fake.pageToken === null, "the sign-out");
  await settle();
  const state = await accounts(fake);
  assert.equal(state.activeId, null);
  assert.equal(state.addingUntil, null);
  assert.ok(find(state, "ada")?.token);

  const told = fake.told.length;
  fake.alarms.onAlarm.fire({ name: IDLE_ALARM });
  await settle();
  assert.ok(
    !fake.told.slice(told).some(({ message }) => message.action === "clear"),
  );
});

test("the return after a break does nothing while it is off or with no Autodarts tab, and a failure leaves a trace", async () => {
  const fake = browser();
  await twoPlayers(fake);
  await started(fake);
  fake.alarms.onAlarm.fire({ name: IDLE_ALARM });
  await settle();
  assert.equal(fake.sessionArea.data.has(ACTIVITY_KEY), false);

  fake.local.data.set(VENUE_KEY, { idleMinutes: 5 });
  nobodyThere(fake);
  fake.alarms.onAlarm.fire({ name: IDLE_ALARM });
  await settle();
  assert.equal((await accounts(fake)).activeId, "ada");
  assert.deepEqual(fake.logs, []);

  fake.addTab();
  fake.sessionArea.failing.get = true;
  fake.alarms.onAlarm.fire({ name: IDLE_ALARM });
  await until(() => fake.logs.length === 1, "the trace");
  assert.deepEqual(fake.logs, [
    "Player Switch: the return after a break failed.",
  ]);
});

test("after a break a display whose house account signed out on the page returns to it with its remembered password", async () => {
  const fake = browser();
  await twoPlayers(fake, (state) =>
    rememberCredentials(state, "ada", { username: "ada", password: "pw" }),
  );
  fake.autodarts.passwords.set("ada", { id: "ada", password: "pw" });
  fake.local.data.set(VENUE_KEY, { idleMinutes: 5, house: "ada" });
  nobodyThere(fake);
  fake.addTab();
  await started(fake);
  // Someone signed out on the Autodarts page and left, and nobody opened the popup since.
  fake.pageToken = null;

  fake.alarms.onAlarm.fire({ name: IDLE_ALARM });
  await until(() => fake.pageToken?.startsWith("ada") === true, "the return");
  await settle();
  assert.equal((await accounts(fake)).activeId, "ada");
  assert.deepEqual(fake.autodarts.logins, ["ada"]);
});

test("the look for the end of a break says when a player signed out on the page, who then has to sign in again", async () => {
  const fake = browser();
  await twoPlayers(fake);
  fake.local.data.set(VENUE_KEY, { idleMinutes: 5 });
  nobodyThere(fake);
  fake.addTab();
  await started(fake);
  fake.pageToken = null;

  fake.alarms.onAlarm.fire({ name: IDLE_ALARM });
  await until(() => fake.badge.text === "1", "the badge");
  assert.equal(find(await accounts(fake), "ada")?.needsSignIn, true);
  assert.equal(fake.badge.title, "badgeTitle: ada");
});

test("a player who touches the display while the look waits for a renewal isn't sent away", async () => {
  const fake = browser();
  await twoPlayers(fake);
  fake.local.data.set(VENUE_KEY, { idleMinutes: 5, house: "bob" });
  nobodyThere(fake);
  const tab = fake.addTab();
  const platform = fake.platform();
  let answer: () => void = () => {};
  const slow = new Promise<void>((resolve) => {
    answer = resolve;
  });
  const fetcher = counting(async (url, init) => {
    await slow;
    return fake.autodarts.fetch(url, init);
  });
  const { startWorker } = await import("../src/worker.ts");
  await startWorker(fake, { ...platform, fetch: fetcher }).ready;
  await settle();
  // Bob's renewal holds the accounts as the break ends, and the look waits behind it.
  fake.alarms.onAlarm.fire({ name: REFRESH_ALARM });
  await until(() => fetcher.calls === 1, "the renewal");
  fake.alarms.onAlarm.fire({ name: IDLE_ALARM });
  await settle();
  await fake.send({ type: "activity" }, { id: EXTENSION_ID, url: PLAY, tab });
  answer();
  await settle(100);
  assert.equal((await accounts(fake)).activeId, "ada");
  assert.ok(fake.pageToken?.startsWith("ada"));
  assert.equal(fake.sessionArea.data.get(ACTIVITY_KEY), fake.clock);
});

/** Ada plays, Bob and Cy are guests with a parked session, and the manager set the days. */
async function guestsAtAVenue(fake: FakeBrowser, days: number | null = 7) {
  await twoPlayers(fake, (state) =>
    park(
      played(state, "bob", fake.clock),
      { ...bob, id: "cy", username: "cy", name: "Cy" },
      fake.autodarts.issue("cy"),
      fake.clock,
    ),
  );
  fake.local.data.set(VENUE_KEY, {
    manager: await quickHash("9999"),
    guests: ["bob", "cy"],
  });
  fake.addTab();
  await started(fake);
  const set = await venue(fake, {
    action: "guestDays",
    days,
    managerPin: "9999",
  });
  assert.equal(set.ok, true);
}

const DAY = 24 * 60 * MINUTE;

test("guests who didn't play for the days that the manager set leave before the next renewal, and their sessions end", async () => {
  const fake = browser();
  await guestsAtAVenue(fake);
  const status = (await venue(fake, { action: "status" })).status;
  assert.equal(status?.guestDays, 7);
  assert.deepEqual(
    status?.accounts.map(({ id, guest }) => [id, guest]),
    [
      ["ada", false],
      ["bob", true],
      ["cy", true],
    ],
  );

  // Cy plays after five days, so only Bob's days are over after seven.
  fake.clock += 5 * DAY;
  await popup(fake, { action: "switch", id: "cy" });
  await popup(fake, { action: "switch", id: "ada" });
  fake.clock += 2 * DAY;
  fake.alarms.onAlarm.fire({ name: REFRESH_ALARM });
  await until(
    () => !fake.autodarts.live.has("bob"),
    "the end of Bob's session",
  );
  const ring = () => fake.local.data.get(DIAGNOSTICS_KEY) as DiagnosticEvent[];
  await until(() => ring().at(-1)?.action === "renewal", "the renewal");

  const { profiles, activeId } = await accounts(fake);
  assert.deepEqual(
    profiles.map(({ id }) => id),
    ["ada", "cy"],
  );
  assert.equal(activeId, "ada");
  assert.ok(fake.autodarts.live.has("cy"));
  assert.deepEqual(
    (fake.local.data.get(VENUE_KEY) as { guests: string[] }).guests,
    ["cy"],
  );
  // The ring says that someone left, never who, so that a report explains it.
  assert.deepEqual(ring().at(-2), {
    at: fake.clock,
    action: "guest",
    outcome: "ok",
    status: null,
  });
  assert.equal(fake.autodarts.reuses, 0);
});

test("a guest stays while Autodarts can't end their session, and once the manager keeps them for good", async () => {
  const fake = browser();
  await guestsAtAVenue(fake);
  fake.clock += 7 * DAY;
  const keep = await venue(fake, {
    action: "keepGuest",
    id: "cy",
    managerPin: "9999",
  });
  assert.equal(keep.ok, true);
  assert.deepEqual(
    keep.status?.accounts.map(({ guest }) => guest),
    [false, true, false],
  );
  fake.broken.add("fetch");
  fake.alarms.onAlarm.fire({ name: REFRESH_ALARM });
  const ring = () => fake.local.data.get(DIAGNOSTICS_KEY) as DiagnosticEvent[];
  await until(() => ring()?.at(-1)?.action === "renewal", "the renewal");
  assert.equal((await accounts(fake)).profiles.length, 3);
  assert.ok(
    ring().some(
      ({ action, outcome }) => action === "guest" && outcome === "unreachable",
    ),
  );

  // The next look reaches Autodarts: Bob leaves, and Cy is a regular now.
  fake.broken.delete("fetch");
  fake.alarms.onAlarm.fire({ name: REFRESH_ALARM });
  await until(() => !fake.autodarts.live.has("bob"), "Bob's session");
  await until(
    () => ring().filter(({ action }) => action === "renewal").length === 2,
    "the second renewal",
  );
  assert.deepEqual(
    (await accounts(fake)).profiles.map(({ id }) => id),
    ["ada", "cy"],
  );
});

test("a change of the days of the guests needs the manager PIN", async () => {
  const fake = browser();
  await guestsAtAVenue(fake, null);
  for (const message of [
    { action: "guestDays", days: 3 },
    { action: "keepGuest", id: "bob" },
  ]) {
    const asked = await venue(fake, message);
    assert.deepEqual([asked.ok, asked.reason], [false, "pin"]);
  }
  const stored = fake.local.data.get(VENUE_KEY) as Record<string, unknown>;
  assert.deepEqual([stored.guestDays, stored.guests], [null, ["bob", "cy"]]);
});

test("a failure while the guests are looked at leaves a trace and holds up no renewal", async () => {
  const fake = browser();
  await guestsAtAVenue(fake);
  fake.clock += 7 * DAY;
  const read = fake.local.get.bind(fake.local);
  fake.local.get = (keys) =>
    keys.includes(VENUE_KEY)
      ? Promise.reject(new Error("storage broken"))
      : read(keys);
  fake.alarms.onAlarm.fire({ name: REFRESH_ALARM });
  const ring = () =>
    (fake.local.data.get(DIAGNOSTICS_KEY) ?? []) as DiagnosticEvent[];
  await until(
    () => ring().some(({ action }) => action === "renewal"),
    "the renewal",
  );
  assert.ok(
    fake.logs.includes(
      "Player Switch: removing the guests who no longer play failed.",
    ),
  );
  assert.ok(fake.autodarts.live.has("bob"));
});

test("a player who signed in right on the page while nobody played keeps that session at the next tap", async () => {
  const fake = browser();
  await twoPlayers(fake, (state) => endSession(deactivate(state), "bob"));
  // The display was signed out, and Bob, whose tile had to sign in again, signs in there.
  fake.pageToken = fake.autodarts.issue("bob");
  await fake.seed(
    stash(await accounts(fake), "ada", fake.autodarts.issue("ada"), fake.clock),
  );
  fake.addTab();
  await started(fake);

  assert.equal((await popup(fake, { action: "switch", id: "ada" })).ok, true);
  const view = (await popup(fake, { action: "view" })).view;
  assert.deepEqual(
    view.profiles.map(({ id, active, needsSignIn }) => [
      id,
      active,
      needsSignIn,
    ]),
    [
      ["ada", true, false],
      ["bob", false, false],
    ],
  );
  assert.equal((await popup(fake, { action: "switch", id: "bob" })).ok, true);
  assert.equal(fake.autodarts.reuses, 0);
});

test("the keyboard shortcut toggles the switcher in the Autodarts tab in front, also in a tab from before an update", async () => {
  const fake = browser();
  await started(fake);
  const tab = fake.addTab({ answers: false });
  fake.commands.onCommand.fire("toggle-switcher", tab);
  await until(() => fake.told.length === 2, "the toggle");
  assert.deepEqual(fake.injected, [tab.id]);
  assert.deepEqual(
    fake.told.map(({ message }) => message.action),
    ["toggleSwitcher", "toggleSwitcher"],
  );

  fake.commands.onCommand.fire("_execute_action", tab);
  fake.commands.onCommand.fire("toggle-switcher", {
    windowId: 1,
    active: true,
    url: PLAY,
  });
  fake.commands.onCommand.fire("toggle-switcher", {
    ...tab,
    url: "https://example.com/",
  });
  fake.commands.onCommand.fire("toggle-switcher");
  const blocked = fake.addTab({ answers: false, blocked: true });
  fake.commands.onCommand.fire("toggle-switcher", blocked);
  await settle();
  assert.equal(fake.told.length, 3);
  assert.deepEqual(fake.logs, []);
});

test("the badge says who has to sign in again, and a plus for a session that no account keeps", async () => {
  const fake = browser();
  await twoPlayers(fake, (state) => ({
    ...state,
    profiles: state.profiles.map((profile) =>
      profile.id === "bob"
        ? { ...profile, token: null, needsSignIn: true }
        : profile,
    ),
  }));
  fake.addTab();
  await started(fake);
  assert.deepEqual(fake.badge, {
    text: "1",
    color: BADGE_COLORS.signIn,
    title: "badgeTitle: bob",
    textColor: BADGE_TEXT_COLOR,
  });

  // The accounts change: the session of the page is nobody's now.
  const state = await accounts(fake);
  await fake.seed({ ...state, activeId: null });
  await until(() => fake.badge.text === "+", "the plus");
  assert.equal(fake.badge.color, BADGE_COLORS.unsaved);
  assert.equal(fake.badge.title, "badgeUnsaved\nbadgeTitle: bob");

  // Closing the tab that held the session takes the plus away.
  fake.tabs_.splice(0);
  fake.tabs.onRemoved.fire();
  await until(() => fake.badge.text === "1", "the count");
  fake.tabs.onRemoved.fire();
  await settle();
  assert.equal(fake.badge.text, "1");

  fake.broken.add("badge");
  fake.badge.text = "+";
  await fake.seed(state);
  fake.tabs.onRemoved.fire();
  await until(() => fake.logs.length >= 1, "the trace");
  assert.ok(
    fake.logs.every((line) => line === "Player Switch: the badge failed."),
  );
});

test("a new sign-in on a page that loaded is saved by itself, with a check mark on the icon for a moment", async () => {
  const fake = browser();
  await fake.seed(startAdding(EMPTY, fake.clock + ADD_WINDOW_MS));
  const tab = fake.addTab();
  await started(fake);
  fake.pageToken = fake.autodarts.issue("ada");
  fake.tabs.onUpdated.fire(tab.id, { status: "complete" }, tab);
  await until(() => fake.badge.text === "✓", "the check mark");
  assert.deepEqual(
    [fake.badge.color, fake.badge.title],
    [SAVED_COLOR, "badgeSaved: ada"],
  );
  assert.equal((await accounts(fake)).activeId, "ada");

  // The badge waits for the check mark, also when the accounts change meanwhile.
  await fake.seed(await accounts(fake));
  await settle();
  assert.equal(fake.badge.text, "✓");
  const [later] = fake.later;
  assert.equal(later?.ms, SAVED_BADGE_MS);
  later?.task();
  await until(() => fake.badge.text === "", "the badge after the check mark");

  // A failure of the badge after the check mark leaves a trace.
  fake.broken.add("badge");
  later?.task();
  await until(() => fake.logs.length === 1, "the trace");
});

test("a page that loaded without a new sign-in keeps the badge current a few times, and other tabs are left alone", async () => {
  const fake = browser();
  const tab = fake.addTab();
  await started(fake);
  fake.tabs.onUpdated.fire(tab.id, { status: "loading" }, tab);
  fake.tabs.onUpdated.fire(
    tab.id,
    { status: "complete" },
    { ...tab, url: "https://example.com/" },
  );
  await settle();
  assert.deepEqual(fake.waits, []);

  fake.tabs.onUpdated.fire(tab.id, { status: "complete" }, tab);
  await until(
    () => fake.waits.length === PICK_UP_DELAYS_MS.length,
    "the looks",
  );
  assert.deepEqual(fake.waits, [...PICK_UP_DELAYS_MS]);

  fake.local.failing.get = true;
  fake.tabs.onUpdated.fire(tab.id, { status: "complete" }, tab);
  await until(() => fake.logs.length === 1, "the trace");
  assert.deepEqual(fake.logs, ["Player Switch: saving a new sign-in failed."]);
});

test("a match that loads while an account is being added is left alone at once, so no tap waits for it", async () => {
  const fake = browser();
  await fake.seed(startAdding(EMPTY, fake.clock + ADD_WINDOW_MS));
  const tab = fake.addTab({ url: MATCH });
  fake.pageToken = fake.autodarts.issue("ada");
  await started(fake);
  fake.tabs.onUpdated.fire(tab.id, { status: "complete" }, tab);
  await until(
    () => PICK_UP_DELAYS_MS.every((delay) => fake.waits.includes(delay)),
    "the looks",
  );
  await settle();
  // It waits between its looks alone, never for the page with the accounts held.
  assert.deepEqual(fake.waits, [...PICK_UP_DELAYS_MS]);
  assert.equal((await accounts(fake)).profiles.length, 0);
  assert.deepEqual(fake.autodarts.refreshes, []);
});

test("a check mark that shows while the badge is read stays", async () => {
  const fake = browser();
  await fake.seed(startAdding(EMPTY, fake.clock + ADD_WINDOW_MS));
  const tab = fake.addTab();
  await started(fake);
  fake.pageToken = fake.autodarts.issue("ada");
  // The badge reads the accounts while the new sign-in is being saved.
  fake.tabs.onRemoved.fire();
  fake.tabs.onUpdated.fire(tab.id, { status: "complete" }, tab);
  await until(() => fake.badge.text === "✓", "the check mark");
  await settle();
  assert.equal(fake.badge.text, "✓");
});

/** The address of a lobby in Autodarts Play. */
const lobbyPage = (lobby: string) => `${PLAY}lobby/${lobby}`;

/** Ada plays on the page and hosts a lobby that the tab in front shows; Bob is parked. */
async function adaHostsALobby(fake: FakeBrowser): Promise<string> {
  await twoPlayers(fake);
  const lobby = fake.autodarts.openLobby("ada");
  fake.addTab({ url: lobbyPage(lobby) });
  await started(fake);
  return lobby;
}

test("a join seats a parked player in the lobby of the tab in front, and the page plays on", async () => {
  const fake = browser();
  const lobby = await adaHostsALobby(fake);
  const inPage = fake.pageToken;

  const reply = await popup(fake, { action: "join", id: "bob" });

  assert.deepEqual(
    { ok: reply.ok, joined: reply.joined },
    {
      ok: true,
      joined: "bob",
    },
  );
  assert.deepEqual(fake.autodarts.lobbies.get(lobby)?.seated, ["ada", "bob"]);
  assert.deepEqual(
    fake.autodarts.seats.map(({ bearer, body }) => ({ bearer, body })),
    [
      {
        bearer: "bob",
        body: { name: "bob", userId: "bob", boardId: "board-of-ada" },
      },
    ],
  );
  // Ada plays on: the page kept its session and nothing reloaded.
  assert.equal(fake.pageToken, inPage);
  assert.deepEqual(fake.reloaded, []);
  assert.ok(
    !fake.told.some(({ message }) => message.action === "write"),
    "no token reached the page",
  );
  const state = await accounts(fake);
  assert.equal(state.activeId, "ada");
  assert.equal(find(state, "bob")?.token, fake.autodarts.live.get("bob"));
  assert.equal(fake.autodarts.reuses, 0);
});

test("a join from the switcher seats the player in the lobby of the switcher's own tab", async () => {
  const fake = browser();
  await twoPlayers(fake);
  const lobby = fake.autodarts.openLobby("ada");
  const tab = fake.addTab({ url: lobbyPage(lobby), active: false });
  fake.addTab();
  await started(fake);

  const reply = await popup(
    fake,
    { action: "join", id: "bob" },
    { id: EXTENSION_ID, url: SWITCHER, tab },
  );

  assert.equal(reply.joined, "bob");
  assert.deepEqual(fake.autodarts.lobbies.get(lobby)?.seated, ["ada", "bob"]);
});

test("a join finds no lobby in a tab that shows none, and spends no token", async () => {
  for (const tab of [
    undefined,
    PLAY,
    MATCH,
    `${PLAY}lobby/not-a-lobby`,
    `${PLAY}lobbies`,
  ]) {
    const fake = browser();
    await twoPlayers(fake);
    if (tab !== undefined) {
      fake.addTab({ url: tab });
    }
    await started(fake);
    const before = fake.autodarts.refreshes.length;

    const reply = await popup(fake, { action: "join", id: "bob" });

    assert.deepEqual(
      { ok: reply.ok, reason: reply.reason },
      {
        ok: false,
        reason: "noLobby",
      },
    );
    assert.equal(fake.autodarts.refreshes.length, before, String(tab));
    assert.deepEqual(fake.autodarts.seats, []);
  }
});

test("a join of an account with a PIN needs its PIN", async () => {
  const fake = browser();
  fake.local.data.set(VENUE_KEY, { players: { bob: await quickHash("1234") } });
  const lobby = await adaHostsALobby(fake);
  const before = fake.autodarts.refreshes.length;

  const ask = await popup(fake, { action: "join", id: "bob" });
  assert.deepEqual([ask.reason, ask.pin, ask.wrong], ["pin", "player", false]);
  const wrong = await popup(fake, { action: "join", id: "bob", pin: "0000" });
  assert.deepEqual([wrong.reason, wrong.wrong], ["pin", true]);
  assert.equal(fake.autodarts.refreshes.length, before);

  const right = await popup(fake, { action: "join", id: "bob", pin: "1234" });
  assert.equal(right.joined, "bob");
  assert.deepEqual(fake.autodarts.lobbies.get(lobby)?.seated, ["ada", "bob"]);
});

test("a join says why the player took no seat", async () => {
  const fake = browser();
  await adaHostsALobby(fake);

  // Ada plays on the page, whose token the extension never renews behind its back.
  const playing = await popup(fake, { action: "join", id: "ada" });
  assert.deepEqual([playing.ok, playing.reason], [false, "playing"]);

  // An account that is gone meanwhile: nothing to do, and the view shows it gone.
  const gone = await popup(fake, { action: "join", id: "cy" });
  assert.deepEqual([gone.ok, gone.joined], [true, undefined]);

  // Autodarts can't be reached: the session stays parked for the next try.
  fake.broken.add("fetch");
  const offline = await popup(fake, { action: "join", id: "bob" });
  assert.deepEqual(
    [offline.ok, offline.reason, offline.page],
    [false, "unreachable", true],
  );
  fake.broken.delete("fetch");

  // Bob's session died: he has to sign in again, as after a switch.
  fake.autodarts.live.delete("bob");
  const dead = await popup(fake, { action: "join", id: "bob" });
  assert.deepEqual([dead.ok, dead.reason, dead.page], [false, "signin", true]);
  assert.equal(find(await accounts(fake), "bob")?.needsSignIn, true);
  assert.deepEqual(fake.autodarts.seats, []);
});

test("a join that Autodarts refuses says so, and keeps the rotated token", async () => {
  const fake = browser();
  await twoPlayers(fake);
  // The lobby of the tab is gone at Autodarts.
  fake.addTab({ url: lobbyPage("0b5a1c2d-0000-4000-8000-00000000dead") });
  await started(fake);

  const reply = await popup(fake, { action: "join", id: "bob" });

  assert.deepEqual([reply.ok, reply.reason], [false, "refused"]);
  assert.equal(
    find(await accounts(fake), "bob")?.token,
    fake.autodarts.live.get("bob"),
  );
  assert.equal(fake.autodarts.reuses, 0);
});

test("the view of a lobby offers the join, and names the players seated there", async () => {
  const fake = browser();
  const lobby = await adaHostsALobby(fake);

  const before = await popup(fake, { action: "view" });
  assert.deepEqual(before.view.lobby, { seated: [], group: [] });

  const joined = await popup(fake, { action: "join", id: "bob" });
  assert.deepEqual(joined.view.lobby, { seated: ["bob"], group: [] });
  // The record keeps the ids of the lobby and the account, never a token, until the
  // browser closes; the next view, of the popup or the switcher, still knows it.
  assert.deepEqual(fake.sessionArea.data.get(SEATS_KEY), [
    { lobby, accounts: ["bob"], player: "ada" },
  ]);
  const after = await popup(fake, { action: "view" });
  assert.deepEqual(after.view.lobby, { seated: ["bob"], group: [] });

  // On any other page of Autodarts, nobody joins anything.
  fake.addTab({ url: MATCH });
  const elsewhere = await popup(fake, { action: "view" });
  assert.equal(elsewhere.view.lobby, null);
});

/** Ada plays on the page; Bob, Cy and Dee are parked. */
async function fourPlayers(fake: FakeBrowser): Promise<void> {
  await twoPlayers(fake, (state) =>
    ["cy", "dee"].reduce(
      (all, id) =>
        park(
          all,
          { id, username: id, name: id, picture: null },
          fake.autodarts.issue(id),
          fake.clock,
        ),
      state,
    ),
  );
}

/** Lines players up one after the other, and answers the last view. */
async function lineUp(
  fake: FakeBrowser,
  ...ids: string[]
): Promise<PlayersView["line"]> {
  let line: PlayersView["line"] = NO_LINE;
  for (const id of ids) {
    const reply = await popup(fake, { action: "line", id, waits: true });
    assert.equal(reply.ok, true);
    line = reply.view.line;
  }
  return line;
}

test("the players line up for the board, and the line goes round with each turn", async () => {
  const fake = browser();
  await fourPlayers(fake);
  fake.addTab();
  await started(fake);
  const first = await popup(fake, { action: "view" });
  assert.deepEqual(first.view.line, NO_LINE);

  // Ada plays, so the line that starts is hers as well.
  assert.deepEqual(await lineUp(fake, "bob", "cy", "dee"), {
    waiting: ["bob", "cy", "dee"],
    on: ["ada"],
    stays: [],
  });
  // Bob is at the bar: "Later" sends him to the end, and Cy is next.
  assert.deepEqual((await lineUp(fake, "bob")).waiting, ["cy", "dee", "bob"]);

  const turn = await popup(fake, { action: "switch", id: "cy" });
  assert.deepEqual(turn.view.line, {
    waiting: ["dee", "bob", "ada"],
    on: ["cy"],
    stays: [],
  });
  // Ada looks at her statistics out of turn, and nobody loses a place.
  const peek = await popup(fake, { action: "switch", id: "ada" });
  assert.deepEqual(peek.view.line, turn.view.line);

  // The ids alone, in the storage that outlives a crash of the browser.
  assert.deepEqual(fake.local.data.get(LINE_KEY), {
    ...turn.view.line,
    changedAt: fake.clock,
  });
  const left = await popup(fake, { action: "line", id: "bob", waits: false });
  assert.deepEqual(left.view.line.waiting, ["dee", "ada"]);
  const empty = await popup(fake, { action: "emptyLine" });
  assert.deepEqual(empty.view.line, NO_LINE);
  assert.equal(fake.local.data.has(LINE_KEY), false);
  await popup(fake, { action: "switch", id: "bob" });
  assert.deepEqual(
    (await popup(fake, { action: "view" })).view.line,
    empty.view.line,
  );
});

test("the next player joins the lobby on the page, and the ones of the lobby before line up again", async () => {
  const fake = browser();
  await fourPlayers(fake);
  fake.addTab({ url: lobbyPage(fake.autodarts.openLobby("ada")) });
  await started(fake);
  await lineUp(fake, "bob", "cy");

  const joined = await popup(fake, { action: "join", id: "bob" });
  assert.deepEqual(joined.view.line, {
    waiting: ["cy"],
    on: ["ada", "bob"],
    stays: [],
  });
  // Dee joins without having lined up: the line stays as it is.
  const guest = await popup(fake, { action: "join", id: "dee" });
  assert.deepEqual(guest.view.line, joined.view.line);

  // Ada stays on and opens the next lobby, which Cy joins: Bob waits behind.
  fake.addTab({ url: lobbyPage(fake.autodarts.openLobby("ada")) });
  const next = await popup(fake, { action: "join", id: "cy" });
  assert.deepEqual(next.view.line, {
    waiting: ["bob"],
    on: ["ada", "cy"],
    stays: [],
  });
});

test("the winner stays on, and is next again once the next player has come on", async () => {
  const fake = browser();
  await fourPlayers(fake);
  fake.addTab({ url: lobbyPage(fake.autodarts.openLobby("ada")) });
  await started(fake);
  await lineUp(fake, "bob", "cy", "dee");
  await popup(fake, { action: "join", id: "bob" });

  // Bob won: a tap says so, and another one would take it back.
  const wrong = await popup(fake, { action: "stays", id: "ada", stays: true });
  assert.deepEqual(wrong.view.line.stays, ["ada"]);
  await popup(fake, { action: "stays", id: "ada", stays: false });
  const won = await popup(fake, { action: "stays", id: "bob", stays: true });
  assert.deepEqual(won.view.line, {
    waiting: ["cy", "dee"],
    on: ["ada", "bob"],
    stays: ["bob"],
  });
  const turn = await popup(fake, { action: "switch", id: "cy" });
  assert.deepEqual(turn.view.line, {
    waiting: ["bob", "dee", "ada"],
    on: ["cy"],
    stays: [],
  });
});

test("the next player whose session has ended comes on with a sign-in, and that is their turn", async () => {
  for (const way of ["by itself", "in the popup", "Save account"]) {
    const fake = browser();
    await fourPlayers(fake);
    const tab = fake.addTab();
    await started(fake);
    await lineUp(fake, "bob", "cy");
    if (way === "Save account") {
      // Bob signed in on the page while nobody waited for a new account.
      fake.pageToken = null;
      await popup(fake, { action: "view" });
    } else {
      await popup(fake, { action: "signout" });
    }
    fake.pageToken = fake.autodarts.issue("bob");
    if (way === "by itself") {
      fake.tabs.onUpdated.fire(tab.id, { status: "complete" }, tab);
      await until(() => fake.badge.text === "✓", "the check mark");
    }
    const { view } = await popup(fake, {
      action: way === "Save account" ? "adopt" : "view",
    });
    assert.deepEqual(
      view.line,
      { waiting: ["cy", "ada"], on: ["bob"], stays: [] },
      way,
    );
  }
});

test("the button in the page names the next player, and forgets them with the line", async () => {
  const fake = browser();
  await fourPlayers(fake);
  fake.addTab();
  await started(fake);
  const next = async () =>
    (
      (await fake.send({ type: "button" }, { id: EXTENSION_ID, url: PLAY }))
        .reply as PageButtonView
    ).next;
  assert.equal(await next(), null);
  fake.told.length = 0;
  await lineUp(fake, "bob", "cy");
  assert.equal(await next(), "bob");
  // Every Autodarts tab hears of it.
  await until(
    () =>
      fake.told.some(
        ({ message }) =>
          message.action === "button" && message.view.next === "bob",
      ),
    "the redraw",
  );
  // Whoever plays on the page is there already.
  await popup(fake, { action: "switch", id: "bob" });
  assert.equal(await next(), "cy");
  fake.pageToken = null;
  await popup(fake, { action: "view" });
  assert.equal(await next(), "cy");
  fake.clock += LINE_LASTS_MS;
  assert.equal(await next(), null);
});

test("the line of another evening and of a removed account leaves the storage with the next look", async () => {
  const fake = browser();
  await fourPlayers(fake);
  fake.addTab();
  await started(fake);
  await lineUp(fake, "bob", "cy");
  const before = fake.clock;
  fake.clock += 1000;
  await popup(fake, { action: "removeAccount", id: "bob" });
  // A removal is no change of the players: the line lasts no longer for it.
  assert.deepEqual(fake.local.data.get(LINE_KEY), {
    waiting: ["cy"],
    on: ["ada"],
    stays: [],
    changedAt: before,
  });
  fake.clock = before + LINE_LASTS_MS;
  const { view } = await popup(fake, { action: "view" });
  assert.deepEqual(view.line, NO_LINE);
  assert.equal(fake.local.data.has(LINE_KEY), false);

  // Nor does a line that everybody left one after the other leave anything behind.
  await lineUp(fake, "cy");
  for (const id of ["cy", "ada"]) {
    assert.equal(fake.local.data.has(LINE_KEY), true);
    await popup(fake, { action: "line", id, waits: false });
  }
  assert.equal(fake.local.data.has(LINE_KEY), false);
});

test("a join while no saved account plays on the page moves the line as well", async () => {
  const fake = browser();
  await fourPlayers(fake);
  fake.pageToken = null;
  fake.addTab({ url: lobbyPage(fake.autodarts.openLobby("stranger")) });
  await started(fake);
  await popup(fake, { action: "view" });
  await lineUp(fake, "bob", "cy");
  const joined = await popup(fake, { action: "join", id: "bob" });
  assert.equal(joined.joined, "bob");
  assert.deepEqual(joined.view.line, {
    waiting: ["cy"],
    on: ["bob"],
    stays: [],
  });
});

test("the house account keeps the display between two players and no place in the line", async () => {
  const fake = browser();
  await fourPlayers(fake);
  fake.local.data.set(VENUE_KEY, { house: "ada" });
  fake.addTab();
  await started(fake);
  assert.deepEqual(await lineUp(fake, "bob", "cy"), {
    waiting: ["bob", "cy"],
    on: [],
    stays: [],
  });
});

test("a removed account leaves the line, and the one after it is next", async () => {
  const fake = browser();
  await fourPlayers(fake);
  fake.addTab();
  await started(fake);
  await lineUp(fake, "bob", "cy", "dee");
  const removed = await popup(fake, { action: "removeAccount", id: "bob" });
  assert.deepEqual(removed.view.line.waiting, ["cy", "dee"]);
  const turn = await popup(fake, { action: "switch", id: "cy" });
  assert.deepEqual(turn.view.line, {
    waiting: ["dee", "ada"],
    on: ["cy"],
    stays: [],
  });
});

test("a line that can't be read or written holds up no switch", async () => {
  const fake = browser();
  await fourPlayers(fake);
  fake.addTab();
  await started(fake);
  await lineUp(fake, "bob");
  fake.local.failingKey = LINE_KEY;
  const turn = await popup(fake, { action: "switch", id: "bob" });
  assert.equal(turn.ok, true);
  assert.deepEqual(turn.view.line, NO_LINE);
  assert.equal((await accounts(fake)).activeId, "bob");
  assert.ok(
    fake.logs.includes("Player Switch: moving the line at the board failed."),
  );
  assert.ok(
    fake.logs.includes("Player Switch: reading the line at the board failed."),
  );
});

test("another lobby starts with nobody seated, and a join that took no seat notes none", async () => {
  const fake = browser();
  await twoPlayers(fake);
  const first = fake.autodarts.openLobby("ada");
  fake.addTab({ url: lobbyPage(first) });
  await started(fake);
  await popup(fake, { action: "join", id: "bob" });

  // The next lobby on the display: Bob sits in the first one only.
  const next = fake.autodarts.openLobby("ada");
  fake.addTab({ url: lobbyPage(next) });
  const view = await popup(fake, { action: "view" });
  assert.deepEqual(view.view.lobby, { seated: [], group: ["ada", "bob"] });

  // Ada plays on the page, and an account that is gone takes no seat either.
  for (const id of ["ada", "cy"]) {
    const reply = await popup(fake, { action: "join", id });
    assert.deepEqual(
      reply.view.lobby,
      { seated: [], group: ["ada", "bob"] },
      id,
    );
  }
  // A lobby that Autodarts closed refuses the seat, and the record stays as it was.
  fake.autodarts.lobbies.delete(next);
  const refused = await popup(fake, { action: "join", id: "bob" });
  assert.deepEqual(
    [refused.reason, refused.view.lobby],
    ["refused", { seated: [], group: ["ada", "bob"] }],
  );
  assert.deepEqual(fake.sessionArea.data.get(SEATS_KEY), [
    { lobby: first, accounts: ["bob"], player: "ada" },
  ]);
});

test("two joins at once both stay in the record", async () => {
  const fake = browser();
  fake.pageToken = fake.autodarts.issue("ada");
  const cy: Identity = { id: "cy", username: "cy", name: "cy", picture: null };
  const parked = park(
    park(setActive(EMPTY, ada), bob, fake.autodarts.issue("bob"), fake.clock),
    cy,
    fake.autodarts.issue("cy"),
    fake.clock,
  );
  await fake.seed(parked);
  const lobby = fake.autodarts.openLobby("ada");
  fake.addTab({ url: lobbyPage(lobby) });
  await started(fake);

  await Promise.all([
    popup(fake, { action: "join", id: "bob" }),
    popup(fake, { action: "join", id: "cy" }),
  ]);

  const view = await popup(fake, { action: "view" });
  assert.deepEqual([...(view.view.lobby?.seated ?? [])].sort(), ["bob", "cy"]);
  assert.deepEqual(
    [...(fake.autodarts.lobbies.get(lobby)?.seated ?? [])].sort(),
    ["ada", "bob", "cy"],
  );
  assert.equal(fake.autodarts.reuses, 0);
});

test("a seat that the record can't note is taken all the same", async () => {
  const fake = browser();
  const lobby = await adaHostsALobby(fake);
  fake.sessionArea.failing.set = true;

  const reply = await popup(fake, { action: "join", id: "bob" });

  assert.deepEqual([reply.ok, reply.joined], [true, "bob"]);
  assert.deepEqual(fake.autodarts.lobbies.get(lobby)?.seated, ["ada", "bob"]);
  // The tile offers the join once more, which keeps the seat it has.
  assert.deepEqual(reply.view.lobby, { seated: [], group: [] });
  assert.ok(
    fake.logs.includes("Player Switch: noting the seat in the lobby failed."),
    String(fake.logs),
  );
});

test("Join again keeps a seat that the player still has, and seats one whom the host took out", async () => {
  const fake = browser();
  const lobby = await adaHostsALobby(fake);
  await popup(fake, { action: "join", id: "bob" });

  // Bob still sits there: Autodarts gets no second seat, and the answer says so.
  const kept = await popup(fake, { action: "join", id: "bob" });
  assert.deepEqual([kept.ok, kept.joined, kept.kept], [true, "bob", true]);
  assert.equal(fake.autodarts.seats.length, 1);
  assert.deepEqual(kept.view.lobby, { seated: ["bob"], group: [] });

  // The host took Bob out on Autodarts, which the record can't know: his tile still
  // says "In the lobby", and the join seats him once more.
  fake.autodarts.leave(lobby, "bob");
  const before = await popup(fake, { action: "view" });
  assert.deepEqual(before.view.lobby, { seated: ["bob"], group: [] });
  const again = await popup(fake, { action: "join", id: "bob" });
  assert.deepEqual(
    [again.ok, again.joined, again.kept],
    [true, "bob", undefined],
  );
  assert.equal(fake.autodarts.seats.length, 2);
  assert.deepEqual(fake.autodarts.lobbies.get(lobby)?.seated, ["ada", "bob"]);
  assert.deepEqual(again.view.lobby, { seated: ["bob"], group: [] });
  // Ada plays on, and every renewal kept its rotated token.
  assert.equal((await accounts(fake)).activeId, "ada");
  assert.equal(fake.autodarts.reuses, 0);
});

test("a record of the seats that can't be read still shows every account and offers the join", async () => {
  const fake = browser();
  await adaHostsALobby(fake);
  fake.sessionArea.failing.get = true;

  const reply = await popup(fake, { action: "view" });

  assert.equal(reply.error, undefined);
  assert.deepEqual(
    reply.view.profiles.map((profile) => profile.id),
    ["ada", "bob"],
  );
  assert.deepEqual(reply.view.lobby, { seated: [], group: [] });
  assert.ok(
    fake.logs.includes("Player Switch: reading the seats in the lobby failed."),
    String(fake.logs),
  );
});

/** The sign-in that the extension remembers for Bob. */
const BOBS_SIGN_IN = {
  username: "bob@example.com",
  password: "pw-bob-very-long",
};

/**
 * Ada plays on the page, Bob's session is parked and his password remembered, and the
 * person opened the popup on the sign-in page of Autodarts, the tab in front, which the
 * browser lets the extension see now (`activeTab`). Answers that tab.
 */
async function onSignInPage(
  fake: FakeBrowser,
  page: Partial<FakeTab> = {},
): Promise<FakeTab> {
  await twoPlayers(fake, (state) =>
    rememberCredentials(state, "bob", BOBS_SIGN_IN),
  );
  fake.addTab();
  const tab = fake.addTab({
    url: SIGN_IN,
    answers: false,
    granted: true,
    ...page,
  });
  await started(fake);
  return tab;
}

test("the view says when the tab in front is the sign-in page of Autodarts, which only the popup there may see", async () => {
  const fake = browser();
  const tab = await onSignInPage(fake);
  assert.equal((await popup(fake, { action: "view" })).view.signIn, true);

  // The page in front is another one, or the browser keeps its address from the
  // extension, as before the popup opened there; or it is in front of another window.
  for (const change of [
    { url: "https://auth.autodarts.io/link?user_code=BCDF-GHJK" },
    { url: "https://example.com/login" },
    { granted: false },
    { windowId: 2 },
  ]) {
    const before = { ...tab };
    Object.assign(tab, change);
    const reply = await popup(fake, { action: "view" });
    assert.equal(reply.view.signIn, false, JSON.stringify(change));
    Object.assign(tab, before);
  }
  // No tab in front at all.
  fake.focusedWindow = 3;
  assert.equal((await popup(fake, { action: "view" })).view.signIn, false);
});

test("a view that can't ask for the tab in front shows no sign-in page", async () => {
  for (const broken of ["tabs.query", "tabs.query.active"]) {
    const fake = browser();
    await onSignInPage(fake);
    fake.broken.add(broken);

    const reply = await popup(fake, { action: "view" });

    assert.equal(reply.view.signIn, false, broken);
  }
});

test("Fill in sign-in fills in the sign-in page in front with the remembered sign-in, which the popup never sees", async () => {
  const fake = browser();
  const tab = await onSignInPage(fake);
  const inPage = fake.pageToken;
  const before = fake.autodarts.refreshes.length;

  const reply = await popup(fake, { action: "fill", id: "bob" });

  assert.deepEqual([reply.ok, reply.filled], [true, "bob"]);
  assert.deepEqual(fake.filled, [
    {
      tabId: tab.id,
      form: SIGN_IN_FORM,
      username: BOBS_SIGN_IN.username,
      password: BOBS_SIGN_IN.password,
    },
  ]);
  // The password goes into the page alone, never into an answer to the popup.
  assert.ok(!JSON.stringify(reply).includes(BOBS_SIGN_IN.password));
  // Autodarts Play plays on as it was: no token spent, no tab reloaded.
  assert.equal(fake.autodarts.refreshes.length, before);
  assert.equal(fake.pageToken, inPage);
  assert.deepEqual(fake.reloaded, []);
  assert.equal((await accounts(fake)).activeId, "ada");
});

test("Fill in sign-in puts a password into no page but the sign-in page in front", async () => {
  for (const page of [
    { url: "https://example.com/login" },
    { url: "https://auth.autodarts.io/register" },
    { granted: false },
    { windowId: 2 },
  ]) {
    const fake = browser();
    await onSignInPage(fake, page);

    const reply = await popup(fake, { action: "fill", id: "bob" });

    assert.deepEqual(
      [reply.ok, reply.reason],
      [false, "noSignInPage"],
      JSON.stringify(page),
    );
    assert.deepEqual(fake.filled, []);
  }
});

test("Fill in sign-in of an account with a PIN needs its PIN", async () => {
  const fake = browser();
  fake.local.data.set(VENUE_KEY, { players: { bob: await quickHash("1234") } });
  await onSignInPage(fake);

  const ask = await popup(fake, { action: "fill", id: "bob" });
  assert.deepEqual([ask.reason, ask.pin, ask.wrong], ["pin", "player", false]);
  const wrong = await popup(fake, { action: "fill", id: "bob", pin: "0000" });
  assert.deepEqual([wrong.reason, wrong.wrong], ["pin", true]);
  assert.deepEqual(fake.filled, []);

  const right = await popup(fake, { action: "fill", id: "bob", pin: "1234" });
  assert.equal(right.filled, "bob");
  assert.equal(fake.filled.length, 1);
});

test("Fill in sign-in says why it filled in nothing", async () => {
  const fake = browser();
  const tab = await onSignInPage(fake);

  // Ada remembers no password, and an account that is gone has none either.
  for (const id of ["ada", "cy"]) {
    const reply = await popup(fake, { action: "fill", id });
    assert.deepEqual([reply.ok, reply.reason], [false, "noPassword"], id);
  }
  assert.deepEqual(fake.filled, []);

  // The page holds no form that the extension knows, it left the sign-in page since
  // the worker looked, it answered nothing, or the browser refused to run the function.
  for (const [change, reason] of [
    [{ fills: "noForm" }, "noForm"],
    [{ fills: "elsewhere" }, "noSignInPage"],
    [{ fills: "nothing" }, "noSignInPage"],
    [{ blocked: true }, "noSignInPage"],
  ] as const) {
    Object.assign(tab, { fills: undefined, blocked: false }, change);
    const reply = await popup(fake, { action: "fill", id: "bob" });
    assert.deepEqual(
      [reply.ok, reply.reason],
      [false, reason],
      JSON.stringify(change),
    );
  }
});

test("a view after a failure offers no join", async () => {
  const fake = browser();
  await adaHostsALobby(fake);
  fake.local.failing.get = true;

  const reply = await popup(fake, { action: "view" });

  assert.equal(reply.error, "error");
  assert.equal(reply.view.lobby, null);
  assert.equal(reply.view.signIn, false);
});

test("the ring of events notes what happened and how it ended, and never a token, a name, a username or a password", async () => {
  const fake = browser();
  // Real-looking names, so that a leak would show in the stored ring.
  const named = { ...bob, username: "bob.builder", name: "Bob Builder" };
  fake.pageToken = fake.autodarts.issue("ada");
  await fake.seed(
    park(setActive(EMPTY, ada), named, fake.autodarts.issue("bob"), fake.clock),
  );
  fake.autodarts.passwords.set("bob.builder", {
    id: "bob",
    password: "pw-very-secret",
  });
  fake.addTab();
  await started(fake);

  const remembered = await popup(fake, {
    action: "remember",
    id: "bob",
    username: "bob.builder",
    password: "pw-very-secret",
  });
  assert.equal(remembered.ok, true);
  const wrong = await popup(fake, {
    action: "remember",
    id: "bob",
    username: "bob.builder",
    password: "pw-wrong-secret",
  });
  assert.equal(wrong.reason, "password");
  fake.broken.add("fetch");
  assert.equal(
    (await popup(fake, { action: "switch", id: "bob" })).reason,
    "unreachable",
  );
  fake.broken.delete("fetch");
  assert.equal((await popup(fake, { action: "switch", id: "bob" })).ok, true);
  fake.alarms.onAlarm.fire({ name: REFRESH_ALARM });
  const events = () =>
    fake.local.data.get(DIAGNOSTICS_KEY) as DiagnosticEvent[];
  await until(
    () => events().at(-1)?.action === "renewal",
    "the event of the renewal",
  );

  const ring = events();
  assert.deepEqual(
    ring.map(({ action, service, outcome, status }) =>
      [action, service, outcome, status].filter((part) => part !== undefined),
    ),
    [
      ["remember", "ok", null],
      ["request", "signIn", "http", 401],
      ["remember", "password", null],
      ["request", "signIn", "TypeError", null],
      ["switch", "unreachable", null],
      ["switch", "ok", null],
      ["renewal", "ok", null],
    ],
  );
  assert.ok(ring.every(({ at }) => at === fake.clock));
  assert.deepEqual(ring.at(-1)?.counts, {
    renewed: 1,
    rejected: 0,
    unreachable: 0,
    requestRefused: 0,
  });
  const stored = JSON.stringify(ring);
  const secrets = [
    "pw-very-secret",
    "pw-wrong-secret",
    "bob.builder",
    "Bob Builder",
    '"bob"',
    '"ada"',
    "autodarts.com",
    ...fake.autodarts.live.values(),
  ];
  for (const secret of secrets) {
    assert.equal(stored.includes(secret), false, secret);
  }
});

test("Copy diagnostics answers how the accounts stand and the last events, behind the manager PIN", async () => {
  const fake = browser();
  await twoPlayers(fake, (state) =>
    rememberCredentials(endSession(state, "bob"), "bob", {
      username: "bob",
      password: "pw",
    }),
  );
  fake.local.data.set(VENUE_KEY, {
    manager: await quickHash("9999"),
    players: { bob: await quickHash("1234") },
    idleMinutes: 30,
    house: "ada",
  });
  fake.local.data.set(SETTINGS_KEY, { order: "recent" });
  fake.local.data.set(DIAGNOSTICS_KEY, [
    { at: 5, action: "join", outcome: "refused", status: null },
  ]);
  await started(fake);

  const asked = await popup(fake, { action: "diagnostics" });
  assert.deepEqual([asked.reason, asked.pin], ["pin", "manager"]);
  const reply = await popup(fake, {
    action: "diagnostics",
    managerPin: "9999",
  });
  assert.equal(reply.ok, true);
  assert.deepEqual(reply.diagnostics, {
    format: STATE_VERSION,
    accounts: [
      {
        playing: true,
        needsSignIn: false,
        remembersPassword: false,
        renewalFailingSince: null,
        unshared: false,
      },
      {
        playing: false,
        needsSignIn: true,
        remembersPassword: true,
        renewalFailingSince: null,
        unshared: false,
      },
    ],
    renewal: {
      lastRefreshAt: fake.clock,
      lastAttemptAt: fake.clock,
      suspectedChange: false,
      requestRefused: false,
    },
    venue: {
      managerPin: true,
      playerPins: 1,
      idleMinutes: 30,
      houseAccount: true,
      guests: 0,
      guestDays: null,
    },
    settings: {
      showButton: true,
      corner: "bottom-right",
      order: "recent",
      askMinutes: null,
    },
    events: [{ at: 5, action: "join", outcome: "refused", status: null }],
  });
  // Neither the question for the PIN nor the copy itself is an event.
  assert.equal(
    (fake.local.data.get(DIAGNOSTICS_KEY) as DiagnosticEvent[]).length,
    1,
  );
});

test("Copy diagnostics reports accounts of a newer version, which the popup can't read", async () => {
  const fake = browser();
  fake.local.data.set(ACCOUNTS_KEY, { version: 99, profiles: [] });
  await started(fake);
  const reply = await popup(fake, { action: "diagnostics" });
  assert.equal(reply.ok, true);
  assert.equal(reply.diagnostics?.format, "unknown");
  assert.deepEqual(reply.diagnostics?.accounts, []);
  assert.deepEqual(reply.view.profiles, []);
  // Any other request says why it can't go on, and the ring notes it.
  const view = await popup(fake, { action: "view" });
  assert.equal(view.error, "unknownFormat");
  assert.deepEqual(
    (fake.local.data.get(DIAGNOSTICS_KEY) as DiagnosticEvent[]).map(
      ({ action, outcome }) => [action, outcome],
    ),
    [
      // The start of the worker could not bring the accounts up to date either.
      ["failure", "UnknownStateError"],
      ["view", "unknownFormat"],
    ],
  );
});

test("Copy diagnostics fails as any request does when the accounts can't be read at all", async () => {
  const fake = browser();
  await twoPlayers(fake);
  // The key of the vault can't be reached, so no account opens.
  fake.idb.open = () => {
    throw new Error("no database");
  };
  await started(fake);
  const reply = await popup(fake, { action: "diagnostics" });
  assert.equal(reply.error, "error");
  assert.equal(reply.diagnostics, undefined);
});

test("a failure of the worker leaves its kind in the ring, as well as in the console", async () => {
  const fake = browser();
  await twoPlayers(fake);
  fake.broken.add("badge");
  await started(fake);
  await settle();
  const ring = fake.local.data.get(DIAGNOSTICS_KEY) as DiagnosticEvent[];
  assert.ok(ring.length > 0);
  for (const event of ring) {
    assert.deepEqual([event.action, event.outcome], ["failure", "Error"]);
  }
  assert.ok(fake.logs.some((text) => text.includes("the badge")));
});
