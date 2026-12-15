# BApp Store submission for Caido Traffic Importer

Use PortSwigger's [submission guide](https://portswigger.net/burp/documentation/desktop/extend-burp/extensions/creating/bapp-store-submitting-extensions) and [acceptance criteria](https://portswigger.net/burp/documentation/desktop/extend-burp/extensions/creating/bapp-store-acceptance-criteria). The extension is a candidate for review. A GitHub release does not submit it to the store.

## Before filing

- Publish the reviewed source on the public, non-fork [project repository](https://github.com/mr-pmillz/caido2burp). Verify that an anonymous visitor can open `burp/pom.xml`, the Java sources, the tests and the sample. The [portal requirements](https://github.com/PortSwigger/extension-portal/blob/main/AGENTS.md) ask for the repository root URL.
- Confirm the version and author display name, resolve the template author placeholder in the root license with the copyright holders, and obtain permission for public distribution. Only the author or an authorized representative should confirm the EULA and criteria in the form.
- Run the [reviewer checks](#reviewer-checks) in a current Burp Desktop installation. Record the exact versions and operating systems tested. Professional is the default product. Select Community only after testing it. Leave DAST and Burp AI unchecked.
- Recheck the [BApp catalog](https://portswigger.net/bappstore) and open submissions for overlap. PortSwigger asked [another XML importer](https://github.com/PortSwigger/extension-portal/issues/223) to distinguish its use case from project files and Organizer collections. Explain the external Caido source, how the extension interprets its annotations and why that matters for migrating a project. PortSwigger decides whether this distinction is sufficient.
- Use synthetic evidence only. Never attach a customer's export, project, request headers or unredacted screenshots.

## Form draft

Open [New extension submission](https://github.com/PortSwigger/extension-portal/issues/new?template=01-submit-extension.yml) in the official extension portal. Use these proposed values after verifying them against the version you intend to submit.

| Field | Proposed value |
| --- | --- |
| Issue title | Caido Traffic Importer |
| Extension URL | https://github.com/mr-pmillz/caido2burp |
| Version | 0.2.0 for the initial Maven build, or the released version |
| Author display name | mr-pmillz, subject to the author's preference |
| Public contacts | Optional. Omit unless intended for public display. |

### One-line summary

Review Caido proxy and Replay captures offline and move selected HTTP messages into Burp Suite.

### Extension overview

Caido Traffic Importer helps testers continue an assessment in Burp when the original project lives in Caido. It reads the Base64 Save items XML produced by the companion Caido exporter or local backup converter. It interprets Caido request IDs, traffic sources and Replay session links so users can separate proxy captures from Replay activity and other traffic before importing. It retains available source annotations, including linked findings, as notes on saved messages.

### Key features

- Preview a local file, compare proxy and Replay counts and review requests missing a response.
- Add selected message pairs to the site map and Organizer, preserving notes and raw bytes.
- Open a bounded set of unsent request copies in Repeater independently of other imports.
- Validate input offline, report per-destination errors and cancel work during long imports.

### Usage instructions

1. Export a Caido project with Caido to Burp or try the repository's synthetic `burp/examples/caido-demo.xml`.
2. In **Caido import**, choose the XML and inspect the counts. Use **Show** to filter by Caido source.
3. Select rows or leave the selection empty to use the filtered set. Choose the site map, Organizer or both, then click **Import**.
4. To open unsent copies, choose a tab limit and use the separate Repeater button. Burp's native Proxy timeline remains unchanged.

## Acceptance review

| Review area | Evidence and checks |
| --- | --- |
| Distinct functionality | Cross-tool migration with Caido-aware source and session filters. Recheck catalog overlap before submitting. |
| Name and listing | The extension registers as Caido Traffic Importer. A short summary, overview, usage and synthetic example are above. |
| Untrusted input | Local StAX parsing disables external resources. Encoded bodies and metadata have size limits. Preview cells render plain text. Errors omit message contents. |
| Dependencies | The JAR uses the JDK and Burp's own Montoya API. Test libraries are excluded. |
| Responsiveness | SwingWorker performs validation and imports off the event dispatch thread. The UI receives progress, completion and cancellation. Background errors include sanitized stack locations. |
| Unload | A registered unload handler cancels the worker, closes the chooser and releases the preview. Check unload during a large import. |
| Burp networking | The extension does not send HTTP requests or use a separate network client. Repeater tabs hold unsent copies. |
| Offline use | The installed JAR needs no download, account, remote service or running Caido instance. |
| Large projects | Streaming read, capped preview metadata and tab-count confirmation. No long-lived HTTP message objects or full Burp project queries. |
| Parent windows | The file chooser and confirmation use the frame returned by Montoya Swing utilities. |
| Montoya dependency | Maven declares `net.portswigger.burp.extensions:montoya-api` with provided scope. |
| AI | No AI functionality or provider. |

## Reviewer checks

1. Run `sh burp/build.sh burp/examples/caido-demo.xml` from the repository root. Load the result into a clean Burp project. Check light and dark themes and resize the tab.
2. Load the synthetic file. Expect four messages, two proxy captures, one Replay capture and one missing response. No import occurs until an action is chosen.
3. Add all four to Organizer and the site map. Check for destination errors, the stored notes and the request without a response. Similar site map items may be grouped.
4. Choose Caido Replay and open its one request in Repeater. Choose Caido HTTP history and select one row. Open that one request and verify that the earlier Organizer count stays unchanged. Verify that no request was transmitted.
5. Check an invalid file, zero-match filters, a large file, cancellation, unloading mid-operation and reloading. Confirm the UI stays responsive and error output contains no sensitive message text.

## After filing

Follow the issue in the [extension portal](https://github.com/PortSwigger/extension-portal). Respond to feedback on the same issue and use the command the reviewer or automated check specifies. Avoid duplicate submissions. For an accepted extension, follow the portal's update process with a pull request from the original repository into PortSwigger's fork and an update issue linking that pull request.
