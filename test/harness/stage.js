// Builds the stage of a picture from the address of stage.html, and gives the driver,
// test/harness/capture.py, `window.stage` to wait for it and to play a switch:
//
//   layout=frame   the popup alone (view=manage opens "Manage accounts", view=lobby
//                  shows a lobby on the page, which the second player has joined, and
//                  view=group the next lobby, which offers to seat both players again)
//   layout=board   the switcher over a match on a board display (view=line has the
//                  players wait for the board)
//   layout=store   a 1280×800 picture of the store listing, slide=1, 2 or 3
//   layout=promo   the small promo tile of the store
//   layout=marquee the large promo tile of the store
//   layout=toolbar the popup on a lobby, as view=lobby shows it, hanging from its icon
//                  at the right end of a browser's toolbar, cut off below the card of
//                  its third player: the picture of the card of the website, dark
//   lang=en        the language of the extension and of the text around it: a folder of
//                  extension/_locales, with that text in store/pictures.<lang>.json
//
// The pages of the extension in the frames are the real ones; chrome-stub.js stands
// in for Chrome in each of them.

const setup = new URLSearchParams(location.search);
const layout = setup.get("layout") ?? "frame";
// The language from the address as chrome-stub.js accepts it, one of its LANGUAGES, so
// the address can't choose the file that the texts below come from.
const lang = chrome.i18n.getUILanguage();
const shot = document.querySelector("#shot");
document.documentElement.lang = lang.replace("_", "-");

const ICON = "/extension/icons/icon-128.png";
const SVG = "http://www.w3.org/2000/svg";

// The texts around the extension, read once from the folder of the listing, as
// chrome-stub.js reads the extension's own texts from its _locales.
const TEXTS = (() => {
  const request = new XMLHttpRequest();
  request.open("GET", `/store/pictures.${lang}.json`, false);
  request.send();
  return JSON.parse(request.responseText);
})();

/** An element with its class and children; a string child becomes text. */
function make(tag, className, ...children) {
  const element = document.createElement(tag);
  if (className) {
    element.className = className;
  }
  element.append(...children);
  return element;
}

const frames = [];

/**
 * A page of the extension in a frame, with the setup of chrome-stub.js; `extra` adds to
 * it, such as "&lobby=1".
 */
function extensionPage(page, accounts, extra = "") {
  const iframe = document.createElement("iframe");
  iframe.title = page;
  iframe.src = `/extension/${page}.html?lang=${lang}&accounts=${accounts}${extra}`;
  const loaded = new Promise((resolve) =>
    iframe.addEventListener("load", resolve, { once: true }),
  );
  frames.push({ iframe, loaded });
  return iframe;
}

/** The popup in its window, as large as its page, as Chrome sizes a popup. */
function popup(accounts, extra = "") {
  const iframe = extensionPage("popup", accounts, extra);
  iframe.addEventListener("load", () => {
    const body = iframe.contentDocument.body;
    const fit = () => {
      const box = body.getBoundingClientRect();
      iframe.style.width = `${Math.ceil(box.width)}px`;
      iframe.style.height = `${Math.ceil(box.height)}px`;
    };
    new ResizeObserver(fit).observe(body);
    fit();
  });
  return make("div", "window", iframe);
}

/**
 * The switcher over a made-up match, with that many accounts; `extra` adds to the setup
 * of its page, as for the popup.
 */
function board(accounts, extra = "") {
  const player = (name, score, up) =>
    make(
      "div",
      up ? "player up" : "player",
      make("span", "name", name),
      make("span", "score", score),
    );
  const match = make(
    "div",
    "match",
    make(
      "div",
      "players",
      player("Mia Keller", "141", true),
      player("Jonas Berg", "203", false),
    ),
    make(
      "div",
      "darts",
      ...["T20", "T19", "D12"].map((dart) => make("span", "", dart)),
    ),
  );
  match.setAttribute("aria-hidden", "true");
  return make(
    "div",
    "board",
    match,
    extensionPage("switcher", accounts, extra),
  );
}

function copy(slide, numbered) {
  const list = make(
    "ul",
    "points",
    ...slide.points.map((point, index) =>
      make(
        "li",
        "",
        make("span", "mark", numbered ? String(index + 1) : "✓"),
        point,
      ),
    ),
  );
  return make(
    "div",
    "copy",
    make("p", "eyebrow", slide.eyebrow),
    make("h1", "", slide.title),
    make("p", "lead", slide.lead),
    list,
  );
}

/** A glyph of the browser, drawn in strokes on a grid of 24, such as a menu. */
function glyph(...shapes) {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  for (const [tag, attributes] of shapes) {
    const shape = document.createElementNS(SVG, tag);
    for (const [name, value] of Object.entries(attributes)) {
      shape.setAttribute(name, value);
    }
    svg.append(shape);
  }
  return svg;
}

/**
 * The right end of a browser's toolbar, as .github/social-preview.html draws it: the
 * address of Autodarts, the icon of the extension, pressed as while its popup is open,
 * the menu of the extensions and the menu of the browser.
 */
function toolbar() {
  const pinned = document.createElement("img");
  pinned.src = "/extension/icons/icon-48.png";
  pinned.alt = "";
  const dot = (cy) => ["circle", { cx: "12", cy, r: "0.9" }];
  return make(
    "div",
    "bar",
    make("div", "address", "play.autodarts.com"),
    make("div", "button pressed", pinned),
    make(
      "div",
      "button",
      glyph([
        "path",
        { d: "M5.25 7.75h3a2.5 2.5 0 1 1 5 0h3v3a2.5 2.5 0 1 1 0 5v3h-11Z" },
      ]),
    ),
    make("div", "button", glyph(dot("5.5"), dot("12"), dot("18.5"))),
  );
}

