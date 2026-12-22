/**
 * The requests of the options page for the venue mode, and what the page shows of it:
 * which PINs are set, never a hash of one.
 */
import type {
  VenueOutcome,
  VenueReply,
  VenueRequest,
  VenueStatus,
} from "../messages.ts";
import { readView } from "../switch.ts";
import {
  currentPinFor,
  forgetGuest,
  setGuestDays,
  setIdle,
  setManagerPin,
  setPlayerPin,
  withPins,
} from "../venue.ts";
import type { BreakReturn } from "./break.ts";
import type { Context } from "./context.ts";
import { newPin, type Pins } from "./pins.ts";

/** Answers a request of the options page for the venue mode. */
export function createVenueRequests(
  context: Context,
  pins: Pins,
  breaks: BreakReturn,
): (message: VenueRequest) => Promise<VenueReply> {
  const { platform, loadVenue, changeVenue, anyPage, logFailure } = context;

  /** What the options page shows of the venue mode: never a hash of a PIN. */
  async function venueStatus(): Promise<VenueStatus> {
    const [venue, view] = await Promise.all([loadVenue(), readView(anyPage())]);
    return {
      manager: venue.manager !== null,
      idleMinutes: venue.idleMinutes,
      house: venue.house,
      guestDays: venue.guestDays,
      accounts: withPins(view.profiles, venue).map(
        ({ id, name, username, pin }) => ({
          id,
          name,
          username,
          pin,
          guest: venue.guests.includes(id),
        }),
      ),
    };
  }

  /**
   * The requests of the options page for the venue mode. Each one other than "status"
   * needs the manager PIN while one is set, also the one that changes it. A change of a
   * PIN that an account has needs that PIN as well, unless the manager PIN set it.
   */
  async function runVenue(message: VenueRequest): Promise<VenueOutcome> {
    if (message.action !== "status") {
      const refused = await pins.refuse(
        (await loadVenue()).manager,
        message.managerPin,
        "manager",
      );
      if (refused !== null) {
        return refused;
      }
    }
    switch (message.action) {
      case "managerPin": {
        const pin = await newPin(message.pin);
        if (pin === undefined) {
          return { ok: false, reason: "invalid" };
        }
        await changeVenue((venue) => setManagerPin(venue, pin));
        return { ok: true };
      }
      case "playerPin": {
        const { id } = message;
        // A PIN that the account has changes only with itself, unless the manager PIN
        // set it (decision 0019): a player PIN holds without a manager PIN, too.
        const refused = await pins.refuse(
          currentPinFor(await loadVenue(), id),
          message.currentPin,
          "player",
        );
        if (refused !== null) {
          return refused;
        }
        const pin = await newPin(message.pin);
        const { profiles } = await readView(anyPage());
        // Only a saved account gets a PIN.
        if (
          pin === undefined ||
          !profiles.some((profile) => profile.id === id)
        ) {
          return { ok: false, reason: "invalid" };
        }
        // The manager takes the account on: its player gives it no PIN by themselves now.
        await changeVenue((venue) =>
          forgetGuest(setPlayerPin(venue, id, pin), id),
        );
        return { ok: true };
      }
      case "idle": {
        const { minutes, house } = message;
        // The break counts from now, not from an input before the return was turned on.
        await breaks.noteActivity();
        await changeVenue((venue) => setIdle(venue, minutes, house));
        return { ok: true };
      }
      case "guestDays":
        await changeVenue((venue) =>
          setGuestDays(venue, message.days, platform.now()),
        );
        return { ok: true };
      case "keepGuest":
        await changeVenue((venue) => forgetGuest(venue, message.id));
        return { ok: true };
      default:
        // "status", and "unlock", with which the options page opens.
        return { ok: true };
    }
  }

  async function handleVenue(message: VenueRequest): Promise<VenueReply> {
    try {
      const result = await runVenue(message);
      return { ...result, status: await venueStatus() };
    } catch (error) {
      logFailure(`the venue request "${message.action}"`)(error);
      return { error: "error", status: await venueStatus().catch(() => null) };
    }
  }

  return handleVenue;
}
