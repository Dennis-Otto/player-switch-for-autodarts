/**
 * The switcher in the Autodarts page, without the browser: where its button sits,
 * whether the page shows it at all, which player the button shows, which tile a key
 * picks, and whether a match is running in the page, so that a switch asks first.
 *
 * The service worker, the options page and the switcher import this file from lib/;
 * nothing here reaches the network, the storage or the page.
 */
import type { State } from "./state.ts";
import { IDLE_MINUTES, offered } from "./venue.ts";

/**
 * The origins of Autodarts Play, where the extension runs; the manifest lists the same.
 * play.autodarts.io forwards every address to play.autodarts.com, so no page of it ever
 * shows, and the extension asks for no access to it.
 */
export const PLAY_ORIGINS: readonly string[] = ["https://play.autodarts.com"];

/** The key under which the extension keeps the settings of the page in its storage. */
export const SETTINGS_KEY = "pageSettings";

/** The corners of the page where the button can sit, the default first. */
export const CORNERS = [
  "bottom-right",
  "bottom-left",
  "top-right",
  "top-left",
] as const;

export type Corner = (typeof CORNERS)[number];

/**
 * The orders of the tiles in the popup and the switcher, the default first: by the name
 * that a tile shows, or the account that played last first, as at a venue where the
 * regulars find themselves at the top.
 */
export const ORDERS = ["name", "recent"] as const;

export type TileOrder = (typeof ORDERS)[number];

/** What a person can set for the switcher in the page, on the options page. */
export interface PageSettings {
  /** The Autodarts page shows the button that opens the switcher. */
  showButton: boolean;
  /** The corner of the page where the button sits. */
  corner: Corner;
  /** The order of the tiles in the popup and the switcher. */
  order: TileOrder;
  /** After how many minutes without input the page asks who plays; null when it never does. */
  askMinutes: number | null;
}

/** The button shows, at the bottom right, and nothing asks who plays, until a person chooses otherwise. */
export const DEFAULT_SETTINGS: PageSettings = {
  showButton: true,
  corner: CORNERS[0],
  order: ORDERS[0],
  askMinutes: null,
};

/** What the button in the page shows of the player: their picture or initial, and their name. */
export interface ButtonPlayer {
  name: string;
  picture: string | null;
  initial: string;
}

/** What the content script needs to draw the button, and nothing more. */
export interface ButtonView {
  /** Where the button sits, and whether it shows: the order of the tiles isn't its business. */
  settings: Pick<PageSettings, "showButton" | "corner">;
  /** The account that plays, or null when none of the saved ones does. */
  player: ButtonPlayer | null;
}

function isCorner(value: unknown): value is Corner {
  return CORNERS.some((corner) => corner === value);
}

function isOrder(value: unknown): value is TileOrder {
  return ORDERS.some((order) => order === value);
}

/**
 * Reads the stored settings, and takes the default for each one that is missing or
 * that it doesn't recognise, such as one an older or newer version wrote.
 */
export function parseSettings(stored: unknown): PageSettings {
  if (stored === null || typeof stored !== "object") {
    return { ...DEFAULT_SETTINGS };
  }
  const { showButton, corner, order, askMinutes } = stored as Record<
    string,
    unknown
  >;
  return {
    showButton:
      typeof showButton === "boolean"
        ? showButton
        : DEFAULT_SETTINGS.showButton,
    corner: isCorner(corner) ? corner : DEFAULT_SETTINGS.corner,
    order: isOrder(order) ? order : DEFAULT_SETTINGS.order,
    askMinutes: offered(askMinutes, IDLE_MINUTES),
  };
}

/**
 * The letter that stands in for a missing picture: the first character of the name,
 * or of the username when the name is empty, in capitals; a question mark when both
 * are empty. A character outside the basic plane, such as an emoji, stays whole.
 */
export function initialOf(identity: {
  name: string;
  username: string;
}): string {
  const source = identity.name.trim() || identity.username.trim();
  const [first] = source;
  return first === undefined ? "?" : first.toUpperCase();
}

/** The settings that the button in the page needs, and no other. */
function buttonSettings({
  showButton,
  corner,
}: PageSettings): ButtonView["settings"] {
  return { showButton, corner };
}

/** What the button shows: the settings, and the account that plays, without its session. */
export function toButtonView(
  state: State,
  storedSettings: unknown,
): ButtonView {
  const active = state.profiles.find(
    (profile) => profile.id === state.activeId,
  );
  return {
    settings: buttonSettings(parseSettings(storedSettings)),
    player:
      active === undefined
        ? null
        : {
            name: active.name,
            picture: active.picture,
            initial: initialOf(active),
          },
  };
}

