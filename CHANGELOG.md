# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Burp importer

- Added a bounded preview with proxy and Replay filters, row selection and an independent Repeater action.
- Added progress, cancellation, unload handling and validation for untrusted XML.
- Added a Maven build, automated Java tests, a synthetic example and GitHub release automation for version tags.

## [0.0.4]

### Fixed

- The live export works on Caido 0.60, which renamed the pipelined Replay types. Projects with a Replay session failed with `Unknown type "ReplayEntryHttpOnePipeline"`.
- The first page of traffic is read where Caido's web app sends an undefined argument as null. The export failed with `Invalid export page.`

## [0.1.0]

### Added

- Caido project export and local backup conversion to Burp Save items XML.
- Burp Desktop extension for importing saved HTTP messages.
- Synthetic SQLite backup fixtures, traffic round-trip checks and GraphQL validation.

## [0.0.0]

### Added

- Initial release
