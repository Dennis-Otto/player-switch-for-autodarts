/**
 * The list of the players: draws their tiles, finds one among many with the field above
 * them, picks one with the keys 1 to 9, and keeps the focus where it was as the tiles are
 * drawn anew.
 */
import type { PlayerView } from "../messages.ts";
import { tileForKey } from "../page.ts";
import { filterTiles, showsFilter, typedInto } from "../popup-model.ts";
import { find, reachable, t } from "./dom.ts";
import type { Requests } from "./requests.ts";
import { openRemember } from "./tile.ts";

// The controls of a tile, so that the focus comes back to the same one when the tiles
// are drawn anew after a request.
const TILE_CONTROLS = [
  ".tile",
  ".join",
  ".fill",
  ".sign-in",
  ".own",
  ".toggle-remember",
  ".remove",
  ".cred-username",
  ".cred-password",
  ".show-password",
  ".cancel-remember",
  ".save-remember",
];

/** Where the focus was before the tiles were drawn anew. */
interface FocusBefore {
  element: Element | null;
  id: string | null;
  index: number;
  control: string | null;
}

/** The list of the players. */
export interface PlayersList {
  /** Draws the tiles of the accounts that the filter finds. */
  draw(): void;
  /** Runs `change`, which draws the tiles anew, and gives the focus back after it. */
  keepingFocus(change: () => void): void;
  /** The entry of an account among the tiles that show. */
  itemOf(id: string): HTMLElement | undefined;
  /** Opens the form of "Remember password" of an account again. */
  reopenRemember(id: string, username: string): void;
}

/**
 * Wires the list: `tile` draws one tile, and with `numbered`, the keys 1 to 9 pick a player
 * and a letter typed anywhere goes into the field.
 */
