# Changelog

All notable changes, by release. Each pull request that changes something for
users describes it under Unreleased. The release bot makes that text the section of
the next release, or lists the pull requests when there is none.

## Unreleased

## [1.14.1](https://github.com/Dennis-Otto/player-switch-for-autodarts/compare/v1.14.0...v1.14.1) (2026-12-23)

### Bug fixes

- **A sign-in stays on the page:** when Player Switch saved a new player in the moment in which Autodarts loaded its page again after the sign-in, the page could end up signed out, and that player had to tap their tile or sign in once more. The session now reaches the page as soon as it has loaded.
- **No lost session at a tap on a page that just opened:** over a slow network, a tap in the first moment of an Autodarts page on which nobody played could send the session of the player to Autodarts twice, which ends it, and that player had to sign in again.

## [1.14.0](https://github.com/Dennis-Otto/player-switch-for-autodarts/compare/v1.13.0...v1.14.0) (2026-12-23)

### Features

- **Ask who's playing after a break:** nobody plays on under the account of the one before. Once nobody has used the Autodarts page for 5 to 60 minutes, the players open by themselves; a tap on a tile brings that player on, and whoever plays already taps their own tile and goes on. It never asks during a match. Turn it on under **Settings** → **The players**.
- **The next player waits for the right match:** once as many players sit in the lobby as in the one before, such as both of a singles, the button of the next one in the line steps back and says **Join as well**. Nobody joins a full match by a tap out of habit.
- **Whose sign-in is it?** After **Sign in now**, the notice in the popup and in the players on the Autodarts page names the player who signs in, also once you open them again.

## [1.13.0](https://github.com/Dennis-Otto/player-switch-for-autodarts/compare/v1.12.0...v1.13.0) (2026-12-23)

### Features

- **The winner stays on:** after a match between players of the line, their names stand below the next player. A tap on the one who won, or on both of a pair, has them play the next match as well.
- **Has left:** beside **Later**, one tap takes the next player out of the line, as when they went home.
- **Who is next, without a tap:** while players wait for the board, the name of the next one stands beside the round button on the Autodarts page.
- **The players on the page close by themselves:** left open for two minutes, they no longer hide the score. Twenty seconds before, they say so, and **Keep open** or any other touch keeps them.

### Bug fixes

- **The line outlives a restart:** after a crash of the browser or an update of the extension, the evening goes on with the same order.
- **A turn with a sign-in counts:** the next player who had to sign in again stood first in the line once more after their match. They now wait at the end, and **Sign in now** stands right beside their name.
- **Room for longer words:** the buttons in the popup and in the players on the Autodarts page keep to one line in every language, also in a wide font such as the one of many a Linux. On a screen standing upright, the tiles with a button below them are larger, two in a row, and on a phone they are rows one below the other, as in the popup.

## [1.12.0](https://github.com/Dennis-Otto/player-switch-for-autodarts/compare/v1.11.0...v1.12.0) (2026-12-23)

### Features

- **Who's next?** More players than the board takes line up with a tap on each tile, from three accounts on. The next one stands above the tiles, **Play now** brings them on or seats them in the lobby, and **Later** lets the one behind them play first. The line goes round by itself.
- **Is anyone still here?** A minute before the display returns after a break, the Autodarts page says so. **I'm still here**, or any other tap or key, keeps the player on.
- **Readable from the board:** the players on the Autodarts page grow with the screen, with larger names, pictures and buttons on a tablet and on a television, and with two tiles side by side on a phone. After a tap, the tile of the player who comes on stands out until the page has switched.

### Bug fixes

- **Settings:** each heading stands apart from the box above it.

## [1.11.0](https://github.com/Dennis-Otto/player-switch-for-autodarts/compare/v1.10.0...v1.11.0) (2026-12-22)

### Features

- **The same players again, with one tap:** on a new lobby, the popup and the players on the Autodarts page name who sat in the last one, and **Seat all again** seats them one after the other.
- **Sign in now:** a tile that says *Sign in again* has a button for it. The page signs out, which keeps the session of the player there, and the sign-in that follows is saved by itself.
- **Guests leave by themselves:** in the venue mode, the manager can let the accounts of guests go after 3 to 90 days without a game, which ends their sessions at Autodarts too. It is off until you turn it on, and **Keep for good** makes a guest a regular.
- **Last played:** **Manage accounts** says when each account last played.

### Bug fixes

