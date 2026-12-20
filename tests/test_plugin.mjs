import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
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

const Sanitize = loadSanitizeLibrary()

test("neutralizeMarkup neutralizes HTML/QML markup and tracker img tags", () => {
  const payload = '<img src="https://example.invalid/tracker"><b>Foundry</b> & <i>Alert</i>'
  const out = Sanitize.neutralizeMarkup(payload)
  assert.equal(out.includes("<"), false)
  assert.equal(out.includes(">"), false)
  assert.equal(out.includes("&"), false)
  assert.equal(out.includes("Foundry"), true)
  assert.equal(out.includes("Alert"), true)
})

test("neutralizeMarkup strips C0/C1 control chars and bidi overrides", () => {
  const payload = "World\u0000\u0007\n\r\t\u001B[31m\u202ECampaign\u2066\u2069\u007F\u009F!"
  const out = Sanitize.neutralizeMarkup(payload)
  assert.equal(/[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/.test(out), false)
  assert.equal(out, "World [31m Campaign !")
})

test("neutralizeMarkup enforces max length cap with ellipsis", () => {
  const longStr = "A".repeat(300)
  const out = Sanitize.neutralizeMarkup(longStr, 24)
  assert.equal(out.length, 24)
  assert.equal(out.endsWith("\u2026"), true)
  assert.equal(Sanitize.neutralizeMarkup("ABC", 1), "A")
  assert.equal(Sanitize.neutralizeMarkup(null), "")
  assert.equal(Sanitize.neutralizeMarkup(undefined), "")
})

test("sanitizeText strips control chars, normalizes whitespace, and bounds length", () => {
  assert.equal(Sanitize.sanitizeText("  Curse\tof\nStrahd\u0007  ", 40), "Curse of Strahd")
  const truncated = Sanitize.sanitizeText("X".repeat(100), 10)
  assert.equal(truncated.length, 10)
  assert.equal(truncated.endsWith("\u2026"), true)
})

test("formatTemplate performs single-pass %N substitution without %1/%2 re-interpolation", () => {
  assert.equal(
    Sanitize.formatTemplate("%1 · %2 · %3", ["Curse of %2 %1 Strahd", "4 players", "2h 15m"]),
    "Curse of %2 %1 Strahd · 4 players · 2h 15m"
  )
  assert.equal(
    Sanitize.formatTemplate("FoundryVTT: %1 · Tunnel: %2", ["Running", "%1 <injected>"]),
    "FoundryVTT: Running · Tunnel: %1 <injected>"
  )
  assert.equal(Sanitize.formatTemplate("%2 before %1", ["first", "second"]), "second before first")
  assert.equal(Sanitize.formatTemplate("No placeholders", ["ignored"]), "No placeholders")
  assert.equal(Sanitize.formatTemplate("%1 %9", ["onlyOne"]), "onlyOne %9")
  assert.equal(Sanitize.formatTemplate(null, ["a"]), "")
})

test("sanitizeUrl accepts valid https and local http URLs only", () => {
  assert.equal(
    Sanitize.sanitizeUrl("https://cobalt-dragon-42.trycloudflare.com"),
    "https://cobalt-dragon-42.trycloudflare.com"
  )
  assert.equal(
    Sanitize.sanitizeUrl("https://vtt.example.org:8443/join?world=strahd"),
    "https://vtt.example.org:8443/join?world=strahd"
  )
  assert.equal(
    Sanitize.sanitizeUrl("http://127.0.0.1:30000"),
    "http://127.0.0.1:30000"
  )
  assert.equal(
    Sanitize.sanitizeUrl("http://localhost:30000/setup"),
    "http://localhost:30000/setup"
  )
})

test("sanitizeUrl rejects unsafe schemes, non-local http, whitespace, control chars, markup, and oversize URLs", () => {
  const badUrls = [
    "",
    null,
    12345,
    "javascript:alert(1)",
    "JAVASCRIPT:alert(1)",
    "file:///etc/passwd",
    "data:text/html,<script>alert(1)</script>",
    "http://example.com:30000",
    "http://localhost.evil.com:30000",
    "http://127.0.0.1.evil.com:30000",
    "https://127.0.0.1@evil.com",
    "https://foo.trycloudflare.com/path with space",
    "https://foo.trycloudflare.com/\nnewline",
    "https://foo.trycloudflare.com/\u0000null",
    "https://foo.trycloudflare.com/<img src=x>",
    "https://foo.trycloudflare.com/\"quote\"",
    "https://..bad.example.com",
    "https://foo.trycloudflare.com:99999",
    "https://foo.trycloudflare.com/" + "a".repeat(260)
  ]
  for (const url of badUrls) {
    assert.equal(Sanitize.sanitizeUrl(url), "", `Expected URL to be rejected: ${String(url)}`)
  }
})

test("formatUptime produces concise default durations", () => {
  assert.equal(Sanitize.formatUptime(0), "0s")
  assert.equal(Sanitize.formatUptime(-10), "0s")
  assert.equal(Sanitize.formatUptime("bad"), "0s")
  assert.equal(Sanitize.formatUptime(45), "45s")
  assert.equal(Sanitize.formatUptime(59), "59s")
  assert.equal(Sanitize.formatUptime(60), "1m")
  assert.equal(Sanitize.formatUptime(720), "12m")
  assert.equal(Sanitize.formatUptime(3600), "1h")
  assert.equal(Sanitize.formatUptime(8100), "2h 15m")
  assert.equal(Sanitize.formatUptime(86400), "1d")
  assert.equal(Sanitize.formatUptime(90000), "1d 1h")
})

test("formatUptime supports localized unit templates and custom number formatting", () => {
  const daUnits = {
    seconds: "%1s",
    minutes: "%1m",
    hours: "%1t",
    hoursMinutes: "%1t %2m",
    days: "%1d",
    daysHours: "%1d %2t"
  }
  const arabicDigits = (n) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)])

  assert.equal(Sanitize.formatUptime(3600, daUnits), "1t")
  assert.equal(Sanitize.formatUptime(8100, daUnits), "2t 15m")
  assert.equal(Sanitize.formatUptime(90000, daUnits), "1d 1t")
  assert.equal(Sanitize.formatUptime(8100, daUnits, arabicDigits), "٢t ١٥m")
  assert.equal(Sanitize.formatUptime(45, { seconds: "%1 sec" }, arabicDigits), "٤٥ sec")
})

