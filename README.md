# Caido to Burp

Export saved HTTP traffic from the active Caido project or a local `.caidobak` file. Both paths produce Burp Save items XML with Base64 request and response bytes. The included Java extension imports the XML into Burp Desktop without replaying the traffic.

**Treat the XML as sensitive.** It contains the original messages, including any cookies, authorization headers and private bodies. Finding descriptions may also contain sensitive information. Base64 provides no encryption. Use a private transfer channel and keep the XML out of version control.

## Export from Caido

1. Open Caido's plugin manager, choose **Install Package** and select `dist/plugin_package.zip`.
2. Open the source project and choose **Caido to Burp** in the sidebar.
3. Choose **All HTTP traffic** for a migration, or select an individual source or group. Review the findings checkbox and click **Export XML**.

The plugin reads the active project through the backend GraphQL SDK. Queries are checked against Caido's published 0.59.0 schema. All traffic includes captures from other sources such as imports and plugins. Current table filters and scope selections do not limit the export. Each request ID appears once. Repeated transactions with separate IDs stay separate.

The plugin reads metadata first and then downloads messages in pages. It stops at the last request ID visible when it began. A project change, missing page or invalid message stops the download. Cancel takes effect after the current backend call. For projects too large to assemble in a browser, use the streaming backup converter.

## Import on the Burp machine

Copy the XML and `dist/caido-import.jar` to the other machine. Use a fresh project without automated live tasks for the first test.

1. In Burp Desktop, open Extensions → Installed, click **+**, select the JAR as a Java extension and click **Load**.
2. Open **Caido import**. Keep **Target site map** and **Organizer** checked to add the messages to both. Optionally open a new Repeater tab for each Replay capture. Large Replay histories can open many tabs.
3. Click **Import XML…** and select the XML. The extension validates the file before adding items, reports counts per destination and logs failed operations by item number. Repeating an import can add duplicates.

The site map can group similar items. Use Organizer to inspect individual captures and their notes. XML cannot restore a native Burp project, Proxy history rows or per-tab Repeater history. Optional Repeater tabs contain unsent copies of captured requests. The original responses remain in the XML and the selected storage destinations.

## Convert a backup offline

After installing dependencies, run one of these commands from the repository root. Choose a new output filename for each run.

```sh
mise exec -- pnpm convert export.caidobak traffic.xml
mise exec -- pnpm convert export.caidobak sitemap.xml --only sitemap
mise exec -- pnpm convert export.caidobak proxy.xml --only intercept --no-findings
```

The `--only` values are `all`, `sitemap`, `intercept`, `replay`, `automate`, `plugin`, `workflow` and `findings`. Finding text is included by default. A findings-only export requires it.

The converter accepts stored, DEFLATE and Zstandard (ZIP method 93) entries. It extracts only `database.caido` and `database_raw.caido` to a private temporary directory, checks sizes and CRCs, and reads the SQLite files in read-only mode. It needs temporary space for both databases and the XML. Output is published with a hard link in the destination directory after successful conversion. Use a local filesystem that supports hard links. The converter refuses to overwrite existing files.

## What is preserved

- The XML follows the field order and DTD in the burp2caido reference fixture. Raw messages retain binary bodies and line endings. The response length counts the complete message. MIME labels are inferred from Content-Type. Unknown IP addresses and the Burp version are left blank.
- URLs use the recorded TLS flag and port. Paths include the unparsed query. XML display fields replace characters forbidden by XML 1.0. Raw bytes remain unchanged.
- Comments carry the Caido ID, source, millisecond timestamp, applicable edit and color information, response time, sitemap membership, linked Replay and Automate sessions and optional findings. Findings appear as notes on requests. They do not create Burp Scanner issues.
- Sitemap export uses the actual linked request IDs. Domain, directory and grouping nodes without a request add no synthetic messages. Replay includes saved Replay traffic and captures referenced by Replay sessions. Requests with no response have status and length zero and an empty response.
- Unsent drafts, WebSocket frames, unattached configuration, environment variables, workflows themselves and UI state have no HTTP item representation. Captured HTTP upgrade handshakes and HTTP traffic from workflows are eligible.

## Build and verify

The repository pins Node 24 and pnpm in `mise.toml`. The optional Burp build uses a JDK 17 or newer, `curl` and `sha256sum`. It checks the SHA-256 of the Montoya 2025.12 API JAR from Maven Central. Set `MONTOYA_JAR` to use a local copy. Burp supplies that API at runtime.

```sh
mise trust
mise install
mise exec -- pnpm install --frozen-lockfile
mise exec -- pnpm test
mise exec -- pnpm typecheck
mise exec -- pnpm lint
mise exec -- pnpm knip
mise exec -- pnpm build
sh burp/build.sh
```

To check an XML file using the importer's parser without starting Burp, run `sh burp/build.sh traffic.xml`. Tests generate synthetic SQLite databases and ZIP archives locally, using reserved example hosts and binary messages. No private project backup is required. See `docs/compatibility.md` in the source tree for the format references.
