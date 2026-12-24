import { useStore } from "@/store";
import { useI18n } from "vue-i18n";
import type { LinkNetworkResult } from "@/store/config";

/**
 * Applies the `network` of a payment link (AW-2026-102). Pages parse a link more than once per
 * load (mount, asset and account watchers), so concurrent calls share one in-flight decision and
 * a refusal is remembered: the user is asked, and told about a refusal, once per network. An
 * accepted switch is not cached - `config/switchEnvFromLink` is cheap and re-confirms if the user
 * later moves to another network.
 */
export function useLinkNetwork(reportError: (message: string) => unknown) {
  const store = useStore();
  const { t } = useI18n();
  const pending = new Map<string, Promise<boolean>>();
  const refused = new Set<string>();
  // Confirmed links overtaken by another network choice: the page must not ask again by itself
  // when it re-reads them, but the user may scan them again.
  const superseded = new Set<string>();

  // `link` is the raw link text: a refusal only covers that link, not a later one for the same
  // network opened in the same page instance. `scanned`: the user has just scanned the link, the
  // page did not merely re-read it.
  return async (network: string, link: string, scanned = false): Promise<boolean> => {
    const key = `${network}|${link}`;
    if (scanned) superseded.delete(key);
    if (refused.has(key) || superseded.has(key)) return false;
    let decision = pending.get(key);
    if (!decision) {
      decision = (async () => {
        let result: LinkNetworkResult = "refused";
        let failed = false;
        try {
          result = (await store.dispatch("config/switchEnvFromLink", {
            env: network,
            confirm: (canonicalEnv: string) =>
              window.confirm(t("pay.link_network_switch", { network: canonicalEnv })),
          })) as LinkNetworkResult;
        } catch (err) {
          // e.g. the public node lists could not be loaded: stay on the current network.
          console.error("Switching to the network of a payment link failed", err);
          failed = true;
        }
        if (result === "superseded") {
          superseded.add(key);
          await reportError(t("pay.link_network_superseded", { network }));
        } else if (result === "refused") {
          // A failure (public data unavailable) is not a refusal: the same link may be retried.
          if (!failed) refused.add(key);
          await reportError(t("pay.link_network_refused", { network }));
        }
        return result === "applied";
      })().finally(() => pending.delete(key));
      pending.set(key, decision);
    }
    return decision;
  };
}