test("parseStatusJson parses canonical status schema including active_users and error/incident fields", () => {
  const payload = {
    schema_version: 1,
    updated_at: "2026-12-13T21:30:00Z",
    overall: "degraded",
    server: {
      state: "running",
      healthy: true,
      container_name: "foundryctl-server",
      image: "docker.io/felddy/foundryvtt:release",
      port: 30000,
      local_url: "http://127.0.0.1:30000",
      uptime_seconds: 8100,
      active_world: "Curse of\nStrahd",
      active_users: 4,
      foundry_version: "12.331",
      memory_mb: 1380.4,
      memory_limit_mb: 1536,
      cpu_percent: 18.7,
      error: "Minor warning\u0007 from server"
    },
    tunnel: {
      enabled: true,
      mode: "quick",
      state: "error",
      public_url: "https://cobalt-dragon.trycloudflare.com",
      error: "cloudflared\tdisconnected\nretrying"
    },
    watchdog: {
      running: true,
      pid: 4321,
      managed_by: "systemd",
      restart_count: 2,
      last_check_at: "2026-12-13T21:29:55Z",
      escalation_enabled: true,
      active_incident: "Tunnel health probe failing\u0007",
      last_incident: "Tunnel restarted after 3 failed probes\u0000",
      last_incident_at: "2026-12-13T21:20:00Z",
      last_incident_resolved_at: "2026-12-13T21:22:30Z"
    },
    agent: {
      active: true,
      pid: 9876,
      window_address: "0x55a1",
      conversation_id: "conv_1234",
      escalation_enabled: true,
      last_diagnosis_at: "2026-12-13T21:25:00Z",
      last_diagnosis_summary: "Tunnel recovered cleanly\u0007",
      last_diagnosis_status: "degraded",
      last_diagnosis_actions: [
        "Check cloudflared logs\u0007",
        "Verify DNS resolution\nfor trycloudflare.com"
      ]
    },
    backups: {
      count: 4,
      last_backup_at: "2026-12-13T20:00:00Z",
      last_backup_id: "session_20261213_200000"
    },
    credentials_configured: true
  }

  const parsed = Sanitize.parseStatusJson(JSON.stringify(payload))
  assert.ok(parsed)
  assert.equal(parsed.overall, "degraded")
  assert.equal(parsed.server.state, "running")
  assert.equal(parsed.server.healthy, true)
  assert.equal(parsed.server.activeWorld, "Curse of Strahd")
  assert.equal(parsed.server.activeUsers, 4)
  assert.equal(parsed.server.memoryMb, 1380.4)
  assert.equal(parsed.server.memoryLimitMb, 1536)
  assert.equal(parsed.server.cpuPercent, 18.7)
  assert.equal(parsed.server.uptimeSeconds, 8100)
  assert.equal(parsed.server.localUrl, "http://127.0.0.1:30000")
  assert.equal(parsed.server.error, "Minor warning from server")
  assert.equal(parsed.tunnel.publicUrl, "https://cobalt-dragon.trycloudflare.com")
  assert.equal(parsed.tunnel.error, "cloudflared disconnected retrying")
  assert.equal(parsed.watchdog.running, true)
  assert.equal(parsed.watchdog.restartCount, 2)
  assert.equal(parsed.watchdog.activeIncident, "Tunnel health probe failing")
  assert.equal(parsed.watchdog.lastIncident, "Tunnel restarted after 3 failed probes")
  assert.equal(parsed.watchdog.lastIncidentAt, "2026-12-13T21:20:00Z")
  assert.equal(parsed.watchdog.lastIncidentResolvedAt, "2026-12-13T21:22:30Z")
  assert.equal(parsed.agent.active, true)
  assert.equal(parsed.agent.lastDiagnosisSummary, "Tunnel recovered cleanly")
  assert.equal(parsed.agent.lastDiagnosisStatus, "degraded")
  assert.deepEqual(Array.from(parsed.agent.lastDiagnosisActions), [
    "Check cloudflared logs",
    "Verify DNS resolution for trycloudflare.com"
  ])
  assert.equal(parsed.backups.count, 4)
  assert.equal(parsed.backups.lastBackupId, "session_20261213_200000")
  assert.equal(parsed.credentialsConfigured, true)
})

