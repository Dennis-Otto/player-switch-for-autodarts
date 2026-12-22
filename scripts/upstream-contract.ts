// Checks that Autodarts still works the way the extension relies on: the key under
// which Autodarts Play keeps its session, the sign-in service and the client that it
// signs in as, the addresses of a match and of a lobby in the page, the answer to a
// dead session and to a wrong password, the end of a session, the lobby of a board and
// a seat in it, the boards of an account, and the forwarding of play.autodarts.io. None
// of it is a public contract of Autodarts, so this is how a change shows up before a
// player notices it.
// .github/workflows/upstream.yml runs this file every day; test/upstream-contract.test.ts
// tests it. No dependencies: the values come from src/autodarts.ts and src/page.ts,
// and the requests to the sign-in service, the game service and the board service go
// through the functions of the extension itself, so none can drift apart from what the
// extension does.
//
//   node scripts/upstream-contract.ts
//
// It sends no account, password or token of anybody, only made-up ones that Autodarts
// refuses, and about a dozen requests in all. It writes its report to the file
// GITHUB_STEP_SUMMARY, or to the output when the variable is missing, an annotation
// for each change, and exits with 1 when Autodarts no longer works as the extension
// expects, or when it didn't answer, which the report tells apart: an outage says
// nothing about a change, and the next run asks again.
import { appendFileSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  AUTH_BASE,
  AuthError,
  BOARD_BASE,
  CLIENT_ID,
  DEAD_TOKEN_CODE,
  type Fetch,
  GAME_BASE,
  PLAY_ORIGIN,
  readBoards,
  readLobby,
  refreshSession,
  revokeSession,
  SESSION_KEY,
  seatPlayer,
  signIn,
  WRONG_PASSWORD_CODE,
} from "../src/autodarts.ts";
import { LOBBY_ROUTE, MATCH_ROUTE } from "../src/page.ts";

/** Keeps a message on the one line of a workflow command of GitHub. */
export const escapeData = (text: string): string =>
  text.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");

/** The old address of Autodarts Play, which forwards every address to PLAY_ORIGIN. */
export const OLD_PLAY_ORIGIN = "https://play.autodarts.io";

/** The address whose forwarding the check follows; any address of the app would do. */
export const FORWARDED_PATH = "/lobbies";

/** A made-up id of a lobby, an account and a board: no lobby, account or board has it. */
const NOBODY = "00000000-0000-4000-8000-000000000000";

/** What the requests to Autodarts carry: made up, so Autodarts refuses them. */
export const MADE_UP = {
  token: "upstream-check-not-a-token",
  username: "upstream-check@example.invalid",
  password: "upstream-check-not-a-password",
  lobby: NOBODY,
  seat: { name: "upstream-check", userId: NOBODY, boardId: NOBODY },
} as const;

/** How long a request may take before it counts as unanswered. */
export const TIMEOUT_MS = 20_000;

/** Where the fix for a change of Autodarts is described. */
export const DOCS =
  "https://github.com/Dennis-Otto/player-switch-for-autodarts/blob/main/docs/development.md#what-autodarts-and-the-next-chrome-change";

/** The root of the repository, where the files of Place are. */
const ROOT = fileURLToPath(new URL("..", import.meta.url));

/** A place of the code that relies on a value: a file of the repository and the text in it. */
export interface Place {
  readonly file: string;
  readonly text: string;
}

/** What the extension expects of Autodarts; CONTRACT holds the values of src/autodarts.ts and src/page.ts. */
export interface Contract {
  readonly playOrigin: string;
  readonly oldPlayOrigin: string;
  readonly sessionKey: string;
  readonly authBase: string;
  readonly clientId: string;
  readonly gameBase: string;
  readonly boardBase: string;
  /** The first part of the address of a match that runs, `/matches/<id>`. */
  readonly matchRoute: string;
  /** The first part of the address of a lobby, `/lobby/<id>`. */
  readonly lobbyRoute: string;
}

export const CONTRACT: Contract = {
  playOrigin: PLAY_ORIGIN,
  oldPlayOrigin: OLD_PLAY_ORIGIN,
  sessionKey: SESSION_KEY,
  authBase: AUTH_BASE,
  clientId: CLIENT_ID,
  gameBase: GAME_BASE,
  boardBase: BOARD_BASE,
  matchRoute: MATCH_ROUTE,
  lobbyRoute: LOBBY_ROUTE,
};

