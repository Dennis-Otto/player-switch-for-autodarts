/**
 * The badge and the tooltip on the icon of the extension: a "+" for a session on the page
 * that no account keeps yet, how many accounts have to sign in again, which `health.ts`
 * decides, and for a moment a check mark once a new account was saved by itself.
 */
import { badge } from "../health.ts";
import { readView } from "../switch.ts";
import type { Context } from "./context.ts";

/**
 * The colors of the badge, each with white text at a contrast of at least 4.5:1: a dark
 * red for the accounts that have to sign in again, an indigo for a session on the page
 * that no account keeps yet, and a green for an account that was just saved.
 */
export const BADGE_COLORS = {
  signIn: "#b3261e",
  none: "#b3261e",
  unsaved: "#3949ab",
} as const;
export const SAVED_COLOR = "#1e7e34";
export const BADGE_TEXT_COLOR = "#ffffff";
/** How long the check mark of a saved account stays on the icon. */
export const SAVED_BADGE_MS = 4000;

/** The badge on the icon of the extension. */
export interface IconBadge {
  /** Brings the badge up to date with the accounts and the page. */
  show(): Promise<void>;
  /** Confirms on the icon, for a moment, that a new account was saved by itself. */
  confirmSaved(name: string): Promise<void>;
  /** An Autodarts tab closed, which may have held the session that the "+" stood for. */
  tabClosed(): Promise<void>;
}

export function createBadge(context: Context): IconBadge {
  const { api, platform, t, logFailure } = context;
  // Until when the check mark of a saved account shows, which the badge then waits for.
  let confirmingUntil = 0;
  // The text on the badge now, so that closing a tab looks again only after a "+".
  let badgeText = "";

  async function setBadge(text: string, color: string, title: string) {
    badgeText = text;
    await Promise.all([
      api.action.setBadgeText({ text }),
      api.action.setBadgeBackgroundColor({ color }),
      api.action.setTitle({ title }),
    ]);
  }

  /**
   * Shows on the toolbar icon a "+" while the Autodarts page holds a session that no
   * account keeps yet, and otherwise how many accounts have to sign in again; the tooltip
   * says who.
   */
  async function showBadge(): Promise<void> {
    if (platform.now() < confirmingUntil) {
      return;
    }
    const view = await readView(context.anyPage());
    // A new account was saved while the view was read: its check mark stays.
    if (platform.now() < confirmingUntil) {
      return;
    }
    const { text, names, kind } = badge(
      view.profiles,
      t("locale"),
      view.unsaved,
    );
    const lines: string[] = [];
    if (kind === "unsaved") {
      lines.push(t("badgeUnsaved"));
    }
    if (names !== "") {
      lines.push(t("badgeTitle", names));
    }
    await setBadge(
      text,
      BADGE_COLORS[kind],
      lines.length === 0 ? t("extName") : lines.join("\n"),
    );
  }

  /** Confirms on the toolbar icon, for a moment, that a new account was saved by itself. */
  async function confirmSaved(name: string): Promise<void> {
    confirmingUntil = platform.now() + SAVED_BADGE_MS;
    platform.later(SAVED_BADGE_MS, () => {
      confirmingUntil = 0;
      showBadge().catch(logFailure("the badge"));
    });
    // A check mark, white on green.
    await setBadge("✓", SAVED_COLOR, t("badgeSaved", name));
  }

  return {
    show: showBadge,
    confirmSaved,
    tabClosed: async () => {
      if (badgeText === "+") {
        await showBadge();
      }
    },
  };
}
