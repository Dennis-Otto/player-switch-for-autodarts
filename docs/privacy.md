# Privacy policy

Player Switch for Autodarts is a browser extension that lets several people share
one display and switch between their Autodarts accounts. This policy explains what
it handles. It is short because the extension collects almost nothing.

## What it stores, and where

Everything the extension keeps stays in the browser on your own computer, in the
extension's local storage (`chrome.storage.local`). It is never sent to the
developer or to any third party. Only the extension itself can read it, not the
Autodarts page, and not the script that the extension runs in that page. Firefox
can't keep the storage from that script, which reads nothing from it but could, and
would find the tokens and passwords there only encrypted
([security design](security.md#firefox)).

- **An Autodarts session token for each saved account**, so an account can play
  again without signing in. The extension renews these tokens with Autodarts.
- **A username and password, only for accounts where you turn on "Remember
  password."** It is stored so the extension can sign that account in again if its
  token stops working. As you save it, the extension signs in with it once, to
  check that Autodarts takes it for that account. It is off by default, and you can
  remove it at any time.
- **A key that encrypts the tokens and passwords,** in the extension's own database
  in the browser (IndexedDB). The tokens and passwords are stored only encrypted,
  never in plain text, and the browser never hands out the key, not even to the
  extension. If the key is lost, for example because the data of the extension was
  cleared, the accounts sign in again once and the remembered passwords are
  forgotten. The [security design](security.md#sealed-tokens-and-passwords) has
  the details.
- **The settings of the button on the Autodarts page:** whether it shows, and in
  which corner, and the order of the tiles.
- **When each saved account last played,** so that the tiles can show the account
  that played last first, and **Manage accounts** says when it was.
- **The last 50 events of the extension, for a bug report:** the time of each
  switch, join, save and renewal and of each request to Autodarts that failed, how
  it ended and its HTTP status. Never a name, a username, a password, a token, the
  id of an account or an address. They leave the browser only when you choose
  **Copy diagnostics** and paste the copy somewhere yourself, such as into a bug
  report.
- **Only in the venue mode for a club or pub, once you turn it on:** a salted hash of
  the manager PIN and of each player's PIN, never a PIN itself, the length of the
  break and the house account, which accounts are those of guests, and after how many
  days without a game they leave.
- **Only while something happens after a break,** the return of the venue mode or the
  question who's playing, and only while the browser runs: the time of the last tap,
  click, scroll or key on the Autodarts page, never where or what it was, and since
  when the page asks who plays or says that the display returns. The browser forgets
  them, and the count of wrong PINs, as it closes.
- **Whom the boards of each saved account are shared with,** as Autodarts last
  answered for that account: the id of each board that it owns or that is shared
  with it, the id of its owner and the ids of the accounts that the owner shares it
  with. Never the name of a board, its address or the name of another account. It
  is there only for the hint **No board shared** on a tile, and it goes with the
  account.
- **Who joined which lobby from this display,** while the browser runs: the ids of
  the last few lobbies, of the saved accounts that the extension seated in each and of
  the one that played on the page then, so that their tiles say "In the lobby" and the
  next lobby offers to seat them again. No token and no name; the browser forgets
  it as it closes.
- **Who waits for the board,** once the players line up: the ids of the saved accounts
  in the line, in their order, of those who came on last and of those who stay on. No
  token and no name; it ends after eight hours without a change, and is deleted when the
  players open the next time after that.
- **The time of the last renewal**, and whether Autodarts turned every account
  away in it, so the extension can catch up after the computer was off and tell you
  when it may need an update.
- **Until when a new account is being added**, for ten minutes after "Add account"
  or the install, so that the next sign-in on Autodarts is saved by itself.
- **Only after going back to an older version of the extension: a copy of the
  saved accounts** that the newer version stored in a format the older one can't
  read, so that they can't get lost. It is deleted as soon as a version that reads
  them runs again, and when you remove the extension.

## Where data is sent

The extension talks to Autodarts (`api.autodarts.com` and
`play.autodarts.com`), over HTTPS, to sign in, renew a session, move the session
between accounts, seat a saved player in the lobby that the display shows and read
whom the boards of a saved account are shared with — the same requests the Autodarts
website itself makes. The popup
and the switcher also show each player's picture from the address Autodarts gives
for it, as the Autodarts website does. The extension opens no other connection,
contacts no analytics or tracking service, and the developer receives no data from it.
Its content security policy lets it connect to `api.autodarts.com` alone, so the
browser itself blocks any other connection.

Firefox lists on the add-on's page in `about:addons` that it sends *authentication
information*. That is, in every browser:

- **To the sign-in service of Autodarts:** the session tokens, and the username and
  password of an account whose password you remember, as described above.
- **To the game service of Autodarts, on the same host,** when a saved player joins the
  lobby on the display: a fresh access token of that account, with the username and the
  id of the account, which Autodarts knows already.
- **To the board service of Autodarts, on the same host,** each time an account is saved
  or its session renewed: the access token of that renewal. It answers with the boards
  of that account, as for the page **My Boards** of the Autodarts website.
- **Into the sign-in page of Autodarts, `auth.autodarts.io`,** only when you click the
  icon of the extension there and tap **Fill in sign-in** below a player: the remembered
  username and password of that player. The extension types them into the form of that
  page and sends it, and the page sends them to the sign-in service of Autodarts, as when
  you type them yourself.

They go nowhere else.

The developer declares the same data to the Chrome Web Store, as
*Authentication information* in the privacy practices of the extension, and certifies
there that it is not sold, not used for anything but switching the players and not
used for credit or lending; the store shows this under *Privacy* on the page of the
extension.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/diagrams/data-flow.dark.svg">
  <img src="images/diagrams/data-flow.svg" alt="Where the data goes: Everything stays in the browser on this computer. The popup and the switcher ask the service worker, which keeps a token per account, a password only when one is remembered, the settings of the button and the order of the tiles, when each account last played, the last 50 events of the extension without a name or a secret, the time of the last renewal, whether Autodarts turned every account away in it, and until when a new account is being added, and the ids of the boards each account sees and of the accounts they are shared with, never their names, in chrome.storage.local. It moves a session into the Autodarts page and reads the outgoing one out of it only through content.js, the one script that reads or writes the session in the page's localStorage. To renew a token, sign in with a password, end a session, read the boards that an account sees or seat a saved player in the lobby on the display, with a fresh token, the username and the account id of that player, it talks to api.autodarts.com over HTTPS, the same service the Autodarts page itself uses. Only after a tap on Fill in sign-in does it type a remembered username and password into the sign-in page of Autodarts in front, auth.autodarts.io, which sends them to that service itself. The popup and the switcher show each player's picture from the address Autodarts gives for it. Nothing else goes anywhere: no server of the developer, no analytics; Help and Report a problem only open a page in a new tab.">
</picture>

"Help" and "Report a problem" in the popup and on the welcome page, and the link
to the help in the last step of the welcome page, open the website of the extension
and its bug form on GitHub in a new tab. The bug form is filled in
with the version of the extension and the name and major version of the browser,
and with nothing else; GitHub receives it only when you submit the form yourself.

## What it does not do

- It does not collect analytics, usage statistics or telemetry. The time of the last
  input on the Autodarts page stays on the computer and only decides when the display
  returns after a break, or asks who plays.
- It does not read or store anything from sites other than Autodarts.
- It can't read the address or title of your other tabs, or your browsing history.
  It asks for no `tabs` permission, so the browser gives it the address of a tab only
  for the Autodarts sites, and it asks only for the tabs that have Autodarts open, so
  a switch can happen in the one in front and the others can reload. Only after you
  click its icon, the browser lets it see the address of the tab in front
  (`activeTab`), to tell whether it shows the sign-in page of Autodarts; it keeps
  nothing of it.
- It does not share or sell any data.

## Your control

Removing an account in the extension first ends its session at Autodarts, the same
sign-out that the Autodarts website sends, and then deletes its stored token and any
remembered password. When Autodarts can't be reached, the account is deleted all the
same, the popup says so, and the session at Autodarts ends when it expires.

"Forget all accounts", under "Manage accounts", does this for every account, the one
signed in on the page too, and then deletes everything the extension stored: the
accounts, the key that encrypts them, the settings and the PINs of the venue mode.

Removing the extension deletes everything it stored as well, but it can't end a
session at Autodarts, so choose "Forget all accounts" first when a display changes
hands.

## Contact

Questions about privacy: open an issue at
<https://github.com/Dennis-Otto/player-switch-for-autodarts/issues> or write to the
address in [SECURITY.md](https://github.com/Dennis-Otto/player-switch-for-autodarts/blob/main/SECURITY.md).
