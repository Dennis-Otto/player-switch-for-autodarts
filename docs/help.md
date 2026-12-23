# Help

What every message of Player Switch means and what to do about it, and the answers to the questions that come up at a shared display. Search this page for the words on your screen: each message is quoted word for word. Setting up a new display? The [guide for a shared display](shared-display.md) walks through it, from the install to kiosk mode and the start with the computer.

## Messages

### Sign in again {#sign-in-again}

> Sign in again

A tile says this, and the icon in the toolbar shows how many accounts have to sign in again; its tooltip names them, such as:

> Player Switch for Autodarts – sign in again: Ada and Bob

**What it means:** Autodarts no longer accepts the saved session of this account, in a renewal or at a tap, and no remembered password could sign it in. The usual reasons:

- **The player signed out on the Autodarts page,** which ends a session for good: to change players, tap a tile instead. Whoever signs in right on the page afterwards, this player or another one with a tile, keeps that session: the next tap or **Add account** gives it to the tile of that player.
- **The remembered sign-in belongs to another account** than the tile's. The extension ends that session at once, so the wrong player never plays under this tile.
- **The data of the extension was cleared.** Every parked account has to sign in again at once then: the key that seals the saved sessions went with it, so they no longer open, and the remembered passwords are forgotten too.

A player who remembers a password and signs out on the page doesn't show this message: nothing tried that password yet, so the next renewal or tap signs the account in with it, and **Return after a break** still returns the display to it as the house account.

**What to do**, in one of two ways:

