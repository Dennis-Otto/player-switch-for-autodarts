# Line the players up for the board

- Status: accepted
- Date: 2026-12-23

## Context

A club evening has one board and eight players. The display has a tile for each of them,
but nothing says whose turn it is: they ask around, or keep a list on paper, and whoever is
next then looks for their tile among the others.

The roadmap rules out anything of the game itself: scores, matches and statistics stay with
Autodarts, and the extension decides only which accounts play at the display. Who comes
next is such a question. Who won, and who therefore stays on, is not.

## Options

1. **Nothing.** The players sort it out, as before.
2. **An order that the extension works out,** such as who hasn't played for the longest
   time. It needs no tap, but it can't know who is at the bar, who went home and who only
   looked at their statistics, and nobody could tell why it names whom it names.
3. **A list that a person fills once,** and that empties turn by turn. Everyone has to line
   up again after each match, on a screen that they left just before.
4. **A line that goes round:** the players fill it once, and whoever came on waits at its
   end again.

## Decision

Option 4, in the popup and in the switcher, from three saved accounts on.

- **Who's next?** turns the tiles into toggles: a tap lines a player up at the end, another
  one takes them out. No tile gets one more button for it, so a household that needs no line
  sees one more button below the tiles and nothing else.
- The next player stands above the tiles with **Play now**, and **Later** sends whoever
  isn't there to the end. On a page with a lobby, the button seats the player there, since a
  switch would leave the lobby, and **Seat all again** steps aside while anyone waits.
- The line moves when the next player comes on, through that button or through their own
  tile, or when anyone who waits joins the lobby. Those who came on before go to the end.
  Anybody else who comes on out of turn moves nobody: at a board that is mostly a look at
  their own statistics.
- Whoever plays while the line starts belongs to it, at its end, except for the house
  account of the venue mode, which only keeps the display between two players.
- The service worker keeps it in `chrome.storage.session`, as the ids of the accounts alone.
  A line that nobody changed for eight hours is the one of another evening and counts as
  none, as a display in kiosk mode may run for weeks.

## Consequences

- An evening of eight players takes nine taps to set up, and then one for each turn.
- The extension doesn't know who won. A group in which the winner stays on uses **Later**,
  or the tiles, as before.
- A PIN, the question before a match ends and a dead session work as at any other switch,
  since the button sends the same request as the tile. A turn that fails moves nobody.
- A restart of the browser empties the line. Keeping it beyond that would need a place in
  `chrome.storage.local`, for a list that is worth little the next morning.
