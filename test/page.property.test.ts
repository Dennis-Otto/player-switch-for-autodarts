/**
 * Properties of the switcher in the page, checked by fast-check on stored settings of
 * any shape, on any address and on any key: the settings always come out valid and
 * keep what is valid, only a match page asks before a switch, every lobby comes out of
 * its address, and a key picks the tile of its number or none.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import * as fc from "fast-check";

import {
  CORNERS,
  initialOf,
  isMatchPage,
  isPlayPage,
  LOBBY_ROUTE,
  lobbyOf,
  MATCH_ROUTE,
  mustConfirm,
  ORDERS,
  PLAY_ORIGINS,
  parseSettings,
  tileForKey,
} from "../src/page.ts";
import { IDLE_MINUTES } from "../src/venue.ts";
import "./properties.ts";

const corner = fc.constantFrom(...CORNERS);

test("parseSettings always answers settings the button can use", async () => {
  await fc.assert(
    fc.property(fc.anything(), (stored) => {
      const settings = parseSettings(stored);
      assert.equal(typeof settings.showButton, "boolean");
      assert.ok(CORNERS.includes(settings.corner));
      assert.ok(ORDERS.includes(settings.order));
      assert.ok(
        settings.askMinutes === null ||
          IDLE_MINUTES.includes(settings.askMinutes),
      );
      assert.deepEqual(Object.keys(settings).sort(), [
        "askMinutes",
        "corner",
        "order",
        "showButton",
      ]);
    }),
  );
});

test("parseSettings reads back what the options page stores", async () => {
  await fc.assert(
    fc.property(
      fc.boolean(),
      corner,
      fc.constantFrom(...ORDERS),
      fc.constantFrom(null, ...IDLE_MINUTES),
      fc.dictionary(fc.string(), fc.anything()),
      (showButton, chosen, order, askMinutes, extra) => {
        const settings = { showButton, corner: chosen, order, askMinutes };
        assert.deepEqual(parseSettings({ ...extra, ...settings }), settings);
      },
    ),
  );
});

test("initialOf answers a letter of the name or the username, never nothing", async () => {
  await fc.assert(
    fc.property(
      fc.string({ unit: "binary" }),
      fc.string({ unit: "binary" }),
      (name, username) => {
        const initial = initialOf({ name, username });
        const source = name.trim() || username.trim();
        if (source === "") {
          assert.equal(initial, "?");
        } else {
          assert.ok(initial.length > 0 && initial.trim() === initial);
          assert.equal(initial, initial.toUpperCase());
          assert.equal(
            initial.toLowerCase(),
            [...source][0]?.toUpperCase().toLowerCase(),
          );
        }
      },
    ),
  );
});

/** The addresses that only look like Autodarts Play: another scheme, port or host. */
const lookalike = fc
  .tuple(
    fc.constantFrom(
      (host: string) => `http://${host}`,
      (host: string) => `https://${host}:8443`,
      (host: string) => `https://${host}.example.org`,
      (host: string) => `https://www.${host}`,
      (host: string) => `https://example.org/${host}`,
      (host: string) => `https://${host}@example.org`,
    ),
    fc.constantFrom(...PLAY_ORIGINS),
    fc.constantFrom(MATCH_ROUTE, LOBBY_ROUTE, "lobbies"),
    fc.uuid(),
  )
  .map(
    ([dress, origin, route, id]) =>
      `${dress(new URL(origin).host)}/${route}/${id}`,
  );

test("a page outside Autodarts Play is neither a play page, a match nor a lobby", async () => {
  await fc.assert(
    fc.property(
      fc.oneof(
        lookalike,
        fc.webUrl({ withQueryParameters: true, withFragments: true }),
      ),
      (url) => {
        fc.pre(!PLAY_ORIGINS.includes(new URL(url).origin));
        assert.ok(!isPlayPage(url));
        assert.ok(!isMatchPage(url));
        assert.equal(lobbyOf(url), null);
        assert.ok(!mustConfirm(url, undefined));
      },
    ),
  );
});

test("every match of Autodarts Play is a play page that asks before a switch", async () => {
  const segment = fc.stringMatching(/^[A-Za-z0-9-]{1,40}$/);
  await fc.assert(
    fc.property(
      fc.constantFrom(...PLAY_ORIGINS),
      segment,
      fc.anything(),
      (origin, id, confirmed) => {
        const url = `${origin}/matches/${id}`;
        assert.ok(isPlayPage(url));
        assert.ok(isMatchPage(url));
        assert.equal(mustConfirm(url, confirmed), confirmed !== true);
      },
    ),
  );
});

test("every lobby of Autodarts Play comes out of its address, and asks before no switch", async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom(...PLAY_ORIGINS),
      fc.constantFrom("lobby", "lobbies"),
      fc.uuid({ version: [1, 4, 7] }),
      fc.constantFrom("", "/", "?board=1", "#seats", "/?board=1#seats"),
      (origin, path, id, rest) => {
        const url = `${origin}/${path}/${id}${rest}`;
        assert.equal(lobbyOf(url), id);
        assert.ok(isPlayPage(url));
        assert.ok(!mustConfirm(url, undefined));
      },
    ),
  );
});

test("a key picks the tile of its number, and any other key or number none", async () => {
  // Mostly digits: a string of any shape is hardly ever a key that picks a tile.
  const key = fc.oneof(
    { weight: 3, arbitrary: fc.integer({ min: 0, max: 12 }).map(String) },
    { weight: 1, arbitrary: fc.string() },
  );
  await fc.assert(
    fc.property(key, fc.nat(20), (pressed, count) => {
      const picks = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];
      const index = picks.indexOf(pressed);
      assert.equal(
        tileForKey(pressed, count),
        index !== -1 && index < count ? index : null,
      );
    }),
  );
});