test("parseStatusJson handles server.active_users edge cases (0, null, negative, non-numeric, oversize)", () => {
  const zeroUsers = Sanitize.parseStatusJson(JSON.stringify({
    overall: "running",
    server: { active_users: 0 }
  }))
  assert.equal(zeroUsers.server.activeUsers, 0)

  const nullUsers = Sanitize.parseStatusJson(JSON.stringify({
    overall: "stopped",
    server: { active_users: null }
  }))
  assert.equal(nullUsers.server.activeUsers, null)

  const missingUsers = Sanitize.parseStatusJson(JSON.stringify({
    overall: "stopped",
    server: {}
  }))
  assert.equal(missingUsers.server.activeUsers, null)

  const negUsers = Sanitize.parseStatusJson(JSON.stringify({
    overall: "running",
    server: { active_users: -3 }
  }))
  assert.equal(negUsers.server.activeUsers, null)

  const boolUsers = Sanitize.parseStatusJson(JSON.stringify({
    overall: "running",
    server: { active_users: true }
  }))
  assert.equal(boolUsers.server.activeUsers, null)

  const hugeUsers = Sanitize.parseStatusJson(JSON.stringify({
    overall: "running",
    server: { active_users: 999999 }
  }))
  assert.equal(hugeUsers.server.activeUsers, 10000)
})

test("parseStatusJson handles server telemetry fields (memory_mb, memory_limit_mb, cpu_percent) edge cases", () => {
  const zeroStats = Sanitize.parseStatusJson(JSON.stringify({
    overall: "running",
    server: { memory_mb: 0, memory_limit_mb: 0, cpu_percent: 0 }
  }))
  assert.equal(zeroStats.server.memoryMb, 0)
  assert.equal(zeroStats.server.memoryLimitMb, 0)
  assert.equal(zeroStats.server.cpuPercent, 0)

  const floatStats = Sanitize.parseStatusJson(JSON.stringify({
    overall: "running",
    server: { memory_mb: 1380.75, memory_limit_mb: 1536.5, cpu_percent: 142.25 }
  }))
  assert.equal(floatStats.server.memoryMb, 1380.75)
  assert.equal(floatStats.server.memoryLimitMb, 1536.5)
  assert.equal(floatStats.server.cpuPercent, 142.25)

  const missingStats = Sanitize.parseStatusJson(JSON.stringify({
    overall: "stopped",
    server: {}
  }))
  assert.equal(missingStats.server.memoryMb, null)
  assert.equal(missingStats.server.memoryLimitMb, null)
  assert.equal(missingStats.server.cpuPercent, null)

  const badStats = Sanitize.parseStatusJson(JSON.stringify({
    overall: "running",
    server: { memory_mb: -12, memory_limit_mb: true, cpu_percent: "NaN" }
  }))
  assert.equal(badStats.server.memoryMb, null)
  assert.equal(badStats.server.memoryLimitMb, null)
  assert.equal(badStats.server.cpuPercent, null)

  const hugeStats = Sanitize.parseStatusJson(JSON.stringify({
    overall: "running",
    server: { memory_mb: 99999999, memory_limit_mb: 99999999, cpu_percent: 99999999 }
  }))
  assert.equal(hugeStats.server.memoryMb, 1048576)
  assert.equal(hugeStats.server.memoryLimitMb, 1048576)
  assert.equal(hugeStats.server.cpuPercent, 100000)
})

test("parseStatusJson rejects invalid, unrelated, or oversized JSON and bounds error/incident strings", () => {
  assert.equal(Sanitize.parseStatusJson(""), null)
  assert.equal(Sanitize.parseStatusJson("not json"), null)
  assert.equal(Sanitize.parseStatusJson("[]"), null)
  assert.equal(Sanitize.parseStatusJson("{}"), null)
  assert.equal(Sanitize.parseStatusJson('{"unrelated": true}'), null)
  assert.equal(
    Sanitize.parseStatusJson(JSON.stringify({ overall: "running", pad: "x".repeat(70000) })),
    null
  )

  const hostile = Sanitize.parseStatusJson(JSON.stringify({
    overall: "evil_state",
    server: {
      state: "<script>",
      port: 999999,
      local_url: "javascript:alert(1)",
      uptime_seconds: -500,
      active_users: "NaN",
      memory_mb: -1,
      memory_limit_mb: "Infinity",
      cpu_percent: false,
      error: "E".repeat(400)
    },
    tunnel: {
      mode: "bogus",
      state: "hacked",
      public_url: "http://evil.invalid/phish",
      error: "T".repeat(400)
    },
    watchdog: {
      running: "yes",
      restart_count: -10,
      active_incident: "A".repeat(400),
      last_incident: "I".repeat(400),
      last_incident_at: "not-a-timestamp",
      last_incident_resolved_at: "<script>alert(1)</script>"
    },
    agent: {
      last_diagnosis_status: "compromised",
      last_diagnosis_actions: [
        123,
        "   ",
        "Action 1\u0000\nline",
        "Action 2",
        "Action 3",
        "B".repeat(400),
        "Action 5 should be dropped"
      ]
    },
    backups: {
      count: "NaN",
      last_backup_id: "../etc/passwd"
    }
  }))

  assert.ok(hostile)
  assert.equal(hostile.overall, "stopped")
  assert.equal(hostile.server.state, "stopped")
  assert.equal(hostile.server.port, 65535)
  assert.equal(hostile.server.localUrl, "http://127.0.0.1:65535")
  assert.equal(hostile.server.uptimeSeconds, 0)
  assert.equal(hostile.server.activeUsers, null)
  assert.equal(hostile.server.memoryMb, null)
  assert.equal(hostile.server.memoryLimitMb, null)
  assert.equal(hostile.server.cpuPercent, null)
  assert.equal(hostile.server.error.length, Sanitize.MAX_ERROR_LEN)
  assert.equal(hostile.tunnel.mode, "quick")
  assert.equal(hostile.tunnel.state, "stopped")
  assert.equal(hostile.tunnel.publicUrl, "")
  assert.equal(hostile.tunnel.error.length, Sanitize.MAX_ERROR_LEN)
  assert.equal(hostile.watchdog.running, false)
  assert.equal(hostile.watchdog.restartCount, 0)
  assert.equal(hostile.watchdog.activeIncident.length, Sanitize.MAX_ERROR_LEN)
  assert.equal(hostile.watchdog.lastIncident.length, Sanitize.MAX_ERROR_LEN)
  assert.equal(hostile.watchdog.lastIncidentAt, "")
  assert.equal(hostile.watchdog.lastIncidentResolvedAt, "")
  assert.equal(hostile.agent.lastDiagnosisStatus, null)
  assert.equal(hostile.agent.lastDiagnosisActions.length, Sanitize.MAX_DIAGNOSIS_ACTIONS)
  assert.equal(hostile.agent.lastDiagnosisActions[0], "Action 1 line")
  assert.equal(hostile.agent.lastDiagnosisActions[3].length, Sanitize.MAX_DIAGNOSIS_ACTION_LEN)
  assert.equal(hostile.backups.count, 0)
  assert.equal(hostile.backups.lastBackupId, "")
})

