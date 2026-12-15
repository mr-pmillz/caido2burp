import { prepareExport, readTraffic } from "./api";
import type { BackendSDK } from "./types";

export function init(sdk: BackendSDK) {
  sdk.api.register("prepareExport", prepareExport);
  sdk.api.register("readTraffic", readTraffic);
}
