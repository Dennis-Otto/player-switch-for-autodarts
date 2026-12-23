/**
 * "Manage accounts": opens the actions of every account, with "Forget all accounts" and
 * "Copy diagnostics", and closes them again. While a manager PIN is set, it opens only with
 * that PIN.
 */
import { diagnosticsText } from "../diagnostics.ts";
import {
  type Manage,
  mustUnlock,
  showsForgetAll,
  toggled,
} from "../popup-model.ts";
import { confirmDialog } from "./dialogs.ts";
import { find, runningVersion, t } from "./dom.ts";
import { language } from "./language.ts";
import type { Requests } from "./requests.ts";
import { runningBrowser } from "./support.ts";
import { closeRemember } from "./tile.ts";

/** Wires "Manage accounts", and answers with what shows its two buttons after a view. */
export function mountManage(requests: Requests): () => void {
  const profiles = find("#profiles");
  const manageButton = find("#manage");
  // "Forget all accounts", which shows in "Manage accounts" while an account is saved.
  const forgetAllButton = document.querySelector<HTMLElement>("#forget-all");
  // "Copy diagnostics", beside "Report a problem" in the popup, in "Manage accounts".
  const diagnosticsButton = document.querySelector<HTMLElement>("#diagnostics");

  /**
   * Shows "Forget all accounts" in "Manage accounts" while an account is saved, and
   * "Copy diagnostics" in "Manage accounts".
   */
  function show(): void {
    if (forgetAllButton !== null) {
      forgetAllButton.hidden = !showsForgetAll(
        requests.manage.managing,
        requests.view.profiles.length,
      );
    }
    if (diagnosticsButton !== null) {
      diagnosticsButton.hidden = !requests.manage.managing;
    }
  }

  /** Opens or closes "Manage accounts"; closed, it has forgotten the manager PIN. */
  function setManage(next: Manage): void {
    requests.manage = next;
    const { managing } = next;
    document.body.classList.toggle("managing", managing);
    manageButton.setAttribute("aria-pressed", String(managing));
    for (const menu of profiles.querySelectorAll<HTMLElement>(".menu")) {
      menu.hidden = !managing;
    }
    for (const button of profiles.querySelectorAll<HTMLElement>(".tile")) {
      button.inert = managing;
    }
    if (!managing) {
      for (const item of profiles.querySelectorAll<HTMLElement>(".profile")) {
        closeRemember(item);
      }
    }
    show();
  }

  // "Manage accounts" is a toggle with a name that stays: pressed, it shows the actions
  // of every account, and pressed again, the tiles. While a manager PIN guards it, it
  // opens only with that PIN, which it forgets again as it closes.
  manageButton.addEventListener("click", async () => {
    if (requests.busy) {
      return;
    }
    if (mustUnlock(requests.manage, requests.view.venue.manager)) {
      const reply = await requests.send({ action: "unlock" });
      if (reply === undefined || "error" in reply || !reply.ok) {
        return;
      }
    }
    setManage(toggled(requests.manage));
  });

  // Forgets every account after a yes, as before the display changes hands. "Manage
  // accounts" closes once they are gone, and with it the manager PIN, which is gone too.
  forgetAllButton?.addEventListener("click", async () => {
    if (requests.busy) {
      return;
    }
    const confirmed = await confirmDialog({
      title: t("forgetAll"),
      text: t("forgetAllConfirm"),
      confirm: t("forgetAll"),
      cancel: t("cancel"),
    });
    if (!confirmed) {
      return;
    }
    const reply = await requests.send({ action: "forgetAll" });
    if (reply !== undefined && "ok" in reply && reply.ok) {
      setManage({ managing: false, managerPin: null });
      manageButton.focus();
    }
  });

  // Puts what a bug report needs on the clipboard: how the accounts stand and the last
  // events, never a name, a token or a password. The status line says where it goes.
  diagnosticsButton?.addEventListener("click", async () => {
    if (requests.busy) {
      return;
    }
    const reply = await requests.send({ action: "diagnostics" });
    if (reply === undefined || !("ok" in reply) || !reply.ok) {
      return;
    }
    if (reply.diagnostics === undefined) {
      return;
    }
    const text = diagnosticsText(reply.diagnostics, {
      version: runningVersion(),
      browser: runningBrowser(),
      language,
      browserLanguage: navigator.language,
    });
    try {
      await navigator.clipboard.writeText(text);
      requests.showStatus(t("diagnosticsCopied"), false, {
        anchor: "report",
        label: t("diagnosticsHelp"),
      });
    } catch {
      requests.showStatus(t("diagnosticsNotCopied"), true);
    }
  });

  return show;
}
