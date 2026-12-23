/**
 * The tile of an account in the popup and the switcher, with the buttons below it and its
 * menu in "Manage accounts": what each shows comes from `tileOf` of `popup-model.ts`, and
 * each tap goes to the service worker (`requests.ts`).
 */
import type { PlayerView } from "../messages.ts";
import { initialOf } from "../page.ts";
import { filledIn, rememberRefused, tileOf } from "../popup-model.ts";
import { choosePin, confirmDialog } from "./dialogs.ts";
import { find, t, translate } from "./dom.ts";
import { language } from "./language.ts";
import type { Next } from "./next.ts";
import type { Requests } from "./requests.ts";
import { helpHref } from "./support.ts";

/** Asks whether to remove an account, which also ends its session at Autodarts. */
function confirmRemoval(profile: PlayerView): Promise<boolean> {
  return confirmDialog({
    title: t("remove"),
    text: t("removeConfirm", profile.name),
    confirm: t("remove"),
    cancel: t("cancel"),
  });
}

/** A small mark on the tile of an account that asks for a PIN: a lock and the word. */
function pinMark(): HTMLSpanElement {
  const mark = document.createElement("span");
  mark.className = "pin-mark";
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute(
    "d",
    "M5 7V5a3 3 0 0 1 6 0v2h.5A1.5 1.5 0 0 1 13 8.5v5a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 13.5v-5A1.5 1.5 0 0 1 4.5 7H5Zm1.5 0h3V5a1.5 1.5 0 0 0-3 0v2Z",
  );
  svg.append(path);
  const word = document.createElement("span");
  word.textContent = t("pinLabel");
  mark.append(svg, word);
  return mark;
}

/** Shows what is typed into the password of a form of "Remember password", or hides it. */
function showPassword(form: HTMLFormElement, shown: boolean): void {
  find<HTMLInputElement>(".cred-password", form).type = shown
    ? "text"
    : "password";
  find(".show-password", form).setAttribute("aria-pressed", String(shown));
}

/**
 * Opens the form of "Remember password" in the entry of an account, with a username in
 * it: only the password is left to type, which is work enough on a touch screen.
 */
export function openRemember(item: HTMLElement, username: string): void {
  const form = find<HTMLFormElement>(".remember", item);
  form.hidden = false;
  find(".toggle-remember", item).setAttribute("aria-expanded", "true");
  find<HTMLInputElement>(".cred-username", form).value = username;
  find(".cred-password", form).focus();
}

/**
 * Closes the form of "Remember password" in the entry of an account and forgets what was
 * typed into it, so that the next person at a shared display finds no password there.
 */
export function closeRemember(item: HTMLElement): void {
  const form = find<HTMLFormElement>(".remember", item);
  form.hidden = true;
  form.reset();
  showPassword(form, false);
  // The toggle of an account that remembers its password opens no form.
  const toggle = find(".toggle-remember", item);
  if (toggle.hasAttribute("aria-expanded")) {
    toggle.setAttribute("aria-expanded", "false");
  }
}

/** The picture of an account, or its initial when Autodarts has no picture of it. */
function avatarOf(profile: PlayerView, image: HTMLImageElement): void {
  const initial = document.createElement("span");
  initial.className = "avatar initial";
  initial.textContent = initialOf(profile);
  if (profile.picture === null) {
    image.replaceWith(initial);
    return;
  }
  image.src = profile.picture;
  // A picture that doesn't load shows the initial as well.
  image.addEventListener("error", () => image.replaceWith(initial), {
    once: true,
  });
}

/**
 * Draws the tile of an account, the `index`-th of those that show. `reopen` opens the form
 * of "Remember password" of an account again, in the tile that stands there then.
 */
