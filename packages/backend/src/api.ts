import { err, ok } from "shared";
import type { Page, Result, Snapshot } from "shared";

import { snapshot, traffic } from "./services";
import type { BackendSDK } from "./types";

export async function prepareExport(
  sdk: BackendSDK,
  includeFindings: boolean,
): Promise<Result<Snapshot>> {
  if (typeof includeFindings !== "boolean")
    return err("Invalid findings option.");
  try {
    return ok(await snapshot(sdk, includeFindings));
  } catch (error) {
    return err(error instanceof Error ? error.message : String(error));
  }
}

export async function readTraffic(
  sdk: BackendSDK,
  projectId: string,
  after?: string,
): Promise<Result<Page>> {
  // Caido's web app sends an undefined argument as JSON null.
  const cursor = after ?? undefined;
  if (
    typeof projectId !== "string" ||
    !projectId ||
    (cursor !== undefined && typeof cursor !== "string")
  )
    return err("Invalid export page.");
  try {
    return ok(await traffic(sdk, projectId, cursor));
  } catch (error) {
    return err(error instanceof Error ? error.message : String(error));
  }
}
