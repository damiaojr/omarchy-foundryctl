import QtQuick
import Quickshell
import Quickshell.Io
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "Sanitize.js" as Sanitize

BarWidget {
  id: root
  moduleName: "anansi.foundryctl"
  implicitWidth: button.implicitWidth
  implicitHeight: button.implicitHeight

  readonly property string homeDir: Quickshell.env("HOME") || ""
  readonly property string stateBaseDir: Quickshell.env("XDG_STATE_HOME") || (homeDir !== "" ? (homeDir + "/.local/state") : "")
  readonly property string localBinPath: homeDir !== "" ? (homeDir + "/.local/bin/foundryctl") : ""
  readonly property string stateFilePath: stateBaseDir !== "" ? (stateBaseDir + "/foundryctl/state.json") : ""

  readonly property color popupText: Commons.Color.popups.text
  readonly property color popupMutedText: Util.alpha(Commons.Color.popups.text, 0.68)
  readonly property int leadingAlign: Commons.I18n.rightToLeft ? Text.AlignRight : Text.AlignLeft
  readonly property int trailingAlign: Commons.I18n.rightToLeft ? Text.AlignLeft : Text.AlignRight

  property bool popupOpen: false
  property string overallStatus: "stopped"
  property string serverStatus: "stopped"
  property bool serverHealthy: false
  property string activeWorld: ""
  property int activeUsers: -1
  property string foundryVersion: ""
  property var memoryMb: null
  property var memoryLimitMb: null
  property var cpuPercent: null
  property int uptimeSeconds: 0
  property string localUrl: "http://127.0.0.1:30000"
  property string serverError: ""
  property bool tunnelEnabled: true
  property string tunnelMode: "quick"
  property string tunnelStatus: "stopped"
  property string publicUrl: ""
  property string tunnelError: ""
  property bool watchdogRunning: false
  property int watchdogRestarts: 0
  property string activeIncident: ""
  property string lastIncident: ""
  property string lastIncidentAt: ""
  property string lastIncidentResolvedAt: ""
  property bool agentActive: false
  property bool agentEscalation: false
  property string lastDiagnosis: ""
  property string lastDiagnosisStatus: ""
  property var lastDiagnosisActions: []
  property int backupCount: 0
  property string lastBackupAt: ""
  property bool credentialsConfigured: false
  property string activeOperation: ""
  property string bannerKind: ""
  property string bannerMessage: ""

  property string bannerKey: ""
  property var bannerParams: ({})
  property string foundryctlBin: "foundryctl"
  property string cliVersion: ""
  property bool cliVersionCompatible: true
  property bool cliVersionChecked: false
  property string pendingToggleTarget: ""
  property bool statusRefreshManual: false
  property bool stateLoaded: false
  property bool cliResolved: false
  property int statusEpoch: 0
  property string pendingConfirmOp: ""
  property bool diagnosisExpanded: false
  property bool copyTriggeredFromTray: false
  property bool copyFlashActive: false
  property var pendingNotifyFallbackCmd: []

  readonly property bool isBusy: root.activeOperation !== "" || root.overallStatus === "starting"
  readonly property bool serverActive: root.overallStatus === "running"
    || root.overallStatus === "starting"
    || root.overallStatus === "degraded"
    || root.serverStatus === "running"
    || root.serverStatus === "starting"
  readonly property bool canRestart: root.overallStatus === "running"
    || root.overallStatus === "degraded"
    || root.serverStatus === "running"
  readonly property bool tunnelDisabled: !root.tunnelEnabled || root.tunnelMode === "none"
  readonly property bool highMemoryWarning: (root.overallStatus === "running"
      || root.overallStatus === "degraded"
      || root.serverStatus === "running")
    && root.memoryMb !== null
    && root.memoryLimitMb !== null
    && typeof root.memoryMb === "number"
    && typeof root.memoryLimitMb === "number"
    && isFinite(root.memoryMb)
    && isFinite(root.memoryLimitMb)
    && root.memoryLimitMb > 0
    && (root.memoryMb / root.memoryLimitMb) >= 0.85
  readonly property string highMemoryText: {
    if (!root.highMemoryWarning) return ""
    return Sanitize.formatTemplate(
      strings.t("server.highMemory"),
      [
        Commons.I18n.formatNumber(Math.round(root.memoryMb), 0),
        Commons.I18n.formatNumber(Math.round(root.memoryLimitMb), 0)
      ]
    )
  }
  readonly property bool hasProblem: root.overallStatus === "degraded"
    || root.overallStatus === "error"
    || root.tunnelStatus === "degraded"
    || root.tunnelStatus === "error"
    || root.serverError !== ""
    || root.tunnelError !== ""
    || root.activeIncident !== ""

  readonly property string safePublicUrl: Sanitize.sanitizeUrl(root.publicUrl)
  readonly property string safeLocalUrl: Sanitize.sanitizeUrl(root.localUrl)
  readonly property string gmUrl: (root.serverActive && root.safeLocalUrl !== "") ? root.safeLocalUrl : ""
  readonly property string inviteUrl: {
    if (root.safePublicUrl !== "") return root.safePublicUrl
    if (root.tunnelDisabled && root.serverActive && root.safeLocalUrl !== "") return root.safeLocalUrl
    return ""
  }

  readonly property string barGlyph: {
    if (root.copyFlashActive) return "󰄬"
    if (root.overallStatus === "stopped" && root.activeOperation === "") {
      return "󰗪"
    }
    return "󱅕"
  }

  readonly property bool barUrgent: !root.copyFlashActive
    && (root.overallStatus === "degraded" || root.overallStatus === "error")
  readonly property bool barActive: root.copyFlashActive
    || root.barUrgent
    || root.overallStatus === "starting"
    || root.activeOperation !== ""
  readonly property bool barDimmed: !root.copyFlashActive
    && root.overallStatus === "stopped"
    && root.activeOperation === ""

  readonly property color statusAccent: {
    if (root.overallStatus === "running") return Commons.Color.accent
    if (root.overallStatus === "starting") return Commons.Color.accent
    if (root.overallStatus === "degraded") return Commons.Color.warning
    if (root.overallStatus === "error") return Commons.Color.urgent
    return Commons.Color.muted
  }

  readonly property color bannerAccent: {
    if (root.bannerKind === "success") return Commons.Color.accent
    if (root.bannerKind === "warning") return Commons.Color.warning
    return Commons.Color.urgent
  }

  readonly property color problemAccent: (root.overallStatus === "error" || root.serverError !== "")
    ? Commons.Color.urgent
    : Commons.Color.warning

  readonly property color diagnosisAccent: {
    if (root.lastDiagnosisStatus === "critical") return Commons.Color.urgent
    if (root.lastDiagnosisStatus === "degraded") return Commons.Color.warning
    if (root.lastDiagnosisStatus === "healthy") return Commons.Color.accent
    if (root.lastDiagnosisStatus === "unknown") return Commons.Color.muted
    return Commons.Color.accent
  }

  readonly property string diagnosisStatusLabel: root.lastDiagnosisStatus !== ""
    ? strings.t("diagnosis.status." + root.lastDiagnosisStatus, strings.t("diagnosis.status.unknown"))
    : ""

  readonly property string overallLabel: strings.t("status." + root.overallStatus, strings.t("status.stopped"))

  readonly property string serverRowValue: {
    if (!root.credentialsConfigured && root.overallStatus === "stopped") {
      return strings.t("status.notConfigured")
    }
    if (root.serverActive) {
      var healthLabel = root.serverHealthy
        ? strings.t("status.healthy")
        : strings.t("status." + root.serverStatus, strings.t("status.starting"))
      var primary = root.activeWorld !== "" ? root.activeWorld : healthLabel
      var hasPlayers = root.activeUsers > 0
      var hasUptime = root.uptimeSeconds > 0
      var playersText = hasPlayers
        ? Sanitize.formatTemplate(
          strings.tn("server.players", root.activeUsers),
          [Commons.I18n.formatNumber(root.activeUsers, 0)]
        )
        : ""
      var upText = hasUptime ? root.formatLocalizedUptime(root.uptimeSeconds) : ""

      if (hasPlayers && hasUptime) {
        return Sanitize.formatTemplate(strings.t("server.worldPlayersUptime"), [primary, playersText, upText])
      }
      if (hasPlayers) {
        return Sanitize.formatTemplate(strings.t("server.worldPlayers"), [primary, playersText])
      }
      if (hasUptime) {
        var tpl = root.activeWorld !== "" ? strings.t("server.worldUptime") : strings.t("server.statusUptime")
        return Sanitize.formatTemplate(tpl, [primary, upText])
      }
      return primary
    }
    return strings.t("status." + root.serverStatus, strings.t("status.stopped"))
  }

  readonly property color serverRowColor: {
    if (!root.credentialsConfigured && root.overallStatus === "stopped") return Commons.Color.warning
    if (root.overallStatus === "error" || root.serverStatus === "error") return Commons.Color.urgent
    if (root.overallStatus === "degraded") return Commons.Color.warning
    if (root.serverActive && root.serverHealthy) return root.popupText
    return root.popupMutedText
  }

  readonly property string tunnelIcon: {
    if (root.tunnelDisabled) return "󰅤"
    if (root.tunnelStatus === "error") return "󰧠"
    if (root.tunnelStatus === "degraded") return "󰀪"
    if (root.tunnelStatus === "connected" || root.safePublicUrl !== "") return "󰅠"
    if (root.tunnelStatus === "starting") return "󰘿"
    return "󰅤"
  }

  readonly property string tunnelRowValue: {
    if (root.tunnelDisabled) {
      return strings.t("tunnel.disabled")
    }
    if (root.safePublicUrl !== "") {
      return root.safePublicUrl
    }
    return strings.t("tunnel." + root.tunnelStatus, strings.t("tunnel.stopped"))
  }

  readonly property color tunnelRowColor: {
    if (root.tunnelStatus === "error") return Commons.Color.urgent
    if (root.tunnelStatus === "degraded") return Commons.Color.warning
    if (root.safePublicUrl !== "" || root.tunnelStatus === "connected") return root.popupText
    return root.popupMutedText
  }

  readonly property string watchdogRowValue: {
    if (!root.watchdogRunning) return strings.t("state.off")
    if (root.watchdogRestarts > 0) {
      return Sanitize.formatTemplate(
        strings.tn("watchdog.onWithRestarts", root.watchdogRestarts),
        [Commons.I18n.formatNumber(root.watchdogRestarts, 0)]
      )
    }
    return strings.t("state.on")
  }

  readonly property string agentRowValue: root.agentActive ? strings.t("agent.active") : strings.t("state.off")

  readonly property string backupsFooterText: {
    if (root.backupCount <= 0) return ""
    var countText = Commons.I18n.formatNumber(root.backupCount, 0)
    var formattedDate = root.formatLocalizedDate(root.lastBackupAt)
    if (formattedDate !== "") {
      return Sanitize.formatTemplate(
        strings.tn("backups.countWithDate", root.backupCount),
        [countText, formattedDate]
      )
    }
    return Sanitize.formatTemplate(strings.tn("backups.count", root.backupCount), [countText])
  }

  readonly property string effectiveBannerText: {
    if (root.bannerKey !== "") {
      var p = root.bannerParams || ({})
      if (root.bannerKey === "banner.error") {
        return Sanitize.formatTemplate(strings.t("banner.error"), [p.detail || ""])
      }
      if (root.bannerKey === "banner.backupCreatedId") {
        return Sanitize.formatTemplate(strings.t("banner.backupCreatedId"), [p.id || ""])
      }
      if (root.bannerKey === "banner.cliVersionMismatch") {
        return Sanitize.formatTemplate(
          strings.t("banner.cliVersionMismatch"),
          [p.installed || "", p.expected || Sanitize.EXPECTED_CLI_VERSION]
        )
      }
      return strings.t(root.bannerKey)
    }
    return Sanitize.sanitizeText(root.bannerMessage, Sanitize.MAX_ERROR_LEN)
  }

  readonly property string rawTooltip: {
    if (root.activeOperation !== "") {
      var opLabel = strings.t("op." + root.activeOperation, root.overallLabel)
      return Sanitize.formatTemplate(strings.t("tooltip.busy"), [opLabel])
    }
    var tunnelTip = root.tunnelDisabled
      ? strings.t("tunnel.disabled")
      : (root.safePublicUrl !== "" ? root.safePublicUrl : strings.t("tunnel." + root.tunnelStatus, strings.t("tunnel.stopped")))
    var wdTip = root.watchdogRunning ? strings.t("state.on") : strings.t("state.off")
    var agTip = root.agentActive ? strings.t("agent.active") : strings.t("state.off")
    return Sanitize.formatTemplate(
      strings.t("tooltip.summary"),
      [root.overallLabel, tunnelTip, wdTip, agTip]
    )
  }

  function close() {
    popupOpen = false
  }

  function formatLocalizedUptime(seconds) {
    return Sanitize.formatUptime(
      seconds,
      {
        seconds: strings.t("uptime.seconds"),
        minutes: strings.t("uptime.minutes"),
        hours: strings.t("uptime.hours"),
        hoursMinutes: strings.t("uptime.hoursMinutes"),
        days: strings.t("uptime.days"),
        daysHours: strings.t("uptime.daysHours")
      },
      function(n) { return Commons.I18n.formatNumber(n, 0) }
    )
  }

  function formatLocalizedDate(isoText) {
    var d = Sanitize.parseIsoDate(isoText)
    if (!d) return ""
    var loc = Qt.locale(Commons.I18n.formatLocale)
    return d.toLocaleString(loc, Locale.ShortFormat)
  }

  function clearPendingConfirm() {
    pendingConfirmOp = ""
    confirmResetTimer.stop()
  }

  function armConfirm(op) {
    pendingConfirmOp = op
    confirmResetTimer.restart()
  }

  function setBannerKey(kind, key, params) {
    bannerKind = kind
    bannerKey = key
    bannerParams = params || ({})
    bannerMessage = ""
    if (kind === "success") {
      bannerAutoHideTimer.restart()
    } else {
      bannerAutoHideTimer.stop()
    }
  }

  function clearBanner() {
    bannerAutoHideTimer.stop()
    bannerKind = ""
    bannerKey = ""
    bannerParams = ({})
    bannerMessage = ""
  }

  function triggerCopyFlash() {
    copyFlashActive = true
    copyFlashTimer.restart()
  }

  function actionDeadlineMs(opName) {
    if (opName === "diagnose") return 95000
    if (opName === "copy"
      || opName === "watchdog"
      || opName === "agent"
      || opName === "agentOpen"
      || opName === "agent-open") {
      return 15000
    }
    return 45000
  }

  function resetProcessState(proc, killTimer) {
    if (killTimer) killTimer.stop()
    proc._stdoutBuf = ""
    proc._stderrBuf = ""
    proc.outputOverflow = false
    proc.timedOut = false
    proc.handledExit = false
  }

  function terminateProcess(proc, killTimer) {
    if (!proc || !proc.running) return
    try {
      proc.signal(15)
    } catch (e) {}
    if (killTimer) {
      killTimer.restart()
    }
  }

  function escalateKill(proc) {
    if (!proc || !proc.running) return
    try {
      proc.signal(9)
    } catch (e) {}
    proc.running = false
  }

  function appendBoundedChunk(proc, isStdout, chunk, maxChars, timeoutTimer, killTimer, onOverflowFn) {
    if (!proc || proc.outputOverflow || proc.timedOut || proc.handledExit) return
    var s = chunk === null || chunk === undefined ? "" : String(chunk)
    var current = isStdout ? proc._stdoutBuf : proc._stderrBuf
    if (current.length + s.length > maxChars) {
      proc.outputOverflow = true
      if (timeoutTimer) timeoutTimer.stop()
      if (typeof onOverflowFn === "function") {
        onOverflowFn()
      } else {
        terminateProcess(proc, killTimer)
      }
      return
    }
    if (isStdout) {
      proc._stdoutBuf = current + s
    } else {
      proc._stderrBuf = current + s
    }
  }

  function abortVersionProcess(reason) {
    if (versionProc.handledExit) return
    versionProc.handledExit = true
    versionTimeoutTimer.stop()
    if (reason === "timedOut") {
      versionProc.timedOut = true
    } else {
      versionProc.outputOverflow = true
    }
    terminateProcess(versionProc, versionKillTimer)
  }

  function abortStatusProcess(reason) {
    if (statusProc.handledExit) return
    statusProc.handledExit = true
    statusTimeoutTimer.stop()
    if (reason === "timedOut") {
      statusProc.timedOut = true
    } else {
      statusProc.outputOverflow = true
    }
    var manual = root.statusRefreshManual
    root.statusRefreshManual = false
    terminateProcess(statusProc, statusKillTimer)
    if (manual) {
      root.setBannerKey("error", reason === "timedOut" ? "banner.timedOut" : "banner.outputTooLarge", {})
    }
  }

  function abortActionProcess(reason) {
    if (actionProc.handledExit) return
    actionProc.handledExit = true
    actionTimeoutTimer.stop()
    if (reason === "timedOut") {
      actionProc.timedOut = true
    } else {
      actionProc.outputOverflow = true
    }
    var wasCopy = root.activeOperation === "copy"
    var fromTray = root.copyTriggeredFromTray
    root.activeOperation = ""
    root.pendingToggleTarget = ""
    root.copyTriggeredFromTray = false
    terminateProcess(actionProc, actionKillTimer)
    var key = reason === "timedOut" ? "banner.timedOut" : "banner.outputTooLarge"
    root.setBannerKey("error", key, {})
    if (wasCopy && fromTray && !root.popupOpen) {
      root.sendDesktopNotification(strings.t("title"), strings.t(key))
    }
  }

  function checkCliVersionOnce() {
    if (cliVersionChecked || versionProc.running) return
    cliVersionChecked = true
    resetProcessState(versionProc, versionKillTimer)
    versionProc.command = [root.foundryctlBin, "version", "--json"]
    versionProc.running = true
    versionTimeoutTimer.restart()
  }

  function sendDesktopNotification(headline, body) {
    var safeHead = Sanitize.neutralizeMarkup(headline, Sanitize.MAX_TEXT_LEN)
    var safeBody = Sanitize.neutralizeMarkup(body, Sanitize.MAX_TOOLTIP_LEN)
    if (safeHead === "") return
    if (notifyProc.running || notifyFallbackProc.running) return
    pendingNotifyFallbackCmd = ["notify-send", "--app-name=FoundryVTT", "--", safeHead, safeBody]
    resetProcessState(notifyProc, notifyKillTimer)
    notifyProc.command = [
      "omarchy-notification-send",
      "--app-name", "FoundryVTT",
      "-g", "󱅕",
      "--transient",
      safeHead,
      safeBody
    ]
    notifyProc.running = true
    notifyTimeoutTimer.restart()
  }

  function runNotifyFallback() {
    if (notifyFallbackProc.running || root.pendingNotifyFallbackCmd.length === 0) return
    var cmd = root.pendingNotifyFallbackCmd
    root.pendingNotifyFallbackCmd = []
    resetProcessState(notifyFallbackProc, notifyFallbackKillTimer)
    notifyFallbackProc.command = cmd
    notifyFallbackProc.running = true
    notifyFallbackTimeoutTimer.restart()
  }

  function launchTerminalCommand(title, cliArgs) {
    var tuiCmd = ["omarchy-launch-tui", "--title=" + title, root.foundryctlBin]
    for (var i = 0; i < cliArgs.length; i++) {
      tuiCmd.push(cliArgs[i])
    }
    try {
      Quickshell.execDetached(tuiCmd)
    } catch (e) {
      root.setBannerKey("error", "banner.terminalFailed", {})
    }
  }

  function applyParsedStatus(parsed) {
    if (!parsed) return
    stateLoaded = true
    overallStatus = parsed.overall
    serverStatus = parsed.server.state
    serverHealthy = parsed.server.healthy
    activeWorld = parsed.server.activeWorld
    activeUsers = parsed.server.activeUsers !== null ? parsed.server.activeUsers : -1
    foundryVersion = parsed.server.foundryVersion
    memoryMb = parsed.server.memoryMb
    memoryLimitMb = parsed.server.memoryLimitMb
    cpuPercent = parsed.server.cpuPercent
    uptimeSeconds = parsed.server.uptimeSeconds
    localUrl = parsed.server.localUrl
    serverError = parsed.server.error
    tunnelEnabled = parsed.tunnel.enabled
    tunnelMode = parsed.tunnel.mode
    tunnelStatus = parsed.tunnel.state
    publicUrl = parsed.tunnel.publicUrl
    tunnelError = parsed.tunnel.error
    watchdogRunning = parsed.watchdog.running
    watchdogRestarts = parsed.watchdog.restartCount
    activeIncident = parsed.watchdog.activeIncident
    lastIncident = parsed.watchdog.lastIncident
    lastIncidentAt = parsed.watchdog.lastIncidentAt
    lastIncidentResolvedAt = parsed.watchdog.lastIncidentResolvedAt
    agentActive = parsed.agent.active
    agentEscalation = parsed.agent.escalationEnabled
    lastDiagnosis = parsed.agent.lastDiagnosisSummary
    lastDiagnosisStatus = parsed.agent.lastDiagnosisStatus || ""
    lastDiagnosisActions = parsed.agent.lastDiagnosisActions
    if (lastDiagnosis === "") {
      diagnosisExpanded = false
    }
    backupCount = parsed.backups.count
    lastBackupAt = parsed.backups.lastBackupAt
    credentialsConfigured = parsed.credentialsConfigured
  }

  function applyStatusText(raw) {
    var parsed = Sanitize.parseStatusJson(raw)
    if (!parsed) return
    applyParsedStatus(parsed)
  }

  function resolveCliOnce() {
    if (cliResolved) return
    if (localBinPath !== "" && !probeLocalBinProc.running) {
      resetProcessState(probeLocalBinProc, probeKillTimer)
      probeLocalBinProc.command = ["/usr/bin/test", "-x", localBinPath]
      probeLocalBinProc.running = true
      probeTimeoutTimer.restart()
      return
    }
    cliResolved = true
    checkCliVersionOnce()
    if (!stateLoaded || overallStatus !== "stopped") {
      refreshStatus(false)
    }
  }

  function refreshStatus(manual) {
    if (statusProc.running) return
    if (manual !== true && root.activeOperation !== "") return
    statusRefreshManual = manual === true
    resetProcessState(statusProc, statusKillTimer)
    statusProc.requestEpoch = root.statusEpoch
    statusProc.command = [root.foundryctlBin, "status", "--json"]
    statusProc.running = true
    statusTimeoutTimer.restart()
  }

  function runCliAction(opName, args, toggleTarget) {
    if (actionProc.running) return
    clearPendingConfirm()
    root.statusEpoch += 1
    activeOperation = opName
    pendingToggleTarget = toggleTarget || ""
    resetProcessState(actionProc, actionKillTimer)
    var argv = [root.foundryctlBin]
    for (var i = 0; i < args.length; i++) {
      argv.push(args[i])
    }
    actionProc.command = argv
    actionTimeoutTimer.interval = actionDeadlineMs(opName)
    actionProc.running = true
    actionTimeoutTimer.restart()
  }

  function toggleServer() {
    if (root.activeOperation !== "") return
    if (root.serverActive) {
      if (root.pendingConfirmOp !== "stop") {
        armConfirm("stop")
        return
      }
      runCliAction("stop", ["stop", "--yes", "--json"], "")
    } else {
      if (!root.credentialsConfigured) return
      runCliAction("start", ["start", "--json"], "")
    }
  }

  function restartServer() {
    if (root.activeOperation !== "" || !root.canRestart) return
    if (root.pendingConfirmOp !== "restart") {
      armConfirm("restart")
      return
    }
    runCliAction("restart", ["restart", "--yes", "--json"], "")
  }

  function toggleWatchdog() {
    if (root.activeOperation !== "") return
    var sub = root.watchdogRunning ? "stop" : "start"
    runCliAction("watchdog", ["watchdog", sub, "--json"], sub)
  }

  function toggleAgent() {
    if (root.activeOperation !== "") return
    var sub = root.agentActive ? "stop" : "start"
    runCliAction("agent", ["agent", sub, "--json"], sub)
  }

  function openAgentTerminal() {
    if (root.activeOperation !== "") return
    runCliAction("agentOpen", ["agent", "open", "--json"], "")
  }

  function runDiagnose() {
    if (root.activeOperation !== "") return
    runCliAction("diagnose", ["agent", "diagnose", "--json"], "")
  }

  function openLogsTerminal() {
    clearPendingConfirm()
    var svc = (root.tunnelError !== "" && root.serverError === "") ? "tunnel" : "server"
    launchTerminalCommand("FoundryVTT Logs", ["logs", "--service", svc, "--follow"])
  }

  function openSetupTerminal() {
    clearPendingConfirm()
    launchTerminalCommand("FoundryVTT Setup", ["setup"])
  }

  function copyInviteUrl(fromTray) {
    if (root.activeOperation !== "") return
    if (root.inviteUrl === "") {
      setBannerKey("warning", "banner.noUrl", {})
      if (fromTray && !root.popupOpen) {
        sendDesktopNotification(strings.t("title"), strings.t("banner.noUrl"))
      }
      return
    }
    copyTriggeredFromTray = fromTray === true
    var args = root.tunnelDisabled
      ? ["url", "--local", "--copy", "--json"]
      : ["url", "--copy", "--json"]
    runCliAction("copy", args, "")
  }

  function openGmUrl() {
    var safeUrl = Sanitize.sanitizeUrl(root.gmUrl)
    if (safeUrl === "") {
      setBannerKey("warning", "banner.noUrl", {})
      return
    }
    try {
      Quickshell.execDetached(["xdg-open", safeUrl])
    } catch (e) {
      setBannerKey("error", "banner.openUrlFailed", {})
    }
  }

  function createBackup() {
    if (root.activeOperation !== "") return
    runCliAction("backup", ["backup", "create", "--label", "session", "--json"], "")
  }

  function handleActionFinished(op, toggleTarget, exitCode, exitStatus, stdoutText, stderrText) {
    var fromTray = root.copyTriggeredFromTray
    activeOperation = ""
    pendingToggleTarget = ""
    copyTriggeredFromTray = false

    var parsed = Sanitize.parseActionJson(stdoutText)
    var appliedEmbeddedStatus = false
    if (parsed.status) {
      applyParsedStatus(parsed.status)
      appliedEmbeddedStatus = true
    }

    if (exitCode === 127 && String(stdoutText || "").trim() === "") {
      setBannerKey("error", "banner.cliMissing", {})
      if (op === "copy" && fromTray && !root.popupOpen) {
        sendDesktopNotification(strings.t("title"), strings.t("banner.cliMissing"))
      }
      return
    }

    var crashed = exitStatus !== undefined && exitStatus !== 0
    var succeeded = !crashed && exitCode === 0 && parsed.error === "" && (!parsed.hasJson || parsed.ok)
    if (!succeeded) {
      var detail = parsed.error || parsed.message || Sanitize.sanitizeText(stderrText, Sanitize.MAX_ERROR_LEN)
      if (detail === "") {
        detail = strings.t("status.error")
      }
      setBannerKey("error", "banner.error", { detail: detail })
      if (op === "copy" && fromTray && !root.popupOpen) {
        sendDesktopNotification(
          strings.t("title"),
          Sanitize.formatTemplate(strings.t("banner.error"), [detail])
        )
      }
      if (!appliedEmbeddedStatus && op !== "copy") {
        refreshStatus(false)
      }
      return
    }

    if (op === "start" || op === "restart") {
      var problem = Sanitize.extractStartProblem(parsed)
      if (problem) {
        var problemDetail = problem.detail !== ""
          ? problem.detail
          : strings.t("status." + (parsed.status ? parsed.status.overall : "error"), strings.t("status.error"))
        setBannerKey(problem.kind, "banner.error", { detail: problemDetail })
      } else {
        setBannerKey("success", op === "start" ? "banner.started" : "banner.restarted", {})
      }
    } else if (op === "stop") {
      setBannerKey("success", "banner.stopped", {})
    } else if (op === "watchdog") {
      setBannerKey("success", toggleTarget === "start" ? "banner.watchdogOn" : "banner.watchdogOff", {})
    } else if (op === "agent") {
      setBannerKey("success", toggleTarget === "start" ? "banner.agentOn" : "banner.agentOff", {})
    } else if (op === "agentOpen") {
      setBannerKey("success", "banner.agentOpened", {})
    } else if (op === "diagnose") {
      if (parsed.diagnosisSummary !== "") {
        root.lastDiagnosis = parsed.diagnosisSummary
        root.lastDiagnosisStatus = parsed.diagnosisStatus || ""
        root.lastDiagnosisActions = parsed.diagnosisActions
        root.diagnosisExpanded = true
      }
      setBannerKey("success", "banner.diagnosed", {})
    } else if (op === "copy") {
      setBannerKey("success", "banner.urlCopied", {})
      triggerCopyFlash()
      if (!root.popupOpen) {
        var copiedUrl = parsed.url !== "" ? parsed.url : root.inviteUrl
        var notifyBody = copiedUrl !== ""
          ? Sanitize.formatTemplate(strings.t("notify.urlCopiedDetail"), [copiedUrl])
          : strings.t("banner.urlCopied")
        sendDesktopNotification(strings.t("title"), notifyBody)
      }
    } else if (op === "backup") {
      if (parsed.backupId !== "") {
        setBannerKey("success", "banner.backupCreatedId", { id: parsed.backupId })
      } else {
        setBannerKey("success", "banner.backupCreated", {})
      }
    }

    // Rely on FileView for state.json updates; only fetch status once if action
    // did not embed canonical status and actually mutates server/backup/agent state.
    if (!appliedEmbeddedStatus && op !== "copy") {
      refreshStatus(false)
    }
  }

  onOverallStatusChanged: clearPendingConfirm()
  onServerActiveChanged: clearPendingConfirm()
  onCanRestartChanged: clearPendingConfirm()

  onPopupOpenChanged: {
    clearPendingConfirm()
    if (popupOpen) {
      if (cliResolved && !actionProc.running && (!stateLoaded || overallStatus !== "stopped")) {
        refreshStatus(false)
      }
      Qt.callLater(function() {
        if (root.popupOpen) {
          popupFocusScope.forceActiveFocus()
        }
      })
    }
  }

  Component.onCompleted: {
    resolveCliOnce()
  }

  Component.onDestruction: {
    probeTimeoutTimer.stop()
    probeKillTimer.stop()
    versionTimeoutTimer.stop()
    versionKillTimer.stop()
    statusTimeoutTimer.stop()
    statusKillTimer.stop()
    actionTimeoutTimer.stop()
    actionKillTimer.stop()
    notifyTimeoutTimer.stop()
    notifyKillTimer.stop()
    notifyFallbackTimeoutTimer.stop()
    notifyFallbackKillTimer.stop()
    if (probeLocalBinProc.running) probeLocalBinProc.running = false
    if (versionProc.running) versionProc.running = false
    if (statusProc.running) statusProc.running = false
    if (actionProc.running) actionProc.running = false
    if (notifyProc.running) notifyProc.running = false
    if (notifyFallbackProc.running) notifyFallbackProc.running = false
  }

  Commons.Translations {
    id: strings
    directory: Qt.resolvedUrl("i18n")
  }

  FileView {
    id: stateFile
    path: root.stateFilePath
    watchChanges: true
    printErrors: false
    onFileChanged: reload()
    onLoaded: {
      root.statusEpoch += 1
      root.applyStatusText(text())
    }
  }

  // Never polls when stopped or while an action process is running.
  // Backs off to 5s while starting and 15s while popup is open and active.
  Timer {
    id: activeRefreshTimer
    interval: (root.overallStatus === "starting" || root.activeOperation === "start") ? 5000 : 15000
    repeat: true
    running: !actionProc.running
      && root.overallStatus !== "stopped"
      && (root.popupOpen || root.overallStatus === "starting" || root.activeOperation === "start")
    onTriggered: root.refreshStatus(false)
  }

  Timer {
    id: confirmResetTimer
    interval: 4000
    repeat: false
    onTriggered: root.pendingConfirmOp = ""
  }

  Timer {
    id: bannerAutoHideTimer
    interval: 4000
    repeat: false
    onTriggered: {
      if (root.bannerKind === "success") {
        root.clearBanner()
      }
    }
  }

  Timer {
    id: copyFlashTimer
    interval: 1200
    repeat: false
    onTriggered: root.copyFlashActive = false
  }

  Timer {
    id: probeTimeoutTimer
    interval: 3000
    repeat: false
    onTriggered: {
      if (!probeLocalBinProc.handledExit) {
        probeLocalBinProc.timedOut = true
        probeLocalBinProc.handledExit = true
        root.terminateProcess(probeLocalBinProc, probeKillTimer)
        if (!root.cliResolved) {
          root.cliResolved = true
          root.checkCliVersionOnce()
          if (!root.stateLoaded || root.overallStatus !== "stopped") {
            root.refreshStatus(false)
          }
        }
      }
    }
  }

  Timer {
    id: probeKillTimer
    interval: 2000
    repeat: false
    onTriggered: root.escalateKill(probeLocalBinProc)
  }

  Timer {
    id: versionTimeoutTimer
    interval: 5000
    repeat: false
    onTriggered: root.abortVersionProcess("timedOut")
  }

  Timer {
    id: versionKillTimer
    interval: 2000
    repeat: false
    onTriggered: root.escalateKill(versionProc)
  }

  Timer {
    id: statusTimeoutTimer
    interval: 10000
    repeat: false
    onTriggered: root.abortStatusProcess("timedOut")
  }

  Timer {
    id: statusKillTimer
    interval: 2000
    repeat: false
    onTriggered: root.escalateKill(statusProc)
  }

  Timer {
    id: actionTimeoutTimer
    interval: 45000
    repeat: false
    onTriggered: root.abortActionProcess("timedOut")
  }

  Timer {
    id: actionKillTimer
    interval: 2000
    repeat: false
    onTriggered: root.escalateKill(actionProc)
  }

  Timer {
    id: notifyTimeoutTimer
    interval: 5000
    repeat: false
    onTriggered: {
      if (!notifyProc.handledExit) {
        notifyProc.timedOut = true
        notifyProc.handledExit = true
        root.pendingNotifyFallbackCmd = []
        root.terminateProcess(notifyProc, notifyKillTimer)
      }
    }
  }

  Timer {
    id: notifyKillTimer
    interval: 2000
    repeat: false
    onTriggered: root.escalateKill(notifyProc)
  }

  Timer {
    id: notifyFallbackTimeoutTimer
    interval: 5000
    repeat: false
    onTriggered: {
      if (!notifyFallbackProc.handledExit) {
        notifyFallbackProc.timedOut = true
        notifyFallbackProc.handledExit = true
        root.terminateProcess(notifyFallbackProc, notifyFallbackKillTimer)
      }
    }
  }

  Timer {
    id: notifyFallbackKillTimer
    interval: 2000
    repeat: false
    onTriggered: root.escalateKill(notifyFallbackProc)
  }

  Process {
    id: probeLocalBinProc
    property string _stdoutBuf: ""
    property string _stderrBuf: ""
    property bool outputOverflow: false
    property bool timedOut: false
    property bool handledExit: false
    onExited: function(exitCode) {
      probeTimeoutTimer.stop()
      probeKillTimer.stop()
      if (handledExit || timedOut || outputOverflow) return
      handledExit = true
      root.cliResolved = true
      if (exitCode === 0 && root.localBinPath !== "") {
        root.foundryctlBin = root.localBinPath
      }
      root.checkCliVersionOnce()
      if (!root.stateLoaded || root.overallStatus !== "stopped") {
        root.refreshStatus(false)
      }
    }
    onRunningChanged: {
      if (!running) {
        probeTimeoutTimer.stop()
        probeKillTimer.stop()
      }
      if (!running && !handledExit && !timedOut && !outputOverflow && !root.cliResolved) {
        root.cliResolved = true
        root.checkCliVersionOnce()
        if (!root.stateLoaded || root.overallStatus !== "stopped") {
          root.refreshStatus(false)
        }
      }
    }
  }

  Process {
    id: versionProc
    property string _stdoutBuf: ""
    property string _stderrBuf: ""
    property bool outputOverflow: false
    property bool timedOut: false
    property bool handledExit: false
    stdout: SplitParser {
      splitMarker: ""
      onRead: function(chunk) {
        root.appendBoundedChunk(
          versionProc,
          true,
          chunk,
          Sanitize.MAX_VERSION_STDOUT_CHARS,
          versionTimeoutTimer,
          versionKillTimer,
          function() { root.abortVersionProcess("outputOverflow") }
        )
      }
    }
    stderr: SplitParser {
      splitMarker: ""
      onRead: function(chunk) {
        root.appendBoundedChunk(
          versionProc,
          false,
          chunk,
          Sanitize.MAX_STDERR_CHARS,
          versionTimeoutTimer,
          versionKillTimer,
          function() { root.abortVersionProcess("outputOverflow") }
        )
      }
    }
    onExited: function(exitCode, exitStatus) {
      versionTimeoutTimer.stop()
      versionKillTimer.stop()
      if (handledExit || timedOut || outputOverflow) return
      handledExit = true
      if (exitCode === 0 && exitStatus === 0) {
        var ver = Sanitize.parseVersionJson(versionProc._stdoutBuf)
        if (ver !== "") {
          root.cliVersion = ver
          root.cliVersionCompatible = Sanitize.isCompatibleCliVersion(ver)
          if (!root.cliVersionCompatible && root.bannerKey === "" && root.bannerMessage === "") {
            root.setBannerKey("warning", "banner.cliVersionMismatch", {
              installed: ver,
              expected: Sanitize.EXPECTED_CLI_VERSION
            })
          }
        }
      }
    }
    onRunningChanged: {
      if (!running) {
        versionTimeoutTimer.stop()
        versionKillTimer.stop()
      }
    }
  }

  Process {
    id: statusProc
    property string _stdoutBuf: ""
    property string _stderrBuf: ""
    property bool outputOverflow: false
    property bool timedOut: false
    property bool handledExit: false
    property int requestEpoch: 0
    stdout: SplitParser {
      splitMarker: ""
      onRead: function(chunk) {
        root.appendBoundedChunk(
          statusProc,
          true,
          chunk,
          Sanitize.MAX_STATUS_STDOUT_CHARS,
          statusTimeoutTimer,
          statusKillTimer,
          function() { root.abortStatusProcess("outputOverflow") }
        )
      }
    }
    stderr: SplitParser {
      splitMarker: ""
      onRead: function(chunk) {
        root.appendBoundedChunk(
          statusProc,
          false,
          chunk,
          Sanitize.MAX_STDERR_CHARS,
          statusTimeoutTimer,
          statusKillTimer,
          function() { root.abortStatusProcess("outputOverflow") }
        )
      }
    }
    onExited: function(exitCode, exitStatus) {
      statusTimeoutTimer.stop()
      statusKillTimer.stop()
      if (handledExit || timedOut || outputOverflow) return
      handledExit = true
      var manual = root.statusRefreshManual
      root.statusRefreshManual = false
      if (exitCode === 0 && exitStatus === 0) {
        if (root.activeOperation === "" && statusProc.requestEpoch === root.statusEpoch) {
          root.applyStatusText(statusProc._stdoutBuf)
        }
      } else if (manual) {
        if (exitCode === 127 && String(statusProc._stdoutBuf || "").trim() === "") {
          root.setBannerKey("error", "banner.cliMissing", {})
        } else {
          var detail = Sanitize.sanitizeText(statusProc._stderrBuf, Sanitize.MAX_ERROR_LEN) || strings.t("status.error")
          root.setBannerKey("error", "banner.error", { detail: detail })
        }
      }
    }
    onRunningChanged: {
      if (!running) {
        statusTimeoutTimer.stop()
        statusKillTimer.stop()
      }
      if (!running && !handledExit && !timedOut && !outputOverflow) {
        var manual = root.statusRefreshManual
        root.statusRefreshManual = false
        if (manual) {
          root.setBannerKey("error", "banner.cliMissing", {})
        }
      }
    }
  }

  Process {
    id: actionProc
    property string _stdoutBuf: ""
    property string _stderrBuf: ""
    property bool outputOverflow: false
    property bool timedOut: false
    property bool handledExit: false
    stdout: SplitParser {
      splitMarker: ""
      onRead: function(chunk) {
        root.appendBoundedChunk(
          actionProc,
          true,
          chunk,
          Sanitize.MAX_ACTION_STDOUT_CHARS,
          actionTimeoutTimer,
          actionKillTimer,
          function() { root.abortActionProcess("outputOverflow") }
        )
      }
    }
    stderr: SplitParser {
      splitMarker: ""
      onRead: function(chunk) {
        root.appendBoundedChunk(
          actionProc,
          false,
          chunk,
          Sanitize.MAX_STDERR_CHARS,
          actionTimeoutTimer,
          actionKillTimer,
          function() { root.abortActionProcess("outputOverflow") }
        )
      }
    }
    onExited: function(exitCode, exitStatus) {
      actionTimeoutTimer.stop()
      actionKillTimer.stop()
      if (handledExit || timedOut || outputOverflow) return
      handledExit = true
      root.handleActionFinished(
        root.activeOperation,
        root.pendingToggleTarget,
        exitCode,
        exitStatus,
        actionProc._stdoutBuf,
        actionProc._stderrBuf
      )
    }
    onRunningChanged: {
      if (!running) {
        actionTimeoutTimer.stop()
        actionKillTimer.stop()
      }
      if (!running && !handledExit && !timedOut && !outputOverflow && root.activeOperation !== "") {
        var wasCopy = root.activeOperation === "copy"
        var fromTray = root.copyTriggeredFromTray
        root.activeOperation = ""
        root.pendingToggleTarget = ""
        root.copyTriggeredFromTray = false
        root.setBannerKey("error", "banner.cliMissing", {})
        if (wasCopy && fromTray && !root.popupOpen) {
          root.sendDesktopNotification(strings.t("title"), strings.t("banner.cliMissing"))
        }
      }
    }
  }

  Process {
    id: notifyProc
    property string _stdoutBuf: ""
    property string _stderrBuf: ""
    property bool outputOverflow: false
    property bool timedOut: false
    property bool handledExit: false
    onExited: function(exitCode, exitStatus) {
      notifyTimeoutTimer.stop()
      notifyKillTimer.stop()
      if (handledExit || timedOut || outputOverflow) return
      handledExit = true
      if (exitCode !== 0 || exitStatus !== 0) {
        root.runNotifyFallback()
      } else {
        root.pendingNotifyFallbackCmd = []
      }
    }
    onRunningChanged: {
      if (!running) {
        notifyTimeoutTimer.stop()
        notifyKillTimer.stop()
      }
      if (!running && !handledExit && !timedOut && !outputOverflow) {
        root.runNotifyFallback()
      }
    }
  }

  Process {
    id: notifyFallbackProc
    property string _stdoutBuf: ""
    property string _stderrBuf: ""
    property bool outputOverflow: false
    property bool timedOut: false
    property bool handledExit: false
    onExited: function() {
      notifyFallbackTimeoutTimer.stop()
      notifyFallbackKillTimer.stop()
      handledExit = true
    }
    onRunningChanged: {
      if (!running) {
        notifyFallbackTimeoutTimer.stop()
        notifyFallbackKillTimer.stop()
      }
    }
  }

  WidgetButton {
    id: button
    anchors.fill: parent
    bar: root.bar
    text: root.barGlyph
    active: root.barActive
    activeColor: root.barUrgent
      ? (root.bar ? root.bar.urgent : Commons.Color.urgent)
      : Commons.Color.accent
    dimmed: root.barDimmed
    tooltipText: Sanitize.neutralizeMarkup(root.rawTooltip, Sanitize.MAX_TOOLTIP_LEN)
    onPressed: function(mouseButton) {
      if (mouseButton === Qt.RightButton) {
        if (root.inviteUrl !== "") {
          root.copyInviteUrl(true)
        } else {
          root.popupOpen = !root.popupOpen
        }
      } else if (mouseButton === Qt.LeftButton) {
        root.popupOpen = !root.popupOpen
      }
    }
  }

  PopupCard {
    id: popup
    anchorItem: root
    bar: root.bar
    owner: root
    open: root.popupOpen
    contentWidth: popup.fittedContentWidth(Style.space(376))
    contentHeight: popup.fittedContentHeight(column.implicitHeight)

    FocusScope {
      id: popupFocusScope
      width: parent.width
      implicitHeight: column.implicitHeight
      height: implicitHeight
      focus: root.popupOpen

      Keys.onEscapePressed: function(event) {
        root.close()
        event.accepted = true
      }

      Column {
        id: column
        width: parent.width
        spacing: Style.space(10)

        // Header row: D20 icon + title + status pill + refresh button
        Row {
          id: headerRow
          width: parent.width
          spacing: Style.space(6)

          PlainText {
            id: headerIcon
            text: "󱅕"
            font.pixelSize: Style.font.icon
            color: root.overallStatus === "running" ? Commons.Color.accent : root.popupText
            anchors.verticalCenter: parent.verticalCenter
          }

          PlainText {
            text: strings.t("title")
            font.pixelSize: Style.font.subtitle
            font.bold: true
            horizontalAlignment: root.leadingAlign
            width: Math.max(0, headerRow.width - headerIcon.implicitWidth - statusPill.implicitWidth - refreshBtn.implicitWidth - headerRow.spacing * 3)
            anchors.verticalCenter: parent.verticalCenter
          }

          BorderSurface {
            id: statusPill
            implicitWidth: pillText.implicitWidth + Style.space(14)
            implicitHeight: pillText.implicitHeight + Style.space(6)
            radius: Style.cornerRadius > 0 ? implicitHeight / 2 : 0
            color: Util.alpha(root.statusAccent, 0.16)
            borderSpec: Border.controlSpec("normal", root.statusAccent, root.statusAccent)
            anchors.verticalCenter: parent.verticalCenter

            PlainText {
              id: pillText
              anchors.centerIn: parent
              text: root.overallLabel
              font.pixelSize: Style.font.caption
              font.bold: true
              color: root.statusAccent
            }
          }

          Button {
            id: refreshBtn
            iconText: "󰑐"
            iconSize: Style.font.body
            iconSpinning: statusProc.running || root.isBusy
            foreground: root.popupText
            horizontalPadding: Style.space(6)
            verticalPadding: Style.space(4)
            focusable: true
            activeFocusOnTab: visible && enabled
            tooltipText: Sanitize.neutralizeMarkup(strings.t("tooltip.refresh"), Sanitize.MAX_TOOLTIP_LEN)
            anchors.verticalCenter: parent.verticalCenter
            onClicked: root.refreshStatus(true)
          }
        }

        // Status summary card
        BorderSurface {
          width: parent.width
          implicitHeight: summaryColumn.implicitHeight + Style.space(16)
          height: implicitHeight
          radius: Style.cornerRadius
          color: Style.normalFillFor(root.popupText, Commons.Color.accent)
          borderSpec: Border.controlSpec("normal", root.popupText, Commons.Color.accent)

          Column {
            id: summaryColumn
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.verticalCenter: parent.verticalCenter
            anchors.leftMargin: Style.space(10)
            anchors.rightMargin: Style.space(10)
            spacing: Style.space(6)

            // Server row
            Row {
              id: serverRow
              width: parent.width
              spacing: Style.space(8)

              PlainText {
                id: serverIcon
                text: root.serverActive ? "󰒋" : "󰒏"
                font.pixelSize: Style.font.body
                color: root.serverRowColor
                anchors.verticalCenter: parent.verticalCenter
              }

              PlainText {
                id: serverLabel
                text: strings.t("row.server")
                font.pixelSize: Style.font.bodySmall
                color: root.popupMutedText
                anchors.verticalCenter: parent.verticalCenter
              }

              PlainText {
                text: root.serverRowValue
                font.pixelSize: Style.font.bodySmall
                font.bold: root.serverActive
                color: root.serverRowColor
                horizontalAlignment: root.trailingAlign
                width: Math.max(0, serverRow.width - serverIcon.implicitWidth - serverLabel.implicitWidth - serverRow.spacing * 2)
                anchors.verticalCenter: parent.verticalCenter
              }
            }

            // Tunnel row (click-to-copy with full-URL tooltip when connected)
            Item {
              id: tunnelRowContainer
              width: parent.width
              implicitHeight: tunnelRow.implicitHeight
              height: implicitHeight

              Rectangle {
                anchors.fill: parent
                anchors.margins: -Style.space(2)
                radius: Style.cornerRadius
                color: tunnelRowMouse.containsMouse && root.safePublicUrl !== ""
                  ? Util.alpha(Commons.Color.accent, 0.14)
                  : "transparent"
                Behavior on color { ColorAnimation { duration: Style.duration(120) } }
              }

              Row {
                id: tunnelRow
                width: parent.width
                spacing: Style.space(8)

                PlainText {
                  id: tunnelIconItem
                  text: root.tunnelIcon
                  font.pixelSize: Style.font.body
                  color: root.tunnelRowColor
                  anchors.verticalCenter: parent.verticalCenter
                }

                PlainText {
                  id: tunnelLabel
                  text: strings.t("row.tunnel")
                  font.pixelSize: Style.font.bodySmall
                  color: root.popupMutedText
                  anchors.verticalCenter: parent.verticalCenter
                }

                PlainText {
                  text: root.tunnelRowValue
                  font.pixelSize: Style.font.bodySmall
                  color: tunnelRowMouse.containsMouse && root.safePublicUrl !== ""
                    ? Commons.Color.accent
                    : root.tunnelRowColor
                  horizontalAlignment: root.trailingAlign
                  width: Math.max(0, tunnelRow.width - tunnelIconItem.implicitWidth - tunnelLabel.implicitWidth - tunnelRow.spacing * 2)
                  anchors.verticalCenter: parent.verticalCenter
                }
              }

              MouseArea {
                id: tunnelRowMouse
                anchors.fill: parent
                hoverEnabled: true
                enabled: root.safePublicUrl !== "" && root.activeOperation === ""
                cursorShape: enabled ? Qt.PointingHandCursor : Qt.ArrowCursor
                onClicked: root.copyInviteUrl(false)
              }

              PanelToolTip {
                visible: tunnelRowMouse.containsMouse && root.safePublicUrl !== ""
                text: Sanitize.neutralizeMarkup(
                  Sanitize.formatTemplate(strings.t("tooltip.copyTunnelUrl"), [root.safePublicUrl]),
                  Sanitize.MAX_TOOLTIP_LEN
                )
              }
            }

            // Watchdog row
            Row {
              id: watchdogRow
              width: parent.width
              spacing: Style.space(8)

              PlainText {
                id: watchdogIcon
                text: root.watchdogRunning ? "󰕥" : "󰳈"
                font.pixelSize: Style.font.body
                color: root.watchdogRunning ? Commons.Color.accent : root.popupMutedText
                anchors.verticalCenter: parent.verticalCenter
              }

              PlainText {
                id: watchdogLabel
                text: strings.t("row.watchdog")
                font.pixelSize: Style.font.bodySmall
                color: root.popupMutedText
                anchors.verticalCenter: parent.verticalCenter
              }

              PlainText {
                text: root.watchdogRowValue
                font.pixelSize: Style.font.bodySmall
                color: root.watchdogRunning ? root.popupText : root.popupMutedText
                horizontalAlignment: root.trailingAlign
                width: Math.max(0, watchdogRow.width - watchdogIcon.implicitWidth - watchdogLabel.implicitWidth - watchdogRow.spacing * 2)
                anchors.verticalCenter: parent.verticalCenter
              }
            }

            // Gemini Agent row
            Row {
              id: agentRow
              width: parent.width
              spacing: Style.space(8)

              PlainText {
                id: agentIcon
                text: root.agentActive ? "󰚩" : "󱙺"
                font.pixelSize: Style.font.body
                color: root.agentActive ? Commons.Color.accent : root.popupMutedText
                anchors.verticalCenter: parent.verticalCenter
              }

              PlainText {
                id: agentLabel
                text: strings.t("row.agent")
                font.pixelSize: Style.font.bodySmall
                color: root.popupMutedText
                anchors.verticalCenter: parent.verticalCenter
              }

              PlainText {
                text: root.agentRowValue
                font.pixelSize: Style.font.bodySmall
                color: root.agentActive ? root.popupText : root.popupMutedText
                horizontalAlignment: root.trailingAlign
                width: Math.max(0, agentRow.width - agentIcon.implicitWidth - agentLabel.implicitWidth - agentRow.spacing * 2)
                anchors.verticalCenter: parent.verticalCenter
              }
            }

            // High-memory warning pill when server memory >= 85% of container limit
            BorderSurface {
              id: highMemoryPill
              visible: root.highMemoryWarning
              width: parent.width
              implicitHeight: highMemoryRow.implicitHeight + Style.space(10)
              height: implicitHeight
              radius: Style.cornerRadius
              color: Util.alpha(Commons.Color.warning, 0.14)
              borderSpec: Border.controlSpec("normal", Commons.Color.warning, Commons.Color.warning)

              Row {
                id: highMemoryRow
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                anchors.leftMargin: Style.space(8)
                anchors.rightMargin: Style.space(8)
                spacing: Style.space(6)

                PlainText {
                  id: highMemoryIcon
                  text: "󰍛"
                  font.pixelSize: Style.font.bodySmall
                  color: Commons.Color.warning
                  anchors.verticalCenter: parent.verticalCenter
                }

                PlainText {
                  width: Math.max(0, highMemoryRow.width - highMemoryIcon.implicitWidth - highMemoryRow.spacing)
                  text: root.highMemoryText
                  font.pixelSize: Style.font.caption
                  font.bold: true
                  color: Commons.Color.warning
                  horizontalAlignment: root.leadingAlign
                  wrapMode: Text.Wrap
                  elide: Text.ElideNone
                  anchors.verticalCenter: parent.verticalCenter
                }
              }
            }

            // Contextual setup hint when credentials are not configured
            BorderSurface {
              visible: !root.credentialsConfigured && !root.serverActive
              width: parent.width
              implicitHeight: setupHintRow.implicitHeight + Style.space(12)
              height: implicitHeight
              radius: Style.cornerRadius
              color: Util.alpha(Commons.Color.warning, 0.12)
              borderSpec: Border.controlSpec("normal", Commons.Color.warning, Commons.Color.warning)

              Row {
                id: setupHintRow
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                anchors.leftMargin: Style.space(8)
                anchors.rightMargin: Style.space(6)
                spacing: Style.space(8)

                PlainText {
                  width: Math.max(0, setupHintRow.width - setupBtn.implicitWidth - setupHintRow.spacing)
                  text: strings.t("setup.hint")
                  font.pixelSize: Style.font.caption
                  color: root.popupText
                  horizontalAlignment: root.leadingAlign
                  wrapMode: Text.Wrap
                  elide: Text.ElideNone
                  anchors.verticalCenter: parent.verticalCenter
                }

                Button {
                  id: setupBtn
                  iconText: "󰒓"
                  text: strings.t("action.setup")
                  fontSize: Style.font.caption
                  iconSize: Style.font.bodySmall
                  foreground: root.popupText
                  accent: Commons.Color.warning
                  bordered: true
                  horizontalPadding: Style.space(8)
                  verticalPadding: Style.space(4)
                  focusable: true
                  activeFocusOnTab: visible && enabled
                  anchors.verticalCenter: parent.verticalCenter
                  onClicked: root.openSetupTerminal()
                }
              }
            }

            // Degraded / error detail box with contextual Diagnose & Logs actions
            BorderSurface {
              visible: root.hasProblem
              width: parent.width
              implicitHeight: problemCol.implicitHeight + Style.space(12)
              height: implicitHeight
              radius: Style.cornerRadius
              color: Util.alpha(root.problemAccent, 0.12)
              borderSpec: Border.controlSpec("normal", root.problemAccent, root.problemAccent)

              Column {
                id: problemCol
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                anchors.leftMargin: Style.space(8)
                anchors.rightMargin: Style.space(8)
                spacing: Style.space(6)

                PlainText {
                  visible: root.serverError !== ""
                  width: parent.width
                  text: Sanitize.formatTemplate(strings.t("error.serverDetail"), [root.serverError])
                  font.pixelSize: Style.font.caption
                  color: root.popupText
                  horizontalAlignment: root.leadingAlign
                  wrapMode: Text.Wrap
                  maximumLineCount: 3
                }

                PlainText {
                  visible: root.tunnelError !== ""
                  width: parent.width
                  text: Sanitize.formatTemplate(strings.t("error.tunnelDetail"), [root.tunnelError])
                  font.pixelSize: Style.font.caption
                  color: root.popupText
                  horizontalAlignment: root.leadingAlign
                  wrapMode: Text.Wrap
                  maximumLineCount: 3
                }

                PlainText {
                  visible: root.activeIncident !== ""
                  width: parent.width
                  text: Sanitize.formatTemplate(strings.t("error.incidentDetail"), [root.activeIncident])
                  font.pixelSize: Style.font.caption
                  color: root.popupMutedText
                  horizontalAlignment: root.leadingAlign
                  wrapMode: Text.Wrap
                  maximumLineCount: 2
                }

                Row {
                  id: problemActionsRow
                  width: parent.width
                  spacing: Style.space(6)
                  readonly property real halfWidth: Math.floor((width - spacing) / 2)

                  Button {
                    id: diagnoseBtn
                    width: problemActionsRow.halfWidth
                    iconText: "󰚩"
                    text: root.activeOperation === "diagnose" ? strings.t("action.diagnosing") : strings.t("action.diagnose")
                    fontSize: Style.font.caption
                    iconSize: Style.font.bodySmall
                    foreground: root.popupText
                    accent: root.problemAccent
                    bordered: true
                    horizontalPadding: Style.space(6)
                    verticalPadding: Style.space(4)
                    focusable: true
                    activeFocusOnTab: visible && enabled
                    enabled: root.activeOperation === ""
                    opacity: enabled ? 1.0 : 0.5
                    onClicked: root.runDiagnose()
                  }

                  Button {
                    id: logsBtn
                    width: Math.max(0, problemActionsRow.width - problemActionsRow.halfWidth - problemActionsRow.spacing)
                    iconText: "󰌱"
                    text: strings.t("action.logs")
                    fontSize: Style.font.caption
                    iconSize: Style.font.bodySmall
                    foreground: root.popupText
                    bordered: true
                    horizontalPadding: Style.space(6)
                    verticalPadding: Style.space(4)
                    focusable: true
                    activeFocusOnTab: visible && enabled
                    onClicked: root.openLogsTerminal()
                  }
                }
              }
            }

            // Last Gemini diagnosis badge (clickable to expand/collapse + open agent)
            BorderSurface {
              id: diagnosisCard
              visible: root.lastDiagnosis !== ""
              width: parent.width
              implicitHeight: diagCol.implicitHeight + Style.space(12)
              height: implicitHeight
              radius: Style.cornerRadius
              color: diagMouse.containsMouse
                ? Util.alpha(root.diagnosisAccent, 0.18)
                : Util.alpha(root.diagnosisAccent, 0.12)
              borderSpec: Border.controlSpec("normal", root.diagnosisAccent, root.diagnosisAccent)

              Behavior on color { ColorAnimation { duration: Style.duration(120) } }

              Column {
                id: diagCol
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                anchors.leftMargin: Style.space(8)
                anchors.rightMargin: Style.space(8)
                spacing: Style.space(6)

                Item {
                  width: parent.width
                  implicitHeight: diagHeaderSummaryCol.implicitHeight
                  height: implicitHeight

                  Column {
                    id: diagHeaderSummaryCol
                    width: parent.width
                    spacing: Style.space(4)

                    Row {
                      id: diagHeaderRow
                      width: parent.width
                      spacing: Style.space(6)

                      Rectangle {
                        id: diagStatusDot
                        width: Style.space(7)
                        height: Style.space(7)
                        radius: width / 2
                        color: root.diagnosisAccent
                        anchors.verticalCenter: parent.verticalCenter
                      }

                      PlainText {
                        id: diagTitleText
                        text: strings.t("diagnosis.title")
                        font.pixelSize: Style.font.caption
                        font.bold: true
                        color: root.popupMutedText
                        horizontalAlignment: root.leadingAlign
                        width: Math.max(
                          0,
                          diagHeaderRow.width
                            - diagStatusDot.width
                            - (diagStatusPill.visible ? (diagStatusPill.implicitWidth + diagHeaderRow.spacing) : 0)
                            - diagChevron.implicitWidth
                            - diagHeaderRow.spacing * 2
                        )
                        anchors.verticalCenter: parent.verticalCenter
                      }

                      BorderSurface {
                        id: diagStatusPill
                        visible: root.diagnosisStatusLabel !== ""
                        implicitWidth: diagStatusPillText.implicitWidth + Style.space(10)
                        implicitHeight: diagStatusPillText.implicitHeight + Style.space(2)
                        radius: Style.cornerRadius > 0 ? implicitHeight / 2 : 0
                        color: Util.alpha(root.diagnosisAccent, 0.18)
                        borderSpec: Border.controlSpec("normal", root.diagnosisAccent, root.diagnosisAccent)
                        anchors.verticalCenter: parent.verticalCenter

                        PlainText {
                          id: diagStatusPillText
                          anchors.centerIn: parent
                          text: root.diagnosisStatusLabel
                          font.pixelSize: Style.font.caption
                          font.bold: true
                          color: root.diagnosisAccent
                        }
                      }

                      PlainText {
                        id: diagChevron
                        text: root.diagnosisExpanded ? "󰅃" : "󰅀"
                        font.pixelSize: Style.font.caption
                        color: root.popupMutedText
                        anchors.verticalCenter: parent.verticalCenter
                      }
                    }

                    PlainText {
                      id: diagText
                      width: parent.width
                      text: Sanitize.sanitizeText(root.lastDiagnosis, Sanitize.MAX_DIAGNOSIS_SUMMARY_LEN)
                      font.pixelSize: Style.font.caption
                      color: root.popupText
                      horizontalAlignment: root.leadingAlign
                      wrapMode: Text.Wrap
                      elide: root.diagnosisExpanded ? Text.ElideNone : Text.ElideRight
                      maximumLineCount: root.diagnosisExpanded ? 12 : 2
                    }
                  }

                  MouseArea {
                    id: diagMouse
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: root.diagnosisExpanded = !root.diagnosisExpanded
                  }

                  PanelToolTip {
                    visible: diagMouse.containsMouse && root.lastDiagnosis !== ""
                    text: Sanitize.neutralizeMarkup(strings.t("tooltip.toggleDiagnosis"), Sanitize.MAX_TOOLTIP_LEN)
                  }
                }

                Column {
                  id: diagActionsCol
                  visible: root.diagnosisExpanded && root.lastDiagnosisActions.length > 0
                  width: parent.width
                  spacing: Style.space(3)

                  PlainText {
                    width: parent.width
                    text: strings.t("diagnosis.actionsHeader")
                    font.pixelSize: Style.font.caption
                    font.bold: true
                    color: root.popupMutedText
                    horizontalAlignment: root.leadingAlign
                  }

                  Repeater {
                    model: root.lastDiagnosisActions

                    delegate: PlainText {
                      required property string modelData
                      width: diagActionsCol.width
                      text: Sanitize.formatTemplate(
                        strings.t("diagnosis.actionItem"),
                        [Sanitize.sanitizeText(modelData, Sanitize.MAX_DIAGNOSIS_ACTION_LEN)]
                      )
                      font.pixelSize: Style.font.caption
                      color: root.popupText
                      horizontalAlignment: root.leadingAlign
                      wrapMode: Text.Wrap
                      elide: Text.ElideNone
                    }
                  }
                }

                Button {
                  id: diagOpenAgentBtn
                  visible: root.diagnosisExpanded
                  width: parent.width
                  iconText: "󰆍"
                  text: root.activeOperation === "agentOpen"
                    ? strings.t("action.openingAgent")
                    : strings.t("action.openAgentFromDiag")
                  fontSize: Style.font.caption
                  iconSize: Style.font.bodySmall
                  foreground: root.popupText
                  accent: root.diagnosisAccent
                  bordered: true
                  horizontalPadding: Style.space(6)
                  verticalPadding: Style.space(4)
                  focusable: true
                  activeFocusOnTab: visible && enabled
                  enabled: root.activeOperation === ""
                  opacity: enabled ? 1.0 : 0.5
                  onClicked: root.openAgentTerminal()
                }
              }
            }

            // Backups caption (shown when backups exist)
            PlainText {
              visible: root.backupsFooterText !== ""
              width: parent.width
              text: root.backupsFooterText
              font.pixelSize: Style.font.caption
              color: root.popupMutedText
              horizontalAlignment: root.leadingAlign
            }
          }
        }

        // Action banner (smooth motion: 180ms in / 120ms out, scale 0.97..1, Style.easeOut)
        BorderSurface {
          id: resultBanner
          readonly property bool shown: root.effectiveBannerText !== ""
          property string lastText: ""
          property color lastAccent: Commons.Color.accent
          readonly property color activeAccent: shown ? root.bannerAccent : lastAccent
          visible: shown || opacity > 0.01
          clip: true
          width: parent.width
          implicitHeight: shown ? (bannerRow.implicitHeight + Style.space(12)) : 0
          height: implicitHeight
          radius: Style.cornerRadius
          color: Util.alpha(activeAccent, 0.14)
          borderSpec: Border.controlSpec("normal", activeAccent, activeAccent)
          opacity: shown ? 1 : 0
          scale: shown ? 1 : 0.97

          onShownChanged: {
            if (shown) {
              lastText = root.effectiveBannerText
              lastAccent = root.bannerAccent
            }
          }

          Connections {
            target: root
            function onEffectiveBannerTextChanged() {
              if (root.effectiveBannerText !== "") {
                resultBanner.lastText = root.effectiveBannerText
                resultBanner.lastAccent = root.bannerAccent
              }
            }
            function onBannerAccentChanged() {
              if (root.effectiveBannerText !== "") {
                resultBanner.lastAccent = root.bannerAccent
              }
            }
          }

          Component.onCompleted: {
            if (root.effectiveBannerText !== "") {
              lastText = root.effectiveBannerText
              lastAccent = root.bannerAccent
            }
          }

          Behavior on implicitHeight {
            NumberAnimation {
              duration: Style.duration(resultBanner.shown ? 180 : 120)
              easing.type: Easing.OutCubic
            }
          }

          Behavior on opacity {
            NumberAnimation {
              duration: Style.duration(resultBanner.shown ? 180 : 120)
              easing.type: Easing.OutCubic
            }
          }

          Behavior on scale {
            NumberAnimation {
              duration: Style.duration(resultBanner.shown ? 180 : 120)
              easing.type: Easing.Bezier
              easing.bezierCurve: Style.easeOut
            }
          }

          Row {
            id: bannerRow
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.verticalCenter: parent.verticalCenter
            anchors.leftMargin: Style.space(10)
            anchors.rightMargin: Style.space(6)
            spacing: Style.space(6)

            PlainText {
              width: Math.max(0, bannerRow.width - closeBannerBtn.implicitWidth - bannerRow.spacing)
              text: root.effectiveBannerText !== "" ? root.effectiveBannerText : resultBanner.lastText
              font.pixelSize: Style.font.bodySmall
              color: root.popupText
              horizontalAlignment: root.leadingAlign
              wrapMode: Text.Wrap
              elide: Text.ElideNone
              anchors.verticalCenter: parent.verticalCenter
            }

            Button {
              id: closeBannerBtn
              iconText: "󰅖"
              iconSize: Style.font.bodySmall
              foreground: root.popupText
              horizontalPadding: Style.space(4)
              verticalPadding: Style.space(4)
              focusable: true
              activeFocusOnTab: visible && enabled && resultBanner.shown
              tooltipText: Sanitize.neutralizeMarkup(strings.t("tooltip.dismiss"), Sanitize.MAX_TOOLTIP_LEN)
              anchors.verticalCenter: parent.verticalCenter
              onClicked: root.clearBanner()
            }
          }
        }

        PanelSeparator {
          width: parent.width
          foreground: root.popupText
        }

        // Primary server controls: Start/Stop + Restart (2-click confirm on destructive ops)
        // Proportional clamped widths keep both buttons readable in pt-BR/da during confirmation.
        Row {
          id: serverControlsRow
          width: parent.width
          spacing: Style.space(8)
          readonly property real availWidth: Math.max(0, width - spacing)
          readonly property real totalNatural: Math.max(1, serverToggleBtn.implicitWidth + restartBtn.implicitWidth)
          readonly property real toggleWidth: restartBtn.visible
            ? Math.max(
              Math.floor(availWidth * 0.35),
              Math.min(
                Math.floor(availWidth * 0.68),
                Math.floor(availWidth * (serverToggleBtn.implicitWidth / totalNatural))
              )
            )
            : width
          readonly property real restartWidth: restartBtn.visible
            ? Math.max(0, availWidth - toggleWidth)
            : 0

          Button {
            id: serverToggleBtn
            width: serverControlsRow.toggleWidth
            iconText: root.serverActive ? "󰓛" : "󰐊"
            text: {
              if (root.activeOperation === "start") return strings.t("action.starting")
              if (root.activeOperation === "stop") return strings.t("action.stopping")
              if (root.serverActive && root.pendingConfirmOp === "stop") {
                if (root.activeUsers > 0) {
                  return Sanitize.formatTemplate(
                    strings.tn("action.confirmStopPlayers", root.activeUsers),
                    [Commons.I18n.formatNumber(root.activeUsers, 0)]
                  )
                }
                return strings.t("action.confirmStop")
              }
              return root.serverActive ? strings.t("action.stopServer") : strings.t("action.startServer")
            }
            foreground: root.popupText
            accent: root.serverActive ? Commons.Color.urgent : Commons.Color.accent
            bordered: true
            selected: (!root.serverActive && root.credentialsConfigured) || root.pendingConfirmOp === "stop"
            focusable: true
            activeFocusOnTab: visible && enabled
            enabled: root.activeOperation === "" && (root.serverActive || root.credentialsConfigured)
            opacity: enabled ? 1.0 : 0.5
            onClicked: root.toggleServer()
          }

          Button {
            id: restartBtn
            visible: root.canRestart
            width: serverControlsRow.restartWidth
            iconText: "󰜉"
            text: {
              if (root.activeOperation === "restart") return strings.t("action.restarting")
              if (root.pendingConfirmOp === "restart") {
                if (root.activeUsers > 0) {
                  return Sanitize.formatTemplate(
                    strings.tn("action.confirmRestartPlayers", root.activeUsers),
                    [Commons.I18n.formatNumber(root.activeUsers, 0)]
                  )
                }
                return strings.t("action.confirmRestart")
              }
              return strings.t("action.restart")
            }
            foreground: root.popupText
            accent: root.pendingConfirmOp === "restart" ? Commons.Color.warning : Commons.Color.accent
            bordered: true
            selected: root.pendingConfirmOp === "restart"
            focusable: true
            activeFocusOnTab: visible && enabled
            enabled: root.activeOperation === ""
            opacity: enabled ? 1.0 : 0.5
            onClicked: root.restartServer()
          }
        }

        // Watchdog toggle button
        Button {
          id: watchdogBtn
          width: parent.width
          iconText: root.watchdogRunning ? "󰕥" : "󰳈"
          text: root.activeOperation === "watchdog"
            ? strings.t("action.updatingWatchdog")
            : (root.watchdogRunning ? strings.t("action.watchdogOn") : strings.t("action.watchdogOff"))
          foreground: root.popupText
          accent: Commons.Color.accent
          bordered: true
          selected: root.watchdogRunning
          focusable: true
          activeFocusOnTab: visible && enabled
          enabled: root.activeOperation === ""
          opacity: enabled ? 1.0 : 0.5
          onClicked: root.toggleWatchdog()
        }

        // Gemini Agent toggle + Open terminal button (when active)
        Row {
          id: agentControlsRow
          width: parent.width
          spacing: Style.space(8)

          Button {
            id: agentToggleBtn
            width: openAgentBtn.visible
              ? Math.max(0, agentControlsRow.width - openAgentBtn.implicitWidth - agentControlsRow.spacing)
              : agentControlsRow.width
            iconText: root.agentActive ? "󰚩" : "󱙺"
            text: root.activeOperation === "agent"
              ? strings.t("action.updatingAgent")
              : (root.agentActive ? strings.t("action.agentOn") : strings.t("action.agentOff"))
            foreground: root.popupText
            accent: Commons.Color.accent
            bordered: true
            selected: root.agentActive
            focusable: true
            activeFocusOnTab: visible && enabled
            enabled: root.activeOperation === ""
            opacity: enabled ? 1.0 : 0.5
            onClicked: root.toggleAgent()
          }

          Button {
            id: openAgentBtn
            visible: root.agentActive
            iconText: "󰆍"
            text: root.activeOperation === "agentOpen"
              ? strings.t("action.openingAgent")
              : strings.t("action.agentOpen")
            foreground: root.popupText
            bordered: true
            focusable: true
            activeFocusOnTab: visible && enabled
            enabled: root.activeOperation === ""
            opacity: enabled ? 1.0 : 0.5
            onClicked: root.openAgentTerminal()
          }
        }

        PanelSeparator {
          width: parent.width
          foreground: root.popupText
        }

        // Session utilities row: Copy Invite URL, Open Local GM URL, Backup
        // Proportional sizing ensures long localized strings (e.g. Danish) never clip.
        Row {
          id: utilsRow
          width: parent.width
          spacing: Style.space(6)
          readonly property real availWidth: Math.max(0, width - spacing * 2)
          readonly property real totalNatural: Math.max(1, copyBtn.implicitWidth + openBtn.implicitWidth + backupBtn.implicitWidth)
          readonly property real copyWidth: Math.floor(availWidth * (copyBtn.implicitWidth / totalNatural))
          readonly property real openWidth: Math.floor(availWidth * (openBtn.implicitWidth / totalNatural))
          readonly property real backupWidth: Math.max(0, availWidth - copyWidth - openWidth)

          Button {
            id: copyBtn
            width: utilsRow.copyWidth
            iconText: "󰆏"
            text: root.activeOperation === "copy" ? strings.t("action.copyingUrl") : strings.t("action.copyUrl")
            fontSize: Style.font.bodySmall
            iconSize: Style.font.body
            foreground: root.popupText
            bordered: true
            horizontalPadding: Style.space(6)
            verticalPadding: Style.space(5)
            focusable: true
            activeFocusOnTab: visible && enabled
            tooltipText: root.inviteUrl !== ""
              ? Sanitize.neutralizeMarkup(
                Sanitize.formatTemplate(strings.t("tooltip.copyInvite"), [root.inviteUrl]),
                Sanitize.MAX_TOOLTIP_LEN
              )
              : ""
            enabled: root.inviteUrl !== "" && root.activeOperation === ""
            opacity: enabled ? 1.0 : 0.45
            onClicked: root.copyInviteUrl(false)
          }

          Button {
            id: openBtn
            width: utilsRow.openWidth
            iconText: "󰏌"
            text: strings.t("action.openUrl")
            fontSize: Style.font.bodySmall
            iconSize: Style.font.body
            foreground: root.popupText
            bordered: true
            horizontalPadding: Style.space(6)
            verticalPadding: Style.space(5)
            focusable: true
            activeFocusOnTab: visible && enabled
            tooltipText: root.gmUrl !== ""
              ? Sanitize.neutralizeMarkup(
                Sanitize.formatTemplate(strings.t("tooltip.openLocal"), [root.gmUrl]),
                Sanitize.MAX_TOOLTIP_LEN
              )
              : ""
            enabled: root.gmUrl !== "" && root.activeOperation === ""
            opacity: enabled ? 1.0 : 0.45
            onClicked: root.openGmUrl()
          }

          Button {
            id: backupBtn
            width: utilsRow.backupWidth
            iconText: "󰁯"
            text: root.activeOperation === "backup" ? strings.t("action.backingUp") : strings.t("action.backup")
            fontSize: Style.font.bodySmall
            iconSize: Style.font.body
            foreground: root.popupText
            bordered: true
            horizontalPadding: Style.space(6)
            verticalPadding: Style.space(5)
            focusable: true
            activeFocusOnTab: visible && enabled
            enabled: root.activeOperation === ""
            opacity: enabled ? 1.0 : 0.45
            onClicked: root.createBackup()
          }
        }
      }
    }
  }
}
