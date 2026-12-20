# Changelog

All notable changes to `omarchy-foundryctl` are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), derived from repository git history.

## [Unreleased]

### Added
- `CHANGELOG.md`, README badges, `foundryctl version` verification/pinning guidance, and troubleshooting section.

### Changed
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
