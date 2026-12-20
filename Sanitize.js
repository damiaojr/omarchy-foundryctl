.pragma library

var EXPECTED_CLI_VERSION = "0.2.0"
var EXPECTED_CLI_COMMIT = "db57cac38081c00636dcee4aae9d8fdf7840f48e"
var MAX_STATUS_STDOUT_CHARS = 32768
var MAX_ACTION_STDOUT_CHARS = 65536
var MAX_VERSION_STDOUT_CHARS = 4096
var MAX_STDERR_CHARS = 4096

var MAX_JSON_BYTES = 65536
var MAX_TEXT_LEN = 160
var MAX_TOOLTIP_LEN = 220
var MAX_ERROR_LEN = 160
var MAX_DIAGNOSIS_SUMMARY_LEN = 400
var MAX_DIAGNOSIS_ACTION_LEN = 180
var MAX_DIAGNOSIS_ACTIONS = 4
var MAX_URL_LEN = 256
var MAX_ID_LEN = 64
var MAX_TIMESTAMP_LEN = 64

var CONTROL_CHARS_RE = /[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g
var HAS_UNSAFE_URL_CHARS_RE = /[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069\s<>"'`\\]/
var SAFE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/
var SAFE_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/
var SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/

var HTTPS_URL_RE = /^https:\/\/([A-Za-z0-9.-]+)(?::(\d{1,5}))?(?:\/[A-Za-z0-9._~:/?#\[\]@!$&()*+,;=%-]*)?$/
var LOCAL_HTTP_URL_RE = /^http:\/\/(127\.0\.0\.1|localhost)(?::(\d{1,5}))?(?:\/[A-Za-z0-9._~:/?#\[\]@!$&()*+,;=%-]*)?$/

var OVERALL_STATES = {
  stopped: true,
  starting: true,
  running: true,
  degraded: true,
  error: true
}

var SERVER_STATES = {
  stopped: true,
  starting: true,
  running: true,
  exited: true,
  error: true
}

var TUNNEL_MODES = {
  quick: true,
  named: true,
  none: true
}

var TUNNEL_STATES = {
  stopped: true,
  starting: true,
  connected: true,
  degraded: true,
  error: true
}

var MANAGED_BY_VALUES = {
  systemd: true,
  "systemd-user": true,
  pid: true,
  none: true
}

var DIAGNOSIS_STATUSES = {
  healthy: true,
  degraded: true,
  critical: true,
  unknown: true
}

function normalizeLimit(maxLen, fallback) {
  if (typeof maxLen === "number" && isFinite(maxLen) && maxLen > 0) {
    return Math.floor(maxLen)
  }
  return fallback
}

function truncateWithEllipsis(str, limit) {
  if (str.length <= limit) return str
  if (limit <= 1) return str.slice(0, limit)
  return str.slice(0, limit - 1).replace(/\s+$/, "") + "\u2026"
}

function stripControlChars(value) {
  var s = value === null || value === undefined ? "" : String(value)
  s = s.replace(CONTROL_CHARS_RE, " ")
  s = s.replace(/\s+/g, " ").trim()
  return s
}

function sanitizeText(value, maxLen) {
  var limit = normalizeLimit(maxLen, MAX_TEXT_LEN)
  var s = stripControlChars(value)
  return truncateWithEllipsis(s, limit)
}

// Neutralizes markup-significant characters (<, >, &) and control characters
// before passing dynamic text to Omarchy-owned AutoText sinks (e.g. tooltips
// or notifications). Uses visual homoglyphs so rich-text parsers cannot parse
// HTML tags or entities while remaining human-readable.
function neutralizeMarkup(value, maxLen) {
  var limit = normalizeLimit(maxLen, MAX_TEXT_LEN)
  var s = stripControlChars(value)
  s = s.replace(/&/g, "\uFF06")
  s = s.replace(/</g, "\u2039")
  s = s.replace(/>/g, "\u203A")
  return truncateWithEllipsis(s, limit)
}

function sanitizeId(value) {
  var s = stripControlChars(value)
  if (s.length === 0 || s.length > MAX_ID_LEN) return ""
  if (!SAFE_ID_RE.test(s)) return ""
  if (s.indexOf("..") !== -1) return ""
  return s
}

function sanitizeTimestamp(value) {
  var s = stripControlChars(value)
  if (s.length === 0 || s.length > MAX_TIMESTAMP_LEN) return ""
  if (!SAFE_TIMESTAMP_RE.test(s)) return ""
  return s
}

function parseIsoDate(value) {
  var ts = sanitizeTimestamp(value)
  if (!ts) return null
  var d = new Date(ts)
  if (isNaN(d.getTime())) return null
  return d
}

function validHost(host) {
  if (!host || host.length > 253) return false
  if (host.charAt(0) === "." || host.charAt(host.length - 1) === ".") return false
  if (host.indexOf("..") !== -1) return false
  if (host.charAt(0) === "-" || host.charAt(host.length - 1) === "-") return false
  var labels = host.split(".")
  for (var i = 0; i < labels.length; i++) {
    var label = labels[i]
    if (label.length === 0 || label.length > 63) return false
    if (label.charAt(0) === "-" || label.charAt(label.length - 1) === "-") return false
  }
  return true
}

function validPort(portStr) {
  if (!portStr) return true
  var n = Number(portStr)
  return isFinite(n) && Math.floor(n) === n && n >= 1 && n <= 65535
}

// Accepts ONLY https://... or http://127.0.0.1... / http://localhost...
// Rejects whitespace, control characters, javascript:/file:/data:, markup,
// userinfo, invalid hosts/ports, and strings longer than MAX_URL_LEN.
function sanitizeUrl(value) {
  if (typeof value !== "string") return ""
  var s = value.trim()
  if (s.length === 0 || s.length > MAX_URL_LEN) return ""
  if (HAS_UNSAFE_URL_CHARS_RE.test(s)) return ""

  var m = HTTPS_URL_RE.exec(s)
  if (m) {
    if (!validHost(m[1])) return ""
    if (!validPort(m[2])) return ""
    return s
  }

  m = LOCAL_HTTP_URL_RE.exec(s)
  if (m) {
    if (!validPort(m[2])) return ""
    return s
  }

  return ""
}

var DEFAULT_UPTIME_UNITS = {
  seconds: "%1s",
  minutes: "%1m",
  hours: "%1h",
  hoursMinutes: "%1h %2m",
  days: "%1d",
  daysHours: "%1d %2h"
}

// Single-pass positional placeholder substitution (%1, %2, ...).
// Unlike chained QML String.prototype.arg(), dynamic values containing "%1"
// or "%2" are never re-interpolated by later substitutions.
function formatTemplate(template, args) {
  var tpl = template === null || template === undefined ? "" : String(template)
  if (!args || !args.length) return tpl
  return tpl.replace(/%(\d+)/g, function(match, numStr) {
    var idx = Number(numStr) - 1
    if (idx >= 0 && idx < args.length) {
      var val = args[idx]
      return val === null || val === undefined ? "" : String(val)
    }
    return match
  })
}

function clampInt(value, minVal, maxVal, fallback) {
  if (value === null || value === undefined || value === "") return fallback
  if (typeof value === "boolean") return fallback
  var n = Number(value)
  if (!isFinite(n)) return fallback
  n = Math.round(n)
  if (n < minVal) return minVal
  if (n > maxVal) return maxVal
  return n
}

function parseOptionalNonNegInt(value, maxVal) {
  if (value === null || value === undefined || value === "") return null
  if (typeof value === "boolean") return null
  var n = Number(value)
  if (!isFinite(n)) return null
  n = Math.round(n)
  if (n < 0) return null
  if (n > maxVal) return maxVal
  return n
}

function parseOptionalNonNegNumber(value, maxVal) {
  if (value === null || value === undefined || value === "") return null
  if (typeof value === "boolean") return null
  var n = Number(value)
  if (!isFinite(n) || n < 0) return null
  if (typeof maxVal === "number" && isFinite(maxVal) && n > maxVal) return maxVal
  return n
}

function pickEnum(value, allowed, fallback) {
  var s = stripControlChars(value).toLowerCase()
  return allowed[s] === true ? s : fallback
}

function pickOptionalEnum(value, allowed) {
  if (value === null || value === undefined) return null
  var s = stripControlChars(value).toLowerCase()
  return allowed[s] === true ? s : null
}

function sanitizeStringList(value, maxItems, maxItemLen) {
  if (!Array.isArray(value)) return []
  var cap = normalizeLimit(maxItems, MAX_DIAGNOSIS_ACTIONS)
  var itemLimit = normalizeLimit(maxItemLen, MAX_DIAGNOSIS_ACTION_LEN)
  var out = []
  for (var i = 0; i < value.length && out.length < cap; i++) {
    if (typeof value[i] !== "string") continue
    var cleaned = sanitizeText(value[i], itemLimit)
    if (cleaned !== "") {
      out.push(cleaned)
    }
  }
  return out
}

function formatUptime(seconds, units, formatNumberFn) {
  var total = clampInt(seconds, 0, 315360000, 0)
  var u = isPlainObject(units) ? units : DEFAULT_UPTIME_UNITS
  var fmt = typeof formatNumberFn === "function"
    ? function(n) { return String(formatNumberFn(n)) }
    : function(n) { return String(n) }

  var secTpl = typeof u.seconds === "string" && u.seconds ? u.seconds : DEFAULT_UPTIME_UNITS.seconds
  var minTpl = typeof u.minutes === "string" && u.minutes ? u.minutes : DEFAULT_UPTIME_UNITS.minutes
  var hrTpl = typeof u.hours === "string" && u.hours ? u.hours : DEFAULT_UPTIME_UNITS.hours
  var hrMinTpl = typeof u.hoursMinutes === "string" && u.hoursMinutes ? u.hoursMinutes : DEFAULT_UPTIME_UNITS.hoursMinutes
  var dayTpl = typeof u.days === "string" && u.days ? u.days : DEFAULT_UPTIME_UNITS.days
  var dayHrTpl = typeof u.daysHours === "string" && u.daysHours ? u.daysHours : DEFAULT_UPTIME_UNITS.daysHours

  if (total < 60) {
    return formatTemplate(secTpl, [fmt(total)])
  }
  if (total < 3600) {
    return formatTemplate(minTpl, [fmt(Math.floor(total / 60))])
  }
  if (total < 86400) {
    var hours = Math.floor(total / 3600)
    var mins = Math.floor((total % 3600) / 60)
    return mins > 0
      ? formatTemplate(hrMinTpl, [fmt(hours), fmt(mins)])
      : formatTemplate(hrTpl, [fmt(hours)])
  }
  var days = Math.floor(total / 86400)
  var remHours = Math.floor((total % 86400) / 3600)
  return remHours > 0
    ? formatTemplate(dayHrTpl, [fmt(days), fmt(remHours)])
    : formatTemplate(dayTpl, [fmt(days)])
}

function safeParseObject(rawText) {
  if (typeof rawText !== "string") return null
  if (rawText.length === 0 || rawText.length > MAX_JSON_BYTES) return null
  var trimmed = rawText.trim()
  if (trimmed.length === 0 || trimmed.charAt(0) !== "{") return null
  try {
    var parsed = JSON.parse(trimmed)
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null
    return parsed
  } catch (e) {
    return null
  }
}

function isPlainObject(val) {
  return Boolean(val) && typeof val === "object" && !Array.isArray(val)
}

function parseVersionJson(rawText) {
  if (typeof rawText !== "string") return ""
  if (rawText.length === 0 || rawText.length > MAX_VERSION_STDOUT_CHARS) return ""
  var obj = safeParseObject(rawText)
  if (!obj || typeof obj.foundryctl !== "string") return ""
  var ver = obj.foundryctl.trim()
  if (ver.length === 0 || ver.length > 64) return ""
  if (!SEMVER_RE.test(ver)) return ""
  return ver
}

function isCompatibleCliVersion(versionStr) {
  if (typeof versionStr !== "string") return false
  var ver = versionStr.trim()
  if (ver.length === 0 || ver.length > 64) return false
  var m = SEMVER_RE.exec(ver)
  if (!m) return false
  var major = Number(m[1])
  var minor = Number(m[2])
  return major === 0 && minor === 2
}

function parseStatusJson(rawText) {
  var obj = safeParseObject(rawText)
  if (!obj) return null

  var hasCanonicalShape = ("overall" in obj) || ("server" in obj) || ("schema_version" in obj)
  if (!hasCanonicalShape) return null

  var srv = isPlainObject(obj.server) ? obj.server : {}
  var tun = isPlainObject(obj.tunnel) ? obj.tunnel : {}
  var wd = isPlainObject(obj.watchdog) ? obj.watchdog : {}
  var ag = isPlainObject(obj.agent) ? obj.agent : {}
  var bk = isPlainObject(obj.backups) ? obj.backups : {}

  var port = clampInt(srv.port, 1, 65535, 30000)
  var localUrl = sanitizeUrl(srv.local_url)
  if (!localUrl) {
    localUrl = "http://127.0.0.1:" + port
  }

  return {
    schemaVersion: clampInt(obj.schema_version, 1, 99, 1),
    updatedAt: sanitizeTimestamp(obj.updated_at || ""),
    overall: pickEnum(obj.overall, OVERALL_STATES, "stopped"),
    server: {
      state: pickEnum(srv.state, SERVER_STATES, "stopped"),
      healthy: srv.healthy === true,
      containerName: sanitizeId(srv.container_name || ""),
      image: sanitizeText(srv.image || "", 128),
      port: port,
      localUrl: localUrl,
      uptimeSeconds: clampInt(srv.uptime_seconds, 0, 315360000, 0),
      activeWorld: sanitizeText(srv.active_world || "", 80),
      activeUsers: parseOptionalNonNegInt(srv.active_users, 10000),
      foundryVersion: sanitizeText(srv.foundry_version || "", 32),
      memoryMb: parseOptionalNonNegNumber(srv.memory_mb, 1048576),
      memoryLimitMb: parseOptionalNonNegNumber(srv.memory_limit_mb, 1048576),
      cpuPercent: parseOptionalNonNegNumber(srv.cpu_percent, 100000),
      error: sanitizeText(srv.error || "", MAX_ERROR_LEN)
    },
    tunnel: {
      enabled: tun.enabled !== undefined ? (tun.enabled === true) : true,
      mode: pickEnum(tun.mode, TUNNEL_MODES, "quick"),
      state: pickEnum(tun.state, TUNNEL_STATES, "stopped"),
      publicUrl: sanitizeUrl(tun.public_url || ""),
      error: sanitizeText(tun.error || "", MAX_ERROR_LEN)
    },
    watchdog: {
      running: wd.running === true,
      pid: clampInt(wd.pid, 1, 4194304, 0),
      managedBy: pickEnum(wd.managed_by, MANAGED_BY_VALUES, "none"),
      restartCount: clampInt(wd.restart_count, 0, 100000, 0),
      lastCheckAt: sanitizeTimestamp(wd.last_check_at || ""),
      escalationEnabled: wd.escalation_enabled === true,
      activeIncident: sanitizeText(wd.active_incident || "", MAX_ERROR_LEN),
      lastIncident: sanitizeText(wd.last_incident || "", MAX_ERROR_LEN),
      lastIncidentAt: sanitizeTimestamp(wd.last_incident_at || ""),
      lastIncidentResolvedAt: sanitizeTimestamp(wd.last_incident_resolved_at || "")
    },
    agent: {
      active: ag.active === true,
      pid: clampInt(ag.pid, 1, 4194304, 0),
      windowAddress: sanitizeText(ag.window_address || "", 64),
      conversationId: sanitizeId(ag.conversation_id || ""),
      escalationEnabled: ag.escalation_enabled === true,
      lastDiagnosisAt: sanitizeTimestamp(ag.last_diagnosis_at || ""),
      lastDiagnosisSummary: sanitizeText(ag.last_diagnosis_summary || "", MAX_DIAGNOSIS_SUMMARY_LEN),
      lastDiagnosisStatus: pickOptionalEnum(ag.last_diagnosis_status, DIAGNOSIS_STATUSES),
      lastDiagnosisActions: sanitizeStringList(ag.last_diagnosis_actions, MAX_DIAGNOSIS_ACTIONS, MAX_DIAGNOSIS_ACTION_LEN)
    },
    backups: {
      count: clampInt(bk.count, 0, 100000, 0),
      lastBackupAt: sanitizeTimestamp(bk.last_backup_at || ""),
      lastBackupId: sanitizeId(bk.last_backup_id || "")
    },
    credentialsConfigured: obj.credentials_configured === true
  }
}

function parseActionJson(rawText) {
  var obj = safeParseObject(rawText)
  if (!obj) {
    return {
      hasJson: false,
      ok: false,
      message: "",
      error: "",
      url: "",
      backupId: "",
      diagnosisSummary: "",
      diagnosisStatus: null,
      diagnosisActions: [],
      status: null
    }
  }

  var okVal = obj.ok === true || (obj.ok === undefined && !obj.error)
  var urlCandidate = sanitizeUrl(obj.url || obj.public_url || obj.invite_url || "")
  var nestedBackupId = isPlainObject(obj.backup) ? (obj.backup.id || "") : ""
  var backupId = sanitizeId(nestedBackupId || obj.backup_id || obj.id || "")
  var diagnosisSummary = sanitizeText(obj.summary || obj.last_diagnosis_summary || "", MAX_DIAGNOSIS_SUMMARY_LEN)
  var diagnosisStatus = pickOptionalEnum(
    obj.last_diagnosis_status !== undefined
      ? obj.last_diagnosis_status
      : (typeof obj.status === "string" ? obj.status : null),
    DIAGNOSIS_STATUSES
  )
  var diagnosisActions = sanitizeStringList(
    obj.actions !== undefined ? obj.actions : obj.last_diagnosis_actions,
    MAX_DIAGNOSIS_ACTIONS,
    MAX_DIAGNOSIS_ACTION_LEN
  )
  var embeddedStatus = isPlainObject(obj.status)
    ? parseStatusJson(JSON.stringify(obj.status))
    : (("overall" in obj || "server" in obj) ? parseStatusJson(rawText) : null)

  return {
    hasJson: true,
    ok: okVal,
    message: sanitizeText(obj.message || "", MAX_TEXT_LEN),
    error: sanitizeText(obj.error || "", MAX_ERROR_LEN),
    url: urlCandidate,
    backupId: backupId,
    diagnosisSummary: diagnosisSummary,
    diagnosisStatus: diagnosisStatus,
    diagnosisActions: diagnosisActions,
    status: embeddedStatus
  }
}

function extractStartProblem(parsedAction) {
  if (!parsedAction || !parsedAction.status) return null
  var st = parsedAction.status
  var srvErr = st.server ? st.server.error : ""
  var tunErr = st.tunnel ? st.tunnel.error : ""
  var overall = st.overall || ""
  if (overall === "error" || srvErr !== "") {
    return {
      kind: "error",
      detail: srvErr || tunErr || parsedAction.error || parsedAction.message || ""
    }
  }
  if (overall === "degraded" || tunErr !== "") {
    return {
      kind: "warning",
      detail: tunErr || parsedAction.error || parsedAction.message || ""
    }
  }
  return null
}
