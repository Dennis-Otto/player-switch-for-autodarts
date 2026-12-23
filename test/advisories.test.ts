import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

// The advisories of the tools that only the checks run. They reach
// scripts/check-firefox.mjs through web-ext and its addons-linter, which pin their
// dependencies exactly. A fixed version exists for each advisory of FIXED: cross-spawn
// comes in with a refresh of the lock, as the range of eslint allows it, and css-what,
// dom-serializer, domutils, minimatch and parse5 come in through `overrides` in
// package.json: the newest cheerio-select and css-select of addons-linter's cheerio ask
// for css-what 6 and domutils 3, cheerio 1.2.0, the newest, and the newest addons-linter,
// which pins it, for dom-serializer 2 and parse5 7, and web-ext's multimatch 8 asks for
// minimatch 10. The domutils of the override is the package in scripts/domutils: domutils
// 4 with the functions back that cheerio-select and css-select call and that it dropped.
// These tests show that no locked
// version, nested ones included, is one that an advisory names, that the rules of
// addons-linter still run, for scripts and for pages, with the versions of the
// overrides, that osv-scanner.toml and the dependency review accept no advisory but
// the same ones, and that test/harness/osv-scanner.toml accepts one only for the
// version that the harness pins.
const require = createRequire(import.meta.url);
const ROOT = new URL("../", import.meta.url);
const text = (path: string) =>
  readFileSync(fileURLToPath(new URL(path, ROOT)), "utf8");

/** The packages of the lock: an alias has its real name, a link has no version. */
const locked: Record<string, { name?: string; version?: string }> = JSON.parse(
  text("package-lock.json"),
).packages;

/** The versions from `introduced` up to `fixed`, which no longer has the advisory. */
type Range = { id: string; introduced: string; fixed: string };

/**
 * Every range of api.osv.dev for the advisories of the tools of the checks, and those of
 * dom-serializer, which its own repository published on 2026-12-03.
 */
const FIXED: Record<string, Range[]> = {
  "cross-spawn": [
    { id: "GHSA-ghv9-86vm-4v8m", introduced: "0.0.0", fixed: "6.0.7" },
    { id: "GHSA-ghv9-86vm-4v8m", introduced: "7.0.0", fixed: "7.1.0" },
    { id: "GHSA-m6qr-m48x-3xhh", introduced: "6.0.6", fixed: "6.0.7" },
    { id: "GHSA-m6qr-m48x-3xhh", introduced: "7.0.4", fixed: "7.1.0" },
    { id: "GHSA-w3gc-668g-rf8f", introduced: "0.0.0", fixed: "6.0.8" },
    { id: "GHSA-w3gc-668g-rf8f", introduced: "7.0.0", fixed: "7.1.1" },
  ],
  "css-what": [
    { id: "GHSA-2xp8-p559-r942", introduced: "2.0.0", fixed: "8.1.0" },
    { id: "GHSA-9j36-46c5-8qff", introduced: "3.0.0", fixed: "8.1.0" },
    { id: "GHSA-4x64-245j-54h4", introduced: "3.0.0", fixed: "8.1.0" },
  ],
  "dom-serializer": [
    { id: "GHSA-q2fm-67v7-6h8w", introduced: "0.0.0", fixed: "3.1.2" },
    { id: "GHSA-w993-rw2g-cjqj", introduced: "0.0.0", fixed: "3.1.2" },
  ],
  domutils: [
    { id: "GHSA-5pwf-qwq7-cwxj", introduced: "1.0.0", fixed: "4.1.0" },
    { id: "GHSA-f3vc-4w2g-4762", introduced: "1.1.0", fixed: "4.1.0" },
    { id: "GHSA-42h4-gpjh-8xhf", introduced: "1.3.0", fixed: "4.1.0" },
    { id: "GHSA-pvqx-4ghw-x6gp", introduced: "1.5.0", fixed: "4.1.0" },
    { id: "GHSA-67qx-9g9r-35qr", introduced: "2.8.0", fixed: "4.1.0" },
    { id: "GHSA-qx47-vpjg-465w", introduced: "3.1.0", fixed: "4.1.0" },
  ],
  minimatch: [
    { id: "GHSA-g3hv-75wg-m249", introduced: "7.0.0", fixed: "11.0.1" },
    { id: "GHSA-c859-jr93-m5j4", introduced: "7.4.0", fixed: "11.0.8" },
    { id: "GHSA-3924-r96c-gp9w", introduced: "11.0.6", fixed: "11.0.10" },
  ],
  parse5: [{ id: "GHSA-wp8c-jm64-5g84", introduced: "7.0.0", fixed: "8.1.1" }],
};

