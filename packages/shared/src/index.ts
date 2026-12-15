import type { DefinePluginPackageSpec } from "@caido/sdk-shared";

import type { API } from "./api";
import type { Events } from "./events";

export { type Result, ok, err } from "./result";
export type { API, Snapshot, Page } from "./api";
export * from "./burp";
export type { Events } from "./events";

export type Spec = DefinePluginPackageSpec<{
  manifestId: "caido2burp";
  api: API;
  events: Events;
}>;
