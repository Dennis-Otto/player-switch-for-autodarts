/**
 * The players and their accounts, as the popup and the switcher in the Autodarts page
 * both show them: one module, so the two can't drift apart. It holds no account logic:
 * it asks the service worker for a view and sends it the person's taps. All the
 * thinking happens in the worker, and what the page decides is in `popup-model.ts`. On
 * a page with a lobby, each parked player's tile offers "Join the lobby", which seats
 * that player there while the page plays on (decision 0016), and "Join again" once it
 * says "In the lobby"; a button above the tiles seats the players of the lobby before
 * again, one after the other. "Who's next?" lines the players up for the board with a tap on
 * each tile, and the next of them then stands above the tiles with a button that brings them
 * on (decision 0423), and with the players of the match before, of whom one may stay on, such
 * as the winner (decision 0428). The tile of a player who has to sign in again offers "Sign
 * in now", which signs the page out for that sign-in. On the sign-in page of Autodarts,
 * the tile of each account with a remembered password offers "Fill in sign-in", which has
 * the worker fill in that page (decision 0384). In the venue mode, the worker asks for a
 * PIN before a switch, a join or a change in "Manage accounts"; this module then asks the
 * person, with a number pad for a touch screen, and sends the request again. Below the
 * tile of the player who plays, it offers that player to protect their account with a
 * PIN, or to remove it with that PIN, without the manager (decision 0018).
 */
import type { PlayersView } from "../messages.ts";
import {
  addingText,
  showsEmpty,
  showsFillHint,
  stayText,
} from "../popup-model.ts";
import { find, t, translate } from "./dom.ts";
import { language } from "./language.ts";
import { mountList, type PlayersList } from "./list.ts";
import { mountManage } from "./manage.ts";
import { mountNext } from "./next.ts";
import { createRequests } from "./requests.ts";
import { createTile } from "./tile.ts";

/**
 * Shows the players in the page that loads this module and wires its controls: the
 * list of tiles, "Manage accounts", "Save account", "Add account" and the notice while
 * a new account is being added, with its "Cancel". The page carries the elements of
 * popup.html, with the template of a tile. With `numbered`, each of the first nine tiles
 * shows its key, and the keys 1 to 9 pick a player. From nine saved accounts, a field
 * above the tiles finds a player by name: the keys then count among the tiles that
 * show, and with `numbered`, a letter typed anywhere goes into the field. `onRender`
 * runs each time the players are shown anew, `onFilled` once the sign-in page of
 * Autodarts got the sign-in of an account, and `onStay` at a tap on the tile of the player
 * who plays. With `asks`, the players opened by themselves, to ask who plays (`ask.ts`).
 */
export function mountPlayers({
  numbered = false,
  onRender = () => {},
  onFilled = () => {},
  onStay = () => {},
  asks = false,
}: {
  numbered?: boolean;
  onRender?: () => void;
  onFilled?: () => void;
  onStay?: () => void;
  asks?: boolean;
} = {}): void {
  const unsaved = find("#unsaved");
  const updateHint = find("#update-hint");
  // What the popup says on the sign-in page of Autodarts while no account remembers a
  // password; only the popup has it: the switcher is in an Autodarts page.
  const fillHint = document.querySelector<HTMLElement>("#fill-hint");
  // "Open Autodarts", which only the popup has: the switcher is in an Autodarts page.
  const openPageButton = document.querySelector<HTMLElement>("#open-page");
  const adding = find("#adding");
  const addingWords = find("#adding p");

  // Each part gets the ones that it needs; a part that comes later is asked by its name.
  const requests = createRequests({ render, itemOf: (id) => list.itemOf(id) });
  const next = mountNext(requests, () => list.draw());
  const list: PlayersList = mountList({
    requests,
    tile: createTile({
      requests,
      next,
      numbered,
      onFilled,
      onStay,
      reopen: (id, username) => list.reopenRemember(id, username),
    }),
    numbered,
  });
  const showManage = mountManage(requests);

  function render(view: PlayersView): void {
    list.keepingFocus(() => {
      next.draw(view);
      list.draw();
      unsaved.hidden = !view.unsaved;
      adding.hidden = !view.adding;
      addingWords.textContent = addingText(view, t);
      updateHint.hidden = !view.updateHint;
      if (fillHint !== null) {
        fillHint.hidden = !showsFillHint(view);
      }
      showManage();
      const { problem, status } = requests.says();
      if (showsEmpty(view, problem, status)) {
        requests.showStatus(t("empty"));
      }
    });
    onRender();
  }

  find("#adopt").addEventListener("click", () => {
    if (requests.busy) {
      return;
    }
    requests.showStatus("");
    void requests.send({ action: "adopt" });
  });

  openPageButton?.addEventListener("click", () => {
    if (requests.busy) {
      return;
    }
    requests.showStatus("");
    void requests.send({ action: "openPage" });
  });

  // The page signs out, and the account that signs in next is saved by itself: the
  // notice of #adding says so, as long as the extension waits for it.
  find("#add").addEventListener("click", () => {
    if (requests.busy) {
      return;
    }
    requests.showStatus("");
    void requests.send({ action: "signout" });
  });

  find("#stop-adding").addEventListener("click", () => {
    if (requests.busy) {
      return;
    }
    void requests.send({ action: "stopAdding" });
  });

  document.documentElement.lang = language;
  translate(document);
  if (asks) {
    void requests.send({ action: "view", byItself: true }).then(() => {
      const { problem, status } = requests.says();
      const stay = stayText(requests.view, t);
      if (problem === "" && status === "" && stay !== null) {
        requests.showStatus(stay);
      }
    });
  } else {
    void requests.send({ action: "view" });
  }
}
