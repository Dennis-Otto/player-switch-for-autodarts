### Bug fixes

- **A sign-in stays on the page:** when Player Switch saved a new player in the moment in which Autodarts loaded its page again after the sign-in, the page could end up signed out, and that player had to tap their tile or sign in once more. The session now reaches the page as soon as it has loaded.
- **No lost session at a tap on a page that just opened:** over a slow network, a tap in the first moment of an Autodarts page on which nobody played could send the session of the player to Autodarts twice, which ends it, and that player had to sign in again.
