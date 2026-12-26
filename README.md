<div align="center">

<img src="https://raw.githubusercontent.com/Dennis-Otto/player-switch-for-autodarts/main/extension/icons/icon-128.png" alt="Player Switch logo" width="96" height="96">

# Player Switch for Autodarts

**One shared Autodarts display, everyone on their own account, one tap to switch.**

[![Chrome Web Store](https://img.shields.io/chrome-web-store/v/gbijblgchbbbkjeibpjaodflfgbgefam?label=chrome%20web%20store&logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/player-switch-for-autodar/gbijblgchbbbkjeibpjaodflfgbgefam)
[![Users in the Chrome Web Store](https://img.shields.io/chrome-web-store/users/gbijblgchbbbkjeibpjaodflfgbgefam?label=users&color=2ea44f)](https://chromewebstore.google.com/detail/player-switch-for-autodar/gbijblgchbbbkjeibpjaodflfgbgefam)
[![Latest release](https://img.shields.io/github/v/release/Dennis-Otto/player-switch-for-autodarts?label=release)](https://github.com/Dennis-Otto/player-switch-for-autodarts/releases)
[![Documentation](https://img.shields.io/badge/docs-website-526CFE.svg?logo=materialformkdocs&logoColor=white)](https://dennis-otto.github.io/player-switch-for-autodarts/)

[**Add to Chrome**](https://chromewebstore.google.com/detail/player-switch-for-autodar/gbijblgchbbbkjeibpjaodflfgbgefam) · [Quick start](#quick-start) · [Documentation](https://dennis-otto.github.io/player-switch-for-autodarts/) · [Help](https://dennis-otto.github.io/player-switch-for-autodarts/help.html) · [Changelog](CHANGELOG.md) · [**Deutsch**](README.de.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/switch.dark.gif">
  <img src="docs/images/switch.gif" alt="The popup of Player Switch: Mia Keller is playing; a tap on Jonas Berg shows “Switching to Jonas Berg…”, and then Jonas Berg is playing." width="396">
</picture>

</div>

Several people play darts at one board with [Autodarts](https://autodarts.com/), and one computer shows it: at home, in a club or in a pub. Player Switch is a free browser extension for that computer. Every player signs in once, and from then on a tap on their name puts them on the board: no password, no signing out, and each game counts for the right person.

1. **[Add it to Chrome](https://chromewebstore.google.com/detail/player-switch-for-autodar/gbijblgchbbbkjeibpjaodflfgbgefam).** Edge, Brave, Opera, Vivaldi and Firefox [work too](#install).
2. **Sign in on [Autodarts](https://play.autodarts.com)** as you always do. The extension saves you by itself.
3. **Choose Add account** for the next player. Once everyone is in, a tap switches.

## Is it for you?

- **Yes, when several people share one Autodarts display,** such as a family, the members of a club or the regulars of a pub.
- **Yes, when two of you play at one board** and both want the match in their own statistics. The second player [joins with a tap](#two-players-at-one-board-each-with-their-own-stats), without a phone.
- **No, when everyone plays on a computer of their own:** Autodarts keeps each of you signed in there already.

You could also sign out and in for every player, give each one a Chrome profile, or add the others as guests. [Why not just …](https://dennis-otto.github.io/player-switch-for-autodarts/#why-not-just) says where each of these falls short.

## What you get

- **One tap, no typing.** A tap on a tile puts that account on the board, also on a touch screen without a keyboard.
- **Nobody gets signed out.** The account that steps aside keeps its session, and a tap brings it straight back, also next week: the extension renews it in the background.
- **Made for the board display.** A round button on the Autodarts page opens the players right over it, also in fullscreen and in kiosk mode, where the toolbar of the browser is out of reach.
- **A match never ends by surprise.** During a match, a switch asks first.
- **Nobody plays on under the wrong name.** After a break of your choice, the page [asks who's playing](https://dennis-otto.github.io/player-switch-for-autodarts/shared-display.html#how-players-switch), once you turn it on.
- **Ready for a club or a pub.** PINs for the players and the manager, and a return to a house account after a break, [all optional](#in-a-club-or-a-pub).
- **Usable by everyone.** With a finger, a keyboard or a screen reader, in English, German, Dutch, French and Spanish.
- **Private.** Everything stays in the browser on that computer and goes only to Autodarts. [What it may see](#what-it-may-see) has the details.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/switcher.dark.png">
  <img src="docs/images/switcher.png" alt="The switcher over a match on a board display: the players in large tiles with the keys 1 to 4, Mia Keller playing, with Manage accounts, Who's next?, Add account and a button that closes it.">
</picture>

## Quick start

### Install

**[Add Player Switch from the Chrome Web Store](https://chromewebstore.google.com/detail/player-switch-for-autodar/gbijblgchbbbkjeibpjaodflfgbgefam)**, in Google Chrome 140 or newer. Every update then arrives by itself, also on a display that runs for weeks. Other browsers:

<details>
<summary>Brave, Opera, Vivaldi and other browsers built on Chromium</summary>

Install it from [the same page](https://chromewebstore.google.com/detail/player-switch-for-autodar/gbijblgchbbbkjeibpjaodflfgbgefam), in a version built on Chromium 140 or newer. Some ask you first to allow extensions from other stores.

</details>

<details>
<summary>Microsoft Edge</summary>

In Edge 140 or newer, turn on **Allow extensions from other stores** under `edge://extensions`, then install it from [the page of the Chrome Web Store](https://chromewebstore.google.com/detail/player-switch-for-autodar/gbijblgchbbbkjeibpjaodflfgbgefam).

</details>

<details>
<summary>Firefox</summary>

Firefox 153 or newer runs it too, but only until Firefox closes, because it isn't listed on addons.mozilla.org yet:

1. Download `player-switch-for-autodarts-<version>.zip` under **Assets** of the [latest release](https://github.com/Dennis-Otto/player-switch-for-autodarts/releases/latest), and unzip it.
2. Open `about:debugging#/runtime/this-firefox` and choose **Load Temporary Add-on…**.
3. Pick the `manifest.json` in the unzipped folder.

For a display in a club or a pub, take Chrome or Edge: Firefox can't keep the storage of the extension from its script in the Autodarts page, as the [security design](https://dennis-otto.github.io/player-switch-for-autodarts/security.html#firefox) explains. When the button on the page is missing, look at [the access to the Autodarts sites](https://dennis-otto.github.io/player-switch-for-autodarts/help.html#firefox-site-access). Firefox for Android is not tested.

</details>

<details>
<summary>From a release, without a store</summary>

1. Download `player-switch-for-autodarts-<version>.zip` under **Assets** of the [latest release](https://github.com/Dennis-Otto/player-switch-for-autodarts/releases/latest).
2. Unzip it into a folder that stays, such as `Documents/Player Switch`: the browser reads the extension from there each time it starts.
3. Open `chrome://extensions`, or `edge://extensions` in Edge, turn on **Developer mode**, choose **Load unpacked** and pick that folder.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/load-unpacked.dark.png">
  <img src="docs/images/load-unpacked.png" alt="The top of the page chrome://extensions: the switch Developer mode at the top right is on, and Load unpacked, the first of three buttons below the title Extensions, appears with it. Both are marked.">
</picture>

Such a copy gets no update by itself. [Install without the store](https://dennis-otto.github.io/player-switch-for-autodarts/#install-from-a-release) says how to update it, how to move it to the store and how to check that a release built the zip.

</details>

<details>
<summary>From the source</summary>

With Node.js 24 or newer:

```sh
npm ci --ignore-scripts
npm run build
```

Then load the folder `extension/` as in *From a release*. [Development](https://dennis-otto.github.io/player-switch-for-autodarts/development.html#run-it-from-the-source) has the rest.

</details>

### Add the players

A welcome page opens after the install and walks you through these steps:

1. **Pin the icon.** Click the puzzle piece next to the address bar, then the pin beside Player Switch for Autodarts.
2. **Sign in the first player** on [play.autodarts.com](https://play.autodarts.com). The account is saved by itself, and the icon shows ✓ for a moment.
3. **Add the next players.** Choose **Add account** and let the next person sign in on Autodarts, within ten minutes. That account is saved by itself too.
4. **Share the board.** On Autodarts, under **My Boards**, its owner shares it with each player by their exact username. Without that, a player [sees no board](https://dennis-otto.github.io/player-switch-for-autodarts/help.html#board-not-shared) after a switch.

The icon tells you what is open: a `+` for someone who is signed in but not saved yet, whom **Save account** saves, and a number for the players who [have to sign in again](https://dennis-otto.github.io/player-switch-for-autodarts/help.html#sign-in-again).

### On the board display

In fullscreen or in kiosk mode, tap the round button in the corner of the Autodarts page. It shows the players over the page, with everything that the popup has.

- **With a keyboard:** <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>O</kbd> opens and closes the players, <kbd>1</kbd> to <kbd>9</kbd> pick one, and <kbd>Esc</kbd> closes. <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>P</kbd> opens the popup.
- **An evening with many players:** **Who's next?** lines them up with a tap on each tile, and **Play now** brings the next one on. [The line goes round by itself, or the winner stays on.](https://dennis-otto.github.io/player-switch-for-autodarts/help.html#who-is-next)
- **With many accounts:** from nine on, just type a name to find a player.
- **Your way:** **Settings** in the popup moves the button to another corner or hides it, orders the tiles and changes the shortcuts.

The [guide for a shared display](https://dennis-otto.github.io/player-switch-for-autodarts/shared-display.html) sets up everything around it: kiosk mode, the start with the computer on Windows and on a Raspberry Pi, an on-screen keyboard and the power settings.

### Two players at one board, each with their own stats

Autodarts counts a match for each account in its lobby, but the page plays under one account only. So one of you opens a lobby on Autodarts, at the board of the display, and the tile of every other saved player shows **Join the lobby**. A tap seats that player: no switch, no phone, and the match counts for both. In the next lobby, **Seat all again** seats the same players with one tap. [The help](https://dennis-otto.github.io/player-switch-for-autodarts/help.html#two-players) goes through it step by step.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/lobby.dark.png">
  <img src="docs/images/lobby.png" alt="The popup on a lobby of Autodarts: Mia Keller is playing; Jonas Berg says In the lobby after a tap on Join the lobby, with Join again below his tile, and the popup says “Jonas Berg is in the lobby now, and the match counts for their own account.”; Lena Vogt still offers Join the lobby." width="396">
</picture>

### Remember a password (optional)

Under **Manage accounts**, **Remember password** does two things for an account that has an Autodarts password:

- **It signs the account back in by itself,** should its session ever stop working.
- **It fills in the sign-in page of Autodarts,** where apps such as darts-caller send you to link them. Click the icon of the extension on that page and tap **Fill in sign-in**; [the help](https://dennis-otto.github.io/player-switch-for-autodarts/help.html#fill-sign-in) shows how.

The password stays on that computer, encrypted, and goes only to Autodarts. An account that signs in with Google or Apple has none to remember; it signs in once more with **Add account** instead.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/manage.dark.png">
  <img src="docs/images/manage.png" alt="Manage accounts in the popup: each account with Remember password or Forget password and Remove account, and for each parked account when it was last renewed, such as “Renewed 2 hours ago”." width="396">
</picture>

### In a club or a pub

At home, everyone may tap every tile. Where not everyone knows everyone, turn on what you need of the [venue mode](https://dennis-otto.github.io/player-switch-for-autodarts/shared-display.html#venue-mode), under **Settings** → **For a club or pub**:

- **A manager PIN** guards **Manage accounts** and the settings.
- **A PIN for each player who wants one:** nobody else plays under their account.
- **A return after a break:** the display goes back to a house account, or signs out, never during a match. A minute before, it asks whether anyone is still there.
- **Guests who leave by themselves:** the account of a guest goes after some days without a game, and its session at Autodarts ends.

A PIN stops the people at the display, not someone who can use the computer.

## How it works

Autodarts keeps the sign-in in the browser as a single value, a token. The extension keeps that token for every account and swaps it when you tap a tile. The account that steps aside stays signed in at Autodarts, and the extension renews its token every 12 hours, so that it still works days later.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/diagrams/switch-flow.dark.svg">
  <img src="docs/images/diagrams/switch-flow.svg" alt="What a tap on a player does: Ada plays, and a tap on Bob switches. The extension renews Bob's session at Autodarts with his parked token or, when Autodarts refuses the token, with his remembered password. When that fails, the page stays as it is and no token is lost: Bob has to sign in again when Autodarts refused him, and a tap later tries again when Autodarts couldn't be reached. Otherwise the extension saves Bob's fresh token and renews the session in the page once, to learn whose it is; without an answer, the page stays as it is here too. It parks that session with the account it belongs to, still valid at Autodarts, usually Ada's, writes Bob's session into the page and reloads it, and every other Autodarts tab reloads as Bob.">
</picture>

[How it works](https://dennis-otto.github.io/player-switch-for-autodarts/#how-it-works) on the website goes further, and [decision 0002](docs/decisions/0002-swap-the-session-not-the-login.md) says why it was built this way.

## What it may see

- **Two sites:** `play.autodarts.com` and `api.autodarts.com`. The browser blocks a connection to any other server; only the pictures of the players load from where Autodarts keeps them.
- **The tab in front, only after a click on its icon,** to fill in the sign-in page of Autodarts. Otherwise it can't read the address or the title of your other tabs, or your browsing history.
- **Its own storage.** Sessions and passwords lie there encrypted, and the scripts of the Autodarts page can't read the saved accounts.
- **No server of ours, no analytics.**

**Remove account** signs an account out at Autodarts too, and [**Forget all accounts**](https://dennis-otto.github.io/player-switch-for-autodarts/help.html#forget-all) wipes everything before a display changes hands. The [privacy policy](https://dennis-otto.github.io/player-switch-for-autodarts/privacy.html) lists everything that is kept, and the [security design](https://dennis-otto.github.io/player-switch-for-autodarts/security.html) the risks that remain.

## Good to know

- **Autodarts can change its sign-in.** The extension uses no official interface of Autodarts, so a change there can stop it until an update. The popup then says so, so that you look for the update first instead of signing everyone in again.
- **Change players with a tile,** never with a sign-out on the Autodarts page, which ends that session for good.
- **Something doesn't work?** The [help](https://dennis-otto.github.io/player-switch-for-autodarts/help.html) explains every message of the extension. **Report a problem** at the bottom of the popup opens the bug form.

## Also for your board

[**HomeDarts for Autodarts**](https://dennis-otto.github.io/homedarts-for-autodarts/), by the same author, brings your Autodarts board into Home Assistant: every dart live, scoreboards for any screen, statistics, and automations such as lights that follow the game. Each works without the other.

## Development

[![CI](https://github.com/Dennis-Otto/player-switch-for-autodarts/actions/workflows/ci.yml/badge.svg)](https://github.com/Dennis-Otto/player-switch-for-autodarts/actions/workflows/ci.yml)
[![Coverage 100 %](https://img.shields.io/badge/coverage-100%25-brightgreen.svg)](https://github.com/Dennis-Otto/player-switch-for-autodarts/blob/main/CONTRIBUTING.md#tests)
[![CodeQL](https://github.com/Dennis-Otto/player-switch-for-autodarts/actions/workflows/codeql.yml/badge.svg)](https://github.com/Dennis-Otto/player-switch-for-autodarts/actions/workflows/codeql.yml)
[![Quick checks: secret scan and dependency review](https://github.com/Dennis-Otto/player-switch-for-autodarts/actions/workflows/quick-checks.yml/badge.svg)](https://github.com/Dennis-Otto/player-switch-for-autodarts/actions/workflows/quick-checks.yml)
[![SBOM](https://github.com/Dennis-Otto/player-switch-for-autodarts/actions/workflows/sbom.yml/badge.svg)](https://github.com/Dennis-Otto/player-switch-for-autodarts/actions/workflows/sbom.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/Dennis-Otto/player-switch-for-autodarts/badge)](https://scorecard.dev/viewer/?uri=github.com/Dennis-Otto/player-switch-for-autodarts)
[![OpenSSF Best Practices](https://www.bestpractices.dev/projects/15866/badge)](https://www.bestpractices.dev/projects/15866)
[![REUSE](https://api.reuse.software/badge/github.com/Dennis-Otto/player-switch-for-autodarts)](https://api.reuse.software/info/github.com/Dennis-Otto/player-switch-for-autodarts)
[![issues: triaged by issue assistant](https://img.shields.io/badge/issues-triaged%20by%20issue%20assistant-blue)](https://dennis-otto.github.io/issue-assistant/)

Contributions are welcome, and so is [another language](https://dennis-otto.github.io/player-switch-for-autodarts/development.html#add-a-language). [CONTRIBUTING.md](CONTRIBUTING.md) has the rules and the checks, and [Development](https://dennis-otto.github.io/player-switch-for-autodarts/development.html) shows how the code is laid out and tested, up to a real Chromium and a real Firefox against a stand-in for Autodarts. [Releases](https://dennis-otto.github.io/player-switch-for-autodarts/releases.html) says how a version reaches the store, and the [roadmap](https://dennis-otto.github.io/player-switch-for-autodarts/roadmap.html) what comes next.

## Support and security

Questions and problems: see [SUPPORT.md](SUPPORT.md). Report a vulnerability privately, as [SECURITY.md](SECURITY.md) describes.

[![Sponsor](https://img.shields.io/badge/sponsor-%E2%99%A5-db61a2?logo=githubsponsors&logoColor=white)](https://github.com/sponsors/Dennis-Otto)

If Player Switch is useful to you, you can [support its development](https://github.com/sponsors/Dennis-Otto).

## License

AGPL-3.0-or-later; see [LICENSE](LICENSE). Every file names its license in the machine-readable form of [REUSE](https://reuse.software). Not affiliated with Autodarts.
