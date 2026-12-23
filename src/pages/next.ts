/**
 * Who comes on next, above the tiles: the next player in the line at the board, with the
 * button that brings them on, and who of the match before stays on (decisions 0423 and
 * 0428), or the players of the lobby before, whom one tap seats again. "Who's next?" has
 * the taps on the tiles line the players up until "Done".
 */
import type { PlayersView, PlayerView } from "../messages.ts";
import {
  groupToSeat,
  linedUpText,
  type MayStay,
  mayStay,
  type NextStep,
  type NextUp,
  namesOf,
  nextStep,
  nextUp,
  offersLine,
  seated,
} from "../popup-model.ts";
import { find, reachable, t } from "./dom.ts";
import { language } from "./language.ts";
import type { Requests } from "./requests.ts";

/** The part of the page above the tiles. */
export interface Next {
  /** Whether a tap on a tile lines its player up. */
  readonly liningUp: boolean;
  /** Shows who is next in a view, or whom its lobby offers to seat again. */
  draw(view: PlayersView): void;
  /** Lines a player up at the end of the line, or takes them out. */
  lineUp(player: PlayerView, waits: boolean): Promise<void>;
  /** Signs the page out for the sign-in of a player. */
  signOutFor(player: PlayerView): Promise<void>;
}

/** Wires the part above the tiles; `drawTiles` draws them anew, such as to line up. */
export function mountNext(requests: Requests, drawTiles: () => void): Next {
  // The players of the lobby before, and the button that seats them in a new one.
  const groupBox = find("#group");
  const groupNames = find("#group-names");
  // The next player in the line at the board, with the button that brings them on, and
  // "Who's next?", which has the taps on the tiles line the players up until "Done".
  const heading = find("#heading");
  const nextBox = find("#next");
  const nextName = find("#next-name");
  const nextWarning = find("#next-warning");
  const nextBehind = find("#next-behind");
  const playNextButton = find("#play-next");
  const laterButton = find("#later");
  const goneButton = find("#gone");
  const staysBox = find("#stays");
  const staysButtons = find("#stays-buttons");
  const lineButton = find("#line");
  const lineActions = find("#line-actions");
  const emptyLineButton = find("#empty-line");

  // The players of the lobby before whom one tap seats again.
  let group: PlayerView[] = [];
  // Who is next in the line, how they come on, and whether a tap on a tile lines up.
  let next: NextUp | null = null;
  let step: NextStep | null = null;
  let liningUp = false;

  /**
   * Shows who is next at the board, how they come on, and who of the match before may stay
   * on.
   */
  function draw(view: PlayersView): void {
    const { profiles, line } = view;
    group = groupToSeat(view);
    groupBox.hidden = group.length === 0;
    groupNames.textContent = t("groupBefore", namesOf(group, language));
    next = nextUp(view);
    nextBox.hidden = next === null;
    nextName.textContent = next?.next.name ?? "";
    nextWarning.hidden = next?.next.needsSignIn !== true;
    nextBehind.hidden = next === null || next.behind.length === 0;
    laterButton.hidden = nextBehind.hidden;
    nextBehind.textContent = t(
      "nextBehind",
      namesOf(next?.behind ?? [], language),
    );
    step = next === null ? null : nextStep(next, view, t);
    playNextButton.hidden = step === null;
    playNextButton.textContent = step?.text ?? "";
    playNextButton.classList.toggle("quiet", step?.quiet === true);
    drawStays(mayStay(view));
    const offered = offersLine({ profiles, line });
    lineButton.hidden = !offered;
    emptyLineButton.hidden = line.waiting.length === 0;
    if (!offered && liningUp) {
      setLiningUp(false);
    }
  }

  /**
   * Shows the players of whom one may stay on, each as a toggle. While they are the same
   * ones, the buttons stay in the page, and with them the focus.
   */
  function drawStays(players: readonly MayStay[]): void {
    const before = ([...staysButtons.children] as HTMLElement[]).map(
      ({ dataset }) => dataset.id,
    );
    staysBox.hidden = players.length === 0;
    if (before.join() !== players.map(({ player }) => player.id).join()) {
      staysButtons.replaceChildren(...players.map(stayButton));
    }
    players.forEach(({ stays }, index) => {
      staysButtons.children[index]?.setAttribute("aria-pressed", String(stays));
    });
  }

  /** The toggle that has a player stay on for the next match, or go to the end after all. */
  function stayButton({ player: { id, name } }: MayStay): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "link stay";
    button.dataset.id = id;
    button.textContent = name;
    button.setAttribute("aria-label", t("stayAs", name));
    button.addEventListener("click", async () => {
      const stays = button.getAttribute("aria-pressed") !== "true";
      const reply = await requests.send({ action: "stays", id, stays });
      if (reply !== undefined && "ok" in reply && reply.ok) {
        requests.showStatus(stays ? t("staysOn", name) : t("lineOn", name));
      }
    });
    return button;
  }

  /** Has the taps on the tiles line the players up, or bring them on again. */
  function setLiningUp(on: boolean): void {
    liningUp = on;
    document.body.classList.toggle("lining-up", on);
    heading.textContent = on ? t("lineTitle") : t("title");
    lineActions.hidden = !on;
    drawTiles();
  }

  /** Signs the page out for the sign-in of a player, and says who signs in there now. */
  async function signOutFor({ id, name }: PlayerView): Promise<void> {
    requests.showStatus("");
    const reply = await requests.send({ action: "signout", id });
    if (reply !== undefined && "ok" in reply && reply.ok) {
      requests.showStatus(t("signInWaiting", name));
    }
  }

  /** Lines a player up at the end of the line, or takes them out, and says where they stand. */
  async function lineUp(player: PlayerView, waits: boolean): Promise<void> {
    const reply = await requests.send({ action: "line", id: player.id, waits });
    if (reply !== undefined && "ok" in reply && reply.ok) {
      requests.showStatus(linedUpText(player, reply.view.line, t));
    }
  }

  // Brings the next player of the line on, as a tap on their tile does, seats them in the
  // lobby of the page, or has them sign in again first.
  playNextButton.addEventListener("click", () => {
    if (requests.busy || next === null || step === null) {
      return;
    }
    const { id, name } = next.next;
    if (step.kind === "signIn") {
      void signOutFor(next.next);
      return;
    }
    requests.showStatus(
      step.kind === "switch" ? t("switching", name) : t("joining", name),
    );
    void requests.send({ action: step.kind, id }, t("switchSignIn", name));
  });

  // The next player isn't there: they go to the end of the line, and the one after is next.
  laterButton.addEventListener("click", () => {
    if (next !== null) {
      void lineUp(next.next, true);
    }
  });

  // The next player went home, or to the other board: they leave the line, and the one after
  // is next.
  goneButton.addEventListener("click", () => {
    if (next !== null) {
      void lineUp(next.next, false);
    }
  });

  lineButton.addEventListener("click", () => {
    if (requests.busy) {
      return;
    }
    setLiningUp(true);
    requests.showStatus(t("lineHint"));
    document.querySelector<HTMLElement>("#profiles .tile")?.focus();
  });

  find("#line-done").addEventListener("click", () => {
    setLiningUp(false);
    requests.showStatus("");
    (reachable(playNextButton) ? playNextButton : lineButton).focus();
  });

  emptyLineButton.addEventListener("click", async () => {
    const reply = await requests.send({ action: "emptyLine" });
    if (reply !== undefined && "ok" in reply && reply.ok) {
      requests.showStatus(t("lineHint"));
    }
  });

  // Seats the players of the lobby before one after the other, each with their PIN where
  // they have one. The first that doesn't get a seat, such as in a full lobby, ends it:
  // the status line says why, and the tiles who sits there.
  find("#join-group").addEventListener("click", async () => {
    if (requests.busy || requests.manage.managing) {
      return;
    }
    const players = group;
    for (const { id, name } of players) {
      requests.showStatus(t("joining", name));
      const reply = await requests.send(
        { action: "join", id },
        t("switchSignIn", name),
      );
      if (!seated(reply)) {
        return;
      }
    }
    requests.showStatus(t("joinedGroup", namesOf(players, language)));
  });

  return {
    get liningUp() {
      return liningUp;
    },
    draw,
    lineUp,
    signOutFor,
  };
}