/** The places that rely on each part of the contract, the fake Autodarts of the end-to-end tests among them. */
export const placesOf = (contract: Contract) => {
  const authHost = new URL(contract.authBase);
  return {
    sessionKey: [
      { file: "src/autodarts.ts", text: contract.sessionKey },
      { file: "src/content.ts", text: contract.sessionKey },
      { file: "test/e2e/fake/play.js", text: contract.sessionKey },
    ],
    authBase: [
      { file: "src/autodarts.ts", text: contract.authBase },
      { file: "extension/manifest.json", text: authHost.origin },
      { file: "test/e2e/fake/play.js", text: contract.authBase },
      { file: "test/e2e/fake/server.ts", text: authHost.hostname },
    ],
    clientId: [
      { file: "src/autodarts.ts", text: contract.clientId },
      { file: "test/e2e/fake/play.js", text: contract.clientId },
    ],
    forward: [
      { file: "src/page.ts", text: new URL(contract.oldPlayOrigin).host },
    ],
    matchRoute: [
      { file: "src/page.ts", text: `"${contract.matchRoute}"` },
      { file: "src/content.ts", text: `"${contract.matchRoute}"` },
      { file: "test/e2e/switching.spec.ts", text: `/${contract.matchRoute}/` },
      { file: "test/e2e/accounts.spec.ts", text: `/${contract.matchRoute}/` },
    ],
    lobbyRoute: [
      { file: "src/page.ts", text: `"${contract.lobbyRoute}"` },
      { file: "test/e2e/lobby.spec.ts", text: `/${contract.lobbyRoute}/` },
    ],
    refresh: [
      { file: "src/autodarts.ts", text: '"/refresh"' },
      { file: "src/autodarts.ts", text: "response.status === 401" },
      { file: "src/autodarts.ts", text: `"${DEAD_TOKEN_CODE}"` },
      { file: "test/e2e/fake/recorded.ts", text: `"${DEAD_TOKEN_CODE}"` },
      { file: "test/e2e/fake/play.js", text: '"/refresh"' },
    ],
    login: [
      { file: "src/autodarts.ts", text: '"/login"' },
      { file: "src/autodarts.ts", text: `"${WRONG_PASSWORD_CODE}"` },
      { file: "test/e2e/fake/recorded.ts", text: `"${WRONG_PASSWORD_CODE}"` },
      { file: "test/e2e/fake/play.js", text: '"/login"' },
    ],
    logout: [{ file: "src/autodarts.ts", text: "/logout" }],
    lobby: [
      { file: "src/autodarts.ts", text: contract.gameBase },
      {
        file: "test/e2e/fake/server.ts",
        text: `"${new URL(contract.gameBase).pathname}/"`,
      },
    ],
    seat: [
      { file: "src/autodarts.ts", text: "/players" },
      { file: "test/e2e/fake/autodarts.ts", text: "/players" },
    ],
    boards: [
      { file: "src/autodarts.ts", text: contract.boardBase },
      { file: "src/autodarts.ts", text: "/boards" },
      {
        file: "test/e2e/fake/server.ts",
        text: `"${new URL(contract.boardBase).pathname}/"`,
      },
    ],
  } satisfies Record<string, readonly Place[]>;
};

/** One thing that the extension relies on, what it found, and where the code relies on it. */
export interface Finding {
  readonly what: string;
  readonly expected: string;
  readonly found: string;
  readonly ok: boolean;
  /** Not ok for want of an answer, as in an outage, which tells nothing of a change. */
  readonly unanswered?: boolean;
  readonly places: readonly Place[];
}

/** Whether a request got no answer, or only that of a server in trouble. */
const isOutage = (status: number | undefined): boolean =>
  status === undefined || status >= 500;

/** The line of each place, as file:line, or the file alone when its text is gone. */
export const locate = (root: string, places: readonly Place[]): string[] =>
  places.flatMap(({ file, text }) => {
    let lines: string[];
    try {
      lines = readFileSync(`${root}/${file}`, "utf8").split("\n");
    } catch {
      return [file];
    }
    const found = lines.flatMap((line, index) =>
      line.includes(text) ? [`${file}:${index + 1}`] : [],
    );
    return found.length > 0 ? found : [file];
  });

/** The fetch of the checks: it counts the requests, keeps the last status and stops a request that hangs. */
export class Requests {
  count = 0;
  /** The status of the last answer, undefined when the last request got none. */
  status: number | undefined;
  private readonly base: Fetch;
  private readonly timeoutMs: number;

