import { createWriteStream } from "node:fs";
import { link, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pipeline } from "node:stream/promises";
import {
  itemXml,
  xmlStart,
  xmlEnd,
  type Selection,
} from "../packages/shared/src/burp.ts";
import { extractDatabases } from "./archive.ts";
import { readTraffic } from "./database.ts";

export async function convert(
  input: string,
  output: string,
  selection: Selection = "all",
  includeFindings = true,
) {
  const directory = await mkdtemp(join(tmpdir(), "caido2burp-"));
  const stats = {
    requests: 0,
    responses: 0,
    sitemap: 0,
    findings: 0,
    sources: new Map<string, number>(),
  };
  try {
    await extractDatabases(input, directory);
    const staging = await mkdtemp(join(dirname(output), ".caido2burp-"));
    try {
      const file = join(staging, "export.xml");
      function* generate() {
        using db = new DatabaseSync(join(directory, "database.caido"), {
          readOnly: true,
        });
        using raw = new DatabaseSync(join(directory, "database_raw.caido"), {
          readOnly: true,
        });
        yield xmlStart();
        for (const { item, links } of readTraffic(
          db,
          raw,
          selection,
          includeFindings,
        )) {
          yield itemXml(item, links, atob);
          stats.requests++;
          if (item.response) stats.responses++;
          if (links.sitemap) stats.sitemap++;
          stats.findings += links.findings?.length ?? 0;
          stats.sources.set(
            item.source,
            (stats.sources.get(item.source) ?? 0) + 1,
          );
        }
        if (!stats.requests)
          throw new Error("No saved requests match this selection.");
        yield xmlEnd;
      }
      await pipeline(
        generate(),
        createWriteStream(file, { flags: "wx", mode: 0o600 }),
      );
      await link(file, output);
    } finally {
      await rm(staging, { recursive: true, force: true });
    }
    return { ...stats, sources: Object.fromEntries(stats.sources) };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
