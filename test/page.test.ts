import assert from "node:assert/strict";
import { test } from "node:test";

import {
  CORNERS,
  DEFAULT_SETTINGS,
  initialOf,
  isMatchPage,
  isPlayPage,
  lobbyOf,
  mustConfirm,
  ORDERS,
  openShortcuts,
  PLAY_ORIGINS,
  parseSettings,
  tileForKey,
  toButtonView,
} from "../src/page.ts";
import { EMPTY, type Profile, type State } from "../src/state.ts";

const ada: Profile = {
  id: "a",
  username: "ada",
  name: "Ada",
  picture: "https://p/a.png",
  token: null,
  needsSignIn: false,
  refreshedAt: null,
  renewalFailedAt: null,
  credentials: { username: "ada", password: "secret" },
  lastPlayedAt: null,
  boards: null,
};
const bob: Profile = {
  ...ada,
  id: "b",
  username: "bob",
  name: "Bob",
  picture: null,
  token: "t-bob",
  credentials: null,
};

test("the button shows by default, at the bottom right, the tiles go by name, and nothing asks who plays", () => {
  assert.deepEqual(DEFAULT_SETTINGS, {
    showButton: true,
    corner: "bottom-right",
    order: "name",
    askMinutes: null,
  });
  assert.equal(CORNERS[0], DEFAULT_SETTINGS.corner);
  assert.equal(ORDERS[0], DEFAULT_SETTINGS.order);
});

test("parseSettings takes the default from anything that isn't settings", () => {
  for (const stored of [undefined, null, 42, "bottom-left", true]) {
    assert.deepEqual(parseSettings(stored), DEFAULT_SETTINGS);
  }
});

test("parseSettings keeps each setting it knows", () => {
  assert.deepEqual(
    parseSettings({
      showButton: false,
      corner: "top-left",
      order: "recent",
      askMinutes: 10,
    }),
    {
      showButton: false,
      corner: "top-left",
      order: "recent",
      askMinutes: 10,
    },
  );
  for (const corner of CORNERS) {
    assert.equal(parseSettings({ corner }).corner, corner);
  }
  for (const order of ORDERS) {
    assert.equal(parseSettings({ order }).order, order);
  }
});

test("parseSettings replaces each setting it doesn't know with its default", () => {
  assert.deepEqual(
    parseSettings({
      showButton: "no",
      corner: "middle",
      order: "random",
      // Not one of the breaks that the options page offers.
      askMinutes: 1,
    }),
    DEFAULT_SETTINGS,
  );
  assert.deepEqual(parseSettings({ showButton: false }), {
    showButton: false,
    corner: "bottom-right",
    order: "name",
    askMinutes: null,
  });
  assert.deepEqual(parseSettings({ corner: "top-right", extra: 1 }), {
    showButton: true,
    corner: "top-right",
    order: "name",
    askMinutes: null,
  });
});

test("parseSettings answers a copy, so a change of it leaves the default alone", () => {
  const settings = parseSettings(undefined);
  settings.showButton = false;
  assert.equal(DEFAULT_SETTINGS.showButton, true);
});

test("initialOf takes the first letter of the name, in capitals", () => {
  assert.equal(initialOf({ name: "ada", username: "lovelace" }), "A");
  assert.equal(initialOf({ name: "  émile ", username: "e" }), "É");
});

test("initialOf falls back to the username, and to a question mark", () => {
  assert.equal(initialOf({ name: "  ", username: "bob" }), "B");
  assert.equal(initialOf({ name: "", username: " " }), "?");
});

test("initialOf keeps a character outside the basic plane whole", () => {
  assert.equal(initialOf({ name: "🎯 Darts", username: "d" }), "🎯");
});

test("toButtonView shows the account that plays, without its session or password", () => {
  const state: State = {
    profiles: [ada, bob],
    activeId: "a",
    addingUntil: null,
  };
  assert.deepEqual(toButtonView(state, { corner: "top-left" }), {
    settings: { showButton: true, corner: "top-left" },
    player: { name: "Ada", picture: "https://p/a.png", initial: "A" },
  });
  const view = JSON.stringify(
    toButtonView(
      { profiles: [ada, bob], activeId: "b", addingUntil: null },
      undefined,
    ),
  );
  assert.ok(!view.includes("t-bob") && !view.includes("secret"));
});

test("toButtonView shows no player when none of the saved accounts plays", () => {
  assert.equal(toButtonView(EMPTY, undefined).player, null);
  assert.equal(
    toButtonView(
      { profiles: [ada], activeId: "gone", addingUntil: null },
      undefined,
    ).player,
    null,
  );
});

test("isPlayPage knows the address of Autodarts Play and nothing else", () => {
  assert.deepEqual(PLAY_ORIGINS, ["https://play.autodarts.com"]);
  for (const origin of PLAY_ORIGINS) {
    assert.ok(isPlayPage(`${origin}/`));
    assert.ok(isPlayPage(`${origin}/matches/1`));
  }
  // play.autodarts.io only forwards to play.autodarts.com, so no page of it ever shows.
  assert.ok(!isPlayPage("https://play.autodarts.io/"));
  assert.ok(!isPlayPage("https://autodarts.com/"));
  assert.ok(!isPlayPage("https://play.autodarts.com.example.org/"));
  assert.ok(!isPlayPage("http://play.autodarts.com/"));
  assert.ok(!isPlayPage("not a url"));
  assert.ok(!isPlayPage(undefined));
});

test("isMatchPage knows a match that runs", () => {
  assert.ok(
    isMatchPage(
      "https://play.autodarts.com/matches/0b5a1c2d-0000-4000-8000-000000000001",
    ),
  );
  assert.ok(isMatchPage("https://play.autodarts.com/matches/abc/"));
  assert.ok(isMatchPage("https://play.autodarts.com/matches/abc?board=1#x"));
});

