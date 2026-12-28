/**
 * A property of the line at the board, checked by fast-check on random evenings: turns,
 * looks out of turn, joins, and players who line up and leave. `properties.ts` holds the
 * settings of the runs.
 */
import "./properties.ts";

import assert from "node:assert/strict";
import { test } from "node:test";
import * as fc from "fast-check";

import {
  cameOn,
  type Line,
  leaves,
  linesUp,
  NO_LINE,
  staysOn,
  tookSeat,
} from "../src/line.ts";

test("whatever happens at the board, nobody stands in the line twice or gets lost", async () => {
  const people = ["a", "b", "c", "d", "e"];
  const person = fc.constantFrom(...people);
  const step = fc.oneof(
    fc.record({ kind: fc.constant("up" as const), id: person }),
    fc.record({ kind: fc.constant("leave" as const), id: person }),
    fc.record({ kind: fc.constant("switch" as const), id: person }),
    fc.record({ kind: fc.constant("join" as const), id: person }),
    fc.record({ kind: fc.constant("stays" as const), id: person }),
  );
  await fc.assert(
    fc.property(fc.array(step, { maxLength: 40 }), (steps) => {
      let now: Line = NO_LINE;
      let playing: string | null = "a";
      for (const { kind, id } of steps) {
        const before: string[] = [...now.waiting, ...now.on].sort();
        if (kind === "up") {
          now = linesUp(now, id, playing);
        } else if (kind === "leave") {
          now = leaves(now, id);
        } else if (kind === "switch") {
          now = cameOn(now, id, playing);
          playing = id;
        } else if (kind === "stays") {
          now = staysOn(now, id, true);
          assert.ok(now.on.length < 2 || now.stays.length < now.on.length);
        } else {
          now = tookSeat(now, id, playing === null ? [id] : [playing, id]);
        }
        const all = [...now.waiting, ...now.on].sort();
        assert.equal(new Set(all).size, all.length, JSON.stringify(now));
        assert.ok(now.stays.every((stay) => now.on.includes(stay)));
        if (kind !== "up" && kind !== "leave") {
          assert.deepEqual(all, before);
        }
      }
    }),
  );
});
