export type Traffic = {
  id: string;
  host: string;
  port: number;
  isTls: boolean;
  method: string;
  path: string;
  query: string;
  fileExtension?: string;
  createdAt: string | number;
  source: string;
  metadata: { color?: string };
  alteration: string;
  edited: boolean;
  length: number;
  raw: string;
  response?: {
    statusCode: number;
    length: number;
    roundtripTime: number;
    raw: string;
  };
};

export type Links = {
  sitemap?: boolean;
  replay?: string[];
  findings?: string[];
  automate?: string[];
};

export const selections = {
  all: "All HTTP traffic",
  sitemap: "Sitemap",
  intercept: "HTTP history",
  replay: "Replay history",
  findings: "Requests with findings",
  automate: "Automate",
  plugin: "Plugins",
  workflow: "Workflows",
} as const;

export type Selection = keyof typeof selections;

export function matches(selection: Selection, source: string, links: Links) {
  return (
    selection === "all" ||
    source.toLowerCase() === selection ||
    (selection === "sitemap" && links.sitemap === true) ||
    (selection === "replay" && links.replay !== undefined) ||
    (selection === "automate" && links.automate !== undefined) ||
    (selection === "findings" && links.findings !== undefined)
  );
}

export function findingNote(
  title: string,
  reporter: string,
  description?: string,
  hidden = false,
) {
  return `Finding${hidden ? " (hidden)" : ""} [${reporter}] ${title}${(description ?? "") !== "" ? "\n" + description : ""}`;
}

export function replayNote(collection: string, session: string, entry: string) {
  return `Replay ${collection} / ${session} #${entry}`;
}

export function automateNote(session: string, entry: string, sequence: string) {
  return `Automate ${session} / ${entry} #${sequence}`;
}

function time(date: Date) {
  const [day, dd, month, year, clock] = date.toUTCString().split(" ");
  if (clock === undefined) throw new Error("Invalid capture timestamp");
  return `${day?.slice(0, 3)} ${month} ${dd} ${clock} UTC ${year}`;
}

export function xmlStart(date = new Date()) {
  return `<?xml version="1.0"?>
<!DOCTYPE items [
<!ELEMENT items (item*)>
<!ATTLIST items burpVersion CDATA "">
<!ATTLIST items exportTime CDATA "">
<!ELEMENT item (time, url, host, port, protocol, method, path, extension, request, status, responselength, mimetype, response, comment)>
<!ELEMENT time (#PCDATA)>
<!ELEMENT url (#PCDATA)>
<!ELEMENT host (#PCDATA)>
<!ATTLIST host ip CDATA "">
<!ELEMENT port (#PCDATA)>
<!ELEMENT protocol (#PCDATA)>
<!ELEMENT method (#PCDATA)>
<!ELEMENT path (#PCDATA)>
<!ELEMENT extension (#PCDATA)>
<!ELEMENT request (#PCDATA)>
<!ATTLIST request base64 (true|false) "false">
<!ELEMENT status (#PCDATA)>
<!ELEMENT responselength (#PCDATA)>
<!ELEMENT mimetype (#PCDATA)>
<!ELEMENT response (#PCDATA)>
<!ATTLIST response base64 (true|false) "false">
<!ELEMENT comment (#PCDATA)>
]>
<items burpVersion="" exportTime="${time(date)}">
`;
}

export const xmlEnd = "</items>\n";

