import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import test, { after, before, describe } from "node:test"
import vm from "node:vm"
import { fileURLToPath } from "node:url"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PLUGIN_DIR = path.resolve(__dirname, "..")

function loadSanitizeLibrary() {
  const srcPath = path.join(PLUGIN_DIR, "Sanitize.js")
  const raw = fs.readFileSync(srcPath, "utf8")
  assert.match(raw, /^\.pragma library\r?\n/, "Sanitize.js must begin with .pragma library")
  const stripped = raw.replace(/^\.pragma library\r?\n/, "")
  const sandbox = {}
  vm.createContext(sandbox)
  vm.runInContext(stripped, sandbox, { filename: "Sanitize.js" })
  return sandbox
}

function isExecutable(filePath) {
  try {
    fs.accessSync(filePath, fs.constants.X_OK)
    return fs.statSync(filePath).isFile()
  } catch {
    return false
  }
}

function findOnPath(binName) {
  const pathEnv = process.env.PATH || ""
  for (const dir of pathEnv.split(path.delimiter)) {
    if (!dir) continue
    const candidate = path.join(dir, binName)
    if (isExecutable(candidate)) return candidate
  }
  return null
}

function resolveFoundryctlBin() {
  const candidates = [
    process.env.FOUNDRYCTL_BIN,
    path.resolve(PLUGIN_DIR, "..", "foundryctl", ".venv", "bin", "foundryctl")
  ].filter(Boolean)
  for (const c of candidates) {
    if (isExecutable(c)) return c
  }
  return findOnPath("foundryctl")
}

function resolveFoundryctlPython() {
  const candidates = [
    process.env.FOUNDRYCTL_PYTHON,
    path.resolve(PLUGIN_DIR, "..", "foundryctl", ".venv", "bin", "python"),
    findOnPath("python3"),
    findOnPath("python")
  ].filter(Boolean)
  const seen = new Set()
  for (const c of candidates) {
    if (seen.has(c)) continue
    seen.add(c)
    if (!isExecutable(c)) continue
    const probe = spawnSync(c, ["-c", "import foundryctl.models"], {
      encoding: "utf8",
      timeout: 10000
    })
    if (probe.status === 0) return c
  }
  return null
}

const Sanitize = loadSanitizeLibrary()
const FOUNDRYCTL_BIN = resolveFoundryctlBin()
const FOUNDRYCTL_PYTHON = resolveFoundryctlPython()

const CLI_SKIP = FOUNDRYCTL_BIN
  ? false
  : "foundryctl CLI not found in sibling .venv or PATH"
const PY_SKIP = FOUNDRYCTL_PYTHON
  ? false
  : "foundryctl Python venv not found"

function createIsolatedEnv() {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "omarchy-foundryctl-contract-"))
  const configHome = path.join(tmpRoot, "config")
  const dataHome = path.join(tmpRoot, "data")
  const stateHome = path.join(tmpRoot, "state")
  const runtimeDir = path.join(tmpRoot, "runtime")
  const homeDir = path.join(tmpRoot, "home")

  for (const dir of [configHome, dataHome, stateHome, runtimeDir, homeDir]) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  }

  const env = {
    PATH: process.env.PATH || "/usr/local/bin:/usr/bin:/bin",
    HOME: homeDir,
    USER: process.env.USER || "test",
    LANG: "C.UTF-8",
    LC_ALL: "C.UTF-8",
    XDG_CONFIG_HOME: configHome,
    XDG_DATA_HOME: dataHome,
    XDG_STATE_HOME: stateHome,
    XDG_RUNTIME_DIR: runtimeDir,
    NO_COLOR: "1",
    TERM: "dumb",
    COLUMNS: "200"
  }

  return { tmpRoot, configHome, dataHome, stateHome, runtimeDir, homeDir, env }
}

function runFoundryctl(args, env) {
  const res = spawnSync(FOUNDRYCTL_BIN, args, {
    env,
    encoding: "utf8",
    timeout: 30000
  })
  assert.equal(res.error, undefined, `Failed to spawn foundryctl ${args.join(" ")}: ${res.error}`)
  assert.equal(res.signal, null, `foundryctl ${args.join(" ")} terminated by signal ${res.signal}`)
  return res
}

