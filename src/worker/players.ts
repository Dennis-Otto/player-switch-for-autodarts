/**
 * The requests of the popup and the switcher: runs each one (`actions.ts`), notes how it
 * ended in the ring of events, and answers with the players as they are after it.
 */
import { requestNote } from "../diagnostics.ts";
import { suggestsUpdate } from "../health.ts";
import { NO_LINE } from "../line.ts";
import type {
  Failure,
  Outcome,
  PlayersReply,
  PlayersRequest,
  PlayersView,
} from "../messages.ts";
import { lobbyOf } from "../page.ts";
import { EMPTY, inOrder, toView } from "../state.ts";
import { UnknownStateError } from "../storage.ts";
import { readView } from "../switch.ts";
import { NoPageError } from "../tabs.ts";
import { ownRemovalPin, protectsItself, withPins } from "../venue.ts";
import { runAction } from "./actions.ts";
import type { Context } from "./context.ts";
import type { LineRecord } from "./line.ts";
import type { Pins } from "./pins.ts";
import { type RequestTab, signInTab } from "./request-tab.ts";
import type { SeatRecord } from "./seats.ts";

/** Answers a request of the popup or the switcher, for the tab that it is for. */
export function createPlayers(
  context: Context,
  pins: Pins,
  seats: SeatRecord,
  line: LineRecord,
): (message: PlayersRequest, tab: RequestTab) => Promise<PlayersReply> {
  const { journal, logFailure } = context;

  /**
   * The lobby that the Autodarts tab of a request shows, with the accounts that the
   * extension seated there and in the one before, or null when the tab shows none.
   */
  async function lobbyView(tab: RequestTab): Promise<PlayersView["lobby"]> {
    const lobby = lobbyOf((await tab)?.url);
    return lobby === null ? null : seats.of(lobby);
  }

  /**
   * The view of the popup: whether it should suggest an update of the extension, and
   * the lobby that the tab shows, with the accounts seated there.
   */
  async function popupView(tab: RequestTab): Promise<PlayersView> {
    const [view, health, venue, lobby, settings, signIn, signingIn] =
      await Promise.all([
        readView(context.pageOf((await tab)?.id)),
        context.loadHealth(),
        context.loadVenue(),
        lobbyView(tab),
        context.loadSettings(),
        signInTab(context),
        // The notice names nobody when this can't be read.
        context.signingIn().catch(() => null),
      ]);
    const playingNow = view.profiles.find((profile) => profile.active);
    return {
      ...view,
      // Which accounts ask for a PIN, and whether "Manage accounts" does: never a hash.
      // The tiles come in the order that the options page sets.
      profiles: withPins(inOrder(view.profiles, settings.order), venue),
      venue: {
        manager: venue.manager !== null,
        protectable:
          playingNow !== undefined &&
          protectsItself(venue, playingNow.id, playingNow.id)
            ? playingNow.id
            : null,
        removable:
          playingNow !== undefined &&
          ownRemovalPin(venue, playingNow.id) !== null
            ? playingNow.id
            : null,
      },
      updateHint: suggestsUpdate(health, view.profiles),
      lobby,
      addingFor: view.adding
        ? (view.profiles.find(({ id }) => id === signingIn)?.name ?? null)
        : null,
      signIn: signIn !== null,
      line: await line.of(view.profiles),
    };
  }

  /** The view of the popup after a failure: with no account when the accounts can't be read. */
  function viewAfter(tab: RequestTab): Promise<PlayersView> {
    return popupView(tab).catch(() => ({
      ...toView(EMPTY, false, 0),
      profiles: [],
      venue: { manager: false, protectable: null, removable: null },
      updateHint: false,
      lobby: null,
      addingFor: null,
      signIn: false,
      line: NO_LINE,
    }));
  }

  async function handlePopup(
    message: PlayersRequest,
    tab: RequestTab,
  ): Promise<PlayersReply> {
    try {
      const result = await runAction(
        { context, pins, seats, line, tab },
        message,
      );
      noteRequest(message, result);
      // The diagnostics go out also when the accounts can't be read, which they report.
      const view =
        message.action === "diagnostics"
          ? await viewAfter(tab)
          : await popupView(tab);
      return { ...result, view };
    } catch (error) {
      if (error instanceof NoPageError) {
        noteRequest(message, { error: "noPage" });
        return { error: "noPage", page: false, view: await viewAfter(tab) };
      }
      if (error instanceof UnknownStateError) {
        // The accounts of a newer version stay as they are, and the popup says why.
        noteRequest(message, { error: "unknownFormat" });
        return { error: "unknownFormat", view: await viewAfter(tab) };
      }
      logFailure(`the request "${message.action}"`)(error);
      noteRequest(message, { error: "error" });
      return { error: "error", view: await viewAfter(tab) };
    }
  }

  /** Notes how a request of the popup ended in the ring of events, if it is one to note. */
  function noteRequest(
    message: PlayersRequest,
    outcome: Outcome | { readonly error: Failure },
  ): void {
    const note = requestNote(message.action, outcome);
    if (note !== null) {
      void journal.note(note);
    }
  }

  return handlePopup;
}
