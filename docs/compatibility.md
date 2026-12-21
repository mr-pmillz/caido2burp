# Compatibility checks

## Caido

Install the ZIP through [Caido's plugin manager](https://docs.caido.io/app/guides/plugins_installing). The live exporter uses the [GraphQL SDK](https://developer.caido.io/plugins/reference/sdks/backend/graphql.html) with static read-only operations. The test suite validates every operation against `@caido/schema-proxy` 0.59.0 and 0.60.1. Caido 0.60 renamed the pipelined Replay types, so the exporter asks the running Caido which names it has. The [sitemap](https://docs.caido.io/app/quickstart/sitemap.html) groups traffic hierarchically. The exporter follows the linked requests and leaves nodes with no message out of the XML.

The offline reader supports the main and raw SQLite layout observed in Caido 0.59.0. For older backups it recognizes `replay_entries` and a findings table without the hidden flag. Caido's database layout can change independently of the plugin APIs.

## Burp Suite

The XML format follows [Save items](https://portswigger.net/burp/documentation/desktop/tools/target/site-map/workflow-tools) and the sample in [burp2caido](https://github.com/caido-community/burp2caido). To verify a conversion, compare the ordered fields to the sample DTD, decode each request and response and compare the bytes to the two raw tables by raw ID. Check query strings, timestamps, host, TLS and port separately because the messages alone may not identify the original destination.

For a parser check, pass one or more XML paths to `sh burp/build.sh`. It builds the Java extension and runs the same XML reader over each file without connecting to Burp. If testing a reverse conversion with burp2caido, use a disposable copy of its empty test project. The reverse tool creates intercept entries for every item and a response row even when the source had no response. Compare decoded bytes, not native project structure.

Follow [PortSwigger's manual extension instructions](https://portswigger.net/burp/documentation/desktop/extend-burp/extensions/installing/manual-install) to load the JAR. The importer uses the [site map API](https://portswigger.github.io/burp-extensions-montoya-api/javadoc/burp/api/montoya/sitemap/SiteMap.html) to add message pairs and the [Organizer API](https://portswigger.github.io/burp-extensions-montoya-api/javadoc/burp/api/montoya/organizer/Organizer.html) for individual items. The optional [Repeater API](https://portswigger.github.io/burp-extensions-montoya-api/javadoc/burp/api/montoya/repeater/Repeater.html) accepts a request and a tab caption. It cannot populate the previous-response history of a tab. Check the import status for any destination-specific failures.
