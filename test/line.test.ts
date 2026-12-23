import assert from "node:assert/strict";
import { test } from "node:test";

import {
  among,
  cameOn,
  isEmpty,
  LINE_LASTS_MS,
  type Line,
  leaves,
  linesUp,
  NO_LINE,
  namedIn,
  nextOf,
  parseLine,
  staysOn,
  tookSeat,
} from "../src/line.ts";

const NOW = 1_000_000_000;
const line = (
  waiting: string[],
  on: string[] = [],
  stays: string[] = [],
): Line => ({ waiting, on, stays });

test("a line holds for an evening, and anything else in its place is none", () => {
  const stored = { waiting: ["b", "c"], on: ["a"], changedAt: NOW };
  assert.deepEqual(parseLine(stored, NOW), line(["b", "c"], ["a"]));
  assert.deepEqual(
    parseLine(stored, NOW + LINE_LASTS_MS - 1),
    line(["b", "c"], ["a"]),
  );
  assert.deepEqual(parseLine(stored, NOW + LINE_LASTS_MS), NO_LINE);
  // A clock that went back by more than an evening says nothing about the line.
  assert.deepEqual(parseLine(stored, NOW - LINE_LASTS_MS), NO_LINE);
  for (const broken of [
    undefined,
    null,
    "b",
    7,
    {},
    { ...stored, changedAt: "now" },
  ]) {
    assert.deepEqual(parseLine(broken, NOW), NO_LINE);
  }
  assert.deepEqual(
    parseLine({ waiting: ["b", 7, null], on: "a", changedAt: NOW }, NOW),
    line(["b"]),
  );
  assert.deepEqual(
    parseLine({ ...stored, on: ["a", "d"], stays: ["d"] }, NOW),
    line(["b", "c"], ["a", "d"], ["d"]),
  );
  // What the storage names, whatever became of it: to see what is left to clear.
  assert.equal(namedIn(stored), 3);
  assert.equal(namedIn({ waiting: "b" }), 0);
  assert.equal(namedIn(undefined), 0);
});

test("a player lines up at the end, behind them the one who plays now", () => {
  const started = linesUp(NO_LINE, "b", "a");
  assert.deepEqual(started, line(["b"], ["a"]));
  assert.deepEqual(linesUp(started, "c", "a"), line(["b", "c"], ["a"]));
  // Once more, as at "Later": to the end.
  assert.deepEqual(linesUp(line(["b", "c"]), "b", "a"), line(["c", "b"]));
  // Nobody plays, or the one who plays left the line before.
  assert.deepEqual(linesUp(NO_LINE, "b", null), line(["b"]));
  assert.deepEqual(linesUp(line(["b"]), "c", "a"), line(["b", "c"]));
  // The one who plays lines up themselves: their turn comes after everyone's.
  assert.deepEqual(linesUp(line(["b"]), "a", "a"), line(["b"], ["a"]));
  assert.deepEqual(linesUp(NO_LINE, "a", "a"), line([], ["a"]));
  // One of the lobby before, who doesn't play on the page now, waits at the end.
  assert.deepEqual(
    linesUp(line(["c"], ["a", "b"]), "b", "a"),
    line(["c", "b"], ["a"]),
  );
});

test("a player leaves the line, wherever they stand in it", () => {
  assert.deepEqual(leaves(line(["b", "c"], ["a"]), "b"), line(["c"], ["a"]));
  assert.deepEqual(leaves(line(["b"], ["a"]), "a"), line(["b"]));
  assert.equal(isEmpty(leaves(line(["b"]), "b")), true);
  assert.equal(isEmpty(line([], ["a"])), false);
  assert.deepEqual(
    among(line(["b", "x"], ["a", "y"]), ["a", "b"]),
    line(["b"], ["a"]),
  );
});

test("the next one is the first who isn't at the board already", () => {
  assert.equal(nextOf(line(["b", "c"]), []), "b");
  assert.equal(nextOf(line(["b", "c"]), ["b"]), "c");
  assert.equal(nextOf(line(["b"]), ["b"]), null);
  assert.equal(nextOf(NO_LINE, []), null);
});

test("a turn sends those who came on before to the end, and a look out of turn moves nobody", () => {
  const waiting = line(["b", "c", "d"], ["a"]);
  assert.deepEqual(cameOn(waiting, "b", "a"), line(["c", "d", "a"], ["b"]));
  assert.equal(cameOn(waiting, "c", "a"), waiting);
  assert.equal(cameOn(waiting, "stranger", "a"), waiting);
  // B looks at their statistics, and C, who is next then, comes on: B is next after that.
  assert.deepEqual(cameOn(waiting, "c", "b"), line(["b", "d", "a"], ["c"]));
  assert.deepEqual(cameOn(line(["b"]), "b", null), line([], ["b"]));
});

test("a seat in the lobby takes the player on, and those of the lobby before go to the end", () => {
  assert.deepEqual(
    tookSeat(line(["b", "c"], ["a"]), "b", ["a", "b"]),
    line(["c"], ["a", "b"]),
  );
  assert.deepEqual(
    tookSeat(line(["c", "d"], ["a", "b"]), "c", ["a", "c"]),
    line(["d", "b"], ["a", "c"]),
  );
  const others = line(["c"], ["a"]);
  assert.equal(tookSeat(others, "x", ["a", "x"]), others);
});

test("the winner stays on: they are next again, before everyone, and the others go to the end", () => {
  const match = line(["c", "d"], ["a", "b"]);
  const won = staysOn(match, "b", true);
  assert.deepEqual(won, line(["c", "d"], ["a", "b"], ["b"]));
  // C comes onto the page, and B joins the lobby that C opens.
  const page = cameOn(won, "c", "a");
  assert.deepEqual(page, line(["b", "d", "a"], ["c"]));
  assert.deepEqual(
    tookSeat(page, "b", ["c", "b"]),
    line(["d", "a"], ["c", "b"]),
  );
  // B plays on the page and opens the lobby, which C joins.
  assert.deepEqual(
    tookSeat(won, "c", ["b", "c"]),
    line(["d", "a"], ["b", "c"]),
  );
  // A opens the lobby all the same: C joins it, and B is next.
  assert.deepEqual(
    tookSeat(won, "c", ["a", "c"]),
    line(["b", "d"], ["a", "c"]),
  );
});

test("one of two stays on, or a pair of four, never everybody, and a second tap takes it back", () => {
  const two = staysOn(line(["c"], ["a", "b"]), "a", true);
  // The first tap was wrong: B won.
  const corrected = staysOn(two, "b", true);
  assert.deepEqual(corrected.stays, ["b"]);
  assert.deepEqual(staysOn(corrected, "b", false).stays, []);
  assert.deepEqual(staysOn(corrected, "b", true), corrected);
  // Only those who came on last can stay.
  assert.equal(staysOn(two, "c", true), two);

  const four = line(["e", "f"], ["a", "b", "c", "d"]);
  const pair = staysOn(staysOn(four, "b", true), "d", true);
  assert.deepEqual(pair.stays, ["b", "d"]);
  assert.deepEqual(
    cameOn(pair, "e", "a"),
    line(["b", "d", "f", "a", "c"], ["e"]),
  );
  // Whoever stays on and leaves, or is removed, or lines up again, no longer stays.
  assert.deepEqual(leaves(pair, "b").stays, ["d"]);
  assert.deepEqual(among(pair, ["a", "b"]).stays, ["b"]);
  assert.deepEqual(linesUp(pair, "d", "a").stays, ["b"]);
  assert.deepEqual(linesUp(pair, "a", "a").stays, ["b", "d"]);
});
