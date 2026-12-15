import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { crc32, deflateRawSync, zstdCompressSync } from "node:zlib";

export const request = Buffer.concat([
  Buffer.from(
    "POST /data.bin?a=1&b=%2F HTTP/1.1\r\nHost: [2001:db8::1]:8443\r\nContent-Length: 4\r\n\r\n",
  ),
  Buffer.from([0, 255, 128, 9]),
]);
export const response = Buffer.concat([
  Buffer.from(
    "HTTP/1.1 201 Created\r\ncOnTeNt-TyPe: application/octet-stream\r\n\r\n",
  ),
  Buffer.from([1, 0, 127, 255, 13, 10]),
]);
export const second = Buffer.from(
  "GET /other HTTP/1.1\r\nHost: example.test\r\n\r\n",
);

type File = { name: string; data: Buffer; method: number; badCrc?: boolean };

export function zip(files: File[]) {
  const records: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name);
    const data =
      file.method === 93
        ? zstdCompressSync(file.data)
        : file.method === 8
          ? deflateRawSync(file.data)
          : file.data;
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50);
    header.writeUInt16LE(63, 4);
    header.writeUInt16LE(file.method, 8);
    header.writeUInt32LE(file.badCrc ? 1 : crc32(file.data), 14);
    header.writeUInt32LE(data.length, 18);
    header.writeUInt32LE(file.data.length, 22);
    header.writeUInt16LE(name.length, 26);
    records.push(header, name, data);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    header.copy(central, 6, 4);
    central.writeUInt32LE(offset, 42);
    directory.push(central, name);
    offset += header.length + name.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(Buffer.concat(directory).length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...records, ...directory, end]);
}

export function fixture(
  dir: string,
  options: { missing?: boolean; badCrc?: boolean; legacy?: boolean } = {},
) {
  const mainPath = join(dir, "main.db");
  const rawPath = join(dir, "raw.db");
  const replay = options.legacy ? "replay_entries" : "replay_entries_http";
  {
    using main = new DatabaseSync(mainPath);
    using raw = new DatabaseSync(rawPath);
    main.exec(`
      CREATE TABLE requests (id INTEGER PRIMARY KEY, host TEXT, method TEXT, path TEXT, length INTEGER,
        port INTEGER, raw_id INTEGER, is_tls INTEGER, query TEXT, file_extension TEXT, source TEXT,
        response_id INTEGER, alteration TEXT, edited INTEGER, created_at INTEGER, metadata_id INTEGER);
      CREATE TABLE requests_metadata (id INTEGER PRIMARY KEY, color TEXT);
      CREATE TABLE responses (id INTEGER PRIMARY KEY, raw_id INTEGER, length INTEGER, status_code INTEGER, roundtrip_time INTEGER);
      CREATE TABLE intercept_entries (id INTEGER PRIMARY KEY, request_id INTEGER);
      CREATE TABLE sitemap_entries (id INTEGER PRIMARY KEY, kind TEXT, request_id INTEGER, parent_id INTEGER);
      CREATE TABLE replay_session_collections (id INTEGER PRIMARY KEY, name TEXT);
      CREATE TABLE replay_sessions (id INTEGER PRIMARY KEY, name TEXT, collection_id INTEGER);
      CREATE TABLE ${replay} (id INTEGER PRIMARY KEY, session_id INTEGER, request_id INTEGER, created_at INTEGER);
      CREATE TABLE findings (id INTEGER PRIMARY KEY, request_id INTEGER, title TEXT, reporter TEXT, description TEXT${options.legacy ? "" : ", hidden INTEGER DEFAULT 0"});
      INSERT INTO requests VALUES
        (4,'2001:db8::1','POST','/data.bin',${request.length},8443,7,1,'a=1&b=%2F','.bin','intercept',13,'none',0,1704164645123,3),
        (9,'example.test','GET','/other',${second.length},80,2,0,'',NULL,'replay',NULL,'manual',1,1704164646000,NULL),
        (12,'example.test','GET','/other',${second.length},80,8,0,'',NULL,'plugin',NULL,'none',0,1704164647000,NULL);
      INSERT INTO responses VALUES (13,44,${response.length},201,7);
      INSERT INTO requests_metadata VALUES (3,'blue');
      INSERT INTO intercept_entries VALUES (5,4);
      INSERT INTO sitemap_entries VALUES (1,'domain',NULL,NULL),(2,'request',NULL,1),(3,'request_query',4,2),(4,'request',4,1);
      INSERT INTO replay_session_collections VALUES (1,'Demo');
      INSERT INTO replay_sessions VALUES (2,'Sample',1);
      INSERT INTO ${replay} VALUES (7,2,9,1704164646000),(8,2,NULL,1704164648000);
      INSERT INTO findings (id,request_id,title,reporter,description) VALUES
        (1,4,'Sample <A>','Test','one & two'),(2,4,'Another','Test','second');
    `);
    if (!options.legacy) {
      main.exec(`
        CREATE TABLE replay_entries_http_pipeline (id INTEGER PRIMARY KEY, session_id INTEGER, created_at INTEGER);
        CREATE TABLE replay_entry_http_pipeline_request_ids (entry_id INTEGER, request_id INTEGER);
        INSERT INTO replay_entries_http_pipeline VALUES (15,2,1704164647000);
        INSERT INTO replay_entry_http_pipeline_request_ids VALUES (15,9);
        CREATE TABLE automate_sessions (id INTEGER PRIMARY KEY, name TEXT);
        CREATE TABLE automate_entries (id INTEGER PRIMARY KEY, name TEXT, session_id INTEGER);
        CREATE TABLE automate_entry_requests (sequence_id INTEGER, automate_entry_id INTEGER, request_id INTEGER);
        INSERT INTO automate_sessions VALUES (3,'Group');
        INSERT INTO automate_entries VALUES (4,'Run',3);
        INSERT INTO automate_entry_requests VALUES (11,4,12);
      `);
    }
    raw.exec(
      "CREATE TABLE requests_raw (id INTEGER PRIMARY KEY, data BLOB); CREATE TABLE responses_raw (id INTEGER PRIMARY KEY, data BLOB)",
    );
    raw
      .prepare("INSERT INTO requests_raw VALUES (7,?), (2,?), (8,?)")
      .run(request, second, second);
    if (!options.missing)
      raw.prepare("INSERT INTO responses_raw VALUES (44,?)").run(response);
  }
  const path = join(dir, "fixture.caidobak");
  writeFileSync(
    path,
    zip([
      {
        name: "database.caido",
        method: options.legacy ? 0 : 93,
        data: readFileSync(mainPath),
        badCrc: options.badCrc,
      },
      {
        name: "database_raw.caido",
        method: options.legacy ? 8 : 93,
        data: readFileSync(rawPath),
      },
      { name: "config.caido", data: Buffer.from("excluded"), method: 93 },
      {
        name: "metadata.json",
        data: Buffer.from('{"edition":1,"version":"0.59.0"}'),
        method: 8,
      },
    ]),
  );
  return path;
}
