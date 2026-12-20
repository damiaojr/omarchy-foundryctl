# Changelog

All notable changes to `omarchy-foundryctl` are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), derived from repository git history.

## [1.2.1] - 2026-12-20

### Added
- Startup `foundryctl version --json` check (`versionProc`, bounded to 4 KiB / 5s) with `Sanitize.parseVersionJson()` and `Sanitize.isCompatibleCliVersion()` (`0.2.x`) and a non-destructive `banner.cliVersionMismatch` warning banner.
- Localized timeout (`banner.timedOut`), output-limit (`banner.outputTooLarge`), and CLI version mismatch (`banner.cliVersionMismatch`) messages across `en`, `pt-BR`, and `da`.
- `CHANGELOG.md`, README badges, exact pinned `foundryctl v0.2.0` wheel/SHA-256 and commit-SHA install instructions, and troubleshooting section.

### Security
- Replaced all `StdioCollector` instances in `BarWidget.qml` with streaming `SplitParser` (`splitMarker: ""`) enforcing live character caps *before* buffering (32 KiB status stdout, 64 KiB action stdout, 4 KiB version stdout, 4 KiB stderr).
- Added hard end-to-end deadline timers on every non-interactive CLI and notification `Process` (`3s` CLI probe, `5s` version check & desktop notifications, `10s` status refresh, and op-aware `15s`/`45s`/`95s` CLI actions) with `SIGTERM` (`signal(15)`) → 2s `SIGKILL` (`signal(9)`) escalation that cleanly unblocks widget state on timeout or overflow.
- Switched interactive browser (`xdg-open`) and terminal (`omarchy-launch-tui`) launches to `Quickshell.execDetached(...)` argv arrays so interactive user windows are never killed by deadline timers or plugin reload/teardown.
- Added top-level `permissions: contents: read` to `.github/workflows/ci.yml`.
- Added MIT license metadata and marketplace description to `manifest.json` (`4e8af13`, 2026-12-19).

## [1.2.0] - 2026-12-18

### Added
- Active incident vs. resolved historical incident handling (`active_incident` vs. `last_incident`).
- Structured Gemini diagnosis card with severity badge and bounded action list.
- Localized high-memory warning pill when running memory reaches ≥85% of the container limit.
- GitHub Actions CI workflow (`.github/workflows/ci.yml`) and 1280×720 `preview.png` (`fc519cb`).

## [1.1.0] - 2026-12-18

### Added
- Split GM local **Open** URL vs. player public **Copy URL** invite action.
- 2-click destructive confirmations for **Stop Server** and **Restart** with active player counts.
- Contextual error/incident UX, `install-plugin.sh` staging improvements, and CLI/Pydantic schema contract tests (`tests/test_contract.mjs`) (`8e115be`).

### Fixed
- Eliminated idle polling loop and guarded async `statusProc` updates with monotonic `statusEpoch` (`8e115be`).

## [0.1.0] - 2026-12-13

### Added
- Initial Omarchy FoundryVTT bar plugin (`anansi.foundryctl`) with `BarWidget.qml`, `PlainText.qml`, `Sanitize.js`, `en`/`pt-BR`/`da` translations, `install-plugin.sh`, `uninstall-plugin.sh`, `preview.png`, and unit tests (`aa30737`).
