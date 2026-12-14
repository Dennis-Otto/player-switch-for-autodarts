/**
 * The sign-in page of Autodarts, which the popup fills in for a player with the username
 * and the password that the extension remembers for their account (decision 0384).
 * Darts-Hub, darts-caller and other apps send a person there to link a device with a
 * code, and on a touch display without a keyboard a long password is hard to type.
 *
 * The extension asks for no access to the sign-in page: the browser grants it for the
 * tab in front, and only for that tab, while the person opens the popup there
 * (`activeTab`), and the address of the tab says whether it is the sign-in page. Only
 * then does a tile offer "Fill in sign-in", and only the service worker opens the
 * password: it runs `fillSignIn` in that tab, which checks the address of the page once
 * more, fills in the two fields and sends the form, as a person would type and tap.
 * Autodarts then signs in as it does after a person typed, and the page goes on to
 * where it was sent from, such as the link of a device, which the person confirms there.
 */
import { SIGN_IN_FIELDS, SIGN_IN_ORIGIN, SIGN_IN_PATH } from "./autodarts.ts";

/** Where the form is, and the `autocomplete` tokens of its two fields: an argument of `fillSignIn`. */
export interface SignInForm {
  readonly origin: string;
  readonly path: string;
  readonly username: string;
  readonly password: string;
}

/** The form of the sign-in page of Autodarts, as `autodarts.ts` describes it. */
export const SIGN_IN_FORM: SignInForm = {
  origin: SIGN_IN_ORIGIN,
  path: SIGN_IN_PATH,
  ...SIGN_IN_FIELDS,
};

/** A path without the slash at its end, which the router of the page takes as well. */
function withoutSlash(path: string): string {
  return path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
}

/** Whether an address, as the browser reports it of a tab, is the sign-in page of Autodarts. */
export function isSignInPage(url: string | undefined): boolean {
  if (url === undefined || !URL.canParse(url)) {
    return false;
  }
  const parsed = new URL(url);
  return (
    parsed.origin === SIGN_IN_ORIGIN &&
    withoutSlash(parsed.pathname) === SIGN_IN_PATH
  );
}

/**
 * How `fillSignIn` ended: it filled in the form and sent it ("sent"), the tab no longer
 * shows the sign-in page ("elsewhere"), or the page holds no form with the two fields
 * ("noForm"), such as after Autodarts changed it.
 */
export type FillResult = "sent" | "elsewhere" | "noForm";

/**
 * Fills in the sign-in form of the page that it runs in, and sends it. The browser runs
 * it in the tab through `scripting.executeScript`, in the world of the extension: it
 * takes the source of this function alone, so it uses nothing but its arguments,
 * `document` and `Event`, and repeats the trim of `withoutSlash` for that reason.
 *
 * It looks at the address of the page itself, as the tab may have gone elsewhere since
 * the worker looked: a password goes into no other page. It finds the password field
 * by its `autocomplete` token, and the username field in the same form. Each value
 * goes in as typing puts it, with the events `input` and `change`, which the code of
 * the page listens to; the page of Autodarts is a React app that reads the fields only
 * from these events. Then the form is sent as with a tap on its button, and the page
 * signs in as it does after a person typed.
 */
export function fillSignIn(
  form: SignInForm,
  username: string,
  password: string,
): FillResult {
  const { origin, pathname } = document.location;
  const path =
    pathname.length > 1 && pathname.endsWith("/")
      ? pathname.slice(0, -1)
      : pathname;
  if (origin !== form.origin || path !== form.path) {
    return "elsewhere";
  }
  const secret = document.querySelector<HTMLInputElement>(
    `input[autocomplete~="${form.password}"]`,
  );
  const owner = secret?.form ?? null;
  const name =
    owner?.querySelector<HTMLInputElement>(
      `input[autocomplete~="${form.username}"]`,
    ) ?? null;
  if (secret === null || owner === null || name === null) {
    return "noForm";
  }
  const type = (field: HTMLInputElement, value: string): void => {
    field.value = value;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
  };
  type(name, username);
  type(secret, password);
  owner.requestSubmit();
  return "sent";
}