/**
 * Compares two versions by their major, minor and patch numbers; with equal
 * numbers, a prerelease comes before its release, as semver and OSV rank it.
 */
function compare(left: string, right: string): number {
  const parts = (version: string) =>
    version.split("-")[0]?.split(".").map(Number) ?? [];
  const [a, b] = [parts(left), parts(right)];
  for (let i = 0; i < 3; i++) {
    const difference = (a[i] ?? 0) - (b[i] ?? 0);
    if (difference !== 0) return difference;
  }
  return Number(right.includes("-")) - Number(left.includes("-"));
}

/** The advisories of FIXED that a version of a package has. */
function advisories(name: string, version: string): string[] {
  return (FIXED[name] ?? [])
    .filter(
      ({ introduced, fixed }) =>
        compare(version, introduced) >= 0 && compare(version, fixed) < 0,
    )
    .map(({ id }) => id);
}

test("the ranges of the advisories hold their first version and leave out their fix", () => {
  const has = (name: string, version: string) =>
    advisories(name, version).length > 0;
  for (const version of ["0.1.0", "5.1.0", "6.0.5", "6.0.6", "6.0.7"]) {
    assert.ok(has("cross-spawn", version), `cross-spawn ${version}`);
  }
  assert.deepEqual(advisories("cross-spawn", "6.0.7"), ["GHSA-w3gc-668g-rf8f"]);
  assert.deepEqual(advisories("cross-spawn", "7.0.6"), [
    "GHSA-ghv9-86vm-4v8m",
    "GHSA-m6qr-m48x-3xhh",
    "GHSA-w3gc-668g-rf8f",
  ]);
  assert.deepEqual(advisories("cross-spawn", "7.1.0"), ["GHSA-w3gc-668g-rf8f"]);
  for (const version of ["6.0.8", "6.1.0", "7.1.1", "7.1.2", "8.0.0"]) {
    assert.ok(!has("cross-spawn", version), `cross-spawn ${version}`);
  }
  assert.ok(!has("css-what", "1.0.0"));
  assert.deepEqual(advisories("css-what", "2.1.3"), ["GHSA-2xp8-p559-r942"]);
  assert.equal(advisories("css-what", "6.2.2").length, 3);
  assert.equal(advisories("css-what", "8.0.9").length, 3);
  assert.ok(!has("css-what", "8.1.0"));
  assert.ok(has("css-what", "8.1.0-rc.1"), "a prerelease of the fix");
  assert.ok(has("minimatch", "11.0.10-beta"), "a prerelease of the fix");
  assert.ok(!has("css-what", "9.0.0"));
  assert.equal(advisories("dom-serializer", "2.0.0").length, 2);
  assert.ok(has("dom-serializer", "3.1.1"));
  assert.ok(!has("dom-serializer", "3.1.2"));
  assert.deepEqual(advisories("domutils", "1.0.1"), ["GHSA-5pwf-qwq7-cwxj"]);
  assert.equal(advisories("domutils", "2.8.0").length, 5);
  assert.equal(advisories("domutils", "3.2.2").length, 6);
  assert.equal(advisories("domutils", "4.0.2").length, 6);
  assert.ok(!has("domutils", "4.1.0"));
  assert.ok(!has("minimatch", "3.1.5"));
  assert.ok(!has("minimatch", "6.2.0"));
  assert.deepEqual(advisories("minimatch", "7.0.0"), ["GHSA-g3hv-75wg-m249"]);
  assert.equal(advisories("minimatch", "10.2.6").length, 2);
  assert.deepEqual(advisories("minimatch", "11.0.1"), ["GHSA-c859-jr93-m5j4"]);
  assert.deepEqual(advisories("minimatch", "11.0.9"), ["GHSA-3924-r96c-gp9w"]);
  assert.ok(!has("minimatch", "11.0.10"));
  assert.ok(!has("minimatch", "12.0.0"));
  assert.ok(!has("parse5", "6.0.1"));
  assert.deepEqual(advisories("parse5", "7.0.0"), ["GHSA-wp8c-jm64-5g84"]);
  assert.ok(has("parse5", "7.3.0"));
  assert.ok(has("parse5", "8.1.0"));
  assert.ok(!has("parse5", "8.1.1"));
  assert.ok(!has("deepmerge", "4.3.1"), "a package outside FIXED");
});