  constructor(base: Fetch, timeoutMs = TIMEOUT_MS) {
    this.base = base;
    this.timeoutMs = timeoutMs;
  }

  readonly fetch: Fetch = async (url, init) => {
    this.count += 1;
    this.status = undefined;
    const response = await this.base(url, {
      ...init,
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    this.status = response.status;
    return response;
  };
}

const reason = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** The value of an attribute in the text of an HTML tag. */
const attribute = (tag: string, name: string): string | undefined => {
  const match = new RegExp(
    `\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`,
    "i",
  ).exec(tag);
  return match === null ? undefined : (match[1] ?? match[2] ?? match[3]);
};

/**
 * The scripts that a page loads at its start, in their order: those of its script
 * tags and its module preloads, from its own origin only.
 */
export const scriptsOf = (html: string, pageUrl: string): string[] => {
  const origin = new URL(pageUrl).origin;
  const scripts: string[] = [];
  for (const [tag] of html.matchAll(/<(?:script|link)\b[^>]*>/gi)) {
    const isScript = /^<script/i.test(tag);
    const rel = (attribute(tag, "rel") ?? "").toLowerCase().split(/\s+/);
    const address = isScript
      ? attribute(tag, "src")
      : rel.includes("modulepreload")
        ? attribute(tag, "href")
        : undefined;
    if (address === undefined || address === "") {
      continue;
    }
    let url: URL;
    try {
      url = new URL(address, pageUrl);
    } catch {
      continue;
    }
    if (url.origin === origin && !scripts.includes(url.href)) {
      scripts.push(url.href);
    }
  }
  return scripts;
};

/**
 * The script of a route of Autodarts Play whose address is `/<route>/<id>`, as its
 * router and Vite name it: `matches_._matchId-D9YCnlHE.js` for `/matches/<id>` and
 * `lobby._lobbyId-C_du1iQ6.js` for `/lobby/<id>`. The page names these scripts, and
 * their names change with the routes, not with a build: only the hash at the end does.
 */
export const routeScript = (route: string): RegExp => {
  const literal = route.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`/${literal}_?\\._[A-Za-z]\\w*-[\\w-]+\\.js\\b`);
};

/** Something that the code of Autodarts Play has to have, and how to find it in a text. */
interface Wanted {
  readonly what: string;
  readonly expected: string;
  readonly places: readonly Place[];
  /** Where the text has it, as the report says it, or undefined. */
  readonly find: (code: string, path: string) => string | undefined;
}

/** A value that the code has to have as it is. */
const value = (
  what: string,
  text: string,
  playOrigin: string,
  places: readonly Place[],
): Wanted => ({
  what,
  expected: `\`${text}\` in the code of ${playOrigin}`,
  places,
  find: (code, path) => (code.includes(text) ? `in ${path}` : undefined),
});

/** A route of the page, which the name of its script gives away. */
const route = (
  what: string,
  name: string,
  playOrigin: string,
  places: readonly Place[],
): Wanted => {
  const pattern = routeScript(name);
  return {
    what,
    expected: `a script of the route \`/${name}/<id>\` in the code of ${playOrigin}`,
    places,
    find: (code, path) => {
      const script = pattern.exec(code)?.[0];
      return script === undefined
        ? undefined
        : `\`${script.slice(1)}\` in ${path}`;
    },
  };
};

/**
 * Looks for the key of the session, the sign-in service, the client and the routes of
 * a match and of a lobby in the code of Autodarts Play: its page, then its scripts one
 * after another, until each is found. A visit of a player loads every script; this
 * stops at the one that has them.
 */
export const checkPage = async (
  requests: Requests,
  contract: Contract,
): Promise<Finding[]> => {
  const places = placesOf(contract);
  const origin = contract.playOrigin;
  const wanted = [
    value(
      "The key of the session in the page",
      contract.sessionKey,
      origin,
      places.sessionKey,
    ),
    value("The sign-in service", contract.authBase, origin, places.authBase),
    value(
      "The client that Autodarts Play signs in as",
      contract.clientId,
      origin,
      places.clientId,
    ),
    route(
      "The address of a match",
      contract.matchRoute,
      origin,
      places.matchRoute,
    ),
    route(
      "The address of a lobby",
      contract.lobbyRoute,
      origin,
      places.lobbyRoute,
    ),
  ];
  const where = new Map<Wanted, string>();
  const search = (code: string, path: string): void => {
    for (const item of wanted) {
      const found = where.has(item) ? undefined : item.find(code, path);
      if (found !== undefined) {
        where.set(item, found);
      }
    }
  };
  const page = `${origin}/`;
  let failure: string | undefined;
  let unanswered = false;
  let scripts: string[] = [];
  let unloaded = 0;
  try {
    const response = await requests.fetch(page, {});
    if (response.ok) {
      const address = response.url || page;
      const html = await response.text();
      search(html, new URL(address).pathname);
      scripts = scriptsOf(html, address);
    } else {
      failure = `the page answered ${response.status}`;
      unanswered = isOutage(response.status);
    }
  } catch (error) {
    failure = `the page didn't answer: ${reason(error)}`;
    unanswered = true;
  }
  for (const script of scripts) {
    if (where.size === wanted.length) {
      break;
    }
    let code: string;
    try {
      const response = await requests.fetch(script, {});
      if (!response.ok) {
        unloaded += 1;
        continue;
      }
      code = await response.text();
    } catch {
      unloaded += 1;
      continue;
    }
    search(code, new URL(script).pathname);
  }
  const missing =
    failure ??
    `missing from the page and its ${scripts.length} ${scripts.length === 1 ? "script" : "scripts"}${unloaded > 0 ? `, ${unloaded} of which didn't load` : ""}`;
  return wanted.map((item) => {
    const found = where.get(item);
    return {
      what: item.what,
      expected: item.expected,
      found: found ?? missing,
      ok: found !== undefined,
      unanswered,
      places: item.places,
    };
  });
};

/** Checks that the old address forwards to Autodarts Play, with the path that it was given. */
export const checkForward = async (
  requests: Requests,
  contract: Contract,
): Promise<Finding> => {
  const target = `${contract.playOrigin}${FORWARDED_PATH}`;
  let found: string;
  let ok = false;
  try {
    const response = await requests.fetch(
      `${contract.oldPlayOrigin}${FORWARDED_PATH}`,
      { redirect: "manual" },
    );
    const location = response.headers.get("location");
    if (location === null) {
      found = `${response.status}, without a forward`;
    } else {
      const to = new URL(location, contract.oldPlayOrigin).href;
      ok = [301, 302, 303, 307, 308].includes(response.status) && to === target;
      found = `${response.status}, a forward to ${to}`;
    }
  } catch (error) {
    found = `no answer: ${reason(error)}`;
  }
  return {
    what: `The forward of ${new URL(contract.oldPlayOrigin).host}`,
    expected: `a forward to ${target}`,
    found,
    ok,
    unanswered: isOutage(requests.status),
    places: placesOf(contract).forward,
  };
};

/** The answers of a server for an address that it doesn't have (any more). */
const GONE: readonly number[] = [404, 405, 410];

/**
 * What a request that Autodarts must refuse found: ok only for exactly the answer to a
 * dead session or a wrong password, 401 with its code. Any other refusal means that
 * the sign-in service changed: a 400 that names no dead session refuses the request
 * itself, as when the service asks for another field now, and the extension then keeps
 * every parked session but can't renew one.
 */
const refused = async (
  requests: Requests,
  code: string,
  call: () => Promise<unknown>,
): Promise<Pick<Finding, "found" | "ok" | "unanswered">> => {
  try {
    await call();
    return { found: "a session, for made-up data", ok: false };
  } catch (error) {
    const status = requests.status;
    if (
      error instanceof AuthError &&
      (error.kind === "rejected" || error.requestRefused)
    ) {
      const answer = `refused with ${status}${error.code === null ? "" : ` and ${error.code}`}`;
      if (status === 401 && error.code === code) {
        return { found: answer, ok: true };
      }
      return {
        found: error.requestRefused
          ? `${answer}: the request itself, so the extension keeps the sessions but renews none`
          : `${answer}, where a dead session got 401 and ${code}`,
        ok: false,
      };
    }
    let found: string;
    if (status === undefined) {
      found = `no answer: ${reason(error)}`;
    } else if (GONE.includes(status)) {
      found = `answered ${status}: the address is gone, and the extension takes that for an outage and keeps retrying`;
    } else {
      found = `answered ${status}, which the extension takes for an outage`;
    }
    return { found, ok: false, unanswered: isOutage(status) };
  }
};

/** Renews a made-up refresh token, as the extension renews a session: Autodarts must refuse it. */
export const checkRefresh = async (
  requests: Requests,
  contract: Contract,
): Promise<Finding> => ({
  what: "The answer to a dead session",
  expected: `${contract.authBase}/refresh refuses a made-up token with 401 and ${DEAD_TOKEN_CODE}`,
  ...(await refused(requests, DEAD_TOKEN_CODE, () =>
    refreshSession(requests.fetch, MADE_UP.token),
  )),
  places: placesOf(contract).refresh,
});

/** Signs in with a made-up account, as the extension does with a remembered password: Autodarts must refuse it. */
export const checkLogin = async (
  requests: Requests,
  contract: Contract,
): Promise<Finding> => ({
  what: "The answer to a wrong password",
  expected: `${contract.authBase}/login refuses a made-up account with 401 and ${WRONG_PASSWORD_CODE}`,
  ...(await refused(requests, WRONG_PASSWORD_CODE, () =>
    signIn(requests.fetch, MADE_UP.username, MADE_UP.password),
  )),
  places: placesOf(contract).login,
});

/**
 * Ends a made-up session, as "Remove account" ends one. The extension forgets the
 * session whatever the answer is, so a sign-in service that no longer has the address
 * would leave every removed session alive until it expires.
 */
export const checkLogout = async (
  requests: Requests,
  contract: Contract,
): Promise<Finding> => {
  let failure: string | undefined;
  const ended = await revokeSession(async (url, init) => {
    try {
      return await requests.fetch(url, init);
    } catch (error) {
      failure = reason(error);
      throw error;
    }
  }, MADE_UP.token);
  const status = requests.status;
  return {
    what: "The end of a session",
    expected: `${contract.authBase}/logout answers 2xx, or 400 or 401 for a dead session`,
    found:
      status === undefined
        ? `no answer: ${failure}`
        : `answered ${status}${GONE.includes(status) ? ": the address is gone, so the session of a removed account stays alive until it expires" : ""}`,
    // The extension's own reading of the answer, so the two can't drift apart.
    ok: status !== undefined && ended,
    unanswered: isOutage(status),
    places: placesOf(contract).logout,
  };
};

/**
 * What a request to the game service or the board service with a made-up token found:
 * ok only for 401, the answer that asks for a real token, which shows that the address is
 * still there and still takes the access token of a player. `gone` says what a player
 * misses when the address is gone.
 */
const unauthorized = async (
  requests: Requests,
  call: () => Promise<unknown>,
  gone = "a player can't join a lobby then",
): Promise<Pick<Finding, "found" | "ok" | "unanswered">> => {
  try {
    await call();
    return { found: "an answer, for a made-up token", ok: false };
  } catch (error) {
    const status = requests.status;
    if (status === 401) {
      return { found: "refused with 401", ok: true };
    }
    let found: string;
    if (status === undefined) {
      found = `no answer: ${reason(error)}`;
    } else if (GONE.includes(status)) {
      found = `answered ${status}: the address may be gone, and ${gone}`;
    } else {
      found = `answered ${status}, where a made-up token got 401`;
    }
    return { found, ok: false, unanswered: isOutage(status) };
  }
};

/** Reads a made-up lobby with a made-up token, as a join reads the lobby first: Autodarts must ask for a real token. */
export const checkLobby = async (
  requests: Requests,
  contract: Contract,
): Promise<Finding> => ({
  what: "The lobby of a board",
  expected: `${contract.gameBase}/lobbies/<id> refuses a made-up token with 401`,
  ...(await unauthorized(requests, () =>
    readLobby(requests.fetch, MADE_UP.token, MADE_UP.lobby),
  )),
  places: placesOf(contract).lobby,
});

/** Takes a seat in a made-up lobby with a made-up token, as a join does: Autodarts must ask for a real token. */
export const checkSeat = async (
  requests: Requests,
  contract: Contract,
): Promise<Finding> => ({
  what: "A seat in a lobby",
  expected: `${contract.gameBase}/lobbies/<id>/players refuses a made-up token with 401`,
  ...(await unauthorized(requests, () =>
    seatPlayer(requests.fetch, MADE_UP.token, MADE_UP.lobby, MADE_UP.seat),
  )),
  places: placesOf(contract).seat,
});

/**
 * Reads the boards with a made-up token, as the extension does after each renewal of a
 * session: Autodarts must ask for a real token. The extension takes from the answer only
 * whom a board is shared with, for the chip "No board shared" (decision 0023).
 */
export const checkBoards = async (
  requests: Requests,
  contract: Contract,
): Promise<Finding> => ({
  what: "The boards of an account",
  expected: `${contract.boardBase}/boards refuses a made-up token with 401`,
  ...(await unauthorized(
    requests,
    () => readBoards(requests.fetch, MADE_UP.token, NOBODY),
    'no tile can say "No board shared" then',
  )),
  places: placesOf(contract).boards,
});

/** Every check, one after another, so that Autodarts gets one request at a time. */
export const checkAll = async (
  requests: Requests,
  contract: Contract,
): Promise<Finding[]> => [
  ...(await checkPage(requests, contract)),
  await checkForward(requests, contract),
  await checkRefresh(requests, contract),
  await checkLogin(requests, contract),
  await checkLogout(requests, contract),
  await checkLobby(requests, contract),
  await checkSeat(requests, contract),
  await checkBoards(requests, contract),
];

const cell = (text: string): string => text.replaceAll("|", "\\|");

const list = (items: readonly string[]): string =>
  items.length < 2
    ? items.join("")
    : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

/** How a check ended, in the table of the report. */
const outcome = ({ ok, unanswered }: Finding): string =>
  ok ? "as expected" : unanswered ? "no answer" : "**changed**";

/** The report for the job summary: a table of every check and what to do about each change. */
export const summary = (
  findings: readonly Finding[],
  requestCount: number,
  root: string = ROOT,
): string => {
  const failed = findings.filter((finding) => !finding.ok);
  const changed = failed.filter((finding) => !finding.unanswered);
  const unanswered = failed.filter((finding) => finding.unanswered);
  const lines = [
    "### What the extension relies on at Autodarts",
    "",
    "| | Expected | Found | |",
    "| --- | --- | --- | --- |",
    ...findings.map(
      (finding) =>
        `| ${cell(finding.what)} | ${cell(finding.expected)} | ${cell(finding.found)} | ${outcome(finding)} |`,
    ),
    "",
    `${requestCount} ${requestCount === 1 ? "request" : "requests"} reached Autodarts, with made-up data only.`,
    "",
  ];
  if (failed.length === 0) {
    lines.push("Autodarts works the way the extension relies on.");
  }
  if (changed.length > 0) {
    for (const finding of changed) {
      const at = locate(root, finding.places).map((place) => `\`${place}\``);
      lines.push(
        `- **Changed: ${finding.what}.** Expected: ${finding.expected}. Found: ${finding.found}. The extension relies on it in ${list(at)}.`,
      );
    }
    lines.push(
      "",
      `What to do: look at Autodarts Play in a browser, change the code at these places and the fake Autodarts of the end-to-end tests with it, and run this check again: ${DOCS}`,
      "",
    );
  }
  if (unanswered.length > 0) {
    for (const { what, expected, found } of unanswered) {
      lines.push(
        `- No answer: ${what}. Expected: ${expected}. Found: ${found}.`,
      );
    }
    lines.push(
      "",
      `What to do: nothing yet. An outage of Autodarts, or of the network of the runner, says nothing about a change; the next run asks again. When it still gets no answer while Autodarts Play opens in a browser, an address changed: ${DOCS}`,
    );
  }
  return `${lines.join("\n")}\n`;
};

/** Runs every check with the variables of the workflow; returns the exit code. */
export const run = async (
  env: NodeJS.ProcessEnv,
  fetcher: Fetch = fetch,
  log: (line: string) => void = console.log,
  contract: Contract = CONTRACT,
  root: string = ROOT,
): Promise<number> => {
  const requests = new Requests(fetcher);
  const findings = await checkAll(requests, contract);
  for (const finding of findings) {
    const line = `${finding.what}. Expected: ${finding.expected}. Found: ${finding.found}.`;
    if (finding.ok) {
      log(line);
    } else if (finding.unanswered) {
      log(`::error title=Autodarts didn't answer::${escapeData(line)}`);
    } else {
      log(
        `::error title=Autodarts changed::${escapeData(`${line} The extension relies on it in ${list(locate(root, finding.places))}.`)}`,
      );
    }
  }
  const report = summary(findings, requests.count, root);
  const file = env.GITHUB_STEP_SUMMARY;
  if (file) {
    appendFileSync(file, report);
  } else {
    log(report);
  }
  return findings.every((finding) => finding.ok) ? 0 : 1;
};

if (import.meta.main) {
  process.exitCode = await run(process.env);
}
