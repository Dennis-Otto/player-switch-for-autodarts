import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// scripts/check-pages.mjs, run against a made-up extension, of which each test takes a
// file away or changes one.
const SCRIPT = fileURLToPath(
  new URL("../scripts/check-pages.mjs", import.meta.url),
);

const TEMPLATE =
  '<template id="profile-template"><li><img class="avatar" alt="" /></li></template>';

const FILES: Readonly<Record<string, string>> = {
  "manifest.json": JSON.stringify({
    action: { default_popup: "popup.html" },
    options_ui: { page: "options.html" },
    background: { service_worker: "lib/background.js" },
    icons: { 16: "icons/icon-16.png" },
    content_scripts: [{ js: ["lib/content.js"] }],
    web_accessible_resources: [{ resources: ["switcher.html"] }],
  }),
  "popup.html": `<link rel="stylesheet" href="popup.css" />
<a href="https://example.org/help.html">Help</a>${TEMPLATE}
<script type="module" src="lib/popup.js"></script>`,
  "switcher.html": `<link rel="stylesheet" href="popup.css" />${TEMPLATE}`,
  "options.html": `<link rel="icon" href="icons/icon-48.png" />
<link rel="stylesheet" href="options.css" />
<img src="icons/icon-128.png" alt="" />
<svg><image href="icons/icon-64.png" x="0" /></svg>`,
  "popup.css": "body { margin: 0; }",
  "options.css":
    '@import url("popup.css");\n@import "more.css";\nmain { background: url("icons/dots.png"); }',
  "more.css": "main { margin: 0; }",
  "icons/icon-16.png": "",
  "icons/icon-48.png": "",
  "icons/icon-64.png": "",
  "icons/icon-128.png": "",
  "icons/dots.png": "",
  "lib/background.js": "",
  "lib/content.js": "",
  "lib/popup.js": "",
};

/** Runs the check against the made-up extension with changes, null for a file that is gone. */
function check(changes: Record<string, string | null> = {}) {
  const root = mkdtempSync(join(tmpdir(), "check-pages-"));
  try {
    for (const [path, text] of Object.entries({ ...FILES, ...changes })) {
      if (text !== null) {
        mkdirSync(dirname(join(root, path)), { recursive: true });
        writeFileSync(join(root, path), text);
      }
    }
    const run = spawnSync(process.execPath, [SCRIPT, root], {
      encoding: "utf8",
    });
    return { status: run.status, output: `${run.stdout}${run.stderr}` };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("an extension with every file that its manifest and its pages name passes", () => {
  const { status, output } = check();
  assert.equal(status, 0, output);
  assert.match(
    output,
    /The manifest names 6 files, the pages and their styles load 10, all there/,
  );
});

test("a file that the manifest names has to exist, and one of lib/ asks for the build", () => {
  for (const [path, words] of [
    ["icons/icon-16.png", /manifest\.json names icons\/icon-16\.png, which/],
    [
      "lib/content.js",
      /names lib\/content\.js, .*; build it with npm run build/,
    ],
  ] as const) {
    const { status, output } = check({ [path]: null });
    assert.equal(status, 1, path);
    assert.match(output, words);
  }
});

test("a script, a stylesheet or a picture that a page or a stylesheet loads has to exist", () => {
  for (const [file, path] of [
    ["popup.html", "lib/popup.js"],
    ["popup.html", "popup.css"],
    ["options.html", "options.css"],
    ["options.html", "icons/icon-48.png"],
    ["options.html", "icons/icon-128.png"],
    ["options.html", "icons/icon-64.png"],
    ["options.css", "popup.css"],
    ["options.css", "more.css"],
    ["options.css", "icons/dots.png"],
  ] as const) {
    const { status, output } = check({ [path]: null });
    assert.equal(status, 1, `${file} without ${path}`);
    assert.ok(
      output.includes(
        `extension/${file} loads ${path}, which extension/ lacks`,
      ),
      output,
    );
  }
});

test("the switcher has to carry the template of a tile of the popup", () => {
  const drifted = check({
    "switcher.html": TEMPLATE.replace("avatar", "picture"),
  });
  assert.equal(drifted.status, 1);
  assert.match(drifted.output, /in extension\/switcher\.html differs from/);
  const none = check({ "popup.html": "<p></p>" });
  assert.equal(none.status, 1);
  assert.match(none.output, /popup\.html lacks the template of a tile/);
});