function parse(url: string | undefined): URL | null {
  if (url === undefined || !URL.canParse(url)) {
    return null;
  }
  return new URL(url);
}

/** The address is a page of Autodarts Play, where the switcher can open. */
export function isPlayPage(url: string | undefined): boolean {
  const parsed = parse(url);
  return parsed !== null && PLAY_ORIGINS.includes(parsed.origin);
}

/**
 * The first part of the address of a match that runs in Autodarts Play,
 * `/matches/<id>`. `src/content.ts` keeps a copy, which a test compares, and the
 * workflow Upstream checks every day that Autodarts Play still has this route.
 */
export const MATCH_ROUTE = "matches";

/**
 * The first part of the address of a lobby, as Autodarts Play shows it: `/lobby/<id>`.
 * The workflow Upstream checks every day that Autodarts Play still has this route.
 */
export const LOBBY_ROUTE = "lobby";

/** The first part of the address of a lobby in older links of the community, `/lobbies/<id>`. */
const OLD_LOBBY_ROUTE = "lobbies";

const MATCH_PATH = new RegExp(`^/${MATCH_ROUTE}/[^/]+`);

/**
 * The address is a match that runs in Autodarts Play, `/matches/<id>`. A switch
 * reloads the page and so ends the match on that display. The history of a match
 * that has ended, under `/history/`, is no match that runs.
 */
export function isMatchPage(url: string | undefined): boolean {
  const parsed = parse(url);
  return (
    parsed !== null &&
    PLAY_ORIGINS.includes(parsed.origin) &&
    MATCH_PATH.test(parsed.pathname)
  );
}

/**
 * The address of a lobby in Autodarts Play, with a UUID as its id: `/lobby/<id>`, as
 * the page shows it, and `/lobbies/<id>`, which older links of the community use.
 * `/lobbies` alone is the list of the open lobbies, and `/lobbies/new/<game>` sets up
 * a new one; neither is a lobby yet.
 */
const LOBBY_PATH = new RegExp(
  `^/(?:${LOBBY_ROUTE}|${OLD_LOBBY_ROUTE})/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/?$`,
  "i",
);

/**
 * The lobby that an address of Autodarts Play shows, or null for any other address.
 * The service worker reads it from the address of the tab that the browser reports,
 * never from a message of the page, so a player joins the lobby that the display shows.
 */
export function lobbyOf(url: string | undefined): string | null {
  const parsed = parse(url);
  if (parsed === null || !PLAY_ORIGINS.includes(parsed.origin)) {
    return null;
  }
  return LOBBY_PATH.exec(parsed.pathname)?.[1] ?? null;
}

/**
 * A switch, or the sign-out that makes room for a new account, has to ask first: the
 * page shows a match that runs, and the person hasn't confirmed yet that it may end.
 * Only a confirmation of `true` counts.
 */
export function mustConfirm(
  url: string | undefined,
  confirmed: unknown,
): boolean {
  return confirmed !== true && isMatchPage(url);
}

/**
 * The tile that a key picks: the keys 1 to 9 pick the first nine tiles, in their
 * order on the screen. Any other key, or a number past the last tile, picks none.
 */
export function tileForKey(key: string, count: number): number | null {
  if (!/^[1-9]$/.test(key)) {
    return null;
  }
  const index = Number(key) - 1;
  return index < count ? index : null;
}

/** What the options page needs of the browser to open the keyboard shortcuts. */
export interface ShortcutsApi {
  /**
   * `commands.openShortcutSettings`: Firefox (137 and later) has it; Chrome and Edge
   * don't, so their typed `chrome.commands` names no such member and the type here is
   * only `object`, which `openShortcuts` looks into.
   */
  readonly commands?: object;
  readonly tabs: {
    readonly create: (properties: { url: string }) => Promise<unknown>;
  };
}

/**
 * Opens the page where a player changes the keyboard shortcuts: in Firefox through
 * `commands.openShortcutSettings`, because Firefox refuses `chrome:` addresses in a new
 * tab; in Chrome and Edge `chrome://extensions/shortcuts`, which Edge shows as
 * `edge://extensions/shortcuts`.
 */
export function openShortcuts(api: ShortcutsApi): Promise<unknown> {
  const commands = api.commands as
    | { readonly openShortcutSettings?: unknown }
    | undefined;
  const open = commands?.openShortcutSettings;
  if (typeof open === "function") {
    return Promise.resolve(open.call(commands));
  }
  return api.tabs.create({ url: "chrome://extensions/shortcuts" });
}
