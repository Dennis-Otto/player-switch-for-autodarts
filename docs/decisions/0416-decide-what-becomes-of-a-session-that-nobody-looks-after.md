# Decide what becomes of a session that nobody looks after

- Status: accepted
- Date: 2026-12-22

## Context

The extension keeps sessions for people who aren't at the display. Two kinds of session
fell through its rules so far:

- **The session of a guest who left.** An account that someone adds at a display with a
  manager PIN is a guest's
  ([decision 0018](0018-let-a-player-protect-and-remove-their-own-account.md)). A guest who
  forgets to remove it leaves a working session on a public screen, which the extension
  renews every 12 hours for as long as the display runs. Decision 0018 left an option for
  this for later.
- **The session of a saved player who signs in right on the page while nobody plays.** The
  return after a break may sign the display out, and Autodarts then shows its sign-in form
  to the next player, who uses it. To the extension, a session in the page while no account
  plays was nobody's
  ([decision 0002](0002-swap-the-session-not-the-login.md)): the next tap on a tile wrote
  over it, and the player's own tile went on saying *Sign in again*, though they just had.

## Options

For the guests:

1. **Only the manager removes them,** as before. Nobody goes through a list of tiles every
   week.
2. **Every account leaves after some time.** At home, the tile of someone who is away for a
   summer would be gone, with nobody to ask why.
3. **The accounts of guests leave,** after a number of days without a game that the manager
   chooses, never by default.

For the session in the page:

1. **It stays unspent,** as before, and is lost at the next tap.
2. **Look at once whose it is,** when it appears. Only a renewal can say that, and it
   reloads the page, also for a stranger, who signed in to play and not to be asked.
3. **Look as the page lets go of it,** as the extension does already while an account plays.

## Decision

Option 3 in both cases.

- **Guests:** `guestDays` of the venue settings, off by default, 3, 7, 14, 30 or 90 days,
  only with a manager PIN, which alone tells guests from regulars. The days count from the
  last time that the account came on to play, and at the earliest from the choice
  (`guestDaysSetAt`), so that a slip of the finger on the options page removes nobody. The
  service worker looks before each renewal and ends the session at Autodarts before it
  forgets the account. While Autodarts can't be reached, the account stays: unlike at a
  removal by hand, nobody is there to read that a session was left behind. **Keep for good**
  on the options page takes a guest on, which only setting or clearing a PIN did before.
- **The session in the page:** a switch, **Add account** and the return after a break renew
  it as they take it out of the page, also while no account plays, and park it with the
  tile of its owner. A tap on a tile that has to sign in again looks first whether its
  player signed in on the page, and then plays that session; that of another player with a
  tile plays on under theirs. A session of anyone without a tile is still not saved
  ([decision 0004](0004-save-a-new-sign-in-only-in-a-window.md)).

## Consequences

- No guest's session outlives the days by more than the 12 hours between two renewals,
  while the display runs and reaches Autodarts.
- A guest who comes back after that adds their account again.
- A switch and a sign-out need Autodarts to answer for the session in the page also while
  no account plays. Without an answer, the page stays as it is, as it did before while an
  account played, and the return after a break tries again a minute later.
- The extension renews the session of a stranger once, as it takes it out of the page. It
  learns their name from the answer and keeps nothing of it.
- While another account seems to play, a tap on a tile that has to sign in again still
  spends no token of the page, so it doesn't see that its player signed in there in the
  meantime. Any tap that works, or **Sign in now**, then sorts it out.
- The view still says *Someone is signed in on Autodarts who isn't saved here yet* for a
  saved player who signed in on the page, as it can't know whose session it is until then.
