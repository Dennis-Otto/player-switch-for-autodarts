import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

// The advisories of the tools that only the checks run. They reach
// scripts/check-firefox.mjs through web-ext and its addons-linter, which pin their
// dependencies exactly:
//
// - cross-spawn, css-what and minimatch: a fixed version exists for each advisory of
//   FIXED. cross-spawn comes in with a refresh of the lock, as the range of eslint
//   allows it. css-what and minimatch come in through `overrides` in package.json:
//   the newest cheerio-select and css-select of addons-linter's cheerio ask for
//   css-what 6, and web-ext's multimatch 8 asks for minimatch 10. These tests show
//   that no locked version, nested ones included, is one that an advisory names, and
//   that the rules of addons-linter still run, for scripts and for pages, with the
//   versions of the overrides.
// - deepmerge: no fixed version exists, so osv-scanner.toml accepts the advisory. These
//   tests keep its reason true, and fail on the update that ends it.
const require = createRequire(import.meta.url);
const ROOT = new URL("../", import.meta.url);
const text = (path: string) =>
  readFileSync(fileURLToPath(new URL(path, ROOT)), "utf8");

type Locked = {
  version: string;
  dev?: boolean;
  dependencies?: Record<string, string>;
};
const locked: Record<string, Locked> = JSON.parse(
  text("package-lock.json"),
).packages;

const DEEPMERGE_ADVISORY = "GHSA-gcqx-w48m-w2h4";

/** The versions from `introduced` up to `fixed`, which no longer has the advisory. */
type Range = { id: string; introduced: string; fixed: string };

/** Every range of api.osv.dev for the advisories of the tools of the checks. */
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
  minimatch: [
    { id: "GHSA-g3hv-75wg-m249", introduced: "7.0.0", fixed: "11.0.1" },
    { id: "GHSA-c859-jr93-m5j4", introduced: "7.4.0", fixed: "11.0.8" },
    { id: "GHSA-3924-r96c-gp9w", introduced: "11.0.6", fixed: "11.0.10" },
  ],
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
  assert.ok(!has("minimatch", "3.1.5"));
  assert.ok(!has("minimatch", "6.2.0"));
  assert.deepEqual(advisories("minimatch", "7.0.0"), ["GHSA-g3hv-75wg-m249"]);
  assert.equal(advisories("minimatch", "10.2.6").length, 2);
  assert.deepEqual(advisories("minimatch", "11.0.1"), ["GHSA-c859-jr93-m5j4"]);
  assert.deepEqual(advisories("minimatch", "11.0.9"), ["GHSA-3924-r96c-gp9w"]);
  assert.ok(!has("minimatch", "11.0.10"));
  assert.ok(!has("minimatch", "12.0.0"));
  assert.ok(!has("deepmerge", "4.3.1"), "a package outside FIXED");
});

test("no locked version of a tool of the checks has an advisory with a fix", () => {
  for (const name of Object.keys(FIXED)) {
    const versions = Object.entries(locked)
      .filter(([path]) => path.endsWith(`node_modules/${name}`))
      .map(([path, entry]) => [path, entry.version] as const);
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

test("the acceptance of deepmerge ends with the update that moves it", () => {
  const entry = locked["node_modules/deepmerge"];
  assert.equal(
    entry?.version,
    "4.3.1",
    `deepmerge moved: remove ${DEEPMERGE_ADVISORY} from osv-scanner.toml and .github/dependency-review.yml, and this test.`,
  );
  assert.equal(entry.dev, true, "deepmerge must stay a tool of the checks");
  assert.deepEqual(
    Object.entries(locked)
      .filter(([, other]) => other.dependencies?.deepmerge)
      .map(([path]) => path),
    ["node_modules/addons-linter"],
    "the reason in osv-scanner.toml names addons-linter alone",
  );
  assert.equal(
    locked[""]?.dependencies,
    undefined,
    "the package ships no dependency",
  );
});

test("osv-scanner.toml and the dependency review accept the same advisories", () => {
  const scanner = text("osv-scanner.toml").replace(/\r\n/g, "\n");
  const review = text(".github/dependency-review.yml").replace(/\r\n/g, "\n");
  const accepted = [...scanner.matchAll(/^id = "(.+)"$/gm)].map((m) => m[1]);
  assert.deepEqual(accepted, [DEEPMERGE_ADVISORY]);
  assert.deepEqual(
    [...review.matchAll(/^ {2}- (GHSA-\S+)$/gm)].map((m) => m[1]),
    accepted,
  );
  for (const block of scanner.split("[[IgnoredVulns]]").slice(1)) {
    assert.match(block, /^ignoreUntil = \d{4}-\d{2}-\d{2}$/m);
    assert.match(block, /^reason = """deepmerge 4\.3\.1: /m);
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
  // A manifest from somebody who wants to reach the merge, and a script for one of the
  // rules that ESLint runs in addons-linter.
  const MARKER = "reached-the-merge";
  const manifest = `{
    "manifest_version": 3,
    "name": "${MARKER}",
    "version": "1.0",
    "__proto__": { "${MARKER}": true },
    "background": { "scripts": ["background.js"], "__proto__": { "${MARKER}": true } }
  }`;
  const merged: unknown[][] = [];
  let folder = "";
  let codes: string[] = [];

  before(async () => {
    // addons-linter takes deepmerge by require, and so from this cache.
    const path = require.resolve("deepmerge");
    const real = require(path);
    const cached = require.cache[path];
    assert.ok(cached);
    cached.exports = Object.assign((...args: unknown[]) => {
      merged.push(args);
      return real(...args);
    }, real);

    folder = write({
      "manifest.json": manifest,
      "background.js": 'eval("1");\n',
    });
    codes = await lint(folder);
  });

  after(() => rmSync(folder, { recursive: true, force: true }));

  test("the rules of addons-linter still run with the minimatch of the override", () => {
    assert.ok(codes.includes("DANGEROUS_EVAL"), `found ${codes.join(", ")}`);
  });

  test("addons-linter merges its own schemas with deepmerge, never a manifest", () => {
    assert.notEqual(merged.length, 0, "the linter no longer calls deepmerge");
    assert.ok(
      !merged.some((args) => JSON.stringify(args).includes(MARKER)),
      "a manifest reaches deepmerge: the reason in osv-scanner.toml is no longer true",
    );
  });
});

describe("addons-linter on a hostile page", () => {
  // The rules for pages find a script by its selector, which css-select and
  // cheerio-select of addons-linter's cheerio parse with the css-what of the override.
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

  test("the rules of addons-linter for pages still run with the css-what of the override", () => {
    assert.ok(codes.includes("INLINE_SCRIPT"), `found ${codes.join(", ")}`);
    assert.ok(codes.includes("REMOTE_SCRIPT"), `found ${codes.join(", ")}`);
  });
});
