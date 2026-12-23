# Ask who plays after a break

- Status: accepted
- Date: 2026-12-23

## Context

The extension exists so that a game counts for the player who throws it. That works only
when somebody taps their tile first. At home, people come back to the board after an hour,
start a match and notice at its end that it counted for whoever played last: the round
button shows a picture, and nobody looks at it.

The venue mode has an answer for a club, the return to a house account or a sign-out after
a break ([decision 0008](0008-lock-a-venue-display-with-pins-that-the-worker-checks.md)).
A household has no house account, and a sign-out only moves the question to the sign-in
form of Autodarts.

## Options

1. **Nothing.** The button shows who plays.
2. **A name in large letters** on the page after a break. It lies over the page, says what
   is, and still leaves the tap to whoever thinks of it.
3. **A third choice of the return after a break,** beside the house account and the
   sign-out. It would sit under *For a club or pub*, where a household doesn't look, and a
   club could have the return or the question, not both.
4. **The players open by themselves** after a break, as a setting of its own for the
   players.

## Decision

Option 4: **Ask who's playing after a break of**, under **The players**, off by default,
with the breaks of the venue mode, 5 to 60 minutes.

- The question changes no account and spends no token. A tap on a tile is the switch that
  it always was, with its PIN; a tap on the player who plays closes the players, now also
  when somebody opened them by hand.
- The break counts as for the return: a match that runs counts as input, and a lobby that
  waits for players stretches the break to three times its length. `venue.ts` holds these
  rules once, `ask.ts` the question.
- It comes once for each break, in the tabs that their windows show, and only while there is
  somebody else to choose.
- These players don't close after two minutes, as others do
  ([decision 0428](0428-let-a-person-say-who-stays-on.md)): they wait for the next person.
  A match that begins on the page, such as from a phone, closes them, so its score shows.
- The return of the venue mode goes its own way beside it, and comes first when both are
  due.

## Consequences

- A household sets it once, and the next game counts for the right player with one tap.
- The content script tells the worker of an input also while only the question is on, as it
  does for the return: that something happened, never what or where. The privacy policy says
  so.
- Whoever comes back to the page has to tap once more, also when nobody else was there.