const LOBBY = "0b5a1c2d-0000-4000-8000-0000000000a1";
/** A made-up id of the kind that Autodarts gives a lobby today: a UUID of version 7. */
const LOBBY_V7 = "019a6b2e-7c41-7d3b-9a2e-4c6b8d0e1f23";

test("lobbyOf reads the lobby from the address that Autodarts Play shows, /lobby/<id>", () => {
  for (const origin of PLAY_ORIGINS) {
    for (const id of [LOBBY, LOBBY_V7, LOBBY_V7.toUpperCase()]) {
      assert.equal(lobbyOf(`${origin}/lobby/${id}`), id);
      assert.equal(lobbyOf(`${origin}/lobby/${id}/`), id);
      assert.equal(lobbyOf(`${origin}/lobby/${id}?board=1`), id);
      assert.equal(lobbyOf(`${origin}/lobby/${id}#seats`), id);
      assert.equal(lobbyOf(`${origin}/lobby/${id}/?board=1#seats`), id);
    }
  }
});

test("lobbyOf still reads the older address /lobbies/<id> that links of the community use", () => {
  for (const origin of PLAY_ORIGINS) {
    assert.equal(lobbyOf(`${origin}/lobbies/${LOBBY_V7}`), LOBBY_V7);
    assert.equal(lobbyOf(`${origin}/lobbies/${LOBBY_V7}/?board=1#x`), LOBBY_V7);
  }
});

test("lobbyOf finds no lobby in any other address", () => {
  for (const url of [
    "https://play.autodarts.com/",
    "https://play.autodarts.com/lobby",
    "https://play.autodarts.com/lobby/",
    "https://play.autodarts.com/lobby/abc",
    `https://play.autodarts.com/lobby/${LOBBY}/players`,
    `https://play.autodarts.com/lobby/${LOBBY}x`,
    `https://play.autodarts.com/lobby/x${LOBBY}`,
    `https://play.autodarts.com/lobby/${LOBBY}/${LOBBY}`,
    `https://play.autodarts.com/lobbys/${LOBBY}`,
    // The list of the open lobbies, and the pages that set up a new one.
    "https://play.autodarts.com/lobbies",
    "https://play.autodarts.com/lobbies/",
    "https://play.autodarts.com/lobbies/new/x01",
    `https://play.autodarts.com/lobbies/${LOBBY}/players`,
    `https://play.autodarts.com/matches/${LOBBY}`,
    `https://play.autodarts.com/join/${LOBBY}`,
    `https://play.autodarts.com/history/lobby/${LOBBY}`,
    `https://play.autodarts.com/boards?next=/lobby/${LOBBY}`,
    `https://example.org/lobby/${LOBBY}`,
    `http://play.autodarts.com/lobby/${LOBBY}`,
    `https://play.autodarts.io/lobby/${LOBBY}`,
    "not a url",
    "",
    undefined,
  ]) {
    assert.equal(lobbyOf(url), null, String(url));
  }
});

test("isMatchPage leaves every other page alone", () => {
  for (const url of [
    "https://play.autodarts.com/",
    "https://play.autodarts.com/matches",
    "https://play.autodarts.com/matches/",
    "https://play.autodarts.com/lobby/abc",
    "https://play.autodarts.com/history/matches/abc",
    "https://play.autodarts.com/boards?next=/matches/abc",
    "https://example.org/matches/abc",
    "chrome://extensions/",
    "",
    undefined,
  ]) {
    assert.ok(!isMatchPage(url), url);
  }
});

test("mustConfirm asks only on a match page, until the person confirms", () => {
  const match = "https://play.autodarts.com/matches/abc";
  assert.ok(mustConfirm(match, undefined));
  assert.ok(mustConfirm(match, "true"));
  assert.ok(mustConfirm(match, 1));
  assert.ok(!mustConfirm(match, true));
  assert.ok(!mustConfirm("https://play.autodarts.com/", undefined));
  assert.ok(!mustConfirm(undefined, undefined));
});

test("tileForKey picks the first nine tiles with the keys 1 to 9", () => {
  assert.equal(tileForKey("1", 3), 0);
  assert.equal(tileForKey("3", 3), 2);
  assert.equal(tileForKey("9", 12), 8);
});

test("tileForKey picks no tile for another key or past the last tile", () => {
  assert.equal(tileForKey("4", 3), null);
  assert.equal(tileForKey("1", 0), null);
  for (const key of ["0", "10", "a", "Escape", " ", "", "١"]) {
    assert.equal(tileForKey(key, 9), null, key);
  }
});

test("openShortcuts uses the shortcut settings of Firefox where they exist", async () => {
  const calls: string[] = [];
  const commands = {
    openShortcutSettings(this: unknown) {
      calls.push(this === commands ? "firefox" : "unbound");
      return Promise.resolve();
    },
  };
  await openShortcuts({
    commands,
    tabs: {
      create: ({ url }) => {
        calls.push(url);
        return Promise.resolve();
      },
    },
  });
  assert.deepEqual(calls, ["firefox"]);
});

test("openShortcuts opens the shortcuts page of Chrome and Edge otherwise", async () => {
  const calls: string[] = [];
  const tabs = {
    create: ({ url }: { url: string }) => {
      calls.push(url);
      return Promise.resolve();
    },
  };
  await openShortcuts({ tabs });
  await openShortcuts({ commands: {}, tabs });
  assert.deepEqual(calls, [
    "chrome://extensions/shortcuts",
    "chrome://extensions/shortcuts",
  ]);
});