test("parseStatusJson cleanly distinguishes resolved historical incident from active incident and validates diagnosis enums", () => {
  const resolved = Sanitize.parseStatusJson(JSON.stringify({
    overall: "running",
    watchdog: {
      running: true,
      active_incident: null,
      last_incident: "Server health probe returned HTTP 503 during boot",
      last_incident_at: "2026-12-18T18:00:00Z",
      last_incident_resolved_at: "2026-12-18T18:00:45Z"
    },
    agent: {
      last_diagnosis_status: "HEALTHY",
      last_diagnosis_actions: ["No action required"]
    }
  }))
  assert.equal(resolved.watchdog.activeIncident, "")
  assert.equal(resolved.watchdog.lastIncident, "Server health probe returned HTTP 503 during boot")
  assert.equal(resolved.watchdog.lastIncidentAt, "2026-12-18T18:00:00Z")
  assert.equal(resolved.watchdog.lastIncidentResolvedAt, "2026-12-18T18:00:45Z")
  assert.equal(resolved.agent.lastDiagnosisStatus, "healthy")
  assert.deepEqual(Array.from(resolved.agent.lastDiagnosisActions), ["No action required"])

  for (const validStatus of ["healthy", "degraded", "critical", "unknown"]) {
    const res = Sanitize.parseStatusJson(JSON.stringify({
      overall: "running",
      agent: { last_diagnosis_status: validStatus }
    }))
    assert.equal(res.agent.lastDiagnosisStatus, validStatus)
  }

  const nullStatus = Sanitize.parseStatusJson(JSON.stringify({
    overall: "running",
    agent: { last_diagnosis_status: null, last_diagnosis_actions: "not-an-array" }
  }))
  assert.equal(nullStatus.agent.lastDiagnosisStatus, null)
  assert.deepEqual(Array.from(nullStatus.agent.lastDiagnosisActions), [])
})

test("parseActionJson sanitizes CLI action responses including nested backup.id and diagnosis summary", () => {
  const nestedBackup = Sanitize.parseActionJson(JSON.stringify({
    ok: true,
    backup: { id: "20261213-213000-session" },
    pruned: []
  }))
  assert.equal(nestedBackup.hasJson, true)
  assert.equal(nestedBackup.ok, true)
  assert.equal(nestedBackup.backupId, "20261213-213000-session")

  const hostileBackup = Sanitize.parseActionJson(JSON.stringify({
    ok: true,
    backup: { id: "../etc/passwd" }
  }))
  assert.equal(hostileBackup.backupId, "")

  const diagRes = Sanitize.parseActionJson(JSON.stringify({
    ok: true,
    status: "critical",
    summary: "Podman socket healthy;\ncloudflared timed out\u0007",
    actions: [
      "Restart tunnel container\u0007",
      "Check cloudflared logs",
      "Verify outbound UDP/TCP 7844",
      "Retry quick tunnel",
      "Fifth action clipped"
    ]
  }))
  assert.equal(diagRes.ok, true)
  assert.equal(diagRes.status, null)
  assert.equal(diagRes.diagnosisSummary, "Podman socket healthy; cloudflared timed out")
  assert.equal(diagRes.diagnosisStatus, "critical")
  assert.deepEqual(Array.from(diagRes.diagnosisActions), [
    "Restart tunnel container",
    "Check cloudflared logs",
    "Verify outbound UDP/TCP 7844",
    "Retry quick tunnel"
  ])

  const okRes = Sanitize.parseActionJson(JSON.stringify({
    ok: true,
    backup_id: "session_20261213",
    url: "https://dice.trycloudflare.com"
  }))
  assert.equal(okRes.ok, true)
  assert.equal(okRes.backupId, "session_20261213")
  assert.equal(okRes.url, "https://dice.trycloudflare.com")

  const badRes = Sanitize.parseActionJson("broken")
  assert.equal(badRes.hasJson, false)
  assert.equal(badRes.ok, false)
  assert.equal(badRes.status, null)
})