test("no locked version of a tool of the checks has an advisory with a fix", () => {
  for (const name of Object.keys(FIXED)) {
    const versions = Object.entries(locked).flatMap(([path, entry]) =>
      entry.version !== undefined &&
      (entry.name ?? path.replace(/^.*node_modules\//, "")) === name
        ? [[path, entry.version] as const]
        : [],
    );
    assert.notEqual(versions.length, 0, `${name} is no longer locked`);
    for (const [path, version] of versions) {
      const ids = advisories(name, version);
      assert.deepEqual(
        ids,
        [],
        `${path} ${version} has ${ids.join(", ")}: take the fixed version with a refresh of the lock, or with overrides in package.json.`,
      );
    }
  }
});

/** The start of a reason, the package and its version, as osv-scanner.toml asks. */
const REASON = /^reason = """\S+ \d[^:]*: /m;

test("a reason starts with the package and its version", () => {
  assert.match('reason = """@scope/pkg 1.2.3: no fixed version yet', REASON);
  assert.match('reason = """deepmerge 4.3.1 (dev): why', REASON);
  assert.doesNotMatch('reason = """deepmerge: no version', REASON);
  assert.doesNotMatch(
    'reason = """No fixed version of deepmerge 4.3.1: why',
    REASON,
  );
});

test("osv-scanner.toml and the dependency review accept the same advisories", () => {
  const scanner = text("osv-scanner.toml").replace(/\r\n/g, "\n");
  const review = text(".github/dependency-review.yml").replace(/\r\n/g, "\n");
  const accepted = [...scanner.matchAll(/^id = "(.+)"$/gm)].map((m) => m[1]);
  // An advisory goes into both only when no fixed version exists; none is accepted now.
  assert.deepEqual(accepted, []);
  assert.deepEqual(
    [...review.matchAll(/^ {2}- (GHSA-\S+)$/gm)].map((m) => m[1]),
    accepted,
  );
  for (const block of scanner.split("[[IgnoredVulns]]").slice(1)) {
    assert.match(block, /^ignoreUntil = \d{4}-\d{2}-\d{2}$/m);
    assert.match(block, REASON);
  }
});

