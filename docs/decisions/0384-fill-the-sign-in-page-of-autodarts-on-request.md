# Fill in the sign-in page of Autodarts on request, with activeTab

- Status: accepted
- Date: 2026-12-14

## Context

Apps around Autodarts link themselves to an account with a code: darts-caller, which
Darts-Hub starts, asks from time to time to be linked again and opens the sign-in page
of Autodarts, `https://auth.autodarts.io/login?next=/link?user_code=…`. That page
signs in anew even while Autodarts Play plays signed in on the display, and a board
display often has a touch screen and no keyboard, where a long password is hard to
type. The extension already remembers the username and the password of an account
that its player chose to remember (decision 0006 seals them), and it signs that account
back in with them by itself.

The page is an app of React on a host that the extension has no access to. Its form
has two fields with the `autocomplete` tokens `username` and `current-password`, which
password managers rely on, and it sends what is typed to the same sign-in service,
`api.autodarts.com/auth/v1/login`, that the extension signs in with. After the sign-in,
the page goes on to the address in `next`, where the person confirms the link of the
device.

A new host permission for `auth.autodarts.io` would show a new warning, and Chrome
disables an installed extension after an update that asks for one until someone accepts
it, which a board display in kiosk mode doesn't do (`store/permissions.json`).

Dennis asked for the feature on 2026-12-14: a click on the icon of the extension on that
page, and a tap on "Fill in sign-in" below a player, fills in the form and signs in.

## Options

1. **Leave it to the keyboard.** Nothing changes, and the person types the password on
   the screen keyboard, or links the device from another computer.
2. **A content script on auth.autodarts.io.** It would fill in the page as it opens,
   or offer a button on it. It needs the host permission with its warning at the
   update, and the password would have to reach a script that runs in every load of
   the page, before anybody asked for it.
3. **activeTab, and the fill in the service worker.** With `activeTab`, Chrome lets the
   extension see the address of the tab in front and run its code there, only after a
   click on its icon, and only until that tab goes elsewhere. The popup asks the worker
   for the tab in front; on the sign-in page, the tile of each player with a remembered
   password offers "Fill in sign-in". A tap sends the id of the account to the worker,
   which runs its own function in that tab with the username and the password.

## Decision

Option 3. `activeTab` shows no warning at the install or at an update, so the update
keeps running on every display, and Edge and Firefox know it the same way.

- **The popup sees no password.** It sends only the id of the account, and the answer
  names the player, never the password; the password goes from the worker into the page
  alone, as an argument of the function that `scripting.executeScript` runs.
- **Only the sign-in page.** The worker checks the address of the tab in front again
  before it runs anything (`https://auth.autodarts.io/login`, `src/signin.ts`), and the
  function checks the address of its document once more, so a page that went elsewhere
  between the tap and the fill gets nothing. The switcher never offers the fill: the
  tab in front is the Autodarts page then.
- **Only on request.** Nothing happens without the click on the icon and the tap on a
  tile, and in the venue mode a player with a PIN types it first (decision 0008).
- **As a person types.** The function finds the fields by their `autocomplete` tokens,
  sets their values with the events `input` and `change` that React listens for, and
  sends the form with `requestSubmit()`, so the page signs in with its own code. It
  never confirms the link of the device: the person does that on the next page.
- **What the popup says.** It closes after a fill. When the page shows no such form, as
  after a new build of Autodarts, it says so and asks to sign in by hand; when no player
  remembers a password, it says how to remember one.

## Consequences

- The manifest asks for `activeTab`; `store/permissions.json`, every store listing and
  the privacy policy say why, and the changelog says that the update asks for it.
- The tests cover the checks of the address and the fill on a page of happy-dom
  (`test/signin.test.ts`), the worker on the fake browser, and the whole way in Chromium
  against a fake sign-in page (`test/e2e/signin.spec.ts`), with a click on the icon over
  the DevTools protocol. The oldest Chrome that the manifest allows, 140, has no command
  for that click yet: there the end-to-end test checks only that the extension can't
  see the page before a click, and skips the rest with the version in the reason.
- A new build of the sign-in page may drop the `autocomplete` tokens. The popup then
  says that it found no form, and nothing else breaks.