test("extractStartProblem flags error and degraded start/restart payloads instead of false success", () => {
  const exitedContainer = Sanitize.parseActionJson(JSON.stringify({
    ok: true,
    overall: "error",
    server: { state: "exited", healthy: false, error: "Container exited with code 137" },
    tunnel: { state: "stopped", error: null }
  }))
  const exitedProblem = Sanitize.extractStartProblem(exitedContainer)
  assert.ok(exitedProblem)
  assert.equal(exitedProblem.kind, "error")
  assert.equal(exitedProblem.detail, "Container exited with code 137")

  const degradedTunnel = Sanitize.parseActionJson(JSON.stringify({
    ok: true,
    overall: "degraded",
    server: { state: "running", healthy: true, error: null },
    tunnel: { state: "error", error: "cloudflared handshake timed out" }
  }))
  const degradedProblem = Sanitize.extractStartProblem(degradedTunnel)
  assert.ok(degradedProblem)
  assert.equal(degradedProblem.kind, "warning")
  assert.equal(degradedProblem.detail, "cloudflared handshake timed out")

  const healthyStart = Sanitize.parseActionJson(JSON.stringify({
    ok: true,
    overall: "running",
    server: { state: "running", healthy: true, error: null },
    tunnel: { state: "connected", public_url: "https://dice.trycloudflare.com", error: null }
  }))
  assert.equal(Sanitize.extractStartProblem(healthyStart), null)
})

function extractPlaceholders(str) {
  const matches = str.match(/%\d+/g) || []
  return [...new Set(matches)].sort()
}

test("i18n catalogs have exact key parity, placeholder parity, and valid plural forms", () => {
  const locales = ["en", "pt-BR", "da"]
  const catalogs = {}
  for (const loc of locales) {
    const filePath = path.join(PLUGIN_DIR, "i18n", `${loc}.json`)
    assert.equal(fs.existsSync(filePath), true, `Missing i18n/${loc}.json`)
    catalogs[loc] = JSON.parse(fs.readFileSync(filePath, "utf8"))
  }

  const baseKeys = Object.keys(catalogs.en).sort()
  assert.ok(baseKeys.length > 40, "Expected complete i18n catalog")

  const allowedPluralKeys = {
    en: ["one", "other"],
    da: ["one", "other"],
    "pt-BR": ["one", "many", "other"]
  }

  for (const loc of locales) {
    const keys = Object.keys(catalogs[loc]).sort()
    assert.deepEqual(keys, baseKeys, `Key mismatch in i18n/${loc}.json`)

    for (const key of baseKeys) {
      const enVal = catalogs.en[key]
      const locVal = catalogs[loc][key]

      if (typeof enVal === "string") {
        assert.equal(typeof locVal, "string", `${loc}:${key} must be a string`)
        assert.ok(locVal.trim().length > 0, `${loc}:${key} must not be empty`)
        assert.deepEqual(
          extractPlaceholders(locVal),
          extractPlaceholders(enVal),
          `Placeholder mismatch in ${loc}:${key}`
        )
      } else {
        assert.equal(typeof locVal, "object", `${loc}:${key} must be a plural object`)
        assert.ok(locVal !== null && !Array.isArray(locVal), `${loc}:${key} must be a plain object`)
        const forms = Object.keys(locVal).sort()
        assert.deepEqual(
          forms,
          [...allowedPluralKeys[loc]].sort(),
          `Plural categories mismatch in ${loc}:${key}`
        )
        const expectedPlaceholders = extractPlaceholders(enVal.other)
        for (const form of forms) {
          assert.equal(typeof locVal[form], "string", `${loc}:${key}.${form} must be a string`)
          assert.ok(locVal[form].trim().length > 0, `${loc}:${key}.${form} must not be empty`)
          assert.deepEqual(
            extractPlaceholders(locVal[form]),
            expectedPlaceholders,
            `Placeholder mismatch in ${loc}:${key}.${form}`
          )
        }
      }
    }
  }
})

test("Sanitize exports expected CLI pin and live output cap constants", () => {
  assert.equal(Sanitize.EXPECTED_CLI_VERSION, "0.2.0")
  assert.equal(Sanitize.EXPECTED_CLI_COMMIT, "db57cac38081c00636dcee4aae9d8fdf7840f48e")
  assert.equal(Sanitize.MAX_STATUS_STDOUT_CHARS, 32768)
  assert.equal(Sanitize.MAX_ACTION_STDOUT_CHARS, 65536)
  assert.equal(Sanitize.MAX_VERSION_STDOUT_CHARS, 4096)
  assert.equal(Sanitize.MAX_STDERR_CHARS, 4096)
})

