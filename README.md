# Omarchy FoundryVTT Control

[![CI](https://github.com/damiaojr/omarchy-foundryctl/actions/workflows/ci.yml/badge.svg)](https://github.com/damiaojr/omarchy-foundryctl/actions/workflows/ci.yml)
[![Docs](https://img.shields.io/badge/foundryctl%20Docs-GitHub%20Pages-673ab7.svg)](https://damiaojr.github.io/foundryctl/)
[![License: MIT](https://img.shields.io/badge/License-MIT-f59e0b.svg)](LICENSE)

An [Omarchy](https://omarchy.org/) shell bar widget plugin (`anansi.foundryctl`, **v1.2.1**) for monitoring and controlling a local rootless Podman FoundryVTT server, Cloudflare Tunnel, watchdog daemon, and Gemini operator agent via [`foundryctl`](https://github.com/damiaojr/foundryctl).

[Install](#install) · [Controls](#controls--interactions) · [foundryctl Docs](https://damiaojr.github.io/foundryctl/) · [Troubleshooting](#troubleshooting) · [Changelog](CHANGELOG.md)

![FoundryVTT Control Popup](preview.png)

## Features

- **D20 tray status indicator** — Crisp Nerd Font D20 glyph that distinguishes stopped (dimmed outline), running (bright solid), starting/busy (accent), degraded/error (urgent), and clipboard copy flash (brief checkmark).
- **Zero idle polling** — Event-driven updates via Quickshell `FileView` watching `$XDG_STATE_HOME/foundryctl/state.json` (default `~/.local/state/foundryctl/state.json`). Background timers never run while stopped or during an active CLI operation; active refresh backs off to 5s while starting and 15s while open and running.
- **GM local Open vs. player public Copy Invite** — **Open** launches the local GM URL (`http://127.0.0.1:<port>`) directly in your browser without round-tripping through the tunnel; **Copy URL** (and right-click on the bar icon, or clicking the Tunnel row) copies the public player invite URL (or local URL when the tunnel is disabled) with a tray flash and desktop notification when the popup is closed.
- **Live session telemetry & high-memory alert** — Displays active world, connected player count (`active_users`), and localized uptime. Monitors container `memory_mb` / `memory_limit_mb` / `cpu_percent` and surfaces a localized high-memory warning pill when running memory reaches ≥85% of the container limit.
- **2-click destructive confirmations** — **Stop Server** and **Restart** arm a 4-second confirmation prompt (showing connected player counts when `active_users > 0`, and auto-disarming on external status transitions) before passing `--yes --json`.
- **Active incident vs. resolved history** — Problem callouts trigger only on live errors or `active_incident`, never on resolved historical `last_incident` entries, with contextual **Diagnose** and **Logs** actions.
- **Structured Gemini diagnosis card** — Displays the latest diagnosis severity badge (`Healthy`, `Degraded`, `Critical`, `Unknown`), collapsible summary, bounded recommended action list, and one-click **Open Gemini Agent** terminal focus.
- **Theme-adaptive, RTL-mirrored & keyboard-accessible** — Built with Omarchy's `qs.Commons` tokens (`Commons.Color`, `Style`, `PopupCard`, `BorderSurface`, `PanelToolTip`) with smooth motion curves, automatic RTL alignment mirroring (`Commons.I18n.rightToLeft`), localized uptime/number/date formatting, `Esc` to dismiss, and full `Tab` focus traversal.
- **Live translations** — Complete English (`en`), Brazilian Portuguese (`pt-BR`), and Danish (`da`) catalogs via `Commons.Translations` with CLDR plural forms and exact key/placeholder parity.
- **Hardened UI & command safety** — Uses `PlainText.qml` (`Text.PlainText`), single-pass `Sanitize.formatTemplate()`, markup neutralization for tooltip/notification sinks, strict URL validation, bounded JSON parsing, monotonic `statusEpoch` race guards, and explicit argv arrays (`Process`) with no shell interpolation.

## Prerequisites

- Reviewed [`foundryctl` `v0.2.0`](https://github.com/damiaojr/foundryctl/releases/tag/v0.2.0) (commit `db57cac38081c00636dcee4aae9d8fdf7840f48e`) installed on the host (available on `PATH` or at `~/.local/bin/foundryctl`). See the [`foundryctl` documentation](https://damiaojr.github.io/foundryctl/) for full CLI setup.
  - **Option A (recommended — verified wheel from `v0.2.0` release):**

    ```bash
    curl -fLO https://github.com/damiaojr/foundryctl/releases/download/v0.2.0/foundryctl-0.2.0-py3-none-any.whl
    printf '%s  foundryctl-0.2.0-py3-none-any.whl\n' '48756c689a5b812dace63be8668333dcbabe22ae4babf3de7d28a1dcb76af9e8' | sha256sum -c -
    uv tool install ./foundryctl-0.2.0-py3-none-any.whl
    foundryctl version --json
    ```

  - **Option B (from pinned git commit for tag `v0.2.0`):**

    ```bash
    uv tool install "git+https://github.com/damiaojr/foundryctl.git@db57cac38081c00636dcee4aae9d8fdf7840f48e"
    foundryctl version --json
    ```

  - Release checksums for both the wheel (`48756c689a5b812dace63be8668333dcbabe22ae4babf3de7d28a1dcb76af9e8`) and source distribution (`dd95172fecb7cb47c7cbd60855dcb2627800631119b15cf19654f8ba1c083fb4`) are published in the `SHA256SUMS` asset on the [`v0.2.0` GitHub Release](https://github.com/damiaojr/foundryctl/releases/tag/v0.2.0).
  - On startup, the plugin runs `foundryctl version --json` once and shows a non-destructive warning banner if the installed CLI falls outside the reviewed `0.2.x` series.
- Omarchy shell with Nerd Font icon glyphs (`md-` Material Design set).

## Install

Install directly with the Omarchy CLI and place the widget in the bar tray:

```bash
omarchy plugin add https://github.com/damiaojr/omarchy-foundryctl --enable
omarchy bar put anansi.foundryctl --section tray
```

### Manual Local Install

From a local clone of this repository:

```bash
./install-plugin.sh
omarchy plugin enable anansi.foundryctl
omarchy bar put anansi.foundryctl --section tray
```

`install-plugin.sh` stages only the runtime plugin files (dereferencing symlinks, copying `i18n/*.json` via glob, and excluding tests/scripts), validates the staged bundle with `omarchy plugin validate` before replacing `~/.config/omarchy/plugins/anansi.foundryctl`, and re-validates the installed target.

## Controls & Interactions

| Interaction | Action |
| --- | --- |
| **Left-click bar icon** | Toggle the FoundryVTT Control popup card (`Esc` closes, `Tab` navigates controls) |
| **Right-click bar icon** | Copy the player invite URL when available (with tray flash + desktop notification), otherwise toggle popup |
| **Tunnel row click** | Copy the public player invite URL (`foundryctl url --copy --json`) |
| **Start Server** | Run `foundryctl start --json` (disabled with contextual **Setup** button when credentials are not configured) |
| **Stop Server** *(2-click)* | First click arms confirmation (including active player count); second click runs `foundryctl stop --yes --json` |
| **Restart** *(2-click)* | First click arms confirmation (including active player count); second click runs `foundryctl restart --yes --json` |
| **Watchdog: On / Off** | Run `foundryctl watchdog start --json` or `foundryctl watchdog stop --json` |
| **Agent: On / Off + Open** | Start/stop the Gemini operator agent or focus its terminal (`foundryctl agent open --json`) |
| **Diagnose / Logs** | Shown on active errors/incidents; run `foundryctl agent diagnose --json` or stream service logs in a terminal |
| **Gemini Diagnosis card** | Click to expand/collapse summary, recommended actions list, and **Open Gemini Agent** shortcut |
| **Copy URL** | Copy the player public tunnel URL (or local URL if tunnel disabled) via `foundryctl url --copy --json` |
| **Open** | Open the validated local GM URL (`http://127.0.0.1:<port>`) in your browser via `xdg-open` |
| **Backup** | Create a labeled session backup via `foundryctl backup create --label session --json` |

### Bar Status Indicators

- **Dimmed outline D20** — Server stopped.
- **Bright solid D20** — Server running and healthy.
- **Accent solid D20** — Server starting or CLI operation in progress.
- **Urgent solid D20** — Server degraded or in error state.
- **Accent checkmark (brief)** — Invite URL copied to clipboard.

## Security & UI Safety

- **Plain-text rendering**: Every plugin-owned label uses `PlainText.qml` (`textFormat: Text.PlainText`) so untrusted strings can never be interpreted as rich text or load remote resources.
- **Markup neutralization**: All dynamic text passed to Omarchy-owned AutoText sinks (`tooltipText`, `PanelToolTip`, desktop notifications) is stripped of C0/C1 control characters and Unicode bidi overrides, neutralized against `<`, `>`, and `&`, and bounded in length via `Sanitize.js`.
- **Single-pass templating**: `Sanitize.formatTemplate()` substitutes `%1`, `%2`, … in a single pass so dynamic values containing `%1`/`%2` are never re-interpolated.
- **Strict URL allowlist**: `Sanitize.sanitizeUrl()` accepts only `https://...`, `http://127.0.0.1...`, and `http://localhost...` URLs (≤ 256 chars) with no whitespace, control characters, userinfo, or markup before passing to `xdg-open`.
- **Argv-only execution**: Every external command runs through Quickshell `Process` or `Quickshell.execDetached` with explicit argv arrays — never `sh -c` or string interpolation. Interactive browser (`xdg-open`) and terminal (`omarchy-launch-tui`) launches run detached so user sessions are never interrupted by widget reloads.
- **Bounded streaming & process deadlines**: Every non-interactive CLI and notification `Process` uses streaming `SplitParser` (`splitMarker: ""`) with live character caps enforced *before* buffering (32 KiB status stdout, 64 KiB action stdout, 4 KiB version stdout, 4 KiB stderr) and end-to-end deadline timers with `SIGTERM` → 2s `SIGKILL` escalation so hung or noisy subprocesses can never starve or OOM `omarchy-shell`.

## Removal

```bash
omarchy plugin remove anansi.foundryctl
```

Or if installed manually via the local script:

```bash
./uninstall-plugin.sh
```

## Tests & Validation

Run both unit tests (`tests/test_plugin.mjs`) and CLI/Pydantic schema contract tests (`tests/test_contract.mjs`), plus Omarchy plugin validation:

```bash
node --test tests/*.mjs
omarchy plugin validate .
bash -n install-plugin.sh uninstall-plugin.sh
```

Contract tests run against an isolated temporary XDG environment (never touching live user FoundryVTT data or containers) and automatically verify 1:1 snake_case ↔ camelCase schema alignment and Literal enum parity with `foundryctl` when available on the host.

## Troubleshooting

- **`foundryctl` not found** — The widget looks for `foundryctl` on `PATH` and falls back to `~/.local/bin/foundryctl`. Check with `command -v foundryctl` and `foundryctl version`.
- **Stale or missing status updates** — Quickshell `FileView` watches `$XDG_STATE_HOME/foundryctl/state.json` (default `~/.local/state/foundryctl/state.json`). Confirm the file is present and readable, or trigger a live refresh with `foundryctl status --json`.
- **Widget not updating after install or upgrade** — Reload the Omarchy shell with `omarchy-restart-shell` and re-open the popup.
- **Server, tunnel, or backup issues** — Refer to the [`foundryctl` documentation](https://damiaojr.github.io/foundryctl/) for `foundryctl doctor`, logs, and recovery commands.

## Changelog

See [CHANGELOG.md](CHANGELOG.md).

## License

MIT — see [LICENSE](LICENSE).