function icon() {
  const image = document.createElement("img");
  image.src = ICON;
  image.alt = "";
  return image;
}

// What to do once the frames are there, such as opening "Manage accounts".
let prepare = async () => {};

function openManage() {
  prepare = async () => {
    stage.click("#manage");
    await stage.settled();
  };
}

/** Seats the second player in the lobby, with a tap on the first "Join the lobby". */
function joinLobby() {
  prepare = async () => {
    stage.click(".join:not([hidden])");
    await stage.settled();
  };
}

switch (layout) {
  case "board":
    // The first two players have played together, and the other two wait for the board.
    shot.append(board(4, setup.get("view") === "line" ? "&line=2&on=2" : ""));
    break;
  case "store": {
    const slide = Number(setup.get("slide"));
    const number = slide === 2 || slide === 3 ? slide : 1;
    let visual;
    if (number === 1) {
      visual = popup(3);
    } else if (number === 2) {
      openManage();
      visual = popup(2);
    } else {
      // Three players fill one row of the smaller display.
      visual = make("div", "screen", board(3));
    }
    shot.className = ["store", "store tall", "store wide"][number - 1];
    shot.append(
      // The first slide lists the steps of a player, the others what comes with it.
      copy(TEXTS.slides[number], number === 1),
      visual,
      make("p", "note", TEXTS.note),
    );
    break;
  }
  case "promo":
    shot.className = "promo";
    shot.append(
      icon(),
      make(
        "div",
        "",
        make(
          "p",
          "name",
          "Player Switch",
          make("span", "for", "for Autodarts"),
        ),
        make("p", "tagline", TEXTS.tagline),
      ),
    );
    break;
  case "marquee":
    shot.className = "marquee";
    shot.append(
      make(
        "div",
        "copy",
        make(
          "div",
          "brand",
          icon(),
          make("span", "", "Player Switch for Autodarts"),
        ),
        make("h1", "", TEXTS.slides[1].title),
        make("p", "lead", TEXTS.marquee),
      ),
      popup(2),
      make("p", "note", TEXTS.note),
    );
    break;
  case "toolbar":
    shot.className = "toolbar";
    shot.append(
      toolbar(),
      make("div", "hanging", popup(3, "&lobby=1"), make("div", "notch")),
    );
    joinLobby();
    break;
  default: {
    const view = setup.get("view");
    shot.className = "frame";
    const page = { lobby: "&lobby=1", group: "&lobby=1&group=1" }[view] ?? "";
    shot.append(popup(3, page));
    if (view === "manage") {
      openManage();
    } else if (view === "lobby") {
      joinLobby();
    }
  }
}

const nextFrame = () =>
  new Promise((resolve) => requestAnimationFrame(() => resolve()));
const pages = () => frames.map(({ iframe }) => iframe.contentWindow);
let touch = null;

const stage = {
  /** Resolves once every frame is loaded, has drawn its players and stands still. */
  ready: (async () => {
    await Promise.all(frames.map(({ loaded }) => loaded));
    await Promise.all(
      [...document.images].map((image) => image.decode().catch(() => {})),
    );
    await stage.settled();
    // A switcher gives its first player the focus, for the keyboard; a picture shows
    // it as a touch screen sees it.
    for (const page of pages()) {
      page.document.activeElement?.blur();
    }
    await prepare();
    await stage.settled();
  })(),

  /** Waits until no request is open and nothing moves, in the frames and here. */
  async settled() {
    await Promise.all(pages().map((page) => page.harness.idle()));
    await nextFrame();
    await Promise.all(
      // An animation that loops forever never finishes; it doesn't wait for it.
      document
        .getAnimations()
        .filter(
          (animation) =>
            animation.effect?.getComputedTiming().iterations !== Infinity,
        )
        .map((animation) => animation.finished),
    );
    await nextFrame();
  },

  /** Waits until the frames and the stage have drawn what changed, also while a
   * request waits. */
  async drawn() {
    await Promise.all(pages().map((page) => page.harness.drawn()));
    await nextFrame();
  },

  /** Taps an element of the popup, the way players.js receives a tap. */
  click(selector, index = 0) {
    pages()[0].document.querySelectorAll(selector)[index].click();
  },

  /** Shows a finger on the element, a dot first and then, with fading, a ring. */
  touch(selector, index = 0, fading = false) {
    const [first] = frames;
    const target =
      first.iframe.contentDocument.querySelectorAll(selector)[index];
    const inner = target.getBoundingClientRect();
    const outer = first.iframe.getBoundingClientRect();
    if (touch === null) {
      touch = make("div", "touch");
      touch.style.left = `${outer.left + inner.left + inner.width * 0.62 + scrollX}px`;
      touch.style.top = `${outer.top + inner.top + inner.height * 0.5 + scrollY}px`;
      document.body.append(touch);
    }
    touch.classList.toggle("fading", fading);
  },

  untouch() {
    touch?.remove();
    touch = null;
  },

  /** Keeps the next request of the popup waiting, for the moment of "Switching to …". */
  hold() {
    pages()[0].harness.hold();
  },

  release() {
    pages()[0].harness.release();
  },
};

window.stage = stage;
