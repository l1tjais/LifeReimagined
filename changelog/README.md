# Change logs

Each release has one file here, named after its version, such as `v0.2.6.md`.
It holds the plain-language notes people see in the app's Updates card and on the GitHub release.

Adding `vX.Y.Z.md` to `main` (with `package.json` at the same version) makes GitHub build and publish that version.
Nothing else on `main` starts a release, and a version that is already released is never published again.
