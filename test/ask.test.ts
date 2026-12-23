import assert from "node:assert/strict";
import { test } from "node:test";

import { type AskInput, asksNow } from "../src/ask.ts";
import { LOBBY_STRETCH } from "../src/venue.ts";

const MINUTE = 60_000;

const asks = (overrides: Partial<AskInput>): boolean =>
  asksNow({
    minutes: 10,
    others: true,
    lastActivity: 100 * MINUTE,
    askedAt: null,
    now: 110 * MINUTE,
    matchRunning: false,
    lobbyOpen: false,
    ...overrides,
  });

test("the page asks who plays once the break is over, and never while nobody turned it on", () => {
  assert.equal(asks({}), true);
  assert.equal(asks({ now: 110 * MINUTE - 1 }), false);
  assert.equal(asks({ minutes: null, now: 900 * MINUTE }), false);
});

test("the page asks nothing while there is nobody else to choose, or a match runs", () => {
  assert.equal(asks({ others: false }), false);
  assert.equal(asks({ matchRunning: true }), false);
});

test("a lobby that waits for players holds the question back, and a lobby left alone still ends", () => {
  assert.equal(asks({ lobbyOpen: true }), false);
  const stretched = (100 + 10 * LOBBY_STRETCH) * MINUTE;
  assert.equal(asks({ lobbyOpen: true, now: stretched - 1 }), false);
  assert.equal(asks({ lobbyOpen: true, now: stretched }), true);
});

test("each break has one question", () => {
  assert.equal(asks({ askedAt: 110 * MINUTE, now: 200 * MINUTE }), false);
  // Someone used the display since: the next break asks again.
  assert.equal(asks({ askedAt: 99 * MINUTE }), true);
  // A question of a time still to come, from before the clock went back, counts as none.
  assert.equal(asks({ askedAt: 500 * MINUTE }), true);
});
