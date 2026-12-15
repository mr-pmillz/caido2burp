# Releasing the Burp importer

The [Burp release workflow](../.github/workflows/burp-release.yml) is independent of the manual Caido package release. Its only trigger is a pushed numeric tag such as `v0.2.0`. Branch pushes, tag deletions and prerelease suffixes cannot publish the Burp release.

GitHub [filters tag pushes separately from branches](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#onpushbranchestagsbranches-ignoretags-ignore). The workflow checks that the tagged commit is reachable from `origin/main`, including an older commit if main advanced. Lightweight and annotated tags are supported. A tag on an unmerged commit fails the check.

## Maintainer procedure

Merge the changes into main, review the validation results, and choose an unused version. The example below publishes a real release when the tag is pushed.

```sh
git fetch origin main --tags
git tag -a v0.2.0 origin/main -m "Caido Traffic Importer 0.2.0"
git push origin refs/tags/v0.2.0
```

The build runs Maven verification and the synthetic XML parser check on the tagged commit. It sets the JAR implementation version from the tag, removes the leading v, checks the entry point and calculates SHA-256. The only temporary Actions artifact is the JAR, retained for one day.

The publish job downloads that exact artifact by ID without checking out source. It verifies the digest, checks the current main ancestry and compares the tag object again. It uses [GitHub CLI](https://cli.github.com/manual/gh_release_create) with the existing tag to publish `caido-import.jar` and `caido-import.jar.sha256`. The job cannot silently replace an existing release. Inspect any existing draft or published release before retrying a failed publication. Use a new version for changed binaries.

Keep the JAR out of Git. The repository ignores JARs, class files, Maven output, personal XML and backups. The only tracked XML exceptions are the Maven project and the synthetic reviewer example. GitHub generates the usual source archives for tagged commits.

For repository hardening, restrict creation, modification and deletion of release tags to trusted maintainers with a GitHub tag ruleset. Review workflow changes on main. A tag push can run workflow definitions from the tagged revision itself, so the in-workflow ancestry check complements repository access controls.

## Caido package

The manual **Release Caido package** workflow remains available from main. It uses the Caido manifest version without a v prefix and the matching changelog entry. It includes the plugin ZIP, the companion JAR and a ZIP signature when the Ed25519 signing secret is configured. Signing and release permissions are isolated from dependency installation and compilation. A Burp-only tag release never reads the Caido signing key.
