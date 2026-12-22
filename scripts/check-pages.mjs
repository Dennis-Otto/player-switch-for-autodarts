// Checks the pages of the extension against each other and against the manifest:
// every file that the manifest names exists, and every file that a page or a stylesheet
// loads: the scripts, also those in lib/, which `npm run build` writes from src/
// (scripts/check.sh builds it first), the stylesheets and the pictures. And the switcher
// in the Autodarts page, switcher.html, carries the same template of a tile as the
// popup, because both show the players through src/pages/players.ts.
// Run by scripts/check-project.sh, or with another folder of the same kind, for its
// tests in test/check-pages.test.ts, as node scripts/check-pages.mjs FOLDER; no
// dependencies.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const folder = process.argv[2];
const root =
  folder === undefined
    ? new URL("../extension/", import.meta.url)
    : pathToFileURL(`${resolve(folder)}/`);
const text = (path) => readFileSync(new URL(path, root), "utf8");
const manifest = JSON.parse(text("manifest.json"));

const problems = [];

const named = [
  manifest.action.default_popup,
  manifest.options_ui.page,
  manifest.background.service_worker,
  ...Object.values(manifest.icons),
  ...manifest.content_scripts.flatMap((script) => script.js),
  ...manifest.web_accessible_resources.flatMap((entry) => entry.resources),
];
// The files of lib/ come from the build, so a missing one there asks for it.
const lacks = (path) =>
  path.startsWith("lib/")
    ? `${path}, which extension/ lacks; build it with npm run build`
    : `${path}, which extension/ lacks`;
for (const path of named) {
  if (!existsSync(new URL(path, root))) {
    problems.push(`extension/manifest.json names ${lacks(path)}`);
  }
}

// What loads with a page: a script and a picture by its src, a stylesheet, an icon and
// the picture of an SVG by its href, and the stylesheet that another one imports. A link
// of the text, <a href>, leads out of the extension and loads nothing.
const LOADS = {
  ".html": [
    /<(?:script|img)\b[^>]*?\ssrc="([^"]+)"/g,
    /<(?:link|image)\b[^>]*?\shref="([^"]+)"/g,
  ],
  ".css": [/@import\s+(?:url\()?"([^"]+)"/g, /\burl\("([^"]+)"\)/g],
};
let loaded = 0;
for (const file of readdirSync(root)) {
  const patterns = LOADS[file.slice(file.lastIndexOf("."))] ?? [];
  const paths = new Set(
    patterns.flatMap((pattern) =>
      [...text(file).matchAll(pattern)].map((match) => match[1]),
    ),
  );
  for (const path of paths) {
    loaded += 1;
    if (!existsSync(new URL(path, root))) {
      problems.push(`extension/${file} loads ${lacks(path)}`);
    }
  }
}

const template = (page) =>
  text(page).match(/<template id="profile-template">[\s\S]*?<\/template>/)?.[0];
const popup = template("popup.html");
if (popup === undefined) {
  problems.push(
    'extension/popup.html lacks the template of a tile, <template id="profile-template">',
  );
} else if (template("switcher.html") !== popup) {
  problems.push(
    "the template of a tile in extension/switcher.html differs from the one in popup.html; copy it over",
  );
}

if (problems.length > 0) {
  for (const problem of problems) {
    console.error(problem);
  }
  process.exit(1);
}
console.log(
  `The manifest names ${named.length} files, the pages and their styles load ${loaded}, all there, and the switcher shows tiles as the popup does.`,
);
