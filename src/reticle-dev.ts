import { reticle, registerStore, tanstackQueryStore } from "@reticlehq/browser";
import { registerCapabilities } from "@reticlehq/react";
import type { QueryClient } from "@tanstack/react-query";
declare const __RETICLE_TOKEN__: string;
export function registerQueries(client: QueryClient) {
  if (import.meta.env.DEV) registerStore("queries", tanstackQueryStore(client));
}
if (import.meta.env.DEV) {
  registerCapabilities({
    testids: ["live-data-table", "no-results"],
    signals: [],
    stores: ["queries"],
  });
  reticle.connect({
    token: __RETICLE_TOKEN__,
    captureNetworkBodies: true,
    overlay: false,
    projectId: "tanstack-start-ts-603a941e",
  });
}
