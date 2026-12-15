import type { DatabaseSync, StatementSync, SQLOutputValue } from "node:sqlite";
import {
  automateNote,
  findingNote,
  replayNote,
  type Links,
  type Traffic,
  matches,
  type Selection,
} from "../packages/shared/src/burp.ts";

function readLinks(db: DatabaseSync, includeFindings: boolean) {
  const tables = new Set(
    db
      .prepare("SELECT name FROM sqlite_schema WHERE type='table'")
      .all()
      .map((row) => row.name),
  );
  const index = new Map<string, Links>();
  function get(id: SQLOutputValue | undefined) {
    const key = String(id);
    const link = index.get(key) ?? {};
    index.set(key, link);
    return link;
  }
  if (tables.has("sitemap_entries")) {
    for (const row of db
      .prepare(
        "SELECT request_id FROM sitemap_entries WHERE request_id IS NOT NULL",
      )
      .iterate()) {
      get(row.request_id).sitemap = true;
    }
  }
  if (includeFindings && tables.has("findings")) {
    const hidden = db
      .prepare(
        "SELECT 1 FROM pragma_table_info('findings') WHERE name='hidden'",
      )
      .get();
    for (const row of db
      .prepare(
        `SELECT request_id, title, reporter, description, ${hidden ? "hidden" : "0 AS hidden"} FROM findings ORDER BY id`,
      )
      .iterate()) {
      (get(row.request_id).findings ??= []).push(
        findingNote(
          String(row.title),
          String(row.reporter),
          String(row.description ?? ""),
          Boolean(row.hidden),
        ),
      );
    }
  }
  for (const table of [
    "replay_entries_http",
    "replay_entries",
    "replay_entries_http_pipeline",
  ]) {
    if (!tables.has(table)) continue;
    const pipeline = table === "replay_entries_http_pipeline";
    const records = db.prepare(`
      SELECT e.id, ${pipeline ? "p" : "e"}.request_id, s.name AS session, c.name AS collection
      FROM ${table} e
      ${pipeline ? "JOIN replay_entry_http_pipeline_request_ids p ON p.entry_id=e.id" : ""}
      JOIN replay_sessions s ON s.id=e.session_id
      LEFT JOIN replay_session_collections c ON c.id=s.collection_id
      WHERE ${pipeline ? "p" : "e"}.request_id IS NOT NULL ORDER BY e.created_at, e.id`);
    for (const row of records.iterate()) {
      (get(row.request_id).replay ??= []).push(
        replayNote(
          String(row.collection ?? ""),
          String(row.session),
          String(row.id),
        ),
      );
    }
  }
  if (tables.has("automate_entry_requests")) {
    for (const row of db
      .prepare(
        `
      SELECT a.request_id, a.sequence_id, e.name AS entry, s.name AS session
      FROM automate_entry_requests a JOIN automate_entries e ON e.id=a.automate_entry_id
      JOIN automate_sessions s ON s.id=e.session_id ORDER BY a.sequence_id`,
      )
      .iterate()) {
      (get(row.request_id).automate ??= []).push(
        automateNote(
          String(row.session),
          String(row.entry),
          String(row.sequence_id),
        ),
      );
    }
  }
  return index;
}

function rawData(
  statement: StatementSync,
  id: unknown,
  length: unknown,
  kind: string,
  requestId: string,
) {
  const data = typeof id === "number" ? statement.get(id)?.data : undefined;
  if (
    !(data instanceof Uint8Array) ||
    data.length !== length ||
    data.length === 0
  ) {
    throw new Error(
      `Missing or inconsistent raw ${kind} for request #${requestId}`,
    );
  }
  return Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString(
    "base64",
  );
}

export function* readTraffic(
  db: DatabaseSync,
  raw: DatabaseSync,
  selection: Selection,
  includeFindings: boolean,
) {
  for (const database of [db, raw])
    database.exec("PRAGMA trusted_schema=OFF; PRAGMA query_only=ON");
  const links = readLinks(db, includeFindings);
  const request = raw.prepare("SELECT data FROM requests_raw WHERE id=?");
  const response = raw.prepare("SELECT data FROM responses_raw WHERE id=?");
  const rows = db.prepare(`
    SELECT r.id, r.host, r.method, r.path, r.port, r.is_tls, r.query, r.file_extension,
           r.created_at, r.source, r.alteration, r.edited, r.raw_id, r.length, m.color,
           r.response_id, s.status_code, s.raw_id AS response_raw_id, s.length AS response_length, s.roundtrip_time
    FROM requests r
    LEFT JOIN responses s ON r.response_id=s.id
    LEFT JOIN requests_metadata m ON m.id=r.metadata_id
    ORDER BY r.id`);
  for (const row of rows.iterate()) {
    const id = String(row.id);
    const info = links.get(id) ?? {};
    const source = String(row.source);
    if (!matches(selection, source, info)) continue;
    const item: Traffic = {
      id,
      source,
      createdAt: Number(row.created_at),
      host: String(row.host),
      port: Number(row.port),
      isTls: Boolean(row.is_tls),
      method: String(row.method),
      path: String(row.path),
      query: String(row.query ?? ""),
      fileExtension: String(row.file_extension ?? ""),
      metadata: { color: String(row.color ?? "") },
      edited: Boolean(row.edited),
      alteration: String(row.alteration),
      length: Number(row.length),
      raw: rawData(request, row.raw_id, row.length, "request", id),
      response:
        row.response_id == null
          ? undefined
          : {
              statusCode: Number(row.status_code),
              length: Number(row.response_length),
              roundtripTime: Number(row.roundtrip_time),
              raw: rawData(
                response,
                row.response_raw_id,
                row.response_length,
                "response",
                id,
              ),
            },
    };
    yield { item, links: info };
  }
}