test("parseVersionJson parses bounded foundryctl version --json and rejects oversized or malformed payloads", () => {
  assert.equal(
    Sanitize.parseVersionJson(JSON.stringify({ foundryctl: "0.2.0", python: "3.14.10", podman: "podman version 6.2.1" })),
    "0.2.0"
  )
  assert.equal(Sanitize.parseVersionJson('{"foundryctl": "0.1.9"}'), "0.1.9")
  assert.equal(Sanitize.parseVersionJson('{"foundryctl": "0.2.3-rc.1+build.4"}'), "0.2.3-rc.1+build.4")
  assert.equal(Sanitize.parseVersionJson(""), "")
  assert.equal(Sanitize.parseVersionJson(null), "")
  assert.equal(Sanitize.parseVersionJson("[]"), "")
  assert.equal(Sanitize.parseVersionJson("{}"), "")
  assert.equal(Sanitize.parseVersionJson('{"foundryctl": 2}'), "")
  assert.equal(Sanitize.parseVersionJson('{"foundryctl": "v0.2.0"}'), "")
  assert.equal(Sanitize.parseVersionJson('{"foundryctl": "0.2"}'), "")
  assert.equal(Sanitize.parseVersionJson('{"foundryctl": "0.2.0<script>"}'), "")
  assert.equal(Sanitize.parseVersionJson('{"foundryctl": "0.2.0\\u0007"}'), "")
  assert.equal(
    Sanitize.parseVersionJson(JSON.stringify({ foundryctl: "0.2.0", pad: "x".repeat(4100) })),
    ""
  )
})

test("isCompatibleCliVersion accepts 0.2.x semver only and rejects older, newer, or non-semver values", () => {
  assert.equal(Sanitize.isCompatibleCliVersion("0.2.0"), true)
  assert.equal(Sanitize.isCompatibleCliVersion("0.2.1"), true)
  assert.equal(Sanitize.isCompatibleCliVersion("0.2.99"), true)
  assert.equal(Sanitize.isCompatibleCliVersion("0.2.0-rc.1"), true)
  assert.equal(Sanitize.isCompatibleCliVersion("0.2.0+local"), true)

  const incompatible = [
    "",
    null,
    undefined,
    2,
    "0.1.0",
    "0.1.9",
    "0.3.0",
    "1.0.0",
    "1.2.0",
    "0.2",
    "v0.2.0",
    "00.2.0",
    "0.02.0",
    "0.2.0.dev1",
    "0.2.0<img src=x>",
    "not-a-version"
  ]
  for (const ver of incompatible) {
    assert.equal(Sanitize.isCompatibleCliVersion(ver), false, `Expected incompatible version: ${String(ver)}`)
  }
})

test("manifest.json conforms to Omarchy plugin schema at version 1.2.1", () => {
  const manifestPath = path.join(PLUGIN_DIR, "manifest.json")
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"))
  assert.equal(manifest.schemaVersion, 1)
  assert.equal(manifest.id, "anansi.foundryctl")
  assert.equal(manifest.name, "FoundryVTT Control")
  assert.equal(manifest.version, "1.2.1")
  assert.ok(Array.isArray(manifest.kinds) && manifest.kinds.includes("bar-widget"))
  assert.equal(manifest.entryPoints.barWidget, "BarWidget.qml")
  assert.equal(manifest.barWidget.defaultSection, "tray")
  assert.equal(manifest.barWidget.allowMultiple, false)
  assert.equal(fs.existsSync(path.join(PLUGIN_DIR, manifest.entryPoints.barWidget)), true)
})

test("install-plugin.sh copies i18n/*.json via glob and defers TARGET_DIR removal until after validation", () => {
  const installSh = fs.readFileSync(path.join(PLUGIN_DIR, "install-plugin.sh"), "utf8")
  assert.match(installSh, /i18n\/\*\.json/, "install-plugin.sh should copy i18n/*.json via glob")
  assert.equal(/i18n\/pt-BR\.json/.test(installSh), false, "install-plugin.sh should not hardcode pt-BR.json")
  assert.equal(/i18n\/da\.json/.test(installSh), false, "install-plugin.sh should not hardcode da.json")
  const validateIdx = installSh.indexOf('omarchy plugin validate "${STAGE_DIR}"')
  const rmTargetIdx = installSh.indexOf('rm -rf "${TARGET_DIR}"')
  assert.ok(validateIdx > 0 && rmTargetIdx > validateIdx, "TARGET_DIR must only be removed after STAGE_DIR validation succeeds")
  assert.equal(/rm -f "\$\{TARGET_DIR\}"/.test(installSh), false, "Must not delete TARGET_DIR symlink before validation succeeds")
})

