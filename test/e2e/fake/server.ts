/**
 * The fake Autodarts on the network: one HTTPS server on a free port of this
 * computer that answers for its three hosts, by the Host header of a request.
 *
 * - https://play.autodarts.com serves the fake page, play.html with play.js, at
 *   every address, so a match page such as /matches/<id> is one too, and so is a
 *   lobby, /lobby/<id>.
 * - https://api.autodarts.com/auth/v1 is the fake sign-in service of autodarts.ts,
 *   with the CORS headers that the page needs to reach it,
 *   https://api.autodarts.com/gs/v0 its game service with the lobbies, and
 *   https://api.autodarts.com/bs/v0 its board service with the boards of an account.
 * - https://auth.autodarts.io serves the fake sign-in page, signin.html with
 *   signin.js, at every address: /login with its form, and /link, where a person
 *   confirms the link of a device such as darts-caller after the sign-in.
 *
 * The browser finds the server through --host-resolver-rules and trusts its
 * throwaway certificate (certificate.ts). Everything else that reaches it is
 * recorded in `stray` and answered with 404.
 */
import { readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createServer } from "node:https";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import type { FakeAutodarts } from "./autodarts.ts";
import { makeCertificate } from "./certificate.ts";

export const PLAY_HOST = "play.autodarts.com";
export const AUTH_HOST = "api.autodarts.com";
export const SIGN_IN_HOST = "auth.autodarts.io";
const AUTH_PATH = "/auth/v1/";
const GAME_PATH = "/gs/v0/";
const BOARD_PATH = "/bs/v0/";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PLAY_HTML = readFileSync(path.join(HERE, "play.html"));
const PLAY_JS = readFileSync(path.join(HERE, "play.js"));
const SIGN_IN_HTML = readFileSync(path.join(HERE, "signin.html"));
const SIGN_IN_JS = readFileSync(path.join(HERE, "signin.js"));

export interface FakeServer {
  /** The port on 127.0.0.1 that the hosts are mapped to. */
  readonly port: number;
  /** The hash of the public key of the certificate, for Chrome to trust. */
  readonly spki: string;
  /** The requests that it had no answer for, such as for another host. */
  readonly stray: string[];
  /**
   * How long a page of Autodarts Play waits for the network, in milliseconds: for itself,
   * while the page before goes on running, and for each answer of the sign-in service,
   * which has renewed the session by then. No time at first.
   */
  pageDelay: number;
  close(): Promise<void>;
}

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function send(
  response: ServerResponse,
  status: number,
  type: string,
  body: Buffer | string,
): void {
  response.writeHead(status, {
    "content-type": type,
    "cache-control": "no-store",
  });
  response.end(body);
}

/** Starts the fake Autodarts, which answers with the sign-in service it is given. */
export async function startFakeServer(
  autodarts: FakeAutodarts,
): Promise<FakeServer> {
  const certificate = makeCertificate([PLAY_HOST, AUTH_HOST, SIGN_IN_HOST]);
  const stray: string[] = [];

  async function answerAuth(
    request: IncomingMessage,
    response: ServerResponse,
    address: URL,
  ): Promise<void> {
    const cors = {
      "access-control-allow-origin": request.headers.origin ?? "*",
      "access-control-allow-methods": "POST",
      "access-control-allow-headers": "content-type",
    };
    if (request.method === "OPTIONS") {
      response.writeHead(204, cors);
      response.end();
      return;
    }
    const answer = autodarts.answer(
      address.pathname.slice(AUTH_PATH.length),
      parse(await readBody(request)),
    );
    if (request.headers.origin === `https://${PLAY_HOST}`) {
      await wait(fake.pageDelay);
    }
    response.writeHead(answer.status, {
      ...cors,
      "content-type": "application/json",
    });
    response.end(answer.body === null ? "" : JSON.stringify(answer.body));
  }

  async function answerGame(
    request: IncomingMessage,
    response: ServerResponse,
    address: URL,
  ): Promise<void> {
    const cors = {
      "access-control-allow-origin": request.headers.origin ?? "*",
      "access-control-allow-methods": "GET, POST",
      "access-control-allow-headers": "authorization, content-type",
    };
    if (request.method === "OPTIONS") {
      response.writeHead(204, cors);
      response.end();
      return;
    }
    const method = request.method ?? "GET";
    const body = parse(await readBody(request));
    // The board service answers beside the game service, with the same CORS headers.
    const answer = address.pathname.startsWith(BOARD_PATH)
      ? autodarts.answerBoards(
          method,
          address.pathname.slice(BOARD_PATH.length),
          request.headers.authorization,
        )
      : autodarts.answerGame(
          method,
          address.pathname.slice(GAME_PATH.length),
          request.headers.authorization,
          body,
        );
    response.writeHead(answer.status, {
      ...cors,
      "content-type": "application/json",
    });
    response.end(JSON.stringify(answer.body));
  }

  async function route(
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<void> {
    const host = (request.headers.host ?? "").replace(/:\d+$/, "");
    const address = new URL(request.url ?? "/", `https://${host}`);
    if (host === AUTH_HOST && address.pathname.startsWith(AUTH_PATH)) {
      await answerAuth(request, response, address);
    } else if (
      host === AUTH_HOST &&
      (address.pathname.startsWith(GAME_PATH) ||
        address.pathname.startsWith(BOARD_PATH))
    ) {
      await answerGame(request, response, address);
    } else if (
      host === PLAY_HOST &&
      request.method === "GET" &&
      address.pathname === "/__e2e__/play.js"
    ) {
      send(response, 200, "text/javascript", PLAY_JS);
    } else if (
      host === PLAY_HOST &&
      request.method === "GET" &&
      address.pathname !== "/favicon.ico"
    ) {
      await wait(fake.pageDelay);
      send(response, 200, "text/html; charset=utf-8", PLAY_HTML);
    } else if (
      host === SIGN_IN_HOST &&
      request.method === "GET" &&
      address.pathname === "/__e2e__/signin.js"
    ) {
      send(response, 200, "text/javascript", SIGN_IN_JS);
    } else if (
      host === SIGN_IN_HOST &&
      request.method === "GET" &&
      address.pathname !== "/favicon.ico"
    ) {
      send(response, 200, "text/html; charset=utf-8", SIGN_IN_HTML);
    } else {
      if (address.pathname !== "/favicon.ico") {
        stray.push(`${request.method} ${address.href}`);
      }
      send(response, 404, "text/plain", "Not found");
    }
  }

  const server = createServer(
    { cert: certificate.cert, key: certificate.key },
    (request, response) => {
      route(request, response).catch((error: unknown) => {
        stray.push(`${request.method} ${request.url}: ${String(error)}`);
        response.destroy();
      });
    },
  );
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const fake: FakeServer = {
    port: (server.address() as AddressInfo).port,
    spki: certificate.spki,
    stray,
    pageDelay: 0,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
  return fake;
}
