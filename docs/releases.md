# Releasing Caido2Burp

The [release workflow](../.github/workflows/release.yml) runs on numeric tag pushes such as `v0.2.0`. It builds the Caido plugin, calls the [Burp importer build](../.github/workflows/burp-release.yml) and publishes one [GitHub release](https://github.com/mr-pmillz/caido2burp/releases) after both pass. Branch pushes, tag deletions and prerelease suffixes cannot publish a release.

GitHub [filters tag pushes separately from branches](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#onpushbranchestagsbranches-ignoretags-ignore). The workflow checks that the tagged commit is reachable from `origin/main`, including an older commit if main advanced. Lightweight and annotated tags are supported. A tag on an unmerged commit fails the check.

## Maintainer procedure

Merge the changes into main, review the validation results, and choose an unused version. The example below publishes a real release when the tag is pushed.

```sh
git fetch origin main --tags
git tag -a v0.2.0 origin/main -m "Caido2Burp 0.2.0"
git push origin refs/tags/v0.2.0
```

The numeric part of the tag sets the Caido manifest and JAR implementation versions. A matching section in [CHANGELOG.md](../CHANGELOG.md) supplies the release notes when available. Otherwise GitHub generates them. The builds run the Caido tests, Maven verification, a synthetic XML parser check and a JAR entry point check. Temporary build artifacts expire after one day.

The publish job downloads both artifacts by ID without checking out source, verifies their digests and signs the ZIP if the Ed25519 `PRIVATE_KEY` secret is configured. It rechecks main ancestry and the tag object before [creating the release](https://cli.github.com/manual/gh_release_create) with the existing tag. Inspect any existing draft or published release before retrying a failed publication. Use a new version for changed binaries.

Under **Assets**, check for `plugin_package.zip`, `caido-import.jar`, a `.sha256` file for each and, if signing is enabled, `plugin_package.zip.sig`. Download the two packages and their checksum files into one folder and verify them on Linux with `sha256sum --check plugin_package.zip.sha256 caido-import.jar.sha256`. GitHub's automatic source archives omit generated files in `dist/`.

For repository hardening, restrict creation, modification and deletion of release tags to trusted maintainers with a GitHub tag ruleset. Review workflow changes on main. A tag push can run workflow definitions from the tagged revision itself, so the in-workflow ancestry check complements repository access controls.

## Manual release

To retain the existing unprefixed tag format, run **Release Caido2Burp** manually from `main`. It uses the version in `caido.config.ts` for both packages and requires a matching changelog entry. The workflow creates the unprefixed tag on the selected commit. Use the tag push procedure above for a `vX.X.X` release.