test("QML files follow Omarchy UI safety, command hygiene, polling, RTL, and guardrail rules", () => {
  const plainTextQml = fs.readFileSync(path.join(PLUGIN_DIR, "PlainText.qml"), "utf8")
  assert.match(plainTextQml, /textFormat:\s*Text\.PlainText/)

  const barWidgetQml = fs.readFileSync(path.join(PLUGIN_DIR, "BarWidget.qml"), "utf8")
  assert.equal(/\bText\s*\{/.test(barWidgetQml), false, "BarWidget.qml should use PlainText instead of raw Text")
  assert.equal(/\bsh\s*-c\b/.test(barWidgetQml), false, "Must never invoke sh -c")
  assert.equal(/root\.bar\.run\s*\(/.test(barWidgetQml), false, "Must use Process argv arrays instead of bar.run")
  assert.equal(/\.arg\s*\(/.test(barWidgetQml), false, "Must use Sanitize.formatTemplate instead of chained .arg()")
  assert.match(barWidgetQml, /Sanitize\.formatTemplate\(/)
  assert.match(barWidgetQml, /tooltipText:\s*Sanitize\.neutralizeMarkup\(/)
  assert.match(barWidgetQml, /PanelToolTip\s*\{/, "Should use PanelToolTip for hover hints")
  assert.match(barWidgetQml, /Style\.duration\(/)
  assert.match(barWidgetQml, /Style\.easeOut/)
  assert.match(barWidgetQml, /XDG_STATE_HOME/, "Should honor XDG_STATE_HOME for state.json")
  assert.match(barWidgetQml, /Sanitize\.extractStartProblem\(/, "Should guard start/restart against error/degraded status")

  // Polling & rewrite loop guards
  assert.match(barWidgetQml, /!actionProc\.running/, "activeRefreshTimer must not run while actionProc is running")
  assert.match(barWidgetQml, /root\.overallStatus !== "stopped"/, "activeRefreshTimer must never run when stopped")
  assert.match(barWidgetQml, /\?\s*5000\s*:\s*15000/, "activeRefreshTimer should back off between 5s and 15s")
  assert.match(barWidgetQml, /cliResolved/, "Should resolve foundryctl CLI executable only once")
  assert.match(barWidgetQml, /statusEpoch/, "Should guard statusProc results with a monotonic statusEpoch")
  assert.match(barWidgetQml, /statusProc\.requestEpoch === root\.statusEpoch/, "Should discard stale statusProc results")
  assert.match(barWidgetQml, /onOverallStatusChanged:\s*clearPendingConfirm\(\)/, "Should disarm confirmation on external status transitions")
  assert.match(barWidgetQml, /Quickshell\.execDetached\(\["xdg-open",\s*safeUrl\]\)/, "Should launch browser URL detached via Quickshell.execDetached argv array")
  assert.match(barWidgetQml, /Quickshell\.execDetached\(tuiCmd\)/, "Should launch interactive terminal detached via Quickshell.execDetached argv array")
  assert.match(barWidgetQml, /id:\s*notifyFallbackProc/, "Should use a dedicated fallback Process for desktop notifications")
  assert.equal(/stateFile\.reload\(\)/.test(barWidgetQml), false, "Should rely on FileView watchChanges without redundant stateFile.reload() double-triggers")

  // Guardrails, error surfacing, feedback timers
  assert.match(barWidgetQml, /\["stop",\s*"--yes",\s*"--json"\]/, "Confirmed stop must pass --yes --json")
  assert.match(barWidgetQml, /\["restart",\s*"--yes",\s*"--json"\]/, "Confirmed restart must pass --yes --json")
  assert.match(barWidgetQml, /\["agent",\s*"diagnose",\s*"--json"\]/, "Should wire contextual Diagnose action")
  assert.match(barWidgetQml, /confirmResetTimer/, "Should auto-reset 2-click confirmation")
  assert.match(barWidgetQml, /bannerAutoHideTimer/, "Should auto-dismiss non-error banners")
  assert.match(barWidgetQml, /copyFlashTimer/, "Should flash bar glyph/accent on tray copy")
  assert.match(barWidgetQml, /omarchy-notification-send/, "Should notify on closed-popup tray copy")
  assert.match(barWidgetQml, /notify-send/, "Should include notify-send fallback")
  assert.equal(/\b(openUrlProc|terminalProc|terminalFallbackProc)\b/.test(barWidgetQml), false, "Interactive browser/terminal launchers must not be managed Process timers killed on timeout/destruction")

  // RTL alignment mirroring & keyboard navigation
  assert.match(barWidgetQml, /Commons\.I18n\.rightToLeft\s*\?\s*Text\.AlignRight\s*:\s*Text\.AlignLeft/)
  assert.match(barWidgetQml, /Commons\.I18n\.rightToLeft\s*\?\s*Text\.AlignLeft\s*:\s*Text\.AlignRight/)
  assert.equal(/horizontalAlignment:\s*Text\.Align(Left|Right)\b/.test(barWidgetQml), false, "All explicit Text.AlignLeft/AlignRight must be mirrored via Commons.I18n.rightToLeft")
  assert.match(barWidgetQml, /Keys\.onEscapePressed/, "Should close popup on Escape key")
  assert.match(barWidgetQml, /activeFocusOnTab/, "Interactive controls should support Tab focus order")
  assert.match(barWidgetQml, /Style\.space\(376\)/, "Popup should be widened for long localized strings")

  assert.match(barWidgetQml, /Behavior on implicitHeight/, "resultBanner should smoothly animate collapse")
  assert.match(barWidgetQml, /root\.activeIncident !== ""/, "Problem callout must use activeIncident, not resolved lastIncident")
  assert.equal(/\|\|\s*root\.lastIncident\s*!==\s*""/.test(barWidgetQml), false, "hasProblem must not trigger on resolved historical lastIncident")
  assert.match(barWidgetQml, /id:\s*diagStatusPill/, "Structured diagnosis card should render status badge")
  assert.match(barWidgetQml, /model:\s*root\.lastDiagnosisActions/, "Structured diagnosis card should render bounded actions list")
  assert.match(barWidgetQml, /highMemoryWarning/, "BarWidget should compute high-memory warning from telemetry")
  assert.match(barWidgetQml, /id:\s*highMemoryPill/, "BarWidget should render high-memory warning pill")
  assert.match(barWidgetQml, /strings\.t\("server\.highMemory"\)/, "High-memory warning must use localized server.highMemory template")
  assert.match(barWidgetQml, />=\s*0\.85/, "High-memory warning threshold must be 85%")
  assert.equal(
    /^\s*property\s+\w+\s+(state|visible|enabled|width|opacity)\s*:/m.test(barWidgetQml),
    false,
    "Must not shadow built-in QML Item properties"
  )

  // Live bounded SplitParser streaming (zero StdioCollector) & hard process deadlines
  assert.equal(/\bStdioCollector\b/.test(barWidgetQml), false, "BarWidget.qml must have 0 StdioCollector usages")
  assert.match(barWidgetQml, /SplitParser\s*\{[\s\S]*splitMarker:\s*""/, "Must use SplitParser with splitMarker: \"\"")
  assert.match(
    barWidgetQml,
    /if\s*\(!proc\s*\|\|\s*proc\.outputOverflow\s*\|\|\s*proc\.timedOut\s*\|\|\s*proc\.handledExit\)\s*return/,
    "appendBoundedChunk must drop chunks after overflow, timeout, or handledExit"
  )
  assert.match(barWidgetQml, /current\.length\s*\+\s*s\.length\s*>\s*maxChars/, "Must enforce live char cap before buffering")
  assert.match(barWidgetQml, /Sanitize\.MAX_STATUS_STDOUT_CHARS/, "statusProc stdout must use MAX_STATUS_STDOUT_CHARS")
  assert.match(barWidgetQml, /Sanitize\.MAX_ACTION_STDOUT_CHARS/, "actionProc stdout must use MAX_ACTION_STDOUT_CHARS")
  assert.match(barWidgetQml, /Sanitize\.MAX_VERSION_STDOUT_CHARS/, "versionProc stdout must use MAX_VERSION_STDOUT_CHARS")
  assert.match(barWidgetQml, /Sanitize\.MAX_STDERR_CHARS/, "stderr streams must use MAX_STDERR_CHARS")
  assert.match(barWidgetQml, /id:\s*probeTimeoutTimer/, "probeLocalBinProc must have probeTimeoutTimer")
  assert.match(barWidgetQml, /id:\s*versionTimeoutTimer/, "versionProc must have versionTimeoutTimer")
  assert.match(barWidgetQml, /id:\s*statusTimeoutTimer/, "statusProc must have statusTimeoutTimer")
  assert.match(barWidgetQml, /id:\s*actionTimeoutTimer/, "actionProc must have actionTimeoutTimer")
  assert.match(barWidgetQml, /id:\s*notifyTimeoutTimer/, "notifyProc must have notifyTimeoutTimer")
  assert.match(barWidgetQml, /id:\s*notifyFallbackTimeoutTimer/, "notifyFallbackProc must have notifyFallbackTimeoutTimer")
  const termFnMatch = barWidgetQml.match(/function\s+terminateProcess\s*\([^)]*\)\s*\{[\s\S]*?\n  \}/)
  assert.ok(termFnMatch, "Must define terminateProcess(proc, killTimer)")
  assert.match(termFnMatch[0], /proc\.signal\(15\)/, "terminateProcess must send SIGTERM (15)")
  assert.match(termFnMatch[0], /killTimer\.restart\(\)/, "terminateProcess must arm killTimer")
  assert.equal(/proc\.running\s*=\s*false/.test(termFnMatch[0]), false, "terminateProcess must not set proc.running = false before SIGKILL escalation")
  const escFnMatch = barWidgetQml.match(/function\s+escalateKill\s*\([^)]*\)\s*\{[\s\S]*?\n  \}/)
  assert.ok(escFnMatch, "Must define escalateKill(proc)")
  assert.match(escFnMatch[0], /proc\.signal\(9\)/, "escalateKill must send SIGKILL (9)")
  assert.match(escFnMatch[0], /proc\.running\s*=\s*false/, "escalateKill must detach proc.running = false after SIGKILL")
  assert.match(barWidgetQml, /id:\s*versionProc/, "Must define versionProc for startup CLI version check")
  assert.match(barWidgetQml, /"version",\s*"--json"/, "versionProc must invoke foundryctl version --json")
  assert.match(barWidgetQml, /Sanitize\.parseVersionJson\(/, "versionProc must parse version via Sanitize.parseVersionJson")
  assert.match(barWidgetQml, /Sanitize\.isCompatibleCliVersion\(/, "versionProc must check compatibility via Sanitize.isCompatibleCliVersion")
  assert.match(barWidgetQml, /banner\.cliVersionMismatch/, "Must surface non-destructive banner.cliVersionMismatch")
  assert.match(barWidgetQml, /banner\.timedOut/, "Must surface banner.timedOut on process deadline")
  assert.match(barWidgetQml, /banner\.outputTooLarge/, "Must surface banner.outputTooLarge on output cap overflow")
})

test("README.md documents pinned reviewed foundryctl v0.2.0 release, commit SHA, and wheel SHA-256", () => {
  const readme = fs.readFileSync(path.join(PLUGIN_DIR, "README.md"), "utf8")
  assert.match(readme, /v0\.2\.0/, "README.md must reference reviewed release v0.2.0")
  assert.match(
    readme,
    /db57cac38081c00636dcee4aae9d8fdf7840f48e/,
    "README.md must pin exact 40-char commit SHA for v0.2.0"
  )
  assert.match(
    readme,
    /48756c689a5b812dace63be8668333dcbabe22ae4babf3de7d28a1dcb76af9e8/,
    "README.md must include wheel SHA-256 checksum"
  )
  assert.match(readme, /sha256sum -c -/, "README.md must include copy-pasteable sha256sum verification")
  assert.match(readme, /SHA256SUMS/, "README.md must reference SHA256SUMS release asset")
})