function runPython(code, env) {
  const res = spawnSync(FOUNDRYCTL_PYTHON, ["-c", code], {
    env,
    encoding: "utf8",
    timeout: 15000
  })
  assert.equal(res.error, undefined, `Failed to spawn python: ${res.error}`)
  assert.equal(res.signal, null, `python terminated by signal ${res.signal}`)
  assert.equal(
    res.status,
    0,
    `python exited with ${res.status}\nstdout: ${res.stdout}\nstderr: ${res.stderr}`
  )
  return res.stdout
}

describe("CLI <-> QML live subprocess contract (isolated temp XDG)", () => {
  let ctx = null

  before(() => {
    if (!CLI_SKIP) {
      ctx = createIsolatedEnv()
    }
  })

  after(() => {
    if (ctx && ctx.tmpRoot) {
      fs.rmSync(ctx.tmpRoot, { recursive: true, force: true })
    }
  })

  test("version --json emits bounded semver JSON accepted by Sanitize.parseVersionJson() and isCompatibleCliVersion()", { skip: CLI_SKIP }, () => {
    const res = runFoundryctl(["version", "--json"], ctx.env)
    assert.equal(res.status, 0, `version --json failed: ${res.stderr || res.stdout}`)
    assert.ok(
      res.stdout.length > 0 && res.stdout.length <= Sanitize.MAX_VERSION_STDOUT_CHARS,
      `Expected version --json output <= ${Sanitize.MAX_VERSION_STDOUT_CHARS} chars, got ${res.stdout.length}`
    )

    const raw = JSON.parse(res.stdout)
    assert.equal(typeof raw.foundryctl, "string")
    const parsedVersion = Sanitize.parseVersionJson(res.stdout)
    assert.equal(parsedVersion, raw.foundryctl.trim())
    assert.equal(
      Sanitize.isCompatibleCliVersion(parsedVersion),
      true,
      `Installed foundryctl ${parsedVersion} must be compatible with expected 0.2.x series`
    )
  })

  test("init --json initializes isolated XDG dirs and emits action-compatible JSON", { skip: CLI_SKIP }, () => {
    const res = runFoundryctl(["init", "--json"], ctx.env)
    assert.equal(res.status, 0, `init --json failed: ${res.stderr || res.stdout}`)

    const raw = JSON.parse(res.stdout)
    assert.equal(raw.ok, true)
    assert.equal(raw.created_config, true)
    assert.equal(raw.credentials_configured, false)
    assert.ok(raw.paths && typeof raw.paths === "object")

    for (const [key, val] of Object.entries(raw.paths)) {
      assert.ok(
        String(val).startsWith(ctx.tmpRoot),
        `Expected isolated path for ${key} under ${ctx.tmpRoot}, got ${val}`
      )
    }

    const parsedAction = Sanitize.parseActionJson(res.stdout)
    assert.equal(parsedAction.hasJson, true)
    assert.equal(parsedAction.ok, true)
    assert.equal(parsedAction.error, "")

    const stateFile = path.join(ctx.stateHome, "foundryctl", "state.json")
    assert.equal(fs.existsSync(stateFile), true, "init --json should write state.json")
    const parsedState = Sanitize.parseStatusJson(fs.readFileSync(stateFile, "utf8"))
    assert.notEqual(parsedState, null)
    assert.equal(parsedState.overall, "stopped")
    assert.equal(parsedState.credentialsConfigured, false)
  })

  test("status --json (stopped, unconfigured) aligns with Sanitize.parseStatusJson()", { skip: CLI_SKIP }, () => {
    const res = runFoundryctl(["status", "--json"], ctx.env)
    assert.equal(res.status, 0, `status --json failed: ${res.stderr || res.stdout}`)

    const raw = JSON.parse(res.stdout)
    const parsed = Sanitize.parseStatusJson(res.stdout)
    assert.notEqual(parsed, null, "Sanitize.parseStatusJson must accept real status --json output")

    assert.equal(parsed.schemaVersion, raw.schema_version)
    assert.equal(parsed.updatedAt, raw.updated_at)
    assert.notEqual(Sanitize.parseIsoDate(parsed.updatedAt), null)
    assert.equal(parsed.overall, "stopped")
    assert.equal(parsed.credentialsConfigured, false)

    assert.equal(parsed.server.state, "stopped")
    assert.equal(parsed.server.healthy, false)
    assert.equal(parsed.server.containerName, raw.server.container_name)
    assert.equal(parsed.server.image, raw.server.image)
    assert.equal(parsed.server.port, 30000)
    assert.equal(parsed.server.localUrl, "http://127.0.0.1:30000")
    assert.equal(parsed.server.uptimeSeconds, 0)
    assert.equal(parsed.server.activeWorld, "")
    assert.equal(parsed.server.activeUsers, null)
    assert.equal(parsed.server.foundryVersion, "")
    assert.equal(parsed.server.memoryMb, null)
    assert.equal(parsed.server.memoryLimitMb, null)
    assert.equal(parsed.server.cpuPercent, null)
    assert.equal(parsed.server.error, "")

    assert.equal(parsed.tunnel.enabled, true)
    assert.equal(parsed.tunnel.mode, "quick")
    assert.equal(parsed.tunnel.state, "stopped")
    assert.equal(parsed.tunnel.publicUrl, "")
    assert.equal(parsed.tunnel.error, "")

    assert.equal(parsed.watchdog.running, false)
    assert.equal(parsed.watchdog.pid, 0)
    assert.equal(parsed.watchdog.managedBy, "none")
    assert.equal(parsed.watchdog.restartCount, 0)
    assert.equal(parsed.watchdog.escalationEnabled, false)
    assert.equal(parsed.watchdog.activeIncident, "")
    assert.equal(parsed.watchdog.lastIncident, "")
    assert.equal(parsed.watchdog.lastIncidentAt, "")
    assert.equal(parsed.watchdog.lastIncidentResolvedAt, "")

    assert.equal(parsed.agent.active, false)
    assert.equal(parsed.agent.pid, 0)
    assert.equal(parsed.agent.escalationEnabled, false)
    assert.equal(parsed.agent.lastDiagnosisSummary, "")
    assert.equal(parsed.agent.lastDiagnosisStatus, null)
    assert.deepEqual(Array.from(parsed.agent.lastDiagnosisActions), [])

    assert.equal(parsed.backups.count, 0)
    assert.equal(parsed.backups.lastBackupAt, "")
    assert.equal(parsed.backups.lastBackupId, "")
  })

  test("start --json without credentials fails cleanly and parses via parseActionJson + extractStartProblem", { skip: CLI_SKIP }, () => {
    const res = runFoundryctl(["start", "--json"], ctx.env)
    assert.notEqual(res.status, 0, "start --json must fail when no credentials are configured")

    const raw = JSON.parse(res.stdout)
    assert.equal(raw.ok, false)
    assert.equal(typeof raw.code, "string")
    assert.ok(raw.code.length > 0)
    assert.equal(typeof raw.error, "string")
    assert.ok(raw.error.length > 0)

    const parsed = Sanitize.parseActionJson(res.stdout)
    assert.equal(parsed.hasJson, true)
    assert.equal(parsed.ok, false)
    assert.ok(parsed.error.length > 0, "parseActionJson must preserve CLI error message")
    assert.equal(parsed.status, null)

    // Without embedded status, BarWidget handles failure via !succeeded; extractStartProblem must safely return null.
    assert.equal(Sanitize.extractStartProblem(parsed), null)

    // Neutralized error must be safe for AutoText banners/notifications.
    const safeBanner = Sanitize.neutralizeMarkup(parsed.error)
    assert.ok(safeBanner.length > 0)
    assert.equal(/[<>&\u0000-\u001F]/.test(safeBanner), false)
  })

  test("url --json returns local fallback URL parsed cleanly by parseActionJson()", { skip: CLI_SKIP }, () => {
    const res = runFoundryctl(["url", "--json"], ctx.env)
    assert.equal(res.status, 0, `url --json failed: ${res.stderr || res.stdout}`)

    const raw = JSON.parse(res.stdout)
    assert.equal(raw.local_url, "http://127.0.0.1:30000")
    assert.equal(raw.public_url, null)
    assert.equal(raw.url, "http://127.0.0.1:30000")
    assert.equal(raw.copied, false)

    const parsed = Sanitize.parseActionJson(res.stdout)
    assert.equal(parsed.hasJson, true)
    assert.equal(parsed.ok, true)
    assert.equal(parsed.error, "")
    assert.equal(parsed.url, "http://127.0.0.1:30000")
  })

  test("backup list --json emits empty backup catalog cleanly", { skip: CLI_SKIP }, () => {
    const res = runFoundryctl(["backup", "list", "--json"], ctx.env)
    assert.equal(res.status, 0, `backup list --json failed: ${res.stderr || res.stdout}`)

    const raw = JSON.parse(res.stdout)
    assert.equal(Array.isArray(raw.backups), true)
    assert.equal(raw.backups.length, 0)
    assert.equal(raw.count, 0)

    const parsed = Sanitize.parseActionJson(res.stdout)
    assert.equal(parsed.hasJson, true)
    assert.equal(parsed.ok, true)
    assert.equal(parsed.error, "")
  })

  test("watchdog status --json matches WatchdogStatus schema", { skip: CLI_SKIP }, () => {
    const res = runFoundryctl(["watchdog", "status", "--json"], ctx.env)
    assert.equal(res.status, 0, `watchdog status --json failed: ${res.stderr || res.stdout}`)

    const raw = JSON.parse(res.stdout)
    assert.equal(raw.running, false)
    assert.equal(raw.pid, null)
    assert.equal(raw.managed_by, "none")
    assert.equal(raw.restart_count, 0)
    assert.equal(raw.last_check_at, null)
    assert.equal(raw.escalation_enabled, false)
    assert.equal(raw.active_incident, null)
    assert.equal(raw.last_incident, null)
    assert.equal(raw.last_incident_at, null)
    assert.equal(raw.last_incident_resolved_at, null)

    const parsed = Sanitize.parseActionJson(res.stdout)
    assert.equal(parsed.hasJson, true)
    assert.equal(parsed.ok, true)
    assert.equal(parsed.error, "")
  })

  test("agent status --json matches AgentStatus schema", { skip: CLI_SKIP }, () => {
    const res = runFoundryctl(["agent", "status", "--json"], ctx.env)
    assert.equal(res.status, 0, `agent status --json failed: ${res.stderr || res.stdout}`)

    const raw = JSON.parse(res.stdout)
    assert.equal(raw.active, false)
    assert.equal(raw.pid, null)
    assert.equal(raw.window_address, null)
    assert.equal(raw.conversation_id, null)
    assert.equal(raw.escalation_enabled, false)
    assert.equal(raw.last_diagnosis_at, null)
    assert.equal(raw.last_diagnosis_summary, null)
    assert.equal(raw.last_diagnosis_status, null)
    assert.deepEqual(raw.last_diagnosis_actions, [])

    const parsed = Sanitize.parseActionJson(res.stdout)
    assert.equal(parsed.hasJson, true)
    assert.equal(parsed.ok, true)
    assert.equal(parsed.error, "")
  })

  test("doctor --json emits valid DoctorReport JSON with expected check structure", { skip: CLI_SKIP }, () => {
    const res = runFoundryctl(["doctor", "--json"], ctx.env)
    assert.ok(
      res.status === 0 || res.status === 1,
      `doctor --json should exit 0 or 1, got ${res.status}: ${res.stderr}`
    )

    const raw = JSON.parse(res.stdout)
    assert.equal(typeof raw.ok, "boolean")
    assert.notEqual(Sanitize.sanitizeTimestamp(raw.checked_at), "")
    assert.equal(Array.isArray(raw.checks), true)
    assert.ok(raw.checks.length > 0, "doctor --json must emit at least one check")

    const validStatuses = new Set(["ok", "warn", "error"])
    for (const check of raw.checks) {
      assert.equal(typeof check.name, "string")
      assert.ok(check.name.length > 0)
      assert.equal(validStatuses.has(check.status), true, `Unexpected check status: ${check.status}`)
      assert.equal(typeof check.message, "string")
    }

    const expectedOk = raw.checks.every((c) => c.status !== "error")
    assert.equal(raw.ok, expectedOk)
    assert.equal(res.status, raw.ok ? 0 : 1)

    const authCheck = raw.checks.find((c) => c.name === "foundry_auth")
    assert.ok(authCheck, "doctor --json should include foundry_auth check")
    assert.equal(authCheck.status, "warn")
  })
})

