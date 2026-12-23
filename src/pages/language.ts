/**
 * The language of the texts that show, so that names and times read the same: the browser
 * may run in a language the extension has no texts for. It stands in a file of its own, as it
 * asks the browser at once, and `dom.ts` also loads in a test without one.
 */
import { t } from "./dom.ts";

export const language = t("locale");
