# Changelog

All notable changes to get-file-compat are documented here.

## [2.4.11] - 2026-12-29

### Fixed

- A URL with user:password now sends Basic authorization instead of failing to resolve the host.

## [2.4.10] - 2026-12-29

### Fixed

- getFile no longer hangs when the connection drops right after the response starts.

## [2.4.9] - 2026-12-29

### Fixed

- Importing the ES module build from node -e, node -p or a script piped to Node no longer resolves files and dependencies from the current directory (or crashes); it now behaves as it does from a script file.

## [2.4.6] - 2026-11-22

### Fixed

- `getContent` now reports a response that is cut off part-way as an error. On Node 4 to 14 it used to return the partial body as a success. On Node 16 and later a cut-off used to fail with `aborted` (code `ECONNRESET`); it now fails with the message `Response aborted before the download completed`, the same as `getFile`.

## [2.4.5]

### Changed

- The final rename of a downloaded file into place is done by the `staged-cache` package (now a dependency). A refused rename still counts as a lost race only when a file is at the destination, and the temporary file is still removed on every outcome.

## [2.4.4] - 2026-11-16

### Fixed

- `getFile` downloads to a temporary name and renames it into place when complete. A cut-off download is now an error and leaves no partial file at the destination.
