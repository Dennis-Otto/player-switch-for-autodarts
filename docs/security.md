# Security design

What Player Switch for Autodarts protects, what it trusts and which risks remain.
[SECURITY.md](https://github.com/Dennis-Otto/player-switch-for-autodarts/blob/main/SECURITY.md)
says how to report a vulnerability and how to verify a release.

## What it is

A browser extension that keeps the sign-in of several Autodarts accounts on one
computer, so a shared display can switch between them with a tap. It is meant for a
screen that the members of a household, a club or a pub share and trust; where not
everyone knows everyone, [the venue mode](#venue-mode) adds PINs.

## What it keeps, and where

Everything is kept by the browser on the one computer, in `chrome.storage.local`,
and never leaves it except to Autodarts itself:

- **A session token per account** (the rotating Autodarts refresh token). The
  extension renews it so a parked account can play later, and sends it only to
  `api.autodarts.com`.
- **A password, only if you ask it to.** "Remember password" stores an account's
  username and password so the extension can sign that account in again when its
  token stops working. It is stored sealed, like the token (see below), and is
  sent only to `api.autodarts.com/auth/v1/login`: once as it is saved, to check
  that it signs in that account, and then whenever the token stops working. On a
  tap on **Fill in sign-in**, it goes into the form of the sign-in page of Autodarts
  in front, `auth.autodarts.io`, which sends it to that same service. Leave it off,
  and no password is ever stored.
- **The settings of the button in the page:** whether it shows, and in which corner,
  and the order of the tiles, with the time at which each account last played.
- **The ring of the last 50 events** for **Copy diagnostics** (`src/diagnostics.ts`):
  the time, the kind of action, a word for its outcome, the HTTP status of a request
  that failed and the counts of a renewal, never a name, a token, a password, the id
  of an account or an address.
- **The settings of the venue mode, once a person turns it on:** a salted PBKDF2
  hash of the manager PIN and of each player's PIN, never a PIN itself, the length
  of the break and the house account, which accounts are those of guests, and after
  how many days without a game they leave (see [the venue mode](#venue-mode)). In
  `chrome.storage.session`, which the browser empties as it closes: the count of
  wrong PINs in a row, the time of the last input on the Autodarts page, which says
  only that there was one, and since when the page says that the display returns.
- **Who joined which lobby from this display,** in `chrome.storage.session`: the
  ids of the last eight lobbies, of the accounts that the extension seated in
  each and of the one that played on the page then, for "In the lobby" on their tiles
  and **Seat all again** in the next lobby. It holds no token and no name.
- **Who waits for the board,** once the players line up: the ids of the accounts in the
  line, of those who came on last and of those who stay on, and when it last changed
  ([decision 0428](decisions/0428-let-a-person-say-who-stays-on.md)). It holds no token
  and no name. It counts for nothing after eight hours, and the next look at the players
  deletes it then.
- **Whom the boards of each account are shared with,** as Autodarts last answered for
  it: the ids of the boards, of their owners and of the accounts that they are shared
  with, for **No board shared** on a tile, never the name of a board, its address or
  the name of another account
  ([decision 0023](decisions/0023-say-that-a-board-isnt-shared-only-where-the-owner-proves-it.md)).
- **Until when a new account is being added,** for ten minutes after **Add account** or
  the install.
- **When the renewal last ran,** and whether Autodarts turned every parked account
  away in it or refused one of its requests itself, so that the extension catches up
  on a renewal it missed while the computer was off and can suggest an update of
  itself. This holds no token and no name.
- **Only after going back to an older version: a copy of the saved accounts** that
  a newer version stored in a format this one can't read, under `accounts.backup`,
  with their tokens and remembered passwords, sealed as that version sealed them.
  This version never saves over such accounts; the copy is a second safeguard. It
  is deleted as soon as a version that reads the accounts runs again, and with the
  extension.
- **The key that seals the tokens and passwords,** in the IndexedDB of the
  extension (see below).

### Sealed tokens and passwords

`chrome.storage.local` holds no token and no password in plain text. The service
worker seals each one with AES-GCM under a key of 256 bits (`src/vault.ts`), and
stores only the random nonce and the encrypted text, `{ iv, data }`. The names,
the pictures and which account plays stay readable, because the button in the page
shows them.

- **The key never leaves the browser.** The service worker makes it once, with
  WebCrypto, as a key that can't be exported, and keeps it in the IndexedDB of the
  extension's own origin. The browser uses the key for the extension, but no script
  ever sees its bytes, not even the extension's own. Neither a content script nor a
  page of another origin can open that database. The permission `unlimitedStorage`
  keeps Chrome from evicting it when the disk runs low, as it may do with the web
  storage of an extension without it.
- **Each secret is bound to its place.** The id of the account and the field, such
  as `token/<id>`, are the additional data of AES-GCM. A sealed token copied to
  another account, or changed by a single bit, no longer opens.
- **Losing the key costs a sign-in, nothing more.** Without the key, for example
  after the data of the extension was cleared, a sealed token or password no longer
  opens. The accounts then need to sign in again and their passwords are forgotten,
  and nothing fails. A key store that can't be read for a moment fails the request
  instead, so that a passing fault never costs a session.
- **An update seals what was plain.** The versions before stored the tokens and
  passwords in plain text. An update to this version seals them, and so does the
  first reading of the accounts after it. A version that doesn't know the sealed
  format never saves over it (see the copy above).
- **"Forget all accounts" deletes the key.** After it has ended every session at
  Autodarts, the service worker deletes the accounts, the copy of a newer version,
  the key in the IndexedDB and the key it holds in memory, then everything else in
  `chrome.storage.local` and `chrome.storage.session`. A copy of the storage taken
  before then holds sealed text that opens nowhere, and the next account is sealed
  with a new key.

### Removing ends the session at Autodarts {#removing-ends-the-session}

Deleting a token on the computer is not enough: a copy of the browser profile, such
as a backup, takes the token and its key with it, and Autodarts would take that
token until it expires. So **Remove account** first ends the session at Autodarts,
with the sign-out that the Autodarts website sends (`POST /auth/v1/logout` with the
refresh token, `revokeSession` in `src/autodarts.ts`), and then deletes the account.
For the account that plays, the page signs out first and the extension ends the
session that the page held; during a match it asks first, as for a switch. **Forget
all accounts** does the same for every account, all at once, and then deletes the
storage and the key as above. Both run in the queue of the service worker, so a
renewal or a double tap never sends a token that a removal has just ended.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/diagrams/removing-an-account.dark.svg">
  <img src="images/diagrams/removing-an-account.svg" alt="How a removal ends the session: Remove account and Forget all accounts end the sessions at Autodarts before the extension forgets them. When a saved account plays on the page, the page signs out first; during a match the extension asks, and a no changes nothing. Then the extension ends every session that it keeps at Autodarts, all at once, with the sign-out that the Autodarts website sends, and forgets the accounts; Forget all accounts also deletes everything else that it keeps, with the key. When Autodarts answers, the popup says that the accounts are signed out. When it can't be reached, they are forgotten all the same, and the popup says that their sessions end only when they expire.">
</picture>

When Autodarts can't be reached, the account is deleted all the same, the popup
says that its session lasts until it expires, and the extension keeps no copy of
it to try again later. A session that had ended already counts as ended.

### Only the extension reads it {#who-reads-the-storage}

Only the extension itself can read this storage: its service worker and its own
pages, the popup, the options page and the switcher. Chrome lets the content scripts
of an extension read `chrome.storage.local` as well unless the extension says
otherwise, so the service worker limits it to the extension's own contexts
(`TRUSTED_CONTEXTS`) at each of its starts. `content.js`, which runs inside the
Autodarts page, can't read a token or a password, not even if the process of the
page were taken over.

The extension signs in only through Autodarts' own auth service. It never reads a
token or a password from any other site, and the only code that touches the page's
stored session is the content script, `src/content.ts`, which the build writes
as `extension/lib/content.js`.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/diagrams/data-flow.dark.svg">
  <img src="images/diagrams/data-flow.svg" alt="Where the data goes: Everything stays in the browser on this computer. The popup and the switcher ask the service worker, which keeps a token per account, a password only when one is remembered, the settings of the button and the order of the tiles, when each account last played, the last 50 events of the extension without a name or a secret, the time of the last renewal, whether Autodarts turned every account away in it, and until when a new account is being added, and the ids of the boards each account sees and of the accounts they are shared with, never their names, in chrome.storage.local. It moves a session into the Autodarts page and reads the outgoing one out of it only through content.js, the one script that reads or writes the session in the page's localStorage. To renew a token, sign in with a password, end a session, read the boards that an account sees or seat a saved player in the lobby on the display, with a fresh token, the username and the account id of that player, it talks to api.autodarts.com over HTTPS, the same service the Autodarts page itself uses. Only after a tap on Fill in sign-in does it type a remembered username and password into the sign-in page of Autodarts in front, auth.autodarts.io, which sends them to that service itself. The popup and the switcher show each player's picture from the address Autodarts gives for it. Nothing else goes anywhere: no server of the developer, no analytics; Help and Report a problem only open a page in a new tab.">
</picture>

## Trust boundaries

1. **The shared computer.** Anyone at the display can switch to any saved account;
   that is the point. A stored token or password is as safe as the computer and
   the browser profile it sits in.
2. **Extension → Autodarts.** Tokens and passwords go only to `api.autodarts.com`,
   over HTTPS. Nothing is sent anywhere else, and nothing is logged. The content
   security policy of the extension enforces it: its pages and its service worker
   run only the extension's own scripts and connect to `api.autodarts.com` alone, so
   the browser blocks a request to any other host. A remembered password reaches one
   page as well, on request: after a click on the icon of the extension and a tap on
   **Fill in sign-in**, the service worker types it into the sign-in page of Autodarts
   in front, which sends it to `api.autodarts.com` itself
   ([decision 0384](decisions/0384-fill-the-sign-in-page-of-autodarts-on-request.md)). The popup never sees it.
3. **The Autodarts page ↔ the switcher in it.** The switcher that the page shows is
   `switcher.html`, a page of the extension in a frame: another origin than the
   page, so the scripts of the page can't read the accounts out of it, and it sits in
   a closed shadow root. Only that page is web-accessible, and only for
   `play.autodarts.com`. The content script in the page learns only the name and
   picture of the player on the button and the name of the next one at the board, never a
   token or a password, and can't read the storage ([in Firefox](#firefox) it can). The service worker takes a request to see or change the accounts only
   from a page of this extension, by the id and the address of the sender, not from
   the content script, which may only ask what its button shows. The content script
   in turn takes requests only from this extension, and writes only a token into the
   session of the page.
4. **The manifest.** The extension asks for the permissions `activeTab`, `storage`,
   `alarms`, `scripting` and `unlimitedStorage` and for access to `play.autodarts.com`
   and `api.autodarts.com`, and for nothing else. `activeTab` lets it see the tab in
   front and run its code there only after a click on its icon, and only until that
   tab goes elsewhere; it shows no warning. [`store/permissions.json`](https://github.com/Dennis-Otto/player-switch-for-autodarts/blob/main/store/permissions.json)
   lists each with its reason, and `scripts/check-extension.mjs` fails a change that
   asks for more. `play.autodarts.io` forwards every address to `play.autodarts.com`,
   so no page of it ever shows, and the extension asks for no access to it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/diagrams/who-reaches-the-accounts.dark.svg">
  <img src="images/diagrams/who-reaches-the-accounts.svg" alt="Who reaches the saved accounts: The saved accounts sit in chrome.storage.local, which only the extension's own contexts can read, the service worker and its pages: the popup, the options page and the switcher in its frame. Their tokens and remembered passwords are sealed there with AES-GCM; the key can't be exported and sits in the IndexedDB of the extension, which only the service worker uses. content.js runs inside the Autodarts page and can't read the storage. It may ask the service worker only what its button shows, takes requests only from this extension and writes into the page's session only a token. The service worker takes a request to see or change the accounts only from a page of this extension. Its content security policy lets it connect to api.autodarts.com alone, and the browser blocks any other host.">
</picture>

### In Firefox {#firefox}

Firefox 153 and newer runs the same package ([decision 0012](decisions/0012-run-one-package-in-chrome-edge-and-firefox.md)),
with one difference at the third boundary: Firefox has no
`storage.local.setAccessLevel`, so it can't keep `chrome.storage.local` from the
content script. `content.js` still reads nothing from it, and the service worker
still takes no request from it to see or change the accounts. But an Autodarts page
whose process is taken over, through a flaw of the browser, could read and change the
storage through the content script:

- the sessions and remembered passwords stay sealed, because the key sits in the
  IndexedDB of the extension, which the content script can't reach;
- the names and pictures of the saved accounts, the settings and the salted hashes
  of the venue PINs are in its reach, and so is a change of them, such as turning
  the venue mode off.

The service worker writes at each start to its console that it can't limit the
storage. For a display in a club or a pub, use Chrome or Edge, which keep the storage
from the page. Before the add-on is listed on addons.mozilla.org, the accounts move
into the IndexedDB of the extension in Firefox as well. Edge runs the package as
Chrome does, with the same protection.

## The venue mode {#venue-mode}

The venue mode, which is off until a person turns it on under **Settings**, locks a
club or pub display against the people in front of it: a guest who plays under a
regular's account and spoils their statistics, someone who removes accounts or
remembers a password, and the account of a player who left, which would count the
next games. It is a lock for the people at the display, not a protection against
someone who can use the computer.

- **No PIN is kept.** Each PIN, 4 to 8 digits, is kept as a hash of PBKDF2 with
  SHA-256, 600,000 rounds as OWASP recommends, and a random salt of 16 bytes of its
  own, made with WebCrypto. A check compares the hashes in a time that doesn't tell
  how many bytes agree.
- **The service worker checks every PIN,** for every switch to an account with a PIN
  and every change under **Manage accounts** or of the venue mode on the options page,
  so neither the popup nor the switcher on the Autodarts page can go around it. The
  content script can neither read the hashes nor send these requests. The settings of
  the button on the Autodarts page, whether it shows, its corner and the order of the
  tiles, change no account and guard nothing, so the options page saves them itself.
- **A player looks after their own account without the manager**
  ([decision 0018](decisions/0018-let-a-player-protect-and-remove-their-own-account.md)).
  The service worker gives a first PIN without the manager PIN only to a guest's
  account, one saved at the display while the manager PIN was set, while it plays on
  the page, only while it has none, and never to the house account; it removes an
  account without the manager PIN only with the PIN of that account, never the house
  account, and the PIN counts towards the wrong PINs like any other. A request that
  carries the manager PIN is checked against the manager PIN alone. So a guest can't
  replace the PIN of another, and the account of a regular, saved before the manager
  PIN or taken on by the manager, gets no PIN and so no removal from whoever plays
  under it. What remains: whoever plays under a guest's account that is still without
  a PIN can give it one, and with that PIN remove it and sign it out at Autodarts.
- **A guest's account leaves by itself,** once the manager chose after how many days
  without a game ([decision 0416](decisions/0416-decide-what-becomes-of-a-session-that-nobody-looks-after.md)).
  The service worker ends its session at Autodarts before it removes the account, and
  keeps the account until that works. Only accounts saved while the manager PIN was set
  leave, never the house account or the one that plays, and the days count from the
  choice at the earliest.
- **A player's PIN changes only with itself**
  ([decision 0019](decisions/0019-let-a-player-pin-hold-by-itself.md)). Once an account
  has a PIN, the service worker changes or clears it only with that PIN, from the
  options page and from the popup alike, also without a manager PIN, and a wrong one
  counts towards the wrong PINs. The manager PIN replaces only the PINs that were set
  while it guarded the display, which the venue settings note (`managed`); a first
  manager PIN, which anyone at a display without one may set, and one set again after it
  was taken away start with none. So nobody at a home display opens the account of a
  player by setting a manager PIN first.
- **Five wrong PINs in a row lock every PIN for a minute.** All PINs of the display
  share one count, and a right PIN doesn't clear it: the row ends only when a minute
  passes without a wrong PIN. So a guest can't reset the count between guesses by
  typing the right PIN of their own account. The count is kept in
  `chrome.storage.session`, so it outlives a sleep of the service worker; a restart
  of the browser clears it.
- **The manager PIN lives as long as the view that asked for it:** the popup and the
  switcher forget it as **Manage accounts** closes, the options page as it closes.
- **The return after a break** needs to know when someone last used the Autodarts
  page. The content script tells the service worker only that an input happened,
  never where or what, at most every 15 seconds, and only while the return or the
  question who's playing is on.
  A match that runs in any Autodarts tab counts as input, so the return never ends
  one, and the player before keeps their session parked. A minute before, the page says
  so in the closed shadow root of the button, with the name of the house account. A
  script of the page that reads that name or takes the notice away learns and changes no
  more than it can already: any input keeps the player on, and none brings a player on.
- **What it doesn't stop:** whoever can use the computer can remove the extension in
  `chrome://extensions`, turn the venue mode off in the console of its service
  worker (the [guide](shared-display.md#forgotten-manager-pin) shows how, for a
  forgotten manager PIN), or copy the profile of the browser and try all 10,000
  PINs of 4 digits against a hash in a short time. Longer PINs take longer, not
  forever.

## The algorithms {#algorithms}

The extension implements no cryptography of its own. It calls WebCrypto, the
cryptography of the browser, for two jobs:

| Job | Algorithm | Where |
| --- | --- | --- |
| Seal each session and password | AES-GCM, a key of 256 bits that can't be exported, a random nonce of 12 bytes for each sealing | `src/vault.ts` |
| Keep a PIN as a hash | PBKDF2 with SHA-256, 600,000 rounds, a random salt of 16 bytes for each PIN | `src/venue.ts` |

The people at a display don't choose an algorithm: a display that nobody configures
would keep a weak one forever. Should one weaken, a release replaces it, and the
stored data is ready for that:

- **The saved accounts carry the version of their format,** 2 since the sessions are
  sealed. A release that seals with another algorithm is a new version, with a
  migration in `src/storage.ts` that opens each secret with the old one and seals it
  with the new one at the first reading after the update, as version 2 sealed the
  plain text of version 1. The key store can keep a second key beside the first,
  under a name of its own, until every secret is sealed again
  ([decision 0006](decisions/0006-seal-the-secrets-with-a-key-that-never-leaves-the-browser.md)).
  A version that doesn't know the new format never saves over it, as
  [above](#sealed-tokens-and-passwords).
- **Each PIN hash carries its rounds.** A release can raise them for every PIN set
  after it, while a PIN set before still checks with the rounds of its own hash.

## Threats and countermeasures

### Sessions and passwords

- **A token is sent to the wrong place.** Requests go only to `api.autodarts.com`; the host list in the manifest is limited to Autodarts, and the content security policy lets the browser block a request to any other host.
- **A tool, a dump or a copy of `chrome.storage.local` (not of the whole profile) finds the tokens and passwords.** Each token and password is sealed with AES-GCM under a key that can't be exported and sits in the extension's IndexedDB, not in `chrome.storage.local`; the storage holds only the sealed text. A copy of the whole profile takes the key with it: see the [risks that remain](#residual-risks).
- **Someone who can write the storage moves a sealed token to another account, or changes it.** Each secret is sealed with its account and field as additional data, so a moved or changed value doesn't open, and the account has to sign in again.
- **The key is gone, for example after the data of the extension was cleared (the permission `unlimitedStorage` keeps Chrome from evicting it on its own).** The accounts that can't be opened need to sign in again, and their passwords are forgotten; nothing fails, and nothing is saved in plain text instead.
- **A removed account keeps working at Autodarts, from a backup or a copy of the profile.** **Remove account** ends the session at Autodarts before the extension deletes it, the one in the page too for the account that plays; **Forget all accounts** does so for every account and then deletes the storage and the key. When Autodarts can't be reached, the popup says that the session lasts until it expires.
- **A display changes hands with the accounts on it.** **Forget all accounts**, behind a confirmation and, in the venue mode, the manager PIN, ends every session and leaves the extension as after its install.
- **A password is stored when it wasn't wanted.** A password is kept only after an explicit "Remember password"; it is off by default and can be forgotten again.
- **A remembered password reaches another page than the sign-in page of Autodarts.** The service worker types it only after a click on the icon of the extension and a tap on **Fill in sign-in**, only into the tab in front, and only when the address of that tab is `https://auth.autodarts.io/login` just before; the function that it runs there checks the address of its document once more and finds the fields by their `autocomplete` tokens, so a tab that went elsewhere gets nothing. The popup sends only the id of the account and never gets the password back. In the venue mode, a player with a PIN types it first.
- **A bug report carries a token, a password, or who plays at the display.** The ring of events behind **Copy diagnostics** keeps only a time, a kind of action from a closed list, a word of the code for the outcome, an HTTP status and the counts of a renewal; reading it drops every other field, a request names only the service of Autodarts it went to, never its address, and an error only its kind, never its message. A test runs sign-ins, switches and renewals with real-looking names and passwords and finds none of them in the ring. The copy reaches only the clipboard, when a person chooses it in **Manage accounts**, behind the manager PIN in the venue mode, and **Forget all accounts** deletes the ring ([decision 0022](decisions/0022-keep-a-ring-of-events-without-personal-data-for-reports.md))

### The Autodarts page and its scripts

- **A page whose process is taken over reads the saved tokens and passwords through the content script.** At each of its starts, the service worker limits `chrome.storage.local` to the extension's own contexts, so the content script can't read it; it gets only the player on the button.
- **The content script, or a page that took it over, sends a request that reads the accounts or switches players.** The service worker takes such a request only from a page of this extension, by the id and the address of the sender; the content script takes requests only from this extension.
- **The page's session is touched by surprise.** Only `content.js` reads or writes it, only under the key `autodarts_refresh_token`, only on `play.autodarts.com`, and it writes only a token, never another value.
- **Other code than `content.js` runs in the Autodarts page, as when the extension runs its script again after an update or in a tab that stopped answering.** `chrome.scripting` runs only the packaged file `content.js`, by its name, never code made at run time, and only in the main frame of a tab that the service worker picks by its `play.autodarts.com` address just before; `content.js` itself does nothing on any other site, should the tab have moved on in between. A copy that an update cut off reaches neither the extension nor the storage, and the new copy runs once per page, so a tab that gets it twice answers once.
- **The extension sees more of the browser than it needs.** It asks for no `tabs` permission: it finds the Autodarts tabs through its host access and asks only for them, and the browser gives it the address and title of no other tab.
- **The scripts of the Autodarts page read the saved accounts out of the switcher.** The switcher is a page of the extension in a frame of another origin, inside a closed shadow root; the content script gets only the player on the button and the name of the next one at the board from the service worker.
- **A script of the Autodarts page changes the address of the tab, so a join seats a player in another lobby.** Only a page of the extension can ask for a join, in the venue mode behind the PIN of that player; the worker reads the lobby from the address that the browser reports, the token never reaches the page, and the player only takes a seat in a lobby, at the board of the display, nothing else ([decision 0016](decisions/0016-join-a-lobby-with-a-parked-session.md))

### Switching and signing in

- **A stale token is reused and locks an account out.** The extension always keeps the token the server last returned (rotation) and renews parked tokens in the background; every change of the accounts runs one at a time in one queue of the service worker, so a double tap or the renewal never sends the same token twice, and a tap while Autodarts starts, or a reload of the next tab, first waits until the page has renewed its session.
- **A switch lands in a hidden tab, or another Autodarts tab plays on as the account before and spends its token.** A switch goes to the Autodarts tab shown in the window used last, and every other Autodarts tab reloads once the session in the page has changed, so no tab keeps the account before in memory.
- **A page that starts renews its session while the extension parks it.** With no tab that answers, the extension opens or reloads one and waits until the page has renewed the session it started with, so it parks the fresh token of the player before and not a spent one. In every case it reads the token right before it sends it, and a token that Autodarts refuses while the page holds a newer one counts for nothing: it then asks with the newer one.
- **Someone signs in as another account right in the page, and a tap saves that session under the tile of the player before, who then plays under the wrong name.** Only Autodarts can say whose a token is, so a switch or a sign-out renews the token of the page once as it leaves the page, and parks the fresh token with the account that Autodarts names. The player who was signed out shows that they need a new sign-in. A session of an account without a tile isn't saved, as a sign-in is saved only with a tap. Without an answer from Autodarts, the page stays as it is.
- **A sign-in on the display is saved without being asked for.** A new session is saved by itself only in the ten minutes after "Add account" or the install, only once, and only while no saved account plays; a window that ran out closes for good, and "Cancel" in the popup or the switcher closes it earlier. Every other session waits for "Save account".
- **After a silent update of the extension, the page no longer answers, and a display shows "Open Autodarts" until someone reloads it.** Each install and update runs the new `content.js` in the open Autodarts tabs, and a tab whose script doesn't answer a request gets it once more, before the extension reloads that tab as the last resort.
- **A switch during a match ends it by surprise.** On a match page, the service worker refuses a switch or a sign-out until the person confirms, before it spends a token.

### People at the display

- **Someone at a club or pub display plays under another player's account.** In the venue mode, an account can ask for a PIN, which the service worker checks before it spends a token of that account; the PIN changes or goes only with itself, unless the manager PIN set it.
- **Someone at the display removes accounts or remembers a password.** In the venue mode, the service worker takes no change under **Manage accounts** and no change of the venue mode without the manager PIN.
- **Someone at the display guesses a PIN by hand.** Five wrong PINs in a row lock every PIN for a minute, counted in the service worker, not in the popup.
- **A PIN is read out of the storage.** The storage holds a salted PBKDF2 hash of 600,000 rounds, never the PIN, and only the service worker and the pages of the extension can read it, [in Firefox](#firefox) the content script as well.
- **A player leaves, and the next games count for their account.** The venue mode returns the display to a house account, or signs it out, after a break without input, parking the session of the player; a match that runs counts as input and is never interrupted, and a lobby that waits for players stretches the break to three times its length. At home, the page can ask who plays after a break instead, which changes no account by itself.
- **A guest leaves their account on a public display, and its session with it.** With a manager PIN, the manager can let the accounts of guests leave after some days without a game, which ends their sessions at Autodarts.

### Updates and the way to the store

- **A change adds a permission or a host, and after the update Chrome disables the extension on a kiosk display until someone accepts the new warning.** `scripts/check-extension.mjs` fails `scripts/check.sh` unless `store/permissions.json` allows the permission with its reason and the store listing of every language justifies it. It also refuses `externally_connectable`, optional permissions, a content script in the world of the page and a content security policy that runs scripts from elsewhere.
- **Someone who got hold of the sign-in of the Chrome Web Store publishes an update of their own to every user.** The jobs of the workflow that delivers a release reach only the hosts that they need and run no npm package beside the sign-in. Once the sign-in without a secret is set up, they need no stored secret: Google trades the OIDC token of GitHub for an access token of 20 minutes, and only for a run of `publish-store.yml` on `main` of this repository, so no secret is left to steal ([decision 0010](decisions/0010-sign-in-to-the-store-without-a-stored-secret.md)). Google reviews every version before it reaches the users.
- **A compromised package or runner changes what reaches the store, somewhere between the tag and the upload.** The store gets only the zip of the release, which the build of the release makes from the signed tag and attests. That build runs `npm ci --ignore-scripts` and `npm run build` in the job that holds the OIDC token for the attestation, so a compromised package of the build could attest a file of its own; what stands against that is the lock file and the check *dependency-review* of each update ([decision 0014](decisions/0014-take-the-chrome-extension-kind-of-the-blueprint.md)). The workflow of the store builds nothing and runs no package of npm: it checks the provenance and the version. With the same build of zlib, the same commit makes the same zip, so anybody can build it from the tag and compare it ([decision 0013](decisions/0013-send-the-store-the-zip-that-the-release-attests.md))
- **An older browser installs the extension and then fails as it runs.** The manifest asks for Chrome 140 or newer (`minimum_chrome_version`), the first version in which `chrome.storage.local.setAccessLevel` keeps the accounts from the content script, and Firefox 153 or newer (`strict_min_version`), the oldest ESR that Mozilla supports, which shows at the install the data that the add-on sends; `scripts/check-extension.mjs` fails on a lower Chrome, a test on a minimum that no check runs, and the check *oldest-browsers* runs the tests in both minimums every morning, so a change that needs a newer browser shows before a release ([decision 0021](decisions/0021-test-the-oldest-and-the-next-browsers-every-morning.md))

## Residual risks

- A stored token or password is only as protected as the computer and browser
  profile it lives in; this extension is for a trusted, shared machine, not a
  public one. Sealing it is defense in depth, not a password manager: someone who
  can read the profile of the browser on the disk, with the same account of the
  operating system, can read the key in the IndexedDB of the extension as well,
  and code that runs inside the extension itself could ask the key to open a token.
  The key stops the tools, backups and copies of the profile that read only the
  storage of the extension, and a content script or a page of another origin.
- Removing the extension under `chrome://extensions` deletes all that it stored,
  but Chrome runs no code of an extension as it is removed, so no session ends at
  Autodarts: the parked sessions last until they expire, and the player on the page
  stays signed in. **Forget all accounts** first ends them. A removal while Autodarts
  can't be reached leaves the session valid until it expires as well.
- A PIN of the venue mode is a lock for the people at the display. Someone who can
  use the computer can remove the extension or turn the venue mode off, and a copy
  of the profile of the browser lets a program try every PIN of 4 digits against its
  hash in a short time.
- The Autodarts page can tell that the extension is installed, from the button and
  from `switcher.html`, which it may load. A page that wanted to could also lay the
  switcher under a decoy and trick a tap on it; that would take a script of Autodarts
  itself, which already holds the session of the player in the page.
- Firefox can't limit the storage to the extension's own contexts. The service
  worker writes that to its console at each start, `content.js` still reads nothing
  from the storage itself, and the sessions and passwords in it stay sealed;
  [in Firefox](#firefox) says what else is in reach.
- A tool that only the checks run can carry an advisory with no fix.
  `osv-scanner.toml` accepts it with its reason and until a date, when a person looks
  again. The package ships no third-party code.
- Autodarts' sign-in is not a published interface. A change on their side can stop
  the extension working until it is adjusted, and could change how long a parked
  token stays valid.