describe("Pydantic StatusPayload.model_dump_json() <-> Sanitize.js schema alignment", () => {
  let pyEnv = null

  before(() => {
    if (!PY_SKIP) {
      pyEnv = createIsolatedEnv()
    }
  })

  after(() => {
    if (pyEnv && pyEnv.tmpRoot) {
      fs.rmSync(pyEnv.tmpRoot, { recursive: true, force: true })
    }
  })

  test("running + active_users=4 + quick URL payload aligns 100% with Sanitize.parseStatusJson()", { skip: PY_SKIP }, () => {
    const jsonOut = runPython(
      `
from foundryctl.models import (
    AgentStatus, BackupsSummary, ServerStatus, StatusPayload, TunnelStatus, WatchdogStatus
)
payload = StatusPayload(
    schema_version=1,
    updated_at="2026-12-18T03:45:00Z",
    overall="running",
    server=ServerStatus(
        state="running",
        healthy=True,
        container_name="foundryctl-server",
        image="docker.io/felddy/foundryvtt:release",
        port=30000,
        local_url="http://127.0.0.1:30000",
        uptime_seconds=7325,
        active_world="Curse of Strahd",
        active_users=4,
        foundry_version="12.331",
        memory_mb=1380.5,
        memory_limit_mb=1536.0,
        cpu_percent=18.4,
        error=None,
    ),
    tunnel=TunnelStatus(
        enabled=True,
        mode="quick",
        state="connected",
        public_url="https://cobalt-dragon-42.trycloudflare.com",
        error=None,
    ),
    watchdog=WatchdogStatus(
        running=True,
        pid=4242,
        managed_by="pid",
        restart_count=1,
        last_check_at="2026-12-18T03:44:50Z",
        escalation_enabled=True,
        active_incident=None,
        last_incident="Server health probe returned HTTP 503 during boot",
        last_incident_at="2026-12-18T03:00:10Z",
        last_incident_resolved_at="2026-12-18T03:00:45Z",
    ),
    agent=AgentStatus(
        active=True,
        pid=5151,
        window_address="0x55a1bc",
        conversation_id="2ccf8e5c-0277-41ee-96be-4052b96774b6",
        escalation_enabled=True,
        last_diagnosis_at="2026-12-18T03:30:00Z",
        last_diagnosis_summary="All checks healthy.",
        last_diagnosis_status="healthy",
        last_diagnosis_actions=["Keep watchdog enabled", "Run backup before next session"],
    ),
    backups=BackupsSummary(
        count=3,
        last_backup_at="2026-12-18T01:00:00Z",
        last_backup_id="20261218-010000-pre-session",
    ),
    credentials_configured=True,
)
print(payload.model_dump_json())
`,
      pyEnv.env
    )

    const parsed = Sanitize.parseStatusJson(jsonOut)
    assert.notEqual(parsed, null)
    assert.equal(parsed.schemaVersion, 1)
    assert.equal(parsed.updatedAt, "2026-12-18T03:45:00Z")
    assert.equal(parsed.overall, "running")
    assert.equal(parsed.credentialsConfigured, true)

    assert.equal(parsed.server.state, "running")
    assert.equal(parsed.server.healthy, true)
    assert.equal(parsed.server.containerName, "foundryctl-server")
    assert.equal(parsed.server.image, "docker.io/felddy/foundryvtt:release")
    assert.equal(parsed.server.port, 30000)
    assert.equal(parsed.server.localUrl, "http://127.0.0.1:30000")
    assert.equal(parsed.server.uptimeSeconds, 7325)
    assert.equal(parsed.server.activeWorld, "Curse of Strahd")
    assert.equal(parsed.server.activeUsers, 4)
    assert.equal(parsed.server.foundryVersion, "12.331")
    assert.equal(parsed.server.memoryMb, 1380.5)
    assert.equal(parsed.server.memoryLimitMb, 1536)
    assert.equal(parsed.server.cpuPercent, 18.4)
    assert.equal(parsed.server.error, "")

    assert.equal(parsed.tunnel.enabled, true)
    assert.equal(parsed.tunnel.mode, "quick")
    assert.equal(parsed.tunnel.state, "connected")
    assert.equal(parsed.tunnel.publicUrl, "https://cobalt-dragon-42.trycloudflare.com")
    assert.equal(parsed.tunnel.error, "")

    assert.equal(parsed.watchdog.running, true)
    assert.equal(parsed.watchdog.pid, 4242)
    assert.equal(parsed.watchdog.managedBy, "pid")
    assert.equal(parsed.watchdog.restartCount, 1)
    assert.equal(parsed.watchdog.lastCheckAt, "2026-12-18T03:44:50Z")
    assert.equal(parsed.watchdog.escalationEnabled, true)
    assert.equal(parsed.watchdog.activeIncident, "")
    assert.equal(parsed.watchdog.lastIncident, "Server health probe returned HTTP 503 during boot")
    assert.equal(parsed.watchdog.lastIncidentAt, "2026-12-18T03:00:10Z")
    assert.equal(parsed.watchdog.lastIncidentResolvedAt, "2026-12-18T03:00:45Z")

    assert.equal(parsed.agent.active, true)
    assert.equal(parsed.agent.pid, 5151)
    assert.equal(parsed.agent.windowAddress, "0x55a1bc")
    assert.equal(parsed.agent.conversationId, "2ccf8e5c-0277-41ee-96be-4052b96774b6")
    assert.equal(parsed.agent.escalationEnabled, true)
    assert.equal(parsed.agent.lastDiagnosisAt, "2026-12-18T03:30:00Z")
    assert.equal(parsed.agent.lastDiagnosisSummary, "All checks healthy.")
    assert.equal(parsed.agent.lastDiagnosisStatus, "healthy")
    assert.deepEqual(Array.from(parsed.agent.lastDiagnosisActions), [
      "Keep watchdog enabled",
      "Run backup before next session"
    ])

    assert.equal(parsed.backups.count, 3)
    assert.equal(parsed.backups.lastBackupAt, "2026-12-18T01:00:00Z")
    assert.equal(parsed.backups.lastBackupId, "20261218-010000-pre-session")

    const actionParsed = Sanitize.parseActionJson(jsonOut)
    assert.equal(actionParsed.hasJson, true)
    assert.equal(actionParsed.ok, true)
    assert.notEqual(actionParsed.status, null)
    assert.equal(Sanitize.extractStartProblem(actionParsed), null)
  })

  test("degraded + server.error + tunnel.error + watchdog.last_incident aligns with parseStatusJson & extractStartProblem", { skip: PY_SKIP }, () => {
    const jsonOut = runPython(
      `
from foundryctl.models import AgentStatus, ServerStatus, StatusPayload, TunnelStatus, WatchdogStatus
payload = StatusPayload(
    schema_version=1,
    updated_at="2026-12-18T03:46:00Z",
    overall="degraded",
    server=ServerStatus(
        state="running",
        healthy=False,
        uptime_seconds=600,
        active_users=0,
        error="HTTP 503 from /api/status",
    ),
    tunnel=TunnelStatus(
        enabled=True,
        mode="quick",
        state="error",
        public_url=None,
        error="ERR Failed to create quick Tunnel: rate limit",
    ),
    watchdog=WatchdogStatus(
        running=True,
        pid=4242,
        managed_by="systemd",
        restart_count=2,
        last_check_at="2026-12-18T03:45:55Z",
        escalation_enabled=True,
        active_incident="Server health probe failed 3 times",
        last_incident="Server health probe failed 3 times",
        last_incident_at="2026-12-18T03:45:55Z",
        last_incident_resolved_at=None,
    ),
    agent=AgentStatus(
        active=False,
        last_diagnosis_at="2026-12-18T03:45:58Z",
        last_diagnosis_summary="Server returned 503 and quick tunnel hit rate limit.",
        last_diagnosis_status="degraded",
        last_diagnosis_actions=["Inspect server logs", "Switch to named tunnel"],
    ),
    credentials_configured=True,
)
print(payload.model_dump_json())
`,
      pyEnv.env
    )

    const parsed = Sanitize.parseStatusJson(jsonOut)
    assert.notEqual(parsed, null)
    assert.equal(parsed.overall, "degraded")
    assert.equal(parsed.server.state, "running")
    assert.equal(parsed.server.healthy, false)
    assert.equal(parsed.server.activeUsers, 0)
    assert.equal(parsed.server.error, "HTTP 503 from /api/status")
    assert.equal(parsed.tunnel.state, "error")
    assert.equal(parsed.tunnel.publicUrl, "")
    assert.equal(parsed.tunnel.error, "ERR Failed to create quick Tunnel: rate limit")
    assert.equal(parsed.watchdog.running, true)
    assert.equal(parsed.watchdog.managedBy, "systemd")
    assert.equal(parsed.watchdog.restartCount, 2)
    assert.equal(parsed.watchdog.activeIncident, "Server health probe failed 3 times")
    assert.equal(parsed.watchdog.lastIncident, "Server health probe failed 3 times")
    assert.equal(parsed.watchdog.lastIncidentAt, "2026-12-18T03:45:55Z")
    assert.equal(parsed.watchdog.lastIncidentResolvedAt, "")
    assert.equal(parsed.agent.lastDiagnosisStatus, "degraded")
    assert.deepEqual(Array.from(parsed.agent.lastDiagnosisActions), ["Inspect server logs", "Switch to named tunnel"])

    const actionParsed = Sanitize.parseActionJson(jsonOut)
    const problem = Sanitize.extractStartProblem(actionParsed)
    assert.notEqual(problem, null)
    assert.equal(problem.kind, "error")
    assert.equal(problem.detail, "HTTP 503 from /api/status")

    // Also verify degraded with tunnel error only yields warning kind
    const tunnelOnlyJson = runPython(
      `
from foundryctl.models import ServerStatus, StatusPayload, TunnelStatus
payload = StatusPayload(
    schema_version=1,
    updated_at="2026-12-18T03:46:30Z",
    overall="degraded",
    server=ServerStatus(state="running", healthy=True, uptime_seconds=120),
    tunnel=TunnelStatus(enabled=True, mode="quick", state="error", error="Cloudflared edge timeout"),
    credentials_configured=True,
)
print(payload.model_dump_json())
`,
      pyEnv.env
    )
    const tunnelProblem = Sanitize.extractStartProblem(Sanitize.parseActionJson(tunnelOnlyJson))
    assert.notEqual(tunnelProblem, null)
    assert.equal(tunnelProblem.kind, "warning")
    assert.equal(tunnelProblem.detail, "Cloudflared edge timeout")
  })

  test("starting payload aligns 100% with Sanitize.parseStatusJson()", { skip: PY_SKIP }, () => {
    const jsonOut = runPython(
      `
from foundryctl.models import ServerStatus, StatusPayload, TunnelStatus
payload = StatusPayload(
    schema_version=1,
    updated_at="2026-12-18T03:47:00Z",
    overall="starting",
    server=ServerStatus(
        state="starting",
        healthy=False,
        uptime_seconds=12,
        active_world=None,
        active_users=None,
        foundry_version=None,
        error=None,
    ),
    tunnel=TunnelStatus(
        enabled=True,
        mode="quick",
        state="starting",
        public_url=None,
        error=None,
    ),
    credentials_configured=True,
)
print(payload.model_dump_json())
`,
      pyEnv.env
    )

    const parsed = Sanitize.parseStatusJson(jsonOut)
    assert.notEqual(parsed, null)
    assert.equal(parsed.overall, "starting")
    assert.equal(parsed.credentialsConfigured, true)
    assert.equal(parsed.server.state, "starting")
    assert.equal(parsed.server.healthy, false)
    assert.equal(parsed.server.uptimeSeconds, 12)
    assert.equal(parsed.server.activeWorld, "")
    assert.equal(parsed.server.activeUsers, null)
    assert.equal(parsed.server.memoryMb, null)
    assert.equal(parsed.server.memoryLimitMb, null)
    assert.equal(parsed.server.cpuPercent, null)
    assert.equal(parsed.tunnel.state, "starting")
    assert.equal(parsed.tunnel.publicUrl, "")
    assert.equal(Sanitize.extractStartProblem(Sanitize.parseActionJson(jsonOut)), null)
  })

  test("every Pydantic StatusPayload Literal enum value is accepted without silent fallback by Sanitize.js", { skip: PY_SKIP }, () => {
    const enumPayload = JSON.parse(
      runPython(
        `
import json
from typing import Literal, get_args, get_origin
from foundryctl.models import AgentStatus, ServerStatus, StatusPayload, TunnelStatus, WatchdogStatus

diag_status_vals = []
for arg in get_args(AgentStatus.model_fields["last_diagnosis_status"].annotation):
    if get_origin(arg) is Literal:
        diag_status_vals.extend(get_args(arg))

data = {
    "overall": [
        (val, StatusPayload(updated_at="2026-12-18T03:47:00Z", overall=val).model_dump_json())
        for val in get_args(StatusPayload.model_fields["overall"].annotation)
    ],
    "server_state": [
        (val, StatusPayload(updated_at="2026-12-18T03:47:00Z", server=ServerStatus(state=val)).model_dump_json())
        for val in get_args(ServerStatus.model_fields["state"].annotation)
    ],
    "tunnel_mode": [
        (val, StatusPayload(updated_at="2026-12-18T03:47:00Z", tunnel=TunnelStatus(mode=val)).model_dump_json())
        for val in get_args(TunnelStatus.model_fields["mode"].annotation)
    ],
    "tunnel_state": [
        (val, StatusPayload(updated_at="2026-12-18T03:47:00Z", tunnel=TunnelStatus(state=val)).model_dump_json())
        for val in get_args(TunnelStatus.model_fields["state"].annotation)
    ],
    "watchdog_managed_by": [
        (val, StatusPayload(updated_at="2026-12-18T03:47:00Z", watchdog=WatchdogStatus(managed_by=val)).model_dump_json())
        for val in get_args(WatchdogStatus.model_fields["managed_by"].annotation)
    ],
    "agent_last_diagnosis_status": [
        (val, StatusPayload(updated_at="2026-12-18T03:47:00Z", agent=AgentStatus(last_diagnosis_status=val)).model_dump_json())
        for val in diag_status_vals
    ],
}
print(json.dumps(data))
`,
        pyEnv.env
      )
    )

    const mismatches = []
    for (const [val, jsonStr] of enumPayload.overall) {
      const got = Sanitize.parseStatusJson(jsonStr).overall
      if (got !== val) mismatches.push(`overall: expected ${val}, got ${got}`)
    }
    for (const [val, jsonStr] of enumPayload.server_state) {
      const got = Sanitize.parseStatusJson(jsonStr).server.state
      if (got !== val) mismatches.push(`server.state: expected ${val}, got ${got}`)
    }
    for (const [val, jsonStr] of enumPayload.tunnel_mode) {
      const got = Sanitize.parseStatusJson(jsonStr).tunnel.mode
      if (got !== val) mismatches.push(`tunnel.mode: expected ${val}, got ${got}`)
    }
    for (const [val, jsonStr] of enumPayload.tunnel_state) {
      const got = Sanitize.parseStatusJson(jsonStr).tunnel.state
      if (got !== val) mismatches.push(`tunnel.state: expected ${val}, got ${got}`)
    }
    for (const [val, jsonStr] of enumPayload.watchdog_managed_by) {
      const got = Sanitize.parseStatusJson(jsonStr).watchdog.managedBy
      if (got !== val) mismatches.push(`watchdog.managed_by: expected ${val}, got ${got}`)
    }
    assert.ok(enumPayload.agent_last_diagnosis_status.length === 4)
    for (const [val, jsonStr] of enumPayload.agent_last_diagnosis_status) {
      const got = Sanitize.parseStatusJson(jsonStr).agent.lastDiagnosisStatus
      if (got !== val) mismatches.push(`agent.last_diagnosis_status: expected ${val}, got ${got}`)
    }
    assert.deepEqual(
      mismatches,
      [],
      `Pydantic Literal enum mismatch(es) in Sanitize.js:\n  - ${mismatches.join("\n  - ")}`
    )
  })

  test("all Pydantic StatusPayload snake_case fields map 1:1 to Sanitize.parseStatusJson() camelCase keys", { skip: PY_SKIP }, () => {
    const schemaDump = JSON.parse(
      runPython(
        `
import json
from foundryctl.models import StatusPayload
print(StatusPayload(updated_at="2026-12-18T03:47:00Z").model_dump_json())
`,
        pyEnv.env
      )
    )

    const toCamel = (s) => s.replace(/_([a-z])/g, (_, ch) => ch.toUpperCase())
    const parsed = Sanitize.parseStatusJson(JSON.stringify(schemaDump))
    assert.notEqual(parsed, null)

    const assertKeysMatch = (pyObj, jsObj, prefix = "") => {
      const expectedKeys = Object.keys(pyObj).map(toCamel).sort()
      const actualKeys = Object.keys(jsObj).sort()
      assert.deepEqual(actualKeys, expectedKeys, `Key mismatch at ${prefix || "root"}`)
      for (const pyKey of Object.keys(pyObj)) {
        const jsKey = toCamel(pyKey)
        if (pyObj[pyKey] && typeof pyObj[pyKey] === "object" && !Array.isArray(pyObj[pyKey])) {
          assertKeysMatch(pyObj[pyKey], jsObj[jsKey], `${prefix}${pyKey}.`)
        }
      }
    }

    assertKeysMatch(schemaDump, parsed)
  })
})
