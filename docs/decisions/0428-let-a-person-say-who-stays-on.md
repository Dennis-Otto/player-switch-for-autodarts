# Let a person say who stays on, and keep the line over a restart

- Status: accepted
- Date: 2026-12-23
- Amends: [decision 0423](0423-line-the-players-up-for-the-board.md)

## Context

An evening with eight players, tried from the first tap to the last, showed what the line
of [decision 0423](0423-line-the-players-up-for-the-board.md) doesn't know:

- **Who stays on.** Many groups play that the winner stays on, or the pair that won a
  doubles. The line sent everybody who had played to its end, so a winner had to be brought
  back by hand, tile by tile.
- **Who has left.** Someone who went home came up again with each round, and **Later** only
  sent them round once more. Taking them out took three taps, in a view of its own.
- **That a player signed in.** The next player, whose session had ended, signed in on the
  page, played, and stood first in the line again: only a switch and a seat in a lobby
  counted as a turn.
- **The evening before a crash.** The line was kept in `chrome.storage.session`, which the
  browser empties as it closes, and an update of the extension empties too. The order of
  eight people was gone, in the middle of the evening.

Two more things showed while nobody touched the display: nobody saw who is next without
opening the players, and an open list of players lay over the score for good.

## Options

For the winner:

1. **Read who won** from Autodarts. The extension reads no results: the roadmap leaves
   everything of the game itself to Autodarts, and not every match on a board is one.
2. **A rule for the evening,** "the winner stays on", in the settings. It still needs
   someone to say who that is, and a setting that most groups never look for.
3. **Ask nothing, offer it:** once players of the line have played together, their names
   stand below the next one, and a tap on one says that they stay on.

For the storage:

1. **`chrome.storage.session`,** as before.
2. **`chrome.storage.local`,** where the accounts are kept, with the same eight hours.

## Decision

Option 3 for the winner, and option 2 for the storage.

- **Stays on** names those who came on last, from two on, while someone waits and their
  match isn't still to come. A tap on one marks them, a second one takes it back, and
  nothing else moves until the next player comes on. Then those who stay are next again,
  before everyone, or stay in the lobby that they host, and the others go to the end. Of
  two, only one can stay; of four, a pair can.
- **Has left** beside **Later** takes the next player out of the line.
- A sign-in on the page of the player who is next is their turn, as a switch is. While
  their session has ended, the button beside their name says **Sign in now**, as the one
  below their tile does.
- The line is kept in `chrome.storage.local`: the ids of the accounts alone, for eight
  hours after its last change. The next look at the players after that deletes it, and
  takes the id of an account that is gone out of it.
- The next player's name stands beside the round button on the Autodarts page, where the
  page is at least 1000 pixels wide. The content script learns that one name besides the
  one of the player, and shows it in the same closed shadow root.
- The players on the Autodarts page close by themselves after two minutes without a touch,
  a key or a move of the mouse. Twenty seconds before, they say so and offer **Keep open**.
  An open question, such as for a PIN, waits for its answer.

## Consequences

- The extension still says nothing about how a match ended. Whoever taps a name says who
  stays, whatever the rule of the evening is.
- A group that plays round after round sees one quiet line more, and needs no tap for it.
- An evening goes on after a crash, a restart or an update with the same order. The ids in
  the line are on the disk for up to eight hours, or until the next look at the players,
  beside the accounts that they belong to; the privacy policy says so.
- Two boards with a display each have a line each: a browser knows only its own. Two
  windows of one browser show the same player, since they share one sign-in at Autodarts.
