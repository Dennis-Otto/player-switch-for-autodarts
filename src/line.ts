/**
 * The line at the board: who waits for the display, in which order, for an evening on which
 * more people play than one board takes (decision 0423). The popup and the switcher name the
 * next player above the tiles, and one tap brings them on.
 *
 * The line goes round: whoever comes on leaves it, and those who came on before go to its
 * end, so nobody lines up twice. It says who sits at the display, never how a match ended:
 * where the winner stays on, or a pair of them, a person says who that is, and they play the
 * next match as well (`staysOn`, decision 0427).
 *
 * The service worker keeps it in `chrome.storage.local`, so that the evening goes on after a
 * crash of the browser or an update of the extension: the ids of the accounts alone. A line
 * that nobody changed for eight hours is the one of another evening and counts as none.
 */

/** The key of the line, in `chrome.storage.local`. */
export const LINE_KEY = "waitingLine";
/** How long a line holds after its last change, in milliseconds. */
export const LINE_LASTS_MS = 8 * 60 * 60 * 1000;

/** The line at the board. */
export interface Line {
  /** The accounts that wait, the next one first. */
  readonly waiting: readonly string[];
  /**
   * The accounts of the line that came on last: the one of the page, and those who joined
   * its lobby. They go to the end once the next one comes on.
   */
  readonly on: readonly string[];
  /** Those of `on` who play the next match as well, such as the winner. */
  readonly stays: readonly string[];
}

export const NO_LINE: Line = { waiting: [], on: [], stays: [] };

const ids = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((id: unknown): id is string => typeof id === "string")
    : [];

const without = (list: readonly string[], ...gone: readonly string[]) =>
  list.filter((id) => !gone.includes(id));

/** The line without the accounts that are no longer saved: a removed one is never next. */
export function among(line: Line, saved: readonly string[]): Line {
  const known = (id: string) => saved.includes(id);
  return {
    waiting: line.waiting.filter(known),
    on: line.on.filter(known),
    stays: line.stays.filter(known),
  };
}

/** Whether nobody is in the line. */
export function isEmpty(line: Line): boolean {
  return line.waiting.length === 0 && line.on.length === 0;
}

/**
 * Reads the line as the storage gives it. Anything that isn't one, or one of another
 * evening, counts as none: a broken record costs a few taps at most.
 */
export function parseLine(stored: unknown, now: number): Line {
  if (stored === null || typeof stored !== "object") {
    return NO_LINE;
  }
  const { waiting, on, stays, changedAt } = stored as Record<string, unknown>;
  return typeof changedAt === "number" &&
    Math.abs(now - changedAt) < LINE_LASTS_MS
    ? { waiting: ids(waiting), on: ids(on), stays: ids(stays) }
    : NO_LINE;
}

/**
 * How many accounts a line names, as the storage gives it: more than the line that
 * `parseLine` and `among` make of it, once an evening is over or an account has left.
 */
export function namedIn(stored: unknown): number {
  const { waiting, on } = (stored ?? {}) as Record<string, unknown>;
  return ids(waiting).length + ids(on).length;
}

/**
 * The line once a player lines up at its end; one who waits already moves there, as at
 * "Later". The one who plays on the page, `playing`, belongs to a line that starts now, and
 * who plays waits behind everyone who does already: they stay on.
 */
export function linesUp(line: Line, id: string, playing: string | null): Line {
  const start = isEmpty(line) && playing !== null ? [playing] : line.on;
  return id === playing
    ? {
        ...line,
        waiting: without(line.waiting, id),
        on: [...without(start, id), id],
      }
    : {
        waiting: [...without(line.waiting, id), id],
        on: without(start, id),
        stays: without(line.stays, id),
      };
}

/** The line once a player left it. */
export function leaves(line: Line, id: string): Line {
  return {
    waiting: without(line.waiting, id),
    on: without(line.on, id),
    stays: without(line.stays, id),
  };
}

/**
 * The line once a person said that `id`, who came on last, plays the next match as well
 * (`stays`), such as the winner, or that they don't after all. Somebody lost, so where it
 * would be all of them, it is `id` alone: a tap on the other one of two corrects the first.
 */
export function staysOn(line: Line, id: string, stays: boolean): Line {
  if (!line.on.includes(id)) {
    return line;
  }
  const others = without(line.stays, id);
  if (!stays) {
    return { ...line, stays: others };
  }
  const all = [...others, id];
  return { ...line, stays: all.length < line.on.length ? all : [id] };
}

/**
 * The line once `id` came on beside `there`, those of `on` who are still at the board. The
 * others of `on` go to the end, and whoever stays on is next again, before everyone.
 */
function turn(line: Line, id: string, there: readonly string[]): Line {
  const gone = without(line.on, id, ...there);
  return {
    waiting: [
      ...gone.filter((other) => line.stays.includes(other)),
      ...without(line.waiting, id),
      ...without(gone, ...line.stays),
    ],
    on: [...there, id],
    stays: [],
  };
}

/** Whoever is next: the first who waits and isn't at the board already (`there`). */
export function nextOf(line: Line, there: readonly string[]): string | null {
  return without(line.waiting, ...there)[0] ?? null;
}

/**
 * The line once `id` came onto the page, where `before` played: with a switch, or with a
 * sign-in there. The turn of the next one: those who came on before go to the end. Anybody
 * else keeps their place, such as someone who only looks at their statistics between two
 * matches.
 */
export function cameOn(line: Line, id: string, before: string | null): Line {
  return nextOf(line, before === null ? [] : [before]) === id
    ? turn(line, id, [])
    : line;
}

/**
 * The line once `id`, who waited, took a seat in the lobby of the display, where `there`
 * are the one who plays on the page and those who sit in that lobby. The others of the
 * lobby before go to the end.
 */
export function tookSeat(
  line: Line,
  id: string,
  there: readonly string[],
): Line {
  return line.waiting.includes(id)
    ? turn(
        line,
        id,
        line.on.filter((other) => there.includes(other)),
      )
    : line;
}
