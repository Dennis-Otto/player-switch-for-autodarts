### Bug fixes

- **No lost session at a tap while Autodarts starts:** a tap in the moment after the Autodarts page loaded, as right after the computer started, could send the session of the player on the page to Autodarts twice, which ends it, and that player had to sign in again. The same could happen at a switch with a second Autodarts tab open. Player Switch now waits until the page has renewed its session, also on a slow computer whose page takes longer than eight seconds to start.
- **A new account is saved at once:** after a sign-in on a page whose pictures load longer than its code, saving the account took about nine seconds, and the popup stayed empty for as long.
- **The house account comes back:** with **Return after a break** in the venue mode, a display whose house account someone signed out on the Autodarts page stayed signed out until somebody opened the popup. It now returns to the house account when that account remembers its password.
- **Nobody is sent away as they play:** the return after a break no longer switches to the house account when a player touches the display while Player Switch waits for Autodarts.
- **Sign in again shows in time:** a player who signed out on the Autodarts page while the popup was open kept a tile that looked ready after the next switch, and only failed at the tap. The tile now says **Sign in again**, and the badge counts it.
- **Sessions outlive a change at Autodarts:** when Autodarts changes what it says of an account, so that Player Switch can't read it until an update, a tap, **Add account** or **Save account** no longer costs the player the session.
- **Copy diagnostics** shows the last events in Firefox again, where a failure at each start of the extension filled the list, and it now says when the display returned after a break.
- **A clock that is set back** no longer locks the PINs for longer than a minute, or keeps the display from returning after a break, until it catches up.
