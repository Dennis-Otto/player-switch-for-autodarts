# Decisions

The decisions that shape this project, each with its reasons, so that a later change can see why things are as they are. A decision that changes an earlier one gets a new record, and the earlier one says which record replaces it.

Copy [the template](0000-template.md) to a file named after the number of the pull request that makes the decision, or of the issue that it fixes, as [CONTRIBUTING.md](https://github.com/Dennis-Otto/player-switch-for-autodarts/blob/main/CONTRIBUTING.md#records-of-decisions) describes. The release adds its row here.

| Record | Decision | Status |
| --- | --- | --- |
| [0001](0001-record-decisions.md) | Record the decisions that shape the project | accepted |
| [0002](0002-swap-the-session-not-the-login.md) | Switch accounts by swapping the stored session | accepted, extended by [0416](0416-decide-what-becomes-of-a-session-that-nobody-looks-after.md), with which the session in the page finds its tile also while no account plays |
| [0003](0003-deliver-each-release-to-the-chrome-web-store.md) | Deliver each release to the Chrome Web Store from the release workflow | accepted, extended by [0005](0005-look-after-the-store-every-day-from-a-closed-network.md) and [0010](0010-sign-in-to-the-store-without-a-stored-secret.md), the zip built from the tag replaced by [0013](0013-send-the-store-the-zip-that-the-release-attests.md), and the workflow now that of the blueprint, by [0014](0014-take-the-chrome-extension-kind-of-the-blueprint.md) |
| [0004](0004-save-a-new-sign-in-only-in-a-window.md) | Save a new sign-in by itself only in a window after "Add account" | accepted |
| [0005](0005-look-after-the-store-every-day-from-a-closed-network.md) | Look after the store every day, from jobs with a closed network | accepted, the build in the job *package* replaced by [0013](0013-send-the-store-the-zip-that-the-release-attests.md), and the workflow and `scripts/store-status.ts` now those of the blueprint, by [0014](0014-take-the-chrome-extension-kind-of-the-blueprint.md) |
| [0006](0006-seal-the-secrets-with-a-key-that-never-leaves-the-browser.md) | Seal the saved sessions and passwords with a key that never leaves the browser | accepted |
| [0007](0007-test-the-real-extension-against-a-fake-autodarts.md) | Test the real extension in Chromium against a fake Autodarts | accepted, extended by [0009](0009-watch-autodarts-and-the-next-chrome-before-the-players-do.md) and by [0015](0015-lint-with-web-ext-and-test-in-a-real-firefox.md), which runs the tests in Firefox as well |
| [0008](0008-lock-a-venue-display-with-pins-that-the-worker-checks.md) | Lock a venue display with PINs that the service worker checks | accepted, extended by [0018](0018-let-a-player-protect-and-remove-their-own-account.md), with which a player protects and removes their own account without the manager, and by [0019](0019-let-a-player-pin-hold-by-itself.md), with which a player's PIN changes only with itself, unless the manager PIN set it |
| [0009](0009-watch-autodarts-and-the-next-chrome-before-the-players-do.md) | Watch Autodarts and the next Chrome before the players do | accepted, extended by [0017](0017-compare-the-texts-of-the-store-every-morning.md), which compares the texts of the store as well |
| [0010](0010-sign-in-to-the-store-without-a-stored-secret.md) | Sign in to the Chrome Web Store with GitHub's OIDC token instead of a stored secret | accepted, and the workflow now that of the blueprint, with the same sign-in, by [0014](0014-take-the-chrome-extension-kind-of-the-blueprint.md) |
| [0011](0011-write-every-line-that-ships-in-typescript.md) | Write every line that ships in TypeScript, the service worker and the content script too | accepted |
| [0012](0012-run-one-package-in-chrome-edge-and-firefox.md) | Run one package in Chrome, Edge and Firefox | accepted; the lint with addons-linter alone and the check by hand replaced by [0015](0015-lint-with-web-ext-and-test-in-a-real-firefox.md) |
| [0013](0013-send-the-store-the-zip-that-the-release-attests.md) | Send the store the zip that the release attests | accepted, and the hook, the stored files and the comparison of the sha256 replaced by [0014](0014-take-the-chrome-extension-kind-of-the-blueprint.md) |
| [0014](0014-take-the-chrome-extension-kind-of-the-blueprint.md) | Take the Chrome extension kind of the blueprint | accepted |
| [0015](0015-lint-with-web-ext-and-test-in-a-real-firefox.md) | Lint with web-ext and test the add-on in a real Firefox | accepted |
| [0016](0016-join-a-lobby-with-a-parked-session.md) | Join a lobby with a parked session, in the service worker | accepted |
| [0017](0017-compare-the-texts-of-the-store-every-morning.md) | Compare the texts of the store with store/ every morning | accepted |
| [0018](0018-let-a-player-protect-and-remove-their-own-account.md) | Let a player protect and remove their own account without the manager | accepted, extended by [0019](0019-let-a-player-pin-hold-by-itself.md), with which a PIN that an account has changes only with itself, unless the manager PIN set it, and by [0416](0416-decide-what-becomes-of-a-session-that-nobody-looks-after.md), with which the accounts of guests leave by themselves |
| [0019](0019-let-a-player-pin-hold-by-itself.md) | Let a player's PIN hold by itself | accepted |
| [0020](0020-run-in-no-incognito-or-private-window.md) | Run in no incognito or private window | accepted |
| [0021](0021-test-the-oldest-and-the-next-browsers-every-morning.md) | Test the oldest browsers that the manifest allows, and the next Firefox, every morning | accepted |
| [0022](0022-keep-a-ring-of-events-without-personal-data-for-reports.md) | Keep a ring of events without personal data for bug reports | accepted |
| [0023](0023-say-that-a-board-isnt-shared-only-where-the-owner-proves-it.md) | Say that a board isn't shared only where the answer of its owner proves it | accepted |
| [0384](0384-fill-the-sign-in-page-of-autodarts-on-request.md) | Fill in the sign-in page of Autodarts on request, with activeTab | accepted |
| [0416](0416-decide-what-becomes-of-a-session-that-nobody-looks-after.md) | Decide what becomes of a session that nobody looks after | accepted |
| [0423](0423-line-the-players-up-for-the-board.md) | Line the players up for the board | accepted |
| [0428](0428-let-a-person-say-who-stays-on.md) | Let a person say who stays on, and keep the line over a restart | accepted |
| [0434](0434-ask-who-plays-after-a-break.md) | Ask who plays after a break | accepted |