function clean(value: string) {
  return value.replace(
    /[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu,
    "\ufffd",
  );
}

function escape(value: string) {
  return clean(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\r", "&#13;");
}

function cdata(value: string) {
  return `<![CDATA[${clean(value).replaceAll("]]>", "]]]]><![CDATA[>").replaceAll("\r", "]]>&#13;<![CDATA[")}]]>`;
}

const mimeNames: Record<string, string> = {
  "text/html": "HTML",
  "application/xhtml+xml": "HTML",
  "application/json": "JSON",
  "text/json": "JSON",
  "text/javascript": "script",
  "application/javascript": "script",
  "application/x-javascript": "script",
  "text/css": "CSS",
  "text/plain": "text",
  "text/xml": "XML",
  "application/xml": "XML",
  "image/jpeg": "JPEG",
  "image/png": "PNG",
  "image/gif": "GIF",
  "image/svg+xml": "SVG",
  "application/pdf": "PDF",
};

function mime(raw: string) {
  const headers = raw.split(/\r?\n\r?\n/, 1)[0];
  const type = /^content-type:[ \t]*([^;\s]+)/im
    .exec(headers ?? "")?.[1]
    ?.toLowerCase();
  if (type === undefined) return "";
  if (type.endsWith("+json")) return "JSON";
  if (
    type.endsWith("+xml") &&
    type !== "image/svg+xml" &&
    type !== "application/xhtml+xml"
  )
    return "XML";
  return Object.hasOwn(mimeNames, type) ? mimeNames[type] : "";
}

function checkRaw(raw: string, expected: number, id: string) {
  const padding = raw.endsWith("==") ? 2 : raw.endsWith("=") ? 1 : 0;
  if (
    raw.length === 0 ||
    raw.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(raw)
  ) {
    throw new Error(`Invalid or missing raw data for request #${id}`);
  }
  if ((raw.length / 4) * 3 - padding !== expected)
    throw new Error(`Message length mismatch for request #${id}`);
  return raw;
}

export function itemXml(
  item: Traffic,
  links: Links,
  decode: (base64: string) => string,
) {
  const protocol = item.isTls ? "https" : "http";
  const host = item.host;
  if (
    !host ||
    !Number.isInteger(item.port) ||
    item.port < 1 ||
    item.port > 65535
  ) {
    throw new Error(`Invalid destination for request #${item.id}`);
  }
  const authority =
    host.includes(":") && !host.startsWith("[") ? `[${host}]` : host;
  const port = item.port === (item.isTls ? 443 : 80) ? "" : `:${item.port}`;
  const path = (item.path || "/") + (item.query ? "?" + item.query : "");
  const url = `${protocol}://${authority}${port}${path.startsWith("/") ? "" : "/"}${path}`;
  const response = item.response;
  const raw = response ? checkRaw(response.raw, response.length, item.id) : "";
  const date = new Date(item.createdAt);
  const notes = [
    `Caido #${item.id} · ${item.source.toLowerCase()} · ${date.toISOString()}`,
    links.sitemap === true ? "Sitemap" : "",
    (item.metadata.color ?? "") !== "" ? `Color ${item.metadata.color}` : "",
    item.edited || item.alteration.toLowerCase() !== "none"
      ? `Edited · ${item.alteration.toLowerCase()}`
      : "",
    response
      ? `Round trip ${response.roundtripTime} ms`
      : "No response captured",
    ...(links.replay ?? []),
    ...(links.automate ?? []),
    ...(links.findings ?? []),
  ].filter(Boolean);
  return `  <item>
    <time>${time(date)}</time>
    <url>${cdata(url)}</url>
    <host ip="">${escape(host)}</host>
    <port>${item.port}</port>
    <protocol>${protocol}</protocol>
    <method>${cdata(item.method)}</method>
    <path>${cdata(path)}</path>
    <extension>${escape((item.fileExtension ?? "").replace(/^\./, "") || "null")}</extension>
    <request base64="true"><![CDATA[${checkRaw(item.raw, item.length, item.id)}]]></request>
    <status>${response?.statusCode ?? 0}</status>
    <responselength>${response?.length ?? 0}</responselength>
    <mimetype>${mime(decode(raw.slice(0, 131072)))}</mimetype>
    <response base64="true"><![CDATA[${raw}]]></response>
    <comment>${escape(notes.join("\n"))}</comment>
  </item>
`;
}
