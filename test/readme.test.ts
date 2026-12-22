// The README comes in English and in German, README.md and README.de.md, and the pages of
// the website for the players in both languages too. These tests keep each pair in step,
// as far as a test can read it: the same headings, lists, pictures, code and links, in the
// same order. And they hold what the pages promise about the browsers to the manifest:
// whoever raises a minimum version there changes it on every page that names it.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { suite, test } from "node:test";

const ROOT = new URL("../", import.meta.url);
const read = (path: string): string =>
  readFileSync(new URL(path, ROOT), "utf8").replaceAll("\r\n", "\n");

const WEBSITE = "https://dennis-otto.github.io/player-switch-for-autodarts/";

/** The English page of a German one, such as docs/images/switch.gif of switch.de.gif. */
const english = (path: string): string =>
  path
    .replace(/\.de(?=\.)/, "")
    .replace(`${WEBSITE}de/`, WEBSITE)
    .replace("homedarts-for-autodarts/de/", "homedarts-for-autodarts/")
    .replace("?hl=de", "");

/** The blocks of code of a page, which are the same in every language. */
const codeOf = (page: string): string[] =>
  [...page.matchAll(/^```[\s\S]*?^```$/gm)].map(([block]) => block);

/** What a page is made of, line by line: its headings by their level, and its lists. */
const shapeOf = (page: string): string[] =>
  page
    .replace(/^```[\s\S]*?^```$/gm, "")
    .split("\n")
    .flatMap((line) => {
      const [, kind] = /^\s*(#{1,6}|-|\d+\.|<details>|<picture>)(?:\s|$)/.exec(
        line,
      ) ?? [undefined, undefined];
      return kind === undefined ? [] : [kind];
    });

/** The pictures of a page, each without the mark of its language. */
const picturesOf = (page: string): string[] =>
  [...page.matchAll(/(?:src|srcset)="([^"]+)"/g)].map(([, path = ""]) =>
    english(path),
  );

/** The addresses that a page links, without the headings of its own and the badges. */
const linksOf = (page: string): string[] =>
  [...page.matchAll(/\]\(([^)#\s][^)\s]*)\)/g)]
    .map(([, address = ""]) => english(address))
    .filter((address) => !address.startsWith("https://img.shields.io/"))
    // A heading of the website has the same name in both languages only where the page
    // gives it one, and the switch between the languages leads to the other page.
    .map((address) => address.replace("#so-funktioniert-es", "#how-it-works"));

suite("the README in English and in German", () => {
  const en = read("README.md");
  const de = read("README.de.md");

  test("has the same headings, lists, folds and pictures, in the same order", () => {
    assert.deepEqual(shapeOf(de), shapeOf(en));
    assert.deepEqual(picturesOf(de), picturesOf(en));
  });

  test("has the same commands", () => {
    assert.deepEqual(codeOf(de), codeOf(en));
    assert.notEqual(codeOf(en).length, 0);
  });

  test("links the same pages, each in its own language, and the other README", () => {
    // Each README names the other one, which `english` reads as README.md in both.
    assert.ok(en.includes("](README.de.md)"));
    assert.ok(de.includes("](README.md)"));
    const sorted = (page: string) => linksOf(page).toSorted();
    assert.deepEqual(sorted(de), sorted(en));
  });

  test("links headings of its own that exist", () => {
    for (const page of [en, de]) {
      const anchors = new Set(
        [...page.matchAll(/^#+ (.+)$/gm)].map(([, heading = ""]) =>
          heading
            .toLowerCase()
            .replace(/[^\p{L}\p{N}\s-]/gu, "")
            .replaceAll(" ", "-"),
        ),
      );
      const linked = [...page.matchAll(/\]\(#([^)]+)\)/g)].map(
        ([, anchor = ""]) => anchor,
      );
      assert.notEqual(linked.length, 0);
      for (const anchor of linked) {
        assert.ok(anchors.has(anchor), `no heading for #${anchor}`);
      }
    }
  });

  test("shows only pictures that the repository has", () => {
    for (const page of [en, de]) {
      for (const [, path = ""] of page.matchAll(
        /(?:src|srcset)="(docs[^"]+)"/g,
      )) {
        assert.ok(existsSync(new URL(path, ROOT)), `${path} is missing`);
      }
    }
  });
});

suite("the pages of the website in English and in German", () => {
  for (const name of [
    "help",
    "index",
    "privacy",
    "roadmap",
    "security",
    "shared-display",
  ]) {
    test(`docs/${name}.md and docs/${name}.de.md have the same shape`, () => {
      const en = read(`docs/${name}.md`);
      const de = read(`docs/${name}.de.md`);
      assert.deepEqual(shapeOf(de), shapeOf(en));
      assert.deepEqual(picturesOf(de), picturesOf(en));
      assert.deepEqual(codeOf(de), codeOf(en));
    });
  }
});

test("every page names the oldest browsers that the manifest allows", () => {
  const manifest = JSON.parse(read("extension/manifest.json")) as {
    minimum_chrome_version: string;
    browser_specific_settings: { gecko: { strict_min_version: string } };
  };
  const firefox =
    manifest.browser_specific_settings.gecko.strict_min_version.replace(
      /\.0$/,
      "",
    );
  for (const page of [
    "README.md",
    "README.de.md",
    "docs/index.md",
    "docs/index.de.md",
    "docs/help.md",
    "docs/help.de.md",
  ]) {
    // "Firefox 153 or newer", in German "Firefox 153 oder neuer"; the same of Chrome.
    const oldest = (browser: string) => [
      ...new Set(
        [
          ...read(page).matchAll(
            new RegExp(
              `${browser} (\\d+)\\*{0,2} (?:or newer|oder neuer)`,
              "g",
            ),
          ),
        ].map(([, version]) => version),
      ),
    ];
    assert.deepEqual(oldest("Chrome"), [manifest.minimum_chrome_version], page);
    assert.deepEqual(oldest("Firefox"), [firefox], page);
  }
});