export function mountList({
  requests,
  tile,
  numbered,
}: {
  requests: Requests;
  tile: (profile: PlayerView, index: number) => HTMLElement;
  numbered: boolean;
}): PlayersList {
  const profiles = find("#profiles");
  const addButton = find("#add");
  // The field that finds a player among many, and what it says when it finds none.
  const filterBox = find("#filter-box");
  const filter = find<HTMLInputElement>("#filter");
  const noMatch = find("#no-match");
  // It takes the focus when the last tile that had it goes (`refilter`), but no Tab.
  noMatch.tabIndex = -1;
  // The hint of the keys in the switcher, which says so once the field shows.
  const keysHint = document.querySelector<HTMLElement>("#keys");

  /** The entry of an account among the tiles that show. */
  function itemOf(id: string): HTMLElement | undefined {
    return ([...profiles.children] as HTMLElement[]).find(
      (candidate) => candidate.dataset.id === id,
    );
  }

  /**
   * Draws the tiles of the accounts that the filter finds: all of them while the field
   * is hidden or empty. Each key belongs to a tile that shows.
   */
  function draw(): void {
    const filtering = showsFilter(requests.view.profiles.length);
    filterBox.hidden = !filtering;
    if (!filtering) {
      filter.value = "";
    }
    if (keysHint !== null) {
      keysHint.textContent = filtering ? t("keysFilterHint") : t("keysHint");
    }
    const found = filterTiles(requests.view.profiles, filter.value);
    profiles.replaceChildren();
    found.forEach((profile, index) => {
      profiles.append(tile(profile, index));
    });
    noMatch.hidden = found.length > 0 || requests.view.profiles.length === 0;
  }

  /**
   * Draws the tiles anew after the filter changed. The focus stays where it was; when it
   * was on a tile that went, it goes to the first one that shows, as Enter in the field
   * does. While no player matches, "No account matches." has it, so that the next key
   * still reaches the field and an Enter there does nothing, least of all "Add account".
   */
  function refilter(): void {
    const before = focusBefore();
    const onNotice = before.element === noMatch;
    draw();
    if ((onNotice || before.id !== null) && !noMatch.hidden) {
      noMatch.focus();
    } else if (onNotice) {
      profiles.querySelector<HTMLElement>(".tile")?.focus();
    } else {
      restoreFocus({ ...before, index: 0 });
    }
  }

  /**
   * Opens the form of "Remember password" of an account again after Autodarts didn't
   * take what it held, with the username but never the password, so that a typo is
   * fixed without typing everything again; the status line says what went wrong.
   */
  function reopenRemember(id: string, username: string): void {
    const item = itemOf(id);
    if (item !== undefined) {
      openRemember(item, username);
    }
  }

  /** Where the focus is before the tiles are drawn anew, to bring it back after. */
  function focusBefore(): FocusBefore {
    const element = document.activeElement;
    const item = element?.closest<HTMLElement>("#profiles > .profile") ?? null;
    if (element === null || item === null) {
      return { element, id: null, index: -1, control: null };
    }
    return {
      element,
      id: item.dataset.id ?? null,
      index: [...profiles.children].indexOf(item),
      control:
        TILE_CONTROLS.find((selector) => element.matches(selector)) ?? null,
    };
  }

  /** The tile of the player who plays, or "Add account" when nobody does. */
  function home(): HTMLElement {
    const active = profiles.querySelector(".profile.active .tile");
    return reachable(active) ? active : addButton;
  }

  /**
   * Gives the focus back after the tiles were drawn anew, so that a keyboard or a
   * screen reader keeps its place: to the same control of the same account, to the
   * account in its place when it was removed, or to a control nearby when that one
   * went away, such as the form after its password was saved.
   */
  function restoreFocus({ element, id, index, control }: FocusBefore): void {
    if (element === null || element === document.body) {
      return;
    }
    if (id === null) {
      if (!reachable(element)) {
        // "Cancel" of adding leads back to "Add account", any other control that went
        // away, such as "Save account", to the player who plays now.
        (element.id === "stop-adding" ? addButton : home()).focus();
      }
      return;
    }
    const items = [...profiles.children] as HTMLElement[];
    const item =
      items.find((candidate) => candidate.dataset.id === id) ??
      items[Math.min(index, items.length - 1)];
    const target = [
      control,
      requests.manage.managing ? ".toggle-remember" : ".tile",
    ]
      .map((selector) =>
        selector === null ? null : (item?.querySelector(selector) ?? null),
      )
      .find((candidate) => reachable(candidate));
    (reachable(target) ? target : home()).focus();
  }

  // The field finds as it is typed into. Enter there picks the first player that shows,
  // the arrow down leads to the tiles, and Esc empties it before it closes anything.
  filter.addEventListener("input", refilter);
  filter.addEventListener("keydown", (event) => {
    const first = profiles.querySelector<HTMLElement>(".tile:not([inert])");
    if (event.key === "Enter" && first !== null) {
      event.preventDefault();
      first.click();
    } else if (event.key === "ArrowDown" && first !== null) {
      event.preventDefault();
      first.focus();
    } else if (event.key === "Escape" && filter.value !== "") {
      event.preventDefault();
      event.stopPropagation();
      filter.value = "";
      refilter();
    }
  });

  if (numbered) {
    document.addEventListener("keydown", (event) => {
      // A key is a player only outside the forms, the open dialogs and the manage mode.
      const typing = event.target instanceof HTMLInputElement;
      if (
        requests.busy ||
        requests.manage.managing ||
        typing ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      ) {
        return;
      }
      if (document.querySelector("dialog[open]") !== null) {
        return;
      }
      // Among many players, a letter goes into the field that finds them, and the
      // keys 1 to 9 pick among the tiles that show.
      const typed = filterBox.hidden
        ? null
        : typedInto(filter.value, event.key);
      if (typed !== null) {
        event.preventDefault();
        filter.value = typed;
        refilter();
        return;
      }
      const tiles = profiles.querySelectorAll<HTMLElement>(".tile");
      const index = tileForKey(event.key, tiles.length);
      const chosen = index === null ? undefined : tiles[index];
      if (chosen !== undefined) {
        event.preventDefault();
        chosen.focus();
        chosen.click();
      }
    });
  }

  return {
    draw,
    keepingFocus(change) {
      const before = focusBefore();
      change();
      restoreFocus(before);
    },
    itemOf,
    reopenRemember,
  };
}
