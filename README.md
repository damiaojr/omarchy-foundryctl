# Omarchy FoundryVTT Control

An [Omarchy](https://omarchy.org/) shell bar widget plugin (`anansi.foundryctl`) for monitoring and controlling a local rootless Podman FoundryVTT server, Cloudflare Tunnel, watchdog daemon, and Gemini operator agent via [`foundryctl`](https://github.com/damiaojr/foundryctl).

![FoundryVTT Control Popup](preview.png)

## Features

- **D20 tray status indicator** — Crisp Nerd Font D20 glyph that clearly distinguishes stopped (dimmed outline), running (bright solid), starting/busy (accent), and degraded/error (urgent) states.
- **Session control `PopupCard`** — Start, stop, or restart the FoundryVTT server, toggle the local watchdog daemon, toggle or focus the Gemini operator agent terminal, copy or open the invite URL, and trigger session backups in one click.
- **Quick right-click URL copy** — Right-click the bar icon while running to copy the active invite URL straight to your clipboard.
- **Event-driven with zero idle polling** — Watches `$XDG_STATE_HOME/foundryctl/state.json` (default `~/.local/state/foundryctl/state.json`) via Quickshell `FileView`; background timers are completely stopped while idle and only run while the popup is open or an operation is transitioning.
- **Theme-adaptive & RTL-ready** — Uses Omarchy's `qs.Commons` color tokens (`Commons.Color`, `Style`, `PopupCard`, `BorderSurface`) so both dark and light themes look native, with automatic RTL layout mirroring.
- **Live translations** — Ships complete English (`en`), Brazilian Portuguese (`pt-BR`), and Danish (`da`) catalogs via `Commons.Translations`, including CLDR plural forms.
- **Hardened UI & command safety** — Uses `PlainText.qml` (`Text.PlainText`), markup neutralization for shared tooltip sinks, strict URL validation, bounded JSON parsing, and explicit argv arrays (`Process`) with no shell interpolation.

## Prerequisites

- [`foundryctl`](https://github.com/damiaojr/foundryctl) installed on the host (available on `PATH` or at `~/.local/bin/foundryctl`).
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

`install-plugin.sh` stages only the runtime plugin files (dereferencing symlinks and excluding tests/scripts), validates them with `omarchy plugin validate`, and installs them into `~/.config/omarchy/plugins/anansi.foundryctl`.

## Controls & Interactions

| Interaction | Action |
| --- | --- |
| **Left-click bar icon** | Toggle the FoundryVTT Control popup card |
| **Right-click bar icon** | Copy the active invite URL when running (otherwise toggle popup) |
| **Start / Stop Server** | Run `foundryctl start --json` or `foundryctl stop --json` |
| **Restart** | Run `foundryctl restart --json` (shown when running or degraded) |
| **Watchdog: On / Off** | Run `foundryctl watchdog start --json` or `foundryctl watchdog stop --json` |
| **Agent: On / Off + Open** | Start/stop the Gemini operator agent or focus its terminal (`foundryctl agent open --json`) |
| **Copy URL** | Copy the public tunnel URL (or local URL) via `foundryctl url --copy --json` |
| **Open** | Open the validated invite URL via `xdg-open` |
| **Backup** | Create a labeled session backup via `foundryctl backup create --label session --json` |

### Bar Status Indicators

- **Dimmed outline D20** — Server stopped.
- **Bright solid D20** — Server running and healthy.
- **Accent solid D20** — Server starting or operation in progress.
- **Urgent solid D20** — Server degraded or in error state.

## Security & UI Safety

- **Plain-text rendering**: Every plugin-owned label uses `PlainText.qml` (`textFormat: Text.PlainText`) so untrusted strings can never be interpreted as rich text or load remote resources.
- **Markup neutralization**: All dynamic text passed to Omarchy-owned components (such as `tooltipText`) is stripped of C0/C1 control characters and Unicode bidi overrides, neutralized against `<`, `>`, and `&`, and bounded in length via `Sanitize.js`.
- **Strict URL allowlist**: `Sanitize.sanitizeUrl()` accepts only `https://...`, `http://127.0.0.1...`, and `http://localhost...` URLs (<= 256 chars) with no whitespace, control characters, userinfo, or markup before passing to `xdg-open`.
- **Argv-only execution**: Every external process runs through Quickshell `Process` with explicit argv arrays — never `sh -c` or string interpolation.

## Removal

```bash
omarchy plugin remove anansi.foundryctl
```

Or if installed manually via the local script:

```bash
./uninstall-plugin.sh
```

## Tests & Validation

```bash
node --test tests/test_plugin.mjs
omarchy plugin validate .
```

## License

MIT — see [LICENSE](LICENSE).