1. Tap **Sign in now** below the tile, in the popup or in the players on the Autodarts page. The page signs out, which keeps the session of the player there, and that player signs in on Autodarts once, with a password, Google or Apple. The extension saves the session by itself: the same tile is ready, and a remembered password stays.
2. For an account with an Autodarts password: under **Manage accounts**, choose **Remember password** for it, then tap its tile. The extension [checks the password with Autodarts](#remember-password) as it saves it and signs the account in by itself, now and whenever its session ends again.

A tap on such a tile says the same:

> Bob has to sign in again: tap Sign in now below the tile and sign in once on Autodarts, or remember the password.

An account that remembers its password and still has to sign in again has a password that Autodarts no longer takes, such as after a change of the password, or the sign-in of another account, remembered before the extension checked it: choose **Forget password**, then **Remember password** with the right one. Do all saved accounts have to sign in again at once? Then read [Autodarts may have changed how it signs in](#sign-in-changed) first.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/diagrams/sign-in-again.dark.svg">
  <img src="images/diagrams/sign-in-again.svg" alt="What to do when a tile says Sign in again: When every saved account says it at once, look for an update of the extension first. Otherwise, an account that signs in with Google or Apple, or one without a remembered password, taps Sign in now below the tile and signs in once on Autodarts as that player; the same tile is ready again. An account with an Autodarts password can instead remember its password and tap the tile, and the extension signs it in by itself. When it remembers a password already, that password no longer works: forget it and remember the new one.">
</picture>

### Remember password {#remember-password}

**Remember password**, under **Manage accounts**, signs the account in at Autodarts once with the username or email and the password before it keeps them. The form has the username of the tile already: type the email over it if you sign in with that. A typo shows at once, and not weeks later, when the saved session has ended and the password is needed. When Autodarts takes them, the account gets the session of that sign-in, ready to play, and **Sign in again** goes away. **Show password** below the field shows what you type, which helps on an on-screen keyboard, and the form forgets what is in it as it closes, such as with **Cancel**.

When Autodarts doesn't take them, nothing is remembered, and the form opens again with the username, so only the password is typed anew. It says:

> Autodarts didn't accept this username and password, so they aren't remembered. Check both and try again.

**What it means:** Autodarts refused the username or email, or the password.

**What to do:** check both, as they work on [play.autodarts.com](https://play.autodarts.com), and save again. An account that signs in with Google or Apple has no Autodarts password: it uses **Add account** instead, as [Accounts that sign in with Google or Apple](#google-or-apple) says.

Or:

> This username and password sign in another account than Bob, so they aren't remembered. Enter those of Bob.

**What it means:** Autodarts took the sign-in, but it belongs to another account than the tile, such as the account of another player. Kept under this tile, it would bring the wrong player onto the page, so the extension ends that session again at once.

**What to do:** enter the username or email and the password of the player of this tile.

When Autodarts can't be reached, the form says so [as everywhere](#unreachable), and nothing is remembered: try again in a moment.

### A + on the icon {#not-saved-yet}

The tooltip of the icon says:

> Player Switch for Autodarts – an account on Autodarts isn't saved yet

and the popup and the players on the Autodarts page say:

> Someone is signed in on Autodarts who isn't saved here yet.

**What it means:** someone signed in on Autodarts, and the extension doesn't keep that account. It saves a new sign-in by itself only in the ten minutes after **Add account** or the install, only once, and only while no saved account plays; any other sign-in waits for a tap, so nobody is saved by surprise. It may be a player who has a tile already: only Autodarts can say whose a session is, and the extension asks once the page lets go of it. That player's tile then keeps the session, without **Save account**.

**What to do:** **Save account** saves it, and a tile for that player appears. Someone who shouldn't be saved: leave it, and nothing is stored. The `+` goes once the Autodarts tab closes or that person signs out on the page.

### Autodarts can't be reached right now {#unreachable}

> Autodarts can't be reached right now. Try again in a moment.

**What it means:** the extension couldn't ask Autodarts for the session of this account, or, at a tap or **Add account**, whose session is in the page, or, at **Remember password**, whether the password works: the computer has no connection to the internet, or Autodarts has a problem. Nothing changed: the page stays as it was, and no session is lost.

**What to do:** check that [play.autodarts.com](https://play.autodarts.com) loads, then tap again. In Firefox, check [the access to the Autodarts sites](#firefox-site-access) too. The renewal in the background tries again by itself after 15 minutes.

### Autodarts didn't answer in a tab {#no-page}

> Autodarts didn't answer in a tab. Open Autodarts, then try again.

**What it means:** the extension moves a session into and out of the Autodarts page, so a switch needs an Autodarts tab, and none answered in time: none is open, or the one that is hadn't finished loading.

**What to do:** choose **Open Autodarts** in the popup, wait until the page has loaded, and tap the tile again. When an Autodarts tab is open already, reload it first.

### Something went wrong {#error}

> Something went wrong. Please try again.

**What it means:** something failed that the extension didn't expect. Under **Settings**, the same message says that a setting wasn't saved.

**What to do:** try again, and reload the Autodarts page when it comes back. When it stays, open **Manage accounts** in the popup, choose **Copy diagnostics** at its bottom, then **Report a problem** beside it, and paste the copy into the field *Logs* of the bug form: it tells what failed and when, without a name, a token or a password ([what it holds](#report)).

### Diagnostics copied {#report}

> Diagnostics copied. Paste them into the field Logs of the report: they hold no name, token or password.

**What it means:** **Copy diagnostics**, at the bottom of the popup while **Manage accounts** is open, put on the clipboard what the extension knows of its own work:

- its version, the browser and its language, and the version of the stored format;
- how many accounts are saved and how each one stands, by its number and never its name: playing, ready or sign in again, whether it remembers a password, and since when its renewal fails;
- when the renewal last worked, and which locks of the venue mode and which settings are on;
- the last 50 events: each switch, join, save and renewal, and each request to Autodarts that failed, with its time, how it ended and the HTTP status.

It holds no name, username, password, token, account id or address. The events stay in the browser on this computer, and **Forget all accounts** deletes them with everything else.

**What to do:** choose **Report a problem**, paste the copy into the field *Logs* of the bug form, and read it through before you send it.

> The diagnostics couldn't be copied. Please try again.

The browser didn't let the extension write to the clipboard, as when the popup lost the focus on the way. Choose **Copy diagnostics** again. A developer sees the failures also as they happen, in the console of the service worker: turn on **Developer mode** under `chrome://extensions` (`edge://extensions` in Edge) and choose **service worker** under Player Switch, or, in Firefox, **Inspect** beside Player Switch under `about:debugging#/runtime/this-firefox`.

### A match is running {#match-running}

> A match is running
>
> Switching ends it on this display.

**What it means:** the Autodarts page shows a match that runs, and a switch reloads the page. The extension asks before it changes anything.

**What to do:** **Keep playing** changes nothing. **Switch anyway** switches, and the match ends on this display.

Removing the player who plays, or **Forget all accounts**, signs the page out, and asks the same first:

> A match is running
>
> Signing the player out ends it on this display.

**Keep playing** changes nothing here as well; **Sign out anyway** goes on, and the match ends on this display.

**Save account** writes the session back into the page, which reloads it, and asks the same first:

> A match is running
>
> Saving the account reloads the page and ends it on this display.

**Keep playing** saves nothing; **Save anyway** saves the account, and the match ends on this display.

### Join the lobby {#join-lobby}

While the Autodarts tab shows a lobby, the page at `play.autodarts.com/lobby/` and the id of the lobby, the tile of each parked player offers **Join the lobby**, in the popup and in the players on the page. A tap seats that player in the lobby, and the tile then says:

> In the lobby

Below that tile, the quieter **Join again** seats the player once more. Tap it when the lobby on Autodarts no longer lists them, such as after its host took them out: the extension notes the seats that it takes and doesn't watch the lobby, so the tile keeps saying **In the lobby**. When the player still sits there, nothing changes, and the popup says:

> Bob is still in the lobby: Autodarts kept the seat, so nothing changed.

**What it means:** Autodarts lists Bob in the lobby already, so the extension asked for no second seat. It only renewed his parked session to read the lobby.

**What to do:** nothing, Bob plays along. If the lobby on the page doesn't show him, reload the page, which then shows the lobby as Autodarts has it.

[Two players, each with their own stats](#two-players) says how it works. When the extension can't seat the player, the popup says one of these instead:

> Autodarts doesn't show a lobby any more. Open the lobby on Autodarts, then try again.

**What it means:** the Autodarts tab left the lobby before the tap, such as for the match that started meanwhile, or for another page. The extension only seats a player in the lobby that the tab shows at that moment.

**What to do:** open the lobby on Autodarts again, and tap **Join the lobby**. A match that has started takes no new player: join the next one.

> Autodarts didn't seat Bob: the lobby may be full, closed or started already.

**What it means:** Autodarts refused the seat: the lobby has all the players it takes, its host closed it, or its match began. Nothing else changed, and Bob's session stays parked and ready.

**What to do:** look at the lobby on the Autodarts page. Make room in a full lobby, or open a new one, then tap **Join the lobby** again.

> Bob plays on the page already: join the lobby there, on Autodarts.

**What it means:** Bob is the player on the page right now. His session there belongs to the page, which the extension never uses behind its back, so it seats parked players only; the tile of the player on the page offers no join.

**What to do:** Bob joins the lobby on the Autodarts page itself, if he isn't in it already, such as when the lobby stayed on the screen after a switch.

### Fill in sign-in {#fill-sign-in}

Some apps of Autodarts send you to its sign-in page, `auth.autodarts.io/login`, even while the display plays signed in, such as darts-caller when it asks to be linked again with a code. On a touch screen without a keyboard, a long password is hard to type there. Click the icon of the extension in the toolbar while that page is in front: the tile of each player whose password the extension remembers shows **Fill in sign-in**. A tap types that player's username and password into the form and sends it, and the popup closes. Autodarts then goes on as after a sign-in by hand, such as to the page where you link darts-caller: confirm that there yourself.

The popup sees no password: the extension types it into the page in front, and only into the sign-in page of Autodarts. Chrome lets it see that tab only after the click on its icon, and only until the tab goes elsewhere. In the [venue mode](shared-display.md#venue-mode), a player with a PIN types it first. When no player has a remembered password, the popup says instead:

> To fill in this sign-in page of Autodarts, first remember the password of a player in Manage accounts.

**What to do:** under **Manage accounts**, tap [**Remember password**](#remember-password) on your tile, then click the icon of the extension on the sign-in page again. An account that signs in with Google or Apple has no Autodarts password: sign in with Google or Apple on the page instead.

When the extension can't fill in the page, the popup says one of these:

> This tab no longer shows the sign-in page of Autodarts. Open the popup on that page again.

**What it means:** the tab in front went elsewhere after the popup opened, or another tab came to the front. The extension types a password only into the sign-in page that it was asked for.

**What to do:** bring the sign-in page to the front, and click the icon of the extension again.

> Player Switch remembers no password for Bob. Remember it in Manage accounts first.

**What it means:** the password of Bob was forgotten after the popup opened, such as in another window.

**What to do:** under **Manage accounts**, tap **Remember password** on Bob's tile, or type it on the page by hand.

> Player Switch found no sign-in form on this page. Autodarts may have changed it: sign in by hand, and check for an update of Player Switch.

**What it means:** the page shows no field for a password with a field for the username in the same form, such as while it is still loading, or because Autodarts built the page anew. The extension typed nothing.

**What to do:** wait until the page shows the form, and tap again. If it stays, sign in by hand, and look for a newer version under [Which version runs?](#which-version), which may read the new page.

### Player Switch was updated {#updated}

> Player Switch was updated. Reload the page to use it? A running match ends on this display.

**What it means:** the extension was updated, and this tab still has the button of the version before, because the new version couldn't take it over. As a rule, the new version takes over the open Autodarts tabs by itself; this question comes only where that didn't work. The old button can only reload the page, and on a match page that ends the match, so it asks first; on a page without a match, a tap on it reloads the page straight away. The toolbar popup of Player Switch and the keyboard shortcut **Alt+Shift+O** bring the new version into the tab without a reload.

**What to do:** **OK** reloads the page with the new version. **Cancel** keeps the page as it is; to keep a running match, press **Alt+Shift+O** or open the toolbar popup, and the extension takes the tab over without a reload.

### Autodarts may have changed how it signs in {#sign-in-changed}

> Autodarts may have changed how it signs in. Check for an update of Player Switch.

**What it means:** in one renewal, Autodarts turned away every parked account at once, at least two of them. One account can lose its session on its own; all of them at the same time more likely means that Autodarts changed how it signs in, and the extension needs an update for that.

The popup says the same, at once and while nobody has to sign in yet, when Autodarts refused the renewal itself, as it does when its sign-in asks for something the extension doesn't send yet. The extension then keeps every parked session and only stops renewing them, so the players don't have to sign in again; **Manage accounts** shows since when the renewal fails. Update soon, before Autodarts lets the kept sessions expire.

**What to do:** don't sign everybody in again yet. **Known problems and updates** opens the list of known problems. Chrome brings a new version of an extension by itself within a few hours; to fetch it now, turn on **Developer mode** under `chrome://extensions` and choose **Update**. The bottom of the players and of the popup shows [which version runs](#which-version). Installed unpacked? Then Chrome fetches nothing by itself: replace the contents of the folder with those of the zip of the [latest release](https://github.com/Dennis-Otto/player-switch-for-autodarts/releases/latest), or get the latest source (`git pull`) and run `npm run build`, and choose the reload arrow of Player Switch under `chrome://extensions`, as [the install without the store](index.md#install-from-a-release) shows. Once the new version is there, sign in again only the accounts that still say so.

### Renewed 3 hours ago {#renewed}

> Renewed 3 hours ago

**What it means:** under **Manage accounts**, when the extension last renewed the parked session of an account. The account that plays shows no time, because the Autodarts page renews its session itself.

**What to do:** nothing. The extension renews every parked account every 12 hours while the browser runs. A time much longer ago means that the computer was off or asleep: the renewal catches up as the browser starts again or the computer wakes. [Keep it ready](shared-display.md#keep-it-ready) says what that means for a display that is off for days.

### Renewal failing since {#renewal-failing}

> Renewal failing since Oct 22, 2026, 9:15 PM; it keeps trying.

**What it means:** under **Manage accounts**, the extension could not reach Autodarts to renew the parked session of this account, every time since that moment. The session itself is still kept; it has not been turned away.

**What to do:** check that the computer is online and that [Autodarts](https://play.autodarts.com) opens. The extension tries again every 15 minutes, and the line goes away with the first renewal that works. Should Autodarts turn the session away later, the tile says **Sign in again**; see [Sign in again](#sign-in-again).

### Saved accounts from a newer version {#newer-version}

> Your saved accounts come from a newer version of Player Switch. Update the extension to use them; this version leaves them untouched.

**What it means:** a newer version of the extension saved the accounts in a format that this older version can't read, for example after going back to an older version or after installing an older copy from the source. This version neither changes nor wipes them: it keeps them as they are, plus a copy, and shows no account until a version that reads them is back.

**What to do:** update the extension, as under [Autodarts may have changed how it signs in](#sign-in-changed). Once the newer version runs, every account is there again. Don't remove the extension to get rid of the message: that deletes the saved accounts too, and every player has to sign in again.

### No accounts yet {#no-accounts}

> No accounts yet. Choose Add account and sign in on Autodarts: each account is saved by itself.

**What it means:** the extension keeps no account yet, in this browser profile.

**What to do:** choose **Add account** and sign in on Autodarts as the first player. The account is saved by itself, and the icon shows ✓ for a moment. Add the next players the same way.

### Remove a player {#remove}

> Remove Bob from this display? Their session at Autodarts ends as well. Sign in again to add the account back.

**What it means:** **Remove account** under **Manage accounts** asks this before it deletes the account from the extension, with its saved session and a remembered password. First it signs the account out at Autodarts, so that no copy of the session, such as in a backup of the computer, works any more. When the player plays on the page right now, the page signs out as well; during a match, the extension asks first. Before that, Autodarts says whose the session in the page is: when someone else signed in right on the page meanwhile, that player stays signed in and plays on.

**What to do:** confirm to remove it. The popup then says "Bob is removed and signed out at Autodarts."

### Autodarts can't be reached for a removal {#removed-offline}

> Bob is removed from this display. Autodarts can't be reached, so the session there ends only when it expires.

or, after **Forget all accounts**:

> All accounts are forgotten on this display. Autodarts can't be reached, so their sessions there end only when they expire.

**What it means:** the extension forgot the account, or every account, with the sessions and the remembered passwords, but Autodarts didn't answer the sign-out, as when the internet or Autodarts is down. The extension keeps no copy of the session, so nobody can play with it from this display; Autodarts would take it until it expires.

**What to do:** nothing has to happen. Before a display changes hands, choose **Forget all accounts** while Autodarts can be reached, so that every session ends at once.

### Forget all accounts {#forget-all}

> Every account is signed out at Autodarts and removed from this display, with its remembered password. The PINs and the settings start over as after the install.

**What it means:** **Forget all accounts**, under the players in **Manage accounts**, asks this before it wipes the extension, as before a display is sold, given away or leaves a club. It signs every saved account out at Autodarts, the player on the page too, and then deletes all that the extension keeps: the accounts, the remembered passwords, the key that seals them, the PINs of the venue mode and the settings. While a manager PIN is set, it asks for that first.

**What to do:** confirm to wipe it. The popup then says "All accounts are forgotten and signed out at Autodarts.", and the extension is as after its install: **Add account** saves the next player. A session on the page that the extension never saved stays; sign it out on Autodarts.

### Not set {#shortcut-not-set}

Under **Settings**, a shortcut says:

> Not set

**What it means:** the shortcut has no keys, because another extension had them first or they were removed.

**What to do:** **Change shortcuts** opens the shortcuts of the browser: `chrome://extensions/shortcuts` in Chrome, `edge://extensions/shortcuts` in Edge, and in Firefox `about:addons`, where the gear menu has **Manage Extension Shortcuts**; give it keys that no other extension uses. The button on the Autodarts page works without a shortcut.

### The PIN of a player {#player-pin}

> PIN of Bob
>
> This account asks for its PIN before anyone plays under it.

**What it means:** the [venue mode](shared-display.md#venue-mode) is on at this display, and the account got a PIN, from the manager on the options page or from its player with [**Protect with a PIN**](shared-display.md#own-account). The extension asks for it before a switch to that account, in the popup and on the Autodarts page alike.

**What to do:** type the PIN on the number pad, or with the keyboard, and choose **OK**. **Cancel** changes nothing. A forgotten PIN can't be read anywhere: the manager removes it, or sets a new one, under **Settings** → **For a club or pub** → **PINs of the players**, when the manager PIN set it. A PIN that the player set without a manager PIN changes only with itself: the account is then removed under **Manage accounts** and added again ([who changes a player's PIN](shared-display.md#change-a-pin)).

### Remove my account {#remove-own}

> PIN of Bob
>
> Enter the PIN of this account to remove it from this display.

**What it means:** at a display with a manager PIN, the player of an account with a PIN chose **Remove my account** below its tile and said yes. The PIN of the account removes it without the manager: the extension signs it out at Autodarts and forgets it, with its PIN, [as the guide shows](shared-display.md#own-account).

**What to do:** type the PIN of the account and choose **OK**. **Cancel** keeps the account. A forgotten PIN can't be read anywhere: the manager removes the account under **Manage accounts**.

### Change a player's PIN {#change-pin}

> PIN of Bob
>
> Enter the PIN that this account has now to change or remove it.

**What it means:** someone chose a new PIN for an account that has one, or **Remove PIN**, under **PINs of the players**. A player's PIN changes or goes only with itself, also without a manager PIN, unless the manager PIN set it, as [the guide explains](shared-display.md#change-a-pin).

**What to do:** type the PIN that the account has now and choose **OK**; the new PIN, or none, applies then. **Cancel** keeps the PIN as it is. A wrong PIN counts towards the five that lock every PIN for a minute. A forgotten PIN can't be read anywhere: the account is removed under **Manage accounts** and added again.

### Wrong PIN {#wrong-pin}

> Wrong PIN. Try again.

**What it means:** the PIN doesn't match. Nothing changed on the display.

**What to do:** type the PIN again. After five wrong PINs in a row, every PIN of the display waits for a minute.

### A PIN has 4 to 8 digits {#pin-digits}

> A PIN has 4 to 8 digits.

**What it means:** what was typed is shorter than 4 digits, longer than 8, or holds something other than digits.

**What to do:** type 4 to 8 digits, and choose **OK**.

### Too many wrong PINs {#pin-locked}

> Too many wrong PINs. Try again in 42 seconds.

**What it means:** five wrong PINs in a row lock every PIN of this display, of the players and the manager, for a minute, so that nobody can try them all by hand. A right PIN in between doesn't end the row; a minute without a wrong PIN does.

**What to do:** wait as long as the message says, then type the right PIN. Another try before that doesn't make the wait longer.

### The manager PIN {#manager-pin}

> Manager PIN
>
> Enter the manager PIN to manage the accounts and the settings.

**What it means:** a manager PIN guards **Manage accounts**: removing an account, remembering or forgetting a password. The extension asks for it once as **Manage accounts** opens, and forgets it as it closes. A player protects or removes their own account without it, with **Protect with a PIN** and **Remove my account** ([own account](shared-display.md#own-account)).

**What to do:** the manager types it. Forgotten? The PIN can't be read anywhere, but someone who can use the computer can turn the venue mode off, as the [shared display guide](shared-display.md#forgotten-manager-pin) shows; the accounts stay.

### Settings locked {#settings-locked}

Under **Settings**:

> A manager PIN guards these settings. Enter it to change them.

**What it means:** a manager PIN is set, so the options page shows nothing else until it gets the PIN.

**What to do:** choose **Unlock** and type the manager PIN.

### The two PINs differ {#pin-mismatch}

> The two PINs differ. Choose the PIN again.

**What it means:** a new PIN is asked for twice, so that a slip of a finger locks nobody out, and the two didn't match. Nothing was saved.

**What to do:** type the new PIN, and the same digits once more.

## Questions

### Does a switch sign the other player out?

No. The account that steps aside keeps its session, parked in the extension and still valid at Autodarts, and a tap brings it straight back. Only a sign-out on the Autodarts page ends a session, so a tile is the way to change players.

### Does anyone have to type a password?

Once per player, to sign in on Autodarts, the way they always do: with a password, Google or Apple. After that a tap switches, without a password. **Remember password** is optional: the extension then signs that account in by itself, should its saved session ever stop working, and it fills in the sign-in page of Autodarts on a tap, as [Fill in sign-in](#fill-sign-in) says.

### Accounts that sign in with Google or Apple {#google-or-apple}

They work like every other account: after **Add account**, sign in on Autodarts with Google or Apple, and the session is saved. Such an account can't use **Remember password**, because it has no Autodarts password to remember; when it has to sign in again, it signs in once more with **Add account**.

A sign-in with Google or Apple on a shared display may leave that person signed in to Google or Apple in this browser. Sign out of it there afterwards, so that the next person at the display doesn't get into it; the saved Autodarts session doesn't need it. And when Chrome offers to save a password on the display, choose **Never**.

### How long does a saved account stay ready?

As long as Autodarts keeps its session valid, which is up to Autodarts. The extension renews every parked account every 12 hours while the browser runs, so on a display that runs daily, a saved account still works weeks later. **Manage accounts** shows when each was renewed last.

### A new sign-in wasn't saved by itself

The extension saves a sign-in by itself only in the ten minutes after **Add account** or the install, only once, and only while no saved account plays. Any other sign-in shows a `+` on the icon, and **Save account** in the popup saves it. **Cancel** while it waits stops the waiting. In Firefox, check [the access to the Autodarts sites](#firefox-site-access) too.

### The button on the Autodarts page is missing

**Settings** in the popup, or **Details → Extension options** under `chrome://extensions` (`edge://extensions` in Edge, **Options** of Player Switch under `about:addons` in Firefox), turns the button on and picks its corner. Is it on and still missing? Reload the Autodarts page. The keyboard shortcut <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>O</kbd> opens the players with the button off as well. In Firefox, check [the access to the Autodarts sites](#firefox-site-access) too.

### In Firefox, the button is missing and no sign-in is saved {#firefox-site-access}

The add-on needs its access to the two Autodarts sites: to the page for the button, the switches and the sign-ins, and to the sign-in service for the sessions. Firefox grants it as it loads the add-on, with nothing to allow, and lists it on the add-on's page as two switches, which can be turned off. Without the access to the page, the button is missing and no sign-in is saved; without the access to the sign-in service, a switch or **Add account** may say [Autodarts can't be reached right now](#unreachable) although `play.autodarts.com` loads. Open `about:addons`, choose Player Switch for Autodarts, then **Permissions and data**, and turn on both **Access your data for `https://play.autodarts.com`** and **Access your data for `https://api.autodarts.com`**. Then reload the Autodarts page.

### After a switch, the board is missing {#board-not-shared}

Autodarts shows a board only to the account that owns it and to the accounts that its owner shares it with. After a switch to a player whom the board isn't shared with, Autodarts shows that player no board, and they can't start a game on it. The extension can't change that: who sees a board is up to Autodarts, and the switch itself worked. So each time it saves an account, it reminds you: "Ada is saved. Autodarts shows them a board of someone else once its owner shares it with ada.lovelace.", with the link **Board missing?** to this entry. The name at the end is the Autodarts username of the account, the one to share the board with. The reminder comes for every account, also when the board is shared already, and for the owner of the board.

Once the owner of the board is saved on the display too, a tile shows **No board shared** below it, a link to this entry, for each saved account that no saved account shares a board with and that owns none itself:

- **How it knows:** each time the extension saves an account or renews its session, it asks Autodarts which boards that account sees, as the page **My Boards** of Autodarts does, and for the owner Autodarts names every account that a board is shared with.
- **Only where it is certain:** while the owner of the board isn't saved, or Autodarts didn't answer, no tile shows it, also when the board isn't shared, so a tile without it proves nothing.
- **When it goes:** with the next answer that names the account, at the next switch to or from the owner, at the next renewal of the owner's session in the background, which comes within twelve hours while the owner is parked and needs no sign-in, or at once after a switch to the owner and back.
- **What it keeps:** only the ids of the boards and of the accounts, never the name of a board, its address or the name of another account ([privacy](privacy.md)).

**What to do:** the owner of the board signs in on Autodarts, opens **My Boards** and shares the board with that player, by their exact Autodarts username, since Autodarts suggests no names. Switch to the player again, or reload the Autodarts page, and the board is there; **No board shared** goes away once Autodarts names that player for the owner, as said above. An owner can share a board with up to 10 other accounts, which use it as if it were their own but can't rename or delete it or make new credentials for it, as Autodarts' post [Board sharing](https://web.archive.org/web/20250430030721/https://autodarts.io/updates/board-sharing) of 4 March 2025 says. Share the board with every saved account once, best while you save the players: the welcome page of the install asks for it as its last step.

**In a club or a pub,** let an Autodarts account of the venue own the board, not the account of a member: the board then stays when a member leaves, and that house account shares it with the regular players. The [venue mode](shared-display.md#venue-mode) returns the display to it after a break. Has the venue more regular players than the 10 accounts that Autodarts allows? The others play under the house account.

### Two players, each with their own stats {#two-players}

Autodarts counts a match for each account that sits in its lobby, while the page plays under one account only. Without Player Switch, the second player joins from their own phone or plays as a guest, whose stats count for nobody. With it:

1. The player on the page opens a lobby on Autodarts, at the board of the display. The tiles offer the join once the tab shows the lobby itself, at `play.autodarts.com/lobby/…`, not yet while it shows the list of the open lobbies or the settings of a new one.
2. The tile of each parked player who plays along, in the popup or in the players on the page, shows **Join the lobby**: a tap on it seats that player. In the [venue mode](shared-display.md#venue-mode), a player with a PIN types it first.
3. Their tile says **In the lobby**. Nothing switches and nothing reloads: the page stays with the player who plays there.
4. Start the match on the page as usual. It counts for every player's own account.

**The next match, with the same players:** in the next lobby, the names of those who sat in the last one show above the tiles, and **Seat all again** seats them one after the other. It leaves out who plays on the page and who has to sign in again, a player with a PIN types it on the way, and the first seat that Autodarts refuses ends it with the reason. It shows from two players on, until the browser closes.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/group.dark.png">
  <img src="images/group.png" alt="The popup on the next lobby: above the tiles, “In the last lobby: Jonas Berg and Lena Vogt” with the button Seat all again; Mia Keller is playing, and the tiles of the other two offer Join the lobby." width="396">
</picture>

The extension seats the player with the session that it keeps parked for them, at the board of the display, and that session never reaches the page. A tile that says **Sign in again** offers no join until that account signs in again. The tile keeps saying **In the lobby** until the browser closes or the tab shows another lobby, also when someone takes the player out of the lobby on Autodarts: the extension doesn't watch the lobby. Then tap **Join again** below the tile: it seats the player once more, and changes nothing for a player who still sits there.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/diagrams/join-a-lobby.dark.svg">
  <img src="images/diagrams/join-a-lobby.svg" alt="Join the lobby with a parked player: Ada plays on the page and opens a lobby on Autodarts at the board of the display. On that page, the tile of each parked player in the popup and in the switcher offers Join the lobby. A tap on Bob's, or later on Join again below his tile, renews his parked session and keeps the rotated token first. When his session is dead or Autodarts can't be reached, his tile says why and nothing else changes. Otherwise the extension reads the lobby with his own access token, which never reaches the page. When Bob sits there already, the popup says so and Autodarts gets no second seat. Otherwise the extension seats Bob at the board of the display. When Autodarts refuses the seat because the lobby is full, closed or started, the popup says so. Otherwise his tile says In the lobby, with Join again below it for when the host takes him out, the page stays with Ada without a switch or a reload, and the match counts for both accounts.">
</picture>

### Who is next at the board? {#who-is-next}

With three saved accounts or more, the players can line up, in the popup or in the players on the Autodarts page:

1. Tap **Who's next?** below the tiles, then each player who waits for the board, one after the other. The tile says **Waits: 1**, **Waits: 2** and so on; a second tap takes a player out again.
2. Tap **Done**. The next player then stands above the tiles, with **Play now**: one tap brings them on, after their PIN if they have one. On a page with a lobby, the button says **Join the lobby** and seats them there.
3. The line goes round by itself. Whoever comes on leaves it, and those who came on before wait at its end, so nobody lines up twice.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/line.dark.png">
  <img src="images/line.png" alt="The players wait for the board, in the switcher on the Autodarts page: Mia Keller plays, and above the tiles stands Up next, Lena Vogt, then Sam Ortiz, with the buttons Play now, Later and Has left, and below them Stays on, with Mia Keller and Jonas Berg, who played together. The tiles of those who wait say Waits: 1 and Waits: 2.">
</picture>

**The next player isn't there?** **Later** sends them to the end, and the one behind them is next. **Has left** takes them out of the line, as when they went home; for anybody else, tap their tile under **Who's next?**, and **Empty the line** starts over. A tap on the tile of the next player counts as their turn as well; anybody else who taps their own tile, such as for a look at their statistics, keeps their place. The house account of the [venue mode](shared-display.md#venue-mode) stays out of the line.

**Two of you sit in the lobby already?** Once as many players sit there as in the lobby before, the button steps back and says **Join as well**: the next player waits for the match after it, or joins when you want to be one more this time. In the first lobby of an evening, the extension doesn't know how many of you play.

**The winner stays on?** After a match between players of the line, their names stand below the next player, after **Stays on**. Tap the one who won, or both of a pair in a doubles: they play the next match as well, and the others wait at the end. The extension doesn't know who won, so nothing happens without that tap. If the winner played from the page, open the next lobby, and the next player joins it. If someone else won, bring the next player on with **Play now** and open a lobby: the winner is then the next to join it.

**The next player has to sign in again?** Then the button beside their name says **Sign in now**. It signs the page out, and once they have signed in on Autodarts, they have had their turn.

On a screen that is wide enough, the name of the next player also stands beside the round button on the Autodarts page, so they see it without opening the players.

The line goes on after a restart of the browser, and ends after eight hours without a change. With two boards that have a display each, each display has its own line: a player who is still busy at the other board steps back with **Later**.

### Who can play under my account?

Anyone at that display can switch to any account saved on it: it is made for a display that the people of a household, a club or a venue share and trust. In a club or a pub, the [venue mode](shared-display.md#venue-mode) gives your account a PIN that the display asks for before anyone plays under it. Leave a club, or play elsewhere from now on? Remove your account from the display, under **Manage accounts**. The [security design](security.md) lists what is kept and which risks remain.

### Is anyone still here? {#still-here}

> Is anyone still here?
>
> In a minute, this display returns to Club.
>
> In a minute, this display signs out.

**What it means:** nobody used the Autodarts page for almost as long as the break that someone set under **Return after a break**. In a minute, the display [returns to the house account](#returned-after-break), or signs out when there is none.

**What to do:** tap **I'm still here**, or anywhere on the page, or press any key. You play on, and the break starts anew. When the minute is over, your session stays parked, and a tap on your tile brings you back.

### This list closes in 20 seconds {#closes-soon}

> This list closes in 20 seconds.

**What it means:** the players on the Autodarts page were open for almost two minutes, and nobody touched them. They lie over the page, so they close by themselves, and the score of the match shows again. Nothing else changes: whoever plays goes on playing, and the line stays as it is.

**What to do:** tap **Keep open** or anywhere on the list, press any key or move the mouse, and the two minutes start anew. A tap on the round button opens the players again at any time.

### Still Mia? {#asks-who-plays}

> Still Mia? A tap on your tile goes on.

**What it means:** nobody used the Autodarts page for the break that someone set, so the players opened by themselves and ask who plays. At home, that keeps the next game from counting for whoever played last. Nothing has changed yet, and Mia still plays.

**What to do:** tap your tile. If you are the one who plays, the players close and you go on; anyone else comes on as with any other tap. The question comes once for each break, never during a match, and a lobby that waits for players holds it back three times as long. If a match begins on the page, such as from a phone, the players close by themselves.

**Settings** → **The players** → **Ask who's playing after a break of** turns it on, with 5 to 60 minutes, or off. It works beside the [return after a break](#returned-after-break) of a club, which changes the player instead of asking.

### The display switched to another player by itself {#returned-after-break}

The [venue mode](shared-display.md#venue-mode) can return the display to a house account, or sign it out, after a break without a tap, a click or a key on the Autodarts page, so that the next games don't count for the player who left. It never interrupts a match: the break starts once the match has ended. A lobby that waits for players holds the display for three times the break. A minute before, the page [asks whether anyone is still there](#still-here). The player before keeps their session parked, and a tap brings them back. **Settings** → **For a club or pub** → **Return after a break** sets how long the break is, or turns it off.

### A guest's account is gone {#guest-left}

At a display with a manager PIN, the manager can let the accounts of guests leave by themselves after some days without a game, from 3 to 90: **Settings** → **For a club or pub** → **Accounts of guests**. The session at Autodarts ends as well, so nothing of the account stays behind. To play again, choose **Add account** and sign in once; the manager then keeps the account with **Keep for good** ([the guide](shared-display.md#guests)).

### Several displays

Each browser profile on each computer keeps accounts of its own, and nothing is synchronized between them. Sign in each player once on each display; each display then keeps a session of its own for them.

### Which browsers does it work in?

- **Google Chrome 140 or newer,** on Windows, macOS, Linux and ChromeOS, from [the Chrome Web Store](https://chromewebstore.google.com/detail/player-switch-for-autodar/gbijblgchbbbkjeibpjaodflfgbgefam), which brings every update on its own.
- **Browsers built on Chromium** install it from there as well, such as Chromium on a Raspberry Pi, Brave, Opera or Vivaldi, and Microsoft Edge once **Allow extensions from other stores** under `edge://extensions` is on.
- **Firefox 153 or newer** runs it too, loaded from a release as a temporary add-on, since it isn't listed on addons.mozilla.org: [which browsers](index.md#browsers) says how.

Use a normal window of a browser profile. Chrome runs no extension in a guest window, and Player Switch doesn't run in incognito or private windows, not even when you allow extensions there: such a window keeps an Autodarts session of its own, apart from that of the normal windows, so a switch there would park the wrong session.

### Together with Tools for Autodarts {#tools-for-autodarts}

Player Switch runs beside other extensions for Autodarts, such as Tools for Autodarts: the maintainer uses both on the same display. A switch only changes which account is signed in on the page and reloads it, as a sign-in by hand would. If another extension gets in the way on your display, choose **Report a problem** at the bottom of the popup and name that extension and its version.

### Many players on one display {#many-players}

From nine saved accounts, a field **Find a player** shows above the tiles, in the popup and in the players on the Autodarts page. It finds an account by the name or the username, without regard to capitals and accents, so *zoe* finds *Zoë* and *michal* finds *Michał*. On the Autodarts page, just type: the letters go into the field, Backspace takes one away, and the keys 1 to 9 then pick among the tiles that show, so every player is within reach of a key. In the field, Enter plays the first tile that shows, the arrow down leads to the tiles, and Esc empties it.

**Settings** → **The players** → **Order of the tiles** puts the tiles **By name**, the name that a tile shows first, or **Last played first**, so that the regulars of a club find themselves at the top. An account counts as played when a tap brings it onto the page or a join seats it in a lobby. **Manage accounts** says of each one when that was last, such as *Last played 3 days ago*.

### Which version runs? {#which-version}

The bottom of the players on the Autodarts page, beside the hint of the keys, and the bottom of the popup, below its links, show which version of the extension runs on this display, such as *Player Switch 1.6.0*. It can be older than the newest version that the Chrome Web Store and the [releases](https://github.com/Dennis-Otto/player-switch-for-autodarts/releases) show already: Chrome looks for updates of its extensions by itself only every few hours. What each version changed is in the [changelog](https://github.com/Dennis-Otto/player-switch-for-autodarts/blob/main/CHANGELOG.md).

- **Fetch an update at once:** turn on **Developer mode** under `chrome://extensions` (`edge://extensions` in Edge) and choose **Update**; then open the players again, and they show the new number.
- **A copy installed unpacked** gets no update by itself: [Install without the store](index.md#install-from-a-release) says how to bring in the new version.
- **The temporary add-on in Firefox** gets none either: load the zip of the new release, as [which browsers](index.md#browsers) says.

### Remove everything

- **One account:** **Manage accounts**, the account, **Remove account**. That signs it out at Autodarts and deletes its saved session and any remembered password.
- **Only a password:** **Forget password** deletes it, and the account stays.
- **Everything:** **Manage accounts**, [**Forget all accounts**](#forget-all). That signs every account out at Autodarts and deletes all that the extension kept, the PINs and the settings as well.
- **The extension itself:** remove it under `chrome://extensions` (`edge://extensions` in Edge, **Remove** in the menu of Player Switch under `about:addons` in Firefox), and the browser deletes everything that it kept. That signs nobody out at Autodarts: the parked sessions last until they expire, and whoever played last stays signed in on the Autodarts page until they sign out there. So choose **Forget all accounts** first.

The [privacy policy](privacy.md) lists everything that the extension keeps.

## Still stuck?

**Report a problem** at the bottom of the popup opens the [bug form](https://github.com/Dennis-Otto/player-switch-for-autodarts/issues/new?template=bug_report.yml), filled in with the versions of the extension and the browser. **Copy diagnostics** beside it, in **Manage accounts**, gives the form [what the extension noted](#report) of the last events, for its field *Logs*. Questions go to the [discussions](https://github.com/Dennis-Otto/player-switch-for-autodarts/discussions), and a vulnerability is reported privately, as [SECURITY.md](https://github.com/Dennis-Otto/player-switch-for-autodarts/blob/main/SECURITY.md) describes.
