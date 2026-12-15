import { itemXml, matches, xmlEnd, xmlStart } from "shared";
import type { API, Result, Selection } from "shared";

export type Progress = {
  total: number;
  checked: number;
  written: number;
  missing: number;
};

function unwrap<T>(result: Result<T>) {
  if (result.kind === "Error") throw new Error(result.error);
  return result.value;
}

export async function exportProject(
  api: API,
  selection: Selection,
  includeFindings: boolean,
  signal: AbortSignal,
  update: (progress: Progress) => void,
) {
  const snapshot = unwrap(await api.prepareExport(includeFindings));
  signal.throwIfAborted();
  const index = new Map(snapshot.links);
  const progress = {
    total: snapshot.count,
    checked: 0,
    written: 0,
    missing: 0,
  };
  update({ ...progress });
  const parts: BlobPart[] = [xmlStart()];
  let lastId = 0;
  let after: string | undefined;
  while (lastId < snapshot.lastId) {
    const page = unwrap(await api.readTraffic(snapshot.projectId, after));
    signal.throwIfAborted();
    const batch: string[] = [];
    for (const item of page.items) {
      const id = Number(item.id);
      if (id > snapshot.lastId) break;
      if (!Number.isSafeInteger(id) || id <= lastId)
        throw new Error("Caido returned requests out of order.");
      lastId = id;
      progress.checked++;
      const links = index.get(item.id) ?? {};
      if (!matches(selection, item.source, links)) continue;
      batch.push(itemXml(item, links, atob));
      progress.written++;
      if (!item.response) progress.missing++;
    }
    if (batch.length > 0) parts.push(new Blob(batch));
    update({ ...progress });
    if (
      page.after === undefined ||
      after === page.after ||
      page.items.length === 0
    )
      break;
    after = page.after;
  }
  if (progress.checked !== snapshot.count || lastId !== snapshot.lastId) {
    throw new Error(
      "The request list changed or a page is missing. Start a new export.",
    );
  }
  if (progress.written === 0)
    throw new Error("No saved requests match this selection.");
  parts.push(xmlEnd);
  return { file: new Blob(parts, { type: "application/xml" }), ...progress };
}

export function download(file: Blob, selection: Selection) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = `caido-${selection}-${new Date().toISOString().replaceAll(":", "-")}.xml`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
