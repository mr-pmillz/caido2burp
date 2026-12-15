import assert from "node:assert/strict";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { XMLParser, XMLValidator } from "fast-xml-parser";
import { convert } from "../tools/backup.ts";
import { fixture, request, response, second, zip } from "./fixture.ts";

function directory(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "caido-test-"));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  return dir;
}

for (const legacy of [false, true]) {
  test(
    legacy
      ? "stored and deflated legacy backup"
      : "Caido 0.59 Zstandard backup",
    async (t) => {
      const dir = directory(t);
      const input = fixture(dir, { legacy });
      const output = join(dir, "out.xml");
      const before = readFileSync(input);
      assert.deepEqual(await convert(input, output), {
        requests: 3,
        responses: 1,
        sitemap: 1,
        findings: 2,
        sources: { intercept: 1, replay: 1, plugin: 1 },
      });
      assert.deepEqual(readFileSync(input), before);
      assert.equal(statSync(output).mode & 0o077, 0);
      const xml = readFileSync(output, "utf8");
      assert.equal(XMLValidator.validate(xml), true);
      const { items } = new XMLParser({
        ignoreAttributes: false,
        parseTagValue: false,
      }).parse(xml);
      const [a, b, c] = items.item;
      assert.equal(items.item.length, 3);
      assert.deepEqual(Object.keys(a), [
        "time",
        "url",
        "host",
        "port",
        "protocol",
        "method",
        "path",
        "extension",
        "request",
        "status",
        "responselength",
        "mimetype",
        "response",
        "comment",
      ]);
      assert.equal(a.time, "Tue Jan 02 03:04:05 UTC 2024");
      assert.equal(a.url, "https://[2001:db8::1]:8443/data.bin?a=1&b=%2F");
      assert.equal(a.path, "/data.bin?a=1&b=%2F");
      assert.equal(a.extension, "bin");
      assert.equal(a.request["@_base64"], "true");
      assert.equal(a.response["@_base64"], "true");
      assert.deepEqual(Buffer.from(a.request["#text"], "base64"), request);
      assert.deepEqual(Buffer.from(a.response["#text"], "base64"), response);
      assert.equal(a.status, "201");
      assert.equal(a.responselength, String(response.length));
      assert.match(a.comment, /Sitemap\nColor blue/);
      assert.match(
        a.comment,
        /Sample <A>\none & two\nFinding \[Test\] Another/,
      );
      assert.equal(b.url, "http://example.test/other");
      assert.deepEqual(Buffer.from(b.request["#text"], "base64"), second);
      assert.equal(c.request["#text"], b.request["#text"]);
      assert.equal(b.status, "0");
      assert.equal(b.responselength, "0");
      assert.match(b.comment, /Replay Demo \/ Sample #7/);
      if (!legacy) {
        assert.match(b.comment, /Replay Demo \/ Sample #15/);
        assert.match(c.comment, /Automate Group \/ Run #11/);
        assert.equal(
          (await convert(input, join(dir, "automate.xml"), "automate"))
            .requests,
          1,
        );
      }
      assert.doesNotMatch(c.comment, /Replay/);
      await assert.rejects(convert(input, output), /EEXIST/);
      assert.equal(readFileSync(output, "utf8"), xml);
      for (const filter of [
        "sitemap",
        "findings",
        "intercept",
        "replay",
        "plugin",
      ] as const) {
        const file = join(dir, filter + ".xml");
        const stats = await convert(input, file, filter, filter === "findings");
        assert.equal(stats.requests, 1);
        assert.equal(stats.findings, filter === "findings" ? 2 : 0);
      }
    },
  );
}

test("corrupt data and missing messages never publish partial exports", async (t) => {
  for (const options of [{ badCrc: true }, { missing: true }]) {
    const dir = directory(t);
    const output = join(dir, "out.xml");
    await assert.rejects(
      convert(fixture(dir, options), output),
      options.badCrc ? /integrity/ : /raw response/,
    );
    assert.equal(existsSync(output), false);
  }
});

test("rejects traversal, duplicate entries and incomplete backups", async (t) => {
  const dir = directory(t);
  for (const names of [
    ["../escape"],
    ["database.caido", "database.caido"],
    ["metadata.json"],
  ]) {
    const input = join(dir, "invalid.zip");
    writeFileSync(
      input,
      zip(
        names.map((name) => ({ name, method: 0, data: Buffer.from("sample") })),
      ),
    );
    const output = join(dir, "out.xml");
    await assert.rejects(
      convert(input, output),
      /invalid relative path|Duplicate|Missing/,
    );
    assert.equal(existsSync(output), false);
  }
});