- **Signed in right on the page:** a saved player who signs in on Autodarts itself while nobody plays keeps that session under their tile. The next tap threw it away before.
- **Back to a page from before a switch:** a tab that the browser shows again as it was, after **Back**, loads anew and shows the player of now.

## [1.10.0](https://github.com/Dennis-Otto/player-switch-for-autodarts/compare/v1.9.0...v1.10.0) (2026-12-22)

### Features

- **Show password:** in **Manage accounts**, a tap on **Show password** below the field of **Remember password** shows what you type, so a slip on the on-screen keyboard of a touch display shows before Autodarts refuses the password.

### Changed

- **A shorter README, in German too:** it says in a few lines what Player Switch is, for whom it is and how to start, and folds what only some browsers need. [README.de.md](https://github.com/Dennis-Otto/player-switch-for-autodarts/blob/main/README.de.md) says the same in German.
- **The help and the privacy policy read better on a phone:** long paragraphs became lists, and the picture of where the data goes shows the sign-in page that **Fill in sign-in** fills in.

### Bug fixes

- On a display with nine or more accounts, a typed name that no player has no longer leads the keyboard to **Add account**, where Enter signed the display out. The next letter or Backspace goes on in the field, and Enter plays the first player that shows.
- The field that finds a player finds names with letters that a keyboard may not have: *michal* finds *Michał*, *sorensen* finds *Sørensen* and *strauss* finds *Strauß*, also in a browser in Turkish.
- After a click with the mouse on the number pad of a PIN, the keyboard goes on with the PIN and Enter confirms it. Until now, Enter typed the last digit once more, and the digits of the keyboard got lost.
- The players that lie open over the Autodarts page stay usable when the page goes into fullscreen or out of it, and the page behind them takes no tap.
- Too many wrong PINs now say how long you still wait, such as *in 42 seconds*, instead of always a minute.
- **Remember password** starts with the username of the player, so only the password is left to type.
- In the settings, the keyboard and a screen reader keep their place after **Remove PIN** and **Remove manager PIN**, and a changed keyboard shortcut shows as soon as you come back to the page.
- **No lost session at a tap while Autodarts starts:** a tap in the moment after the Autodarts page loaded, as right after the computer started, could send the session of the player on the page to Autodarts twice, which ends it, and that player had to sign in again. The same could happen at a switch with a second Autodarts tab open. Player Switch now waits until the page has renewed its session, also on a slow computer whose page takes longer than eight seconds to start.
- **A new account is saved at once:** after a sign-in on a page whose pictures load longer than its code, saving the account took about nine seconds, and the popup stayed empty for as long.
- **The house account comes back:** with **Return after a break** in the venue mode, a display whose house account someone signed out on the Autodarts page stayed signed out until somebody opened the popup. It now returns to the house account when that account remembers its password.
- **Nobody is sent away as they play:** the return after a break no longer switches to the house account when a player touches the display while Player Switch waits for Autodarts.
- **Sign in again shows in time:** a player who signed out on the Autodarts page while the popup was open kept a tile that looked ready after the next switch, and only failed at the tap. The tile now says **Sign in again**, and the badge counts it.
- **Sessions outlive a change at Autodarts:** when Autodarts changes what it says of an account, so that Player Switch can't read it until an update, a tap, **Add account** or **Save account** no longer costs the player the session.
- **Copy diagnostics** shows the last events in Firefox again, where a failure at each start of the extension filled the list, and it now says when the display returned after a break.
- **A clock that is set back** no longer locks the PINs for longer than a minute, or keeps the display from returning after a break, until it catches up.

### Fixed

- **Settings with a long player name:** in the settings of the extension, the list of the house accounts was as wide as the longest name in it, and pushed the page beyond its box. It now keeps to the width of the page.
- **Save** in **Remember password** asks for the username or the password when its field is empty; until now, nothing happened.
- The form of **Remember password** forgets what was typed into it as it closes, so the next person at a shared display finds no password in it.
- **Dutch:** the hint of the keys and the texts about a PIN name the last number too: the keys 1 to 9, and 4 to 8 digits.
- **French and German:** no line of the popup begins with a colon, a question mark or three dots any more, as these marks stay with the word before them.
- **French, Spanish and German:** the tiles, the popup, the settings and the switcher each have one name in every text.
- **No board shared** is as large in the players on the Autodarts page as **Join the lobby** below it, for a finger at the board.
- **The guide for a shared display:** its checklist is a plain list now, which a screen reader reads without eight checkboxes that have no name.
- **Firefox for Android:** the manifest asks for version 153, as for Firefox on a computer, instead of 142, which nothing tests.

## [1.9.0](https://github.com/Dennis-Otto/player-switch-for-autodarts/compare/v1.8.0...v1.9.0) (2026-12-14)

### Features

- **Fill in sign-in:** when darts-caller or another app sends you to the sign-in page of Autodarts to link it with a code, click the icon of Player Switch on that page, and the tile of each player with a remembered password shows **Fill in sign-in**. A tap types the username and the password into the form and signs in, without a keyboard on the touch screen; you confirm the link of the device yourself. This update asks for the permission `activeTab`, which lets the extension see the tab in front only after a click on its icon. It shows no warning, so Chrome keeps the extension running after the update.

### Changes

- **License:** from this release on, Player Switch for Autodarts is licensed under the GNU Affero General Public License v3.0 or later (AGPL-3.0-or-later) instead of MIT. Earlier releases stay under the MIT license that they came with.

## [1.8.0](https://github.com/Dennis-Otto/player-switch-for-autodarts/compare/v1.7.0...v1.8.0) (2026-11-15)

### Features

- A tile says **No board shared** for a saved player whom no board of the display is shared with, the player who would see no board after a switch, with a link to the help on sharing one. Once the owner of the board is saved on the display too, the extension asks Autodarts, each time it saves an account or renews its session, which boards that account sees, as the page **My Boards** of Autodarts does, and keeps only the ids of the boards and of the accounts they are shared with, never the name of a board, its address or the name of another account. The chip shows only where Autodarts' answer for the owner proves it: while the owner isn't saved, or Autodarts doesn't answer, no tile shows it, and saving and switching work as before. It goes away with the next answer that names the player. The update asks for no new permission.

## [1.7.0](https://github.com/Dennis-Otto/player-switch-for-autodarts/compare/v1.6.0...v1.7.0) (2026-11-13)

### Features

- In the venue mode, a player looks after their own account without the manager: while an account that was added at the display after the manager PIN plays and has no PIN, **Protect with a PIN** below its tile gives it one, and once it has a PIN, **Remove my account** removes it from the display with that PIN and signs it out at Autodarts. So a guest who adds their account while the manager isn't there no longer leaves a session on the display for anyone to play under. The accounts that the manager keeps, those saved before the manager PIN and the house account, and a PIN that an account has, still change only with the manager PIN.
- Each time Player Switch saves an account, by **Add account** or by **Save account**, its message reminds you to share the board: it names the Autodarts username of the account, with which the owner of the board shares it under **My Boards** on Autodarts, and links to the help for a player who sees no board. Until now only the welcome page of the install said so, and an account added later got no reminder.
- **Copy diagnostics** in **Manage accounts**, beside **Report a problem**, puts what a bug report needs on the clipboard: the versions, the browser and its language, how each saved account stands, by its number and never its name, which settings and locks of the venue mode are on, and the last 50 events of the extension, such as a switch, a join or a renewal and each request to Autodarts that failed, with its time, how it ended and the HTTP status. It holds no name, username, token or password; the field *Logs* of the bug form and the help say where it goes, and **Forget all accounts** deletes the events too.
- A display with many accounts finds a player quickly: from nine saved accounts, a field above the tiles finds one by the name or the username as you type, and on the Autodarts page the letters go into it by themselves, so the keys 1 to 9 then pick among the tiles that show and every player is a key away. **Settings** now puts the tiles **By name**, the name that a tile shows first, or **Last played first**, so that the regulars of a club find themselves at the top. **By name** now follows the name on the tile instead of the username, so after the update the tiles and their keys 1 to 9 may move once.

### Changed

- Player Switch needs Firefox 153 or newer now, such as Firefox 153 ESR: Mozilla no longer supports Firefox 140 ESR, whose computers have moved to 153 ESR by themselves. Every morning, the tests run in Firefox 153 ESR and Chrome 140, the oldest versions that the extension allows, and in the next Firefox, so a change that a display on an older browser can't run shows before a release.

### Bug fixes

- With **Return after a break** in the venue mode, a lobby that waits for an opponent, or for the rest of a group, no longer loses the display after the set minutes without a tap: a lobby holds the display for three times the break, so the players can join without touching the screen, and a lobby that everyone walked away from still returns the display in the end. The list of the open lobbies and the page that sets up a new one count as a break, as before.
- **Remember password** checks the username and the password with Autodarts as it saves them. A typo, or the sign-in of another player, now shows at once with a message, and the form opens again with the username, instead of weeks later, when the session has ended and the tile says **Sign in again** although a password is remembered. When Autodarts takes them, the account gets a fresh session right away, so a tile that had to sign in again is ready to play.
- A remembered sign-in that belongs to another account than its tile no longer brings that other player onto the page or into a lobby under the wrong tile, and no longer ends that player's session on the next renewal: the extension ends such a session at once, and the tile says **Sign in again**. The help says why.
- An account that remembers its password no longer says **Sign in again** after a sign-out on the Autodarts page, or after someone signed in as another player there: nothing had tried the password yet. The next renewal signs the account in with it, a tap plays it as before, its tile offers the join into a lobby again, and the toolbar badge no longer counts it. With **Return after a break** in the venue mode, the display returns to such a house account instead of signing out after every break until someone taps its tile. An account whose remembered password Autodarts refuses still says **Sign in again**.
- A change of the sign-in at Autodarts no longer signs every saved player out. Until now, any refusal of a renewal ended the parked session, also one that only meant that Autodarts can't read the request, as when it asks for something new; every player then had to sign in again by hand, even after the update of the extension. Now only the answer for a dead session or a wrong password ends one. Any other refusal keeps every parked session, **Manage accounts** shows since when the renewal fails, and the popup suggests an update of Player Switch at once, so the sessions renew again as soon as the new version runs.
- A switch or a sign-out whose Autodarts tab closed or reloaded at the wrong moment no longer signs the player before out for good. The tab that the extension then opens or reloads starts without the session that the switch had just renewed, so Autodarts no longer takes it for a stolen one and ends the session that the extension keeps for that player.
- Removing the account whose tile plays no longer signs out somebody else who signed in right on the Autodarts page meanwhile. Autodarts first says whose the session in the page is: only a session of the removed account ends, another player stays signed in and plays on, and while Autodarts can't be reached the page stays as it is. **Forget all accounts** does the same for a session that no tile keeps.
- The extension no longer runs in incognito or private windows, even when extensions are allowed there. Such a window keeps an Autodarts session of its own, which a switch mixed up with the one of the normal windows. The help says so.
- **Save account** says that Autodarts can't be reached when it can't, instead of a general error, and the page keeps its session.
- **Save account** asks first while a match runs, as a switch does: saving reloads the page, which ended the match without a word until now.
- A player's PIN holds by itself, also on a display without a manager PIN: changing it or **Remove PIN** under **PINs of the players** asks for that PIN first, and a wrong one counts towards the lockout. A manager PIN changes only the PINs that were set while it guarded the display, so nobody opens a player's account by setting a manager PIN first. A player who forgot such a PIN has their account removed and adds it again.
- A refusal of the sign-in service in the old form `invalid_grant`, which Autodarts no longer sends, keeps the parked sessions and shows the hint that Autodarts may have changed how it signs in, instead of ending them, and **Remove account** no longer takes such an answer for the end of the session.

## [1.6.0](https://github.com/Dennis-Otto/player-switch-for-autodarts/compare/v1.5.2...v1.6.0) (2026-11-09)

### Features

- The large overlay on the Autodarts page shows which version of Player Switch runs, such as *Player Switch 1.6.0*, small beside the hint of the keys, also on a touch screen; the popup shows it below its links. Chrome fetches an update of an extension only every few hours, so the version at the board can be older than the newest one in the Chrome Web Store: the help says how to see which one runs and how to fetch an update at once, under `chrome://extensions` with **Developer mode** and **Update**.

## [1.5.2](https://github.com/Dennis-Otto/player-switch-for-autodarts/compare/v1.5.1...v1.5.2) (2026-11-09)

### Bug fixes

- The player who plays has one frame again in the large overlay, around their whole tile, also on the page of a lobby, where the tile beside it is taller by *Join the lobby*. A second, shorter frame showed inside it after a tap on the button: the ring of the keyboard focus, which now shows only once you press a key, or at once when you open the overlay with the keyboard.
- The end-to-end tests, and the morning checks of what Player Switch relies on at Autodarts and in the next Chrome, no longer run without their network block when Harden-Runner can't start it, as in GitHub's outage of 8 November 2026. Such a job now stops, with the annotation *Harden-Runner doesn't block* that names the cause, instead of reaching every host; running it again is all it takes.

## [1.5.1](https://github.com/Dennis-Otto/player-switch-for-autodarts/compare/v1.5.0...v1.5.1) (2026-11-09)

### Bug fixes

- On a monitor standing upright, the texts of the accounts in the players on the page were cut off, such as *Passwort nicht mehr me…* for *Passwort nicht mehr merken* in German. Every text of a tile is whole now, on any screen, at any zoom and in every language: a few players share the width of the panel, and a text that needs more room wraps onto the next line. A long name or user name, and the form of a remembered password, no longer run out of their tile either, in the players on the page and in the popup.
- **Join the lobby** now shows on the page of a lobby. It never did, because Autodarts names the address of a lobby `/lobby/` and not `/lobbies/`.

## [1.5.0](https://github.com/Dennis-Otto/player-switch-for-autodarts/compare/v1.4.0...v1.5.0) (2026-11-09)

### Features

- **Join again:** a tile that says *In the lobby* now has a quieter button *Join again* below it, in the popup and in the players on the page. Player Switch doesn't watch the lobby, so the tile keeps saying *In the lobby* after the host or Autodarts took that player out; a tap seats them once more. For a player who still sits there, nothing changes, and the popup says that Autodarts kept the seat. Its texts come in all five languages of the extension, and the help explains it.

## [1.4.0](https://github.com/Dennis-Otto/player-switch-for-autodarts/compare/v1.3.0...v1.4.0) (2026-11-08)

### Features

- Player Switch can seat a saved player in the lobby that the display shows, at the board of the host, with the session that it keeps for that player: the match then counts for their own account too, without a phone and without a sign-in, while the player on the page plays on. In the venue mode it asks for the PIN of that player first. The extension needs no new permission for it.
- **Join the lobby:** while the Autodarts page shows a lobby, the tile of each parked player in the popup and in the players on the page has a button *Join the lobby*. A tap seats that player in the lobby at the board of the display, and the tile then says *In the lobby*: the page stays with the player who plays there, nothing switches and nothing reloads, and the match counts for every player's own account. Its texts come in all five languages of the extension, and the help explains each message that a join can show.
- The welcome page of the install has a fourth step, *Share the board*: Autodarts shows a board only to its owner and to the accounts it is shared with, so the owner shares it with every saved account, up to 10. The help explains what to do when a player sees no board after a switch, and the guide for a shared display and its checklist ask for the step as well.

## [1.3.0](https://github.com/Dennis-Otto/player-switch-for-autodarts/compare/v1.2.1...v1.3.0) (2026-11-07)

### Features

- Firefox 140 and newer is supported, no longer a preview: every change of the extension is checked with `web-ext lint`, Mozilla's lint for add-ons, and tested in a real Firefox, where the tests install the add-on, save two accounts and switch between them from the popup and from the players on the page. Edge runs the same package as before.

## [1.2.1](https://github.com/Dennis-Otto/player-switch-for-autodarts/compare/v1.2.0...v1.2.1) (2026-11-04)

### Changed

- The delivery to the Chrome Web Store now comes from the blueprint's workflow, which
  checks the signed provenance of the zip as before. Its summary no longer names the
  sha256 of the zip, and a refusal with `INVALID_ITEM_METADATA` names everything that the
  version asks for, not only what is new since the version in the store.
- A review that begins while a run delivers now fails that run with the answer of the
  store, and the next daily run delivers the release.
- The zip of a release is now compressed, about 110 KB instead of 330 KB, so another
  build of zlib may make other bytes around the same files. A check stops a file of an
  unknown kind before it merges, rather than the build of the release.

### Bug fixes

- The switching video on the home page of the website now fits the screen of a phone, so
  the page no longer scrolls sideways there.

## [1.2.0](https://github.com/Dennis-Otto/player-switch-for-autodarts/compare/v1.1.0...v1.2.0) (2026-11-01)

### Features

- Every release now carries the extension ready to load: download
  `player-switch-for-autodarts-<version>.zip` from the latest release, unzip it and choose
  **Load unpacked**, without the Chrome Web Store and without Node.js. The README and the
  website show how, with a picture, and say that Brave, Opera and Vivaldi install from the
  Chrome Web Store too.
- The Chrome Web Store now gets exactly that file, and only after a check of the signed
  provenance of the release and of its version. So what a player downloads and what the
  store publishes are one package, and anyone can check where it comes from.
- Each delivery to the Chrome Web Store now names the sha256 of the zip that it uploaded,
  and checks those bytes against the zip of the release before it signs in, so you can
  compare what went to the store with a download or a build of your own.
- The zip of a release holds only the kinds of file that the extension loads, and a build
  stops at any other. Two builds of one commit, in different time zones, are compared byte
  for byte before every merge.
- The pictures for the Chrome Web Store now also come in Dutch, French and Spanish, and the
  second screenshot no longer says that the extension speaks only English and German.

### Bug fixes

- The tools that check each change no longer install a minimatch with a known
  vulnerability, and the project states why the advisory of deepmerge, which has no fix
  yet and which only the Firefox check installs, doesn't concern the extension. The
  extension that you install doesn't change.
- A session that someone signed in with directly on the Autodarts page, without the
  popup, no longer ends up under the tile of the player before. A tap on a tile or **Add
  account** now asks Autodarts whose session is in the page and parks it with that
  player, and the player who was signed out shows that they need a new sign-in. A
  session of an account without a tile isn't saved. Because this takes an answer from
  Autodarts, **Add account** and the return after a break of the venue mode now wait
  while Autodarts can't be reached, and the page stays as it is until then.
- When the Chrome Web Store takes a new version but refuses to submit it because its
  Developer Dashboard lacks something (`INVALID_ITEM_METADATA`), the run of the store
  workflow now says so, in its summary and in an annotation: it names the permissions,
  hosts, web-accessible pages and languages that the release asks for beyond the version
  in the store, links the item in the dashboard, and says where the justifications are
  and how to submit the version again.
- A review that begins while a run is delivering, such as after a click on **Submit for
  review** in the dashboard, no longer fails the run: it ends with a note, as it does
  for any review, and a later day delivers the release.

## [1.1.0](https://github.com/Dennis-Otto/player-switch-for-autodarts/compare/v1.0.0...v1.1.0) (2026-10-25)

### Features

- Player Switch now runs in Microsoft Edge 140 or newer, from the Chrome Web Store or
  loaded unpacked, and, as a preview not yet tested by hand in Firefox, in Firefox 140
  or newer, for now as a temporary add-on until it is listed on addons.mozilla.org. The
  website and the README say how to install it in each browser. Firefox lists on the
  add-on's page in `about:addons`, and will ask at the install once the add-on is listed
  on addons.mozilla.org, that it sends authentication information, which goes to the
  sign-in service of Autodarts alone. Firefox can't keep
  the storage of the extension from its script in the Autodarts page, so a display in a
  club or a pub is best set up with Chrome or Edge.
- **Change shortcuts** on the options page opens the shortcuts of the browser in
  Firefox too, where it did nothing before.
- "Report a problem" now names Firefox and its version in the bug form, where it said
  "unknown" before.
- Removing an account now signs it out at Autodarts as well, before the extension
  deletes it, so that no copy of its session, such as in a backup of the computer,
  keeps working. Removing the player who plays on the page signs the page out, and
  during a match the extension asks first. When Autodarts can't be reached, the
  account is removed all the same, and the popup says that its session ends only
  when it expires.
- "Forget all accounts", under "Manage accounts", prepares a display that changes
  hands: after a confirmation, and in the venue mode the manager PIN, it signs every
  account out at Autodarts and deletes everything the extension keeps, with the key
  that seals the sessions, the PINs and the settings.

## [1.0.0](https://github.com/Dennis-Otto/player-switch-for-autodarts/compare/v0.2.0...v1.0.0) (2026-10-25)

**The first stable version, 1.0.0.** Player Switch now does what it was built for:
everyone at a shared Autodarts display plays under their own account and switches
with one tap, in the toolbar popup or on the Autodarts page itself, also in
fullscreen and kiosk mode. The account that steps aside stays signed in, renewed in
the background and stored encrypted in the browser. The extension speaks English,
German, Dutch, French and Spanish, works with a keyboard, a screen reader and a
finger, and guards a display in a club or a pub with PINs in its venue mode. From
now on, a release that takes away something you use, such as a setting, a language
or a keyboard shortcut, is a new major version, and an update within 1.x keeps every
saved account and setting as it is.

### Features

- The saved sessions and remembered passwords are now stored encrypted. The key stays
  in the browser, which never hands it out, not even to the extension, so a tool, a
  backup or a copy that reads the extension's storage finds no session and no
  password in it. The update encrypts the accounts that are already saved, and every
  player stays signed in.
- If the key is ever lost, for example because the data of the extension was
  cleared, the parked accounts ask to sign in again once, and remembered passwords
  are forgotten. Nothing else breaks.
- The update asks for the permission `unlimitedStorage`, which shows no warning, so
  that Chrome never deletes the key when the disk runs low.
- Versions up to 0.2.0 don't know the encrypted format, so don't go back to them: they
  would drop the saved sessions. From this release on, an older version leaves newer
  accounts untouched and asks for an update.
- Switch players from the Autodarts page itself, also in fullscreen and kiosk mode,
  where the toolbar is out of reach: a round button in a corner of the page, with the
  picture of the player, shows the players over the page in large tiles for a touch
  screen. Alt+Shift+O opens them from the keyboard, Alt+Shift+P opens the popup, and
  in the players the keys 1 to 9 pick a player and Esc closes them.
- On the page of a running match, a switch now asks first, before anything changes:
  "A match is running. Switching ends it on this display."
- A new options page, behind "Settings" in the popup, turns the button off or moves
  it to another corner. Removing an account now asks in a dialog that works on a
  touch screen.
- After an update of the extension, the button keeps working in Autodarts tabs that
  were already open, without a reload. A switch from the button on the page always
  happens in that tab, also with Autodarts open in two windows.
- The extension speaks Dutch, French and Spanish too: with Chrome set to one of them,
  the popup, the players on the Autodarts page, the welcome page, the settings and the
  tooltip of the icon show its texts, and names and times its format. The Chrome Web
  Store gets a listing in each of them. Help leads to the English help there, as the
  website stays in English and German.
- A welcome page opens once after the install, in English or German: it shows how
  to pin the icon, with a picture, and how to add the players, and opens Autodarts
  with one click.
- Adding a player no longer needs a second visit to the popup: after "Add account",
  and after the install, the next sign-in on Autodarts is saved by itself, and the
  icon shows a check mark for a moment. Only the first sign-in in the next ten
  minutes is saved this way; "Cancel" in the popup or the switcher stops the waiting earlier.
- A "+" on the icon says that someone is signed in on Autodarts who isn't saved yet.
- The popup links to the help and to "Report a problem", which opens the bug form
  with the versions of the extension and the browser filled in, and nothing else.
- A venue mode for a display in a club or a pub, off until you turn it on under
  Settings → For a club or pub:
  - A manager PIN guards Manage accounts and the settings, so nobody at the display
    removes an account or remembers a password without it.
  - Each player can protect their account with a PIN of 4 to 8 digits. A tap on their
    tile asks for it on a number pad that works on a touch screen, in the popup and on
    the Autodarts page, and their tile shows a lock. Five wrong PINs in a row make
    every PIN wait a minute.
  - After a break of 5 to 60 minutes without a tap, a click or a key on the Autodarts
    page, the display returns to a house account of your choice, or signs out, so the
    next games don't count for the player who left. A match is never interrupted: the
    break starts once it has ended, and the player before keeps their session parked.
- The extension keeps no PIN, only a salted hash of it. A PIN is a lock for the people
  at the display, not a protection against someone who can use the computer; the
  guide for a shared display shows what to do about a forgotten manager PIN.

### Changes

- "Help" in the popup and on the welcome page now opens a help page that explains
  every message of the extension word for word, in English and German, with what to
  do about it.
- The website has a guide for setting up a shared board display: fullscreen, autostart,
  an on-screen keyboard and the power settings, and German pages for privacy and security.

### Bug fixes

- Parked accounts keep being renewed when the browser or the computer was off:
  each start of the browser sets the renewal again if Chrome dropped it, and
  renews straight away when a renewal was due while the computer was off.
- The toolbar icon shows how many accounts have to sign in again, and its tooltip
  names them, so nobody finds out only when they want to play. "Manage accounts"
  shows for each parked account when it was last renewed, such as "Renewed 3 hours
  ago".
- When Autodarts turns every saved account away at once, the popup says that
  Autodarts may have changed how it signs in and links to the known problems and
  updates, instead of only asking everyone to sign in again.
- The saved accounts, with their sessions and remembered passwords, are now out of
  reach of the script that the extension runs in the Autodarts page: only the
  extension's own popup, options page, switcher and background service can read
  them, so even a page that went rogue can't get at them through that script.
- The extension now lets the browser block every connection except to Autodarts'
  sign-in service, takes requests to see or switch accounts only from its own
  pages, and writes nothing but a session into the Autodarts page.
- The extension no longer asks for access to `play.autodarts.io`, which only
  forwards to `play.autodarts.com`. It now needs Chrome 140 or newer, so an older
  browser no longer installs a version that can't run, and `chrome://extensions`
  links its website.
- After a silent update of the extension, a tap on a player switches straight away
  in an Autodarts tab that was open before, also on a display that keeps Autodarts
  open for days, instead of saying "Open Autodarts" or reloading the page first. A
  tab that the update missed gets the new script of the extension at the next tap
  in the toolbar popup, "Open Autodarts" or keyboard shortcut, and a running match goes on.
- The popup and the players on the Autodarts page work with a keyboard and a screen
  reader: after a switch, a removal or a saved password the focus stays where you
  were instead of jumping to the top, the tile of the player who plays is marked as
  the current one, "Manage accounts" says whether it is on, the actions below a tile
  name its account, and an error is read out at once.
- The keys 1 to 9 pick a player in the popup too, as they do on the page; their
  numbers show on the tiles once you use the keyboard.
- Every button and link of the popup is at least 44 by 44 pixels, easy to hit with a
  finger on a touch display, no text is smaller than 12 pixels, and the blue and amber
  texts are a little darker, so they are easy to read on the light background.
- In German, the buttons under "Konten verwalten" no longer break onto two lines.
- After a switch, the popup no longer keeps saying "Switching to …".
- A contrast theme of Windows keeps the player who plays and the chips apart, and with
  reduced motion in the system, nothing in the popup moves.
- Tapping a player twice no longer signs the previous player out, and a switch
  while the extension renews the parked sessions in the background no longer loses
  a session or marks a player as needing a new sign-in. The popup takes no other
  tap while a switch is on its way, and tells screen readers that it is busy.
- A switch now happens on the Autodarts tab you're looking at, also with Autodarts
  open in a second window, and every other Autodarts tab reloads with the new
  player, one after another, so no tab plays on as the one before or signs a parked
  player or the new one out.
- With no Autodarts tab open, a tap on a player opens Autodarts and switches there,
  and "Add account" opens it signed out. When Autodarts doesn't answer, the popup
  offers "Open Autodarts" instead of a dead end. After an update of the extension,
  a tap reloads an Autodarts tab that no longer answers by itself.
- The extension no longer asks to "Read your browsing history" when it is
  installed: it reads the address of a tab only for the Autodarts sites.
- Going back to an older version of the extension no longer wipes the saved
  accounts: the accounts now carry the version of their format, a version that
  doesn't know it leaves them untouched and keeps a copy, and the popup asks you
  to update instead.
- "Manage accounts" shows since when renewing a parked account fails while
  Autodarts can't be reached, such as "Renewal failing since Oct 22, 2026,
  9:15 PM", until a renewal works again, and the extension logs such failures in
  its service worker console instead of hiding them.

## [0.2.0](https://github.com/Dennis-Otto/player-switch-for-autodarts/compare/v0.1.1...v0.2.0) (2026-10-15)

- Each release now reaches the Chrome Web Store on its own: the release workflow
  uploads it and submits it for review, and Google publishes it once the review
  passes.

## [0.1.1](https://github.com/Dennis-Otto/player-switch-for-autodarts/compare/v0.1.0...v0.1.1) (2026-10-15)

- The password form and the account menu no longer show all the time: they appear
  only under "Manage accounts" and only after a tap on "Remember password".
- An account without a picture at Autodarts shows its initial instead of an empty
  circle, the popup carries the browser's language, and the labels read "Remember
  password" / "Stop remembering" and "Remove account".

## 0.1.0 (2026-10-15)

- Switch between saved Autodarts accounts on a shared display with one tap: the
  extension parks each account's session, keeps parked sessions fresh in the
  background, and can optionally remember a password to sign an account back in.
- A redesigned popup: a clean tile grid of players with a separate "Manage
  accounts" mode, and German and English throughout.
- Clearer messages when a switch can't happen (no Autodarts tab, Autodarts
  unreachable, or an account that must sign in again).
- A renewed token is now saved before it is written into the page, so a page that
  reloads or closes mid-switch can no longer lose a session.
- Ready for the Chrome Web Store: `scripts/package-extension.sh` builds the upload
  zip, the manifest version follows the release, and there is a privacy policy and
  listing texts.
