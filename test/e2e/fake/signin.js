// The stand-in for the sign-in page of Autodarts in the end-to-end tests, served at
// every address of https://auth.autodarts.io. It behaves as far as the extension sees
// it like the real page, an app of React:
//
// - /login shows the form, whose two fields carry the autocomplete tokens username
//   and current-password, the way the extension finds them;
// - the page keeps what is typed in its own state, from the input events of the
//   fields, as React does: a value that is set without an input event never reaches
//   the sign-in;
// - a sign-in posts the username and the password to the sign-in service, and on
//   success goes on to the address in `next`, such as /link?user_code=…, where a
//   person confirms the link of a device, which the extension leaves to them.
//
// body[data-state] says where the page is: "sign-in", "linking" or "refused", and on
// /link #who names the player who signed in and #code the code of the device.
(() => {
  const AUTH = "https://api.autodarts.com/auth/v1";
  const SIGNED_IN = "fake-sign-in";

  const form = document.querySelector("#login");
  const typed = { username: "", password: "" };

  /** The claims of an access token, which the fake service writes readable. */
  function claims(accessToken) {
    const payload = accessToken
      .split(".")[1]
      .replaceAll("-", "+")
      .replaceAll("_", "/");
    return JSON.parse(atob(payload));
  }

  function showLink() {
    const address = new URL(window.location.href);
    document.querySelector("#who").textContent =
      window.sessionStorage.getItem(SIGNED_IN) ?? "";
    document.querySelector("#code").textContent =
      address.searchParams.get("user_code") ?? "";
    document.querySelector("#link").hidden = false;
    document.body.dataset.state = "linking";
  }

  form.querySelector("#email").addEventListener("input", (event) => {
    typed.username = event.target.value;
  });
  form.querySelector("#password").addEventListener("input", (event) => {
    typed.password = event.target.value;
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const response = await fetch(`${AUTH}/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...typed, client_id: "autodarts-auth" }),
    });
    if (!response.ok) {
      form.querySelector("#login-error").hidden = false;
      document.body.dataset.state = "refused";
      return;
    }
    const session = await response.json();
    window.sessionStorage.setItem(SIGNED_IN, claims(session.access_token).name);
    const next = new URL(window.location.href).searchParams.get("next") ?? "/";
    window.location.assign(new URL(next, window.location.origin).href);
  });

  if (window.location.pathname === "/link") {
    showLink();
  } else {
    form.hidden = false;
    document.body.dataset.state = "sign-in";
  }
})();
