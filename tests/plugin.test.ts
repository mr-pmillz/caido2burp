import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { XMLParser, XMLValidator } from "fast-xml-parser";
import { buildSchema, graphqlSync, parse, validate } from "graphql";
import { prepareExport, readTraffic } from "../packages/backend/src/api.ts";
import { queries, replayQuery } from "../packages/backend/src/queries.ts";
import type { BackendSDK } from "../packages/backend/src/types.ts";
import { exportProject } from "../packages/frontend/src/export.ts";
import { itemXml, type Traffic } from "../packages/shared/src/burp.ts";
import type { API } from "../packages/shared/src/api.ts";
import { second } from "./fixture.ts";

for (const [version, path] of [
  ["0.59.0", require.resolve("schema-proxy-0.59/graphql")],
  ["0.60.1", require.resolve("@caido/schema-proxy/graphql")],
] as const) {
  test(`all plugin operations validate against Caido ${version}'s published proxy schema`, () => {
    const schema = buildSchema(readFileSync(path, "utf8"));
    const { data } = graphqlSync({ schema, source: queries.replayTypes });
    const types = data as { __type: { possibleTypes: { name: string }[] } };
    const operations = {
      ...queries,
      replay: replayQuery(types.__type.possibleTypes.map((t) => t.name)),
    };
    for (const [name, operation] of Object.entries(operations)) {
      assert.deepEqual(
        validate(schema, parse(operation)).map((e) => e.message),
        [],
        name,
      );
    }
  });
}

const item: Traffic = {
  id: "1",
  host: "example.test",
  port: 80,
  isTls: false,
  method: "GET",
  path: "/other",
  query: "",
  source: "INTERCEPT",
  alteration: "NONE",
  edited: false,
  createdAt: 1704164645123,
  metadata: {},
  length: second.length,
  raw: second.toString("base64"),
};

test("XML handles control characters, CDATA boundaries, query delimiters and non-ASCII comments", () => {
  const bytes = Buffer.from(
    "HTTP/2 200 OK\r\ncontent-type: application/problem+json; charset=utf-8\r\n\r\n{}",
  );
  const input = {
    ...item,
    path: "/x]]>😀",
    query: "?one=2&b=%3C",
    response: {
      raw: bytes.toString("base64"),
      statusCode: 200,
      roundtripTime: 9,
      length: bytes.length,
    },
  };
  const xml = itemXml(input, { findings: ["a\0<&>💡\ud800"] }, atob);
  assert.equal(XMLValidator.validate(xml), true);
  const { item: result } = new XMLParser().parse(xml);
  assert.equal(result.mimetype, "JSON");
  assert.equal(result.url, "http://example.test/x]]>😀??one=2&b=%3C");
  assert.match(result.comment, /a�<&>💡�/u);
  assert.throws(() => itemXml({ ...item, raw: "<bad>" }, {}, atob), /Invalid/);
  assert.throws(
    () =>
      itemXml(
        { ...input, response: { ...input.response, length: 2 } },
        {},
        atob,
      ),
    /length mismatch/,
  );
});

function mockProject() {
  let project = "abc";
  const paged = (nodes: unknown[], cursor?: string) => ({
    nodes,
    pageInfo: { hasNextPage: !!cursor, endCursor: cursor },
  });
  const ref = { request: { id: "1" } };
  function execute(operation: string, variables: Record<string, string>) {
    const after = variables.after;
    switch (operation) {
      case queries.start:
        return {
          requests: { nodes: [{ id: "5" }], count: { value: 2 } },
          sitemapRootEntries: { nodes: [{ id: "x" }] },
        };
      case queries.sitemap:
        return { sitemapDescendantEntries: { nodes: [{}, ref, ref] } };
      case queries.findings:
        return {
          findings: paged(
            [
              {
                ...ref,
                title: after ? "Second" : "First",
                reporter: "Example",
                hidden: false,
              },
            ],
            after ? undefined : "page",
          ),
        };
      case queries.sessions:
        return { replaySessions: paged([{ id: "3", name: "Session" }]) };
      case queries.automate:
        return {
          automateSessions: paged([
            { name: "Group", entries: [{ id: "11", name: "Run" }] },
          ]),
        };
      case queries.sequences:
        return {
          automateEntry: { requests: paged([{ sequenceId: "2", ...ref }]) },
        };
      case queries.replayTypes:
        return {
          __type: { possibleTypes: [{ name: "ReplaySessionHttpPipeline" }] },
        };
      case replayQuery(["ReplaySessionHttpPipeline"]):
        return {
          replaySession: {
            collection: { name: "Collection" },
            entries: paged(
              after
                ? [{ id: "2", httpEntries: [{ request: { id: "5" } }] }]
                : [{ id: "1", ...ref }],
              after ? undefined : "more",
            ),
          },
        };
      case queries.traffic:
        return {
          requests: after
            ? paged([
                { ...item, id: "5", source: "REPLAY" },
                { ...item, id: "6" },
              ])
            : paged([item], "next"),
        };
      default:
        throw new Error("Unexpected operation");
    }
  }
  const sdk = {
    projects: {
      getCurrent: async () => ({
        getId: () => project,
        getStatus: () => "ready",
      }),
    },
    graphql: {
      execute: async (document: string, variables: Record<string, string>) => ({
        data: execute(document, variables),
      }),
    },
  } as unknown as BackendSDK;
  // Caido's web app sends each argument as JSON, an undefined one as null.
  const sent = <T>(value: T): T => JSON.parse(JSON.stringify(value ?? null));
  const api: API = {
    prepareExport: (include) => prepareExport(sdk, sent(include)),
    readTraffic: (projectId, after) =>
      readTraffic(sdk, sent(projectId), sent(after)),
  };
  return {
    api,
    change: () => {
      project = "different";
    },
  };
}

test("live export pages metadata and traffic, preserves shared Replay references and stops at the original last ID", async () => {
  const { api } = mockProject();
  const signal = new AbortController().signal;
  const data = await exportProject(api, "all", true, signal, () => {});
  const xml = await data.file.text();
  assert.equal(XMLValidator.validate(xml), true);
  assert.equal(data.written, 2);
  assert.equal(data.missing, 2);
  assert.match(xml, /Sitemap/);
  assert.match(xml, /First[\s\S]+Second/);
  assert.match(xml, /Replay Collection \/ Session #1/);
  assert.match(xml, /Replay Collection \/ Session #2/);
  assert.match(xml, /Automate Group \/ Run #2/);
  assert.doesNotMatch(xml, /Caido #6/);
  const sitemap = await exportProject(api, "sitemap", false, signal, () => {});
  assert.equal(sitemap.written, 1);
  assert.doesNotMatch(await sitemap.file.text(), /Finding/);
  const replay = await exportProject(api, "replay", false, signal, () => {});
  assert.equal(replay.written, 2);
});

test("project changes, interrupted pagination and cancel stop the download", async () => {
  const { api, change } = mockProject();
  const controller = new AbortController();
  await assert.rejects(
    exportProject(api, "all", true, controller.signal, change),
    /Project changed/,
  );
  await assert.rejects(
    exportProject(
      {
        ...api,
        readTraffic: async () => ({ kind: "Ok", value: { items: [item] } }),
      },
      "all",
      false,
      controller.signal,
      () => {},
    ),
    /page is missing/,
  );
  controller.abort();
  await assert.rejects(
    exportProject(api, "all", true, controller.signal, () => {}),
    /abort/i,
  );
});