export function createTile({
  requests,
  next,
  numbered,
  onFilled,
  reopen,
}: {
  requests: Requests;
  next: Next;
  numbered: boolean;
  onFilled: () => void;
  reopen: (id: string, username: string) => void;
}): (profile: PlayerView, index: number) => HTMLElement {
  const template = find<HTMLTemplateElement>("#profile-template");

  function tile(profile: PlayerView, index: number): HTMLElement {
    const node = (template.content.firstElementChild as HTMLElement).cloneNode(
      true,
    ) as HTMLElement;
    const { lobby, venue, signIn, line } = requests.view;
    const view = tileOf(profile, index, {
      numbered,
      now: Date.now(),
      language,
      t,
      lobby,
      venue,
      signIn,
      line,
      liningUp: next.liningUp,
    });
    node.classList.toggle("active", profile.active);
    node.classList.toggle("in-line", view.inLine === true);
    node.dataset.id = profile.id;
    translate(node);

    const button = find<HTMLButtonElement>(".tile", node);
    // The tile of the player who plays is the current one: a tap on it changes nothing.
    // While the accounts are managed, a tap on a tile changes nothing either, so the
    // tiles step aside, and the actions below each one carry its name.
    if (profile.active) {
      button.setAttribute("aria-current", "true");
    }
    // While the players line up, a tile is a toggle: pressed for a player in the line.
    if (view.inLine !== null) {
      button.setAttribute("aria-pressed", String(view.inLine));
    }
    button.inert = requests.manage.managing;
    avatarOf(profile, find<HTMLImageElement>(".avatar", node));
    find(".name", node).textContent = profile.name;
    find(".username", node).textContent = profile.username;
    if (view.key !== null) {
      const key = document.createElement("kbd");
      key.className = "key";
      key.textContent = view.key;
      key.setAttribute("aria-hidden", "true");
      button.prepend(key);
      button.setAttribute("aria-keyshortcuts", view.key);
    }

    const chip = find(".chip", node);
    if (profile.pin) {
      chip.before(pinMark());
    }
    if (view.chip !== null) {
      chip.textContent = view.chip.text;
      chip.classList.add(view.chip.kind);
      chip.hidden = false;
    }

    // "No board shared" shows only where the answers of Autodarts prove that no saved
    // account shares a board with this one, and leads to the help on sharing one.
    const missing = find<HTMLAnchorElement>(".unshared", node);
    missing.hidden = view.unshared === null;
    if (view.unshared !== null) {
      missing.href = helpHref("board-not-shared");
      missing.textContent = view.unshared.text;
      missing.setAttribute("aria-label", view.unshared.label);
    }

    // "Join the lobby" seats the player in the lobby that the page shows, and the page
    // plays on with the player who plays there; "Join again", below a tile that says
    // "In the lobby", seats a player whom the host took out since. Its name says whose
    // seat it is, as the tiles show the same words for every player.
    const join = find<HTMLButtonElement>(".join", node);
    join.hidden = view.join === null;
    if (view.join !== null) {
      join.textContent = view.join.text;
      join.setAttribute("aria-label", view.join.label);
      join.classList.toggle("again", view.join.again);
    }
    join.addEventListener("click", () => {
      if (requests.busy || requests.manage.managing) {
        return;
      }
      requests.showStatus(t("joining", profile.name));
      void requests.send(
        { action: "join", id: profile.id },
        t("switchSignIn", profile.name),
      );
    });

    // "Fill in sign-in" fills in the sign-in page of Autodarts in the tab in front with
    // the remembered sign-in of the account; the worker opens the password, which never
    // reaches this page. Once the page got it, the popup closes, so the page shows.
    const fill = find<HTMLButtonElement>(".fill", node);
    fill.hidden = view.fill === null;
    if (view.fill !== null) {
      fill.textContent = view.fill.text;
      fill.setAttribute("aria-label", view.fill.label);
    }
    fill.addEventListener("click", async () => {
      if (requests.busy || requests.manage.managing) {
        return;
      }
      requests.showStatus(t("filling", profile.name));
      const reply = await requests.send({ action: "fill", id: profile.id });
      if (filledIn(reply)) {
        onFilled();
      }
    });

    // "Sign in now" signs the page out, as "Add account" does, which parks the player
    // there: the sign-in of this player that follows on Autodarts is saved by itself.
    const signInNow = find<HTMLButtonElement>(".sign-in", node);
    signInNow.hidden = view.signInNow === null;
    if (view.signInNow !== null) {
      signInNow.textContent = view.signInNow.text;
      signInNow.setAttribute("aria-label", view.signInNow.label);
    }
    signInNow.addEventListener("click", () => {
      if (!requests.busy && !requests.manage.managing) {
        void next.signOutFor(profile);
      }
    });

    // At a display with a manager PIN, the player who plays looks after their own
    // account: "Protect with a PIN" gives it a first PIN, asked twice, and "Remove my
    // account", once it has one, removes it after a yes and that PIN.
    const own = find<HTMLButtonElement>(".own", node);
    own.hidden = view.own === null;
    if (view.own !== null) {
      own.textContent = view.own.text;
      own.setAttribute("aria-label", view.own.label);
      own.classList.toggle("danger", view.own.kind === "remove");
    }
    own.addEventListener("click", async () => {
      if (requests.busy || requests.manage.managing || view.own === null) {
        return;
      }
      if (view.own.kind === "protect") {
        const newPin = await choosePin(t("newPinFor", profile.name));
        if (newPin !== null) {
          void requests.send({ action: "protect", id: profile.id, newPin });
        }
        return;
      }
      if (await confirmRemoval(profile)) {
        void requests.send({ action: "removeAccount", id: profile.id });
      }
    });

    const menu = find(".menu", node);
    menu.hidden = !requests.manage.managing;
    menu.setAttribute("aria-label", profile.name);

    // Shows in the manage view when the account last played, which says who can go, and
    // that the renewal of a parked session works, or since when it fails, while the
    // extension keeps trying.
    if (view.played !== null) {
      const played = find(".played", node);
      played.textContent = view.played;
      played.hidden = false;
    }
    if (view.renewed !== null) {
      const renewed = find(".renewed", node);
      renewed.textContent = view.renewed;
      renewed.hidden = false;
    }
    if (view.failing !== null) {
      const failing = find(".renewal-failing", node);
      failing.textContent = view.failing;
      failing.hidden = false;
    }

    button.addEventListener("click", () => {
      if (view.inLine !== null) {
        void next.lineUp(profile, !view.inLine);
        return;
      }
      if (requests.busy || requests.manage.managing || profile.active) {
        return;
      }
      requests.showStatus(t("switching", profile.name));
      void requests.send(
        { action: "switch", id: profile.id },
        t("switchSignIn", profile.name),
      );
    });

    const form = find<HTMLFormElement>(".remember", node);
    const toggle = find(".toggle-remember", node);
    toggle.textContent = view.toggle;
    if (!profile.remembersPassword) {
      toggle.setAttribute("aria-expanded", "false");
    }
    toggle.addEventListener("click", () => {
      if (requests.busy) {
        return;
      }
      if (profile.remembersPassword) {
        void requests.send({ action: "forgetPassword", id: profile.id });
      } else if (form.hidden) {
        openRemember(node, profile.username);
      } else {
        closeRemember(node);
      }
    });

    // On a touch screen, a password is typed on an on-screen keyboard, where a slip of
    // the finger is easy: a tap shows what is in the field.
    const show = find(".show-password", form);
    show.addEventListener("click", () => {
      showPassword(form, show.getAttribute("aria-pressed") !== "true");
    });

    find(".cancel-remember", node).addEventListener("click", () => {
      closeRemember(node);
      toggle.focus();
    });

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const name = find<HTMLInputElement>(".cred-username", form);
      const username = name.value.trim();
      const password = find<HTMLInputElement>(".cred-password", form).value;
      // The browser asks for a field that is empty; a username of blanks is one too.
      name.value = username;
      if (!form.reportValidity()) {
        return;
      }
      showPassword(form, false);
      void requests
        .send({
          action: "remember",
          id: profile.id,
          username,
          password,
        })
        .then((reply) => {
          if (rememberRefused(reply)) {
            reopen(profile.id, username);
          }
        });
    });

    find(".remove", node).addEventListener("click", async () => {
      if (requests.busy) {
        return;
      }
      if (await confirmRemoval(profile)) {
        void requests.send({ action: "removeAccount", id: profile.id });
      }
    });

    return node;
  }

  return tile;
}