test("the harness accepts an advisory only for the version that it pins", () => {
  // OSV-Scanner reads the osv-scanner.toml beside each lock file, so the tools of the
  // harness have their own. Once requirements.txt moves on, the entry has to go.
  const scanner = text("test/harness/osv-scanner.toml").replace(/\r\n/g, "\n");
  const pins = text("test/harness/requirements.txt");
  for (const block of scanner.split("[[IgnoredVulns]]").slice(1)) {
    assert.match(block, /^ignoreUntil = \d{4}-\d{2}-\d{2}$/m);
    assert.match(block, REASON);
    const [, name, version] =
      /^reason = """(\S+) (\d[^:]*): /m.exec(block) ?? [];
    assert.equal(
      new RegExp(`^${name}==(\\S+)`, "im").exec(pins)?.[1],
      version,
      `test/harness/requirements.txt pins another ${name}: remove its entry from test/harness/osv-scanner.toml.`,
    );
  }
});

/** A folder of its own with these files, for addons-linter. */
function write(files: Record<string, string>): string {
  const folder = mkdtempSync(join(tmpdir(), "advisories-"));
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(folder, name), content);
  }
  return folder;
}

/** The codes of the errors and warnings of addons-linter, as web-ext lint runs it. */
async function lint(folder: string): Promise<string[]> {
  const linter = require("addons-linter") as {
    createInstance(options: object): {
      run(): Promise<{
        errors: { code: string }[];
        warnings: { code: string }[];
      }>;
    };
  };
  const results = await linter
    .createInstance({
      config: {
        _: [`${folder}/`],
        logLevel: "fatal",
        stack: false,
        pretty: false,
        warningsAsErrors: false,
        metadata: false,
        output: "none",
        boring: true,
        selfHosted: false,
        minManifestVersion: 3,
        maxManifestVersion: 3,
      },
      runAsBinary: false,
    })
    .run();
  return [...results.errors, ...results.warnings].map(({ code }) => code);
}

describe("addons-linter on a hostile manifest", () => {
  // A manifest with a background script that calls eval, for one of the rules that
  // ESLint runs in addons-linter, which matches its files with minimatch.
  let folder = "";
  let codes: string[] = [];

  before(async () => {
    folder = write({
      "manifest.json": `{
        "manifest_version": 3,
        "name": "a hostile manifest",
        "version": "1.0",
        "background": { "scripts": ["background.js"] }
      }`,
      "background.js": 'eval("1");\n',
    });
    codes = await lint(folder);
  });

  after(() => rmSync(folder, { recursive: true, force: true }));

  test("the rules of addons-linter still run with the minimatch of the override", () => {
    assert.ok(codes.includes("DANGEROUS_EVAL"), `found ${codes.join(", ")}`);
  });
});

describe("addons-linter on a hostile page", () => {
  // addons-linter's cheerio parses the page with the parse5 of the override, and the
  // rules for pages find a script by its selector, which css-select and cheerio-select
  // of that cheerio parse with the css-what of the override.
  let folder = "";
  let codes: string[] = [];

  before(async () => {
    folder = write({
      "manifest.json": `{
        "manifest_version": 3,
        "name": "a hostile page",
        "version": "1.0",
        "action": { "default_popup": "popup.html" }
      }`,
      "popup.html": `<!doctype html>
<html>
  <head><title>popup</title></head>
  <body>
    <script>alert(1)</script>
    <script src="https://example.com/a.js"></script>
  </body>
</html>
`,
    });
    codes = await lint(folder);
  });

  after(() => rmSync(folder, { recursive: true, force: true }));

  test("the rules of addons-linter for pages still run with the parse5, the css-what and the domutils of the overrides", () => {
    assert.ok(codes.includes("INLINE_SCRIPT"), `found ${codes.join(", ")}`);
    assert.ok(codes.includes("REMOTE_SCRIPT"), `found ${codes.join(", ")}`);
  });

  test("addons-linter's cheerio reads two low surrogates in a row", () => {
    // parse5 7 decoded them as one pair, the code point 0x110000, and threw a
    // RangeError out of every parse (GHSA-wp8c-jm64-5g84); cheerio.load, as addons-linter
    // resolves it, is what its scanner of pages calls.
    const cheerio = createRequire(require.resolve("addons-linter"))(
      "cheerio",
    ) as {
      load(html: string): (selector: string) => { text(): string };
    };
    const $ = cheerio.load("<p>a\uDC00\uDC00b</p>");
    assert.equal($("p").text(), "a\uDC00\uDC00b");
  });

  test("addons-linter's cheerio reads a page with elements 5,000 deep", () => {
    // domutils 3 called itself for each level and threw a RangeError out of the text of
    // such a page (GHSA-f3vc-4w2g-4762), and dom-serializer 2 out of its HTML
    // (GHSA-w993-rw2g-cjqj). The selectors go through cheerio-select and css-select,
    // which need the functions that scripts/domutils brings back.
    const cheerio = createRequire(require.resolve("addons-linter"))(
      "cheerio",
    ) as {
      load(
        html: string,
        options?: { xml: { xmlMode: boolean } },
      ): ((selector: string) => { text(): string; length: number }) & {
        html(): string;
      };
    };
    const page = `${"<div>".repeat(5000)}a<b>c</b>${"</div>".repeat(5000)}`;
    const $ = cheerio.load(page);
    assert.equal($("div").length, 5000);
    assert.equal($("div > b:first").text(), "c");
    assert.equal($("body").text(), "ac");
    assert.equal(cheerio.load(page, { xml: { xmlMode: false } }).html(), page);
  });
});
