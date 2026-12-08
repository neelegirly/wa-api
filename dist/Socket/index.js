"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.onPairingCode = exports.onMessageUpdate = exports.onConnecting = exports.onDisconnected = exports.onConnected = exports.onQRUpdated = exports.onMessageReceived = exports.loadSessionsFromStorage = exports.getAllSessionData = exports.getAllManagedSessions = exports.getSessionStatus = exports.getSessionInfo = exports.getSession = exports.getAllSession = exports.deleteSession = exports.resumeSession = exports.stopSession = exports.pauseSession = exports.startSessionWithPairingCode = exports.startWhatsapp = exports.startSession = exports.getUpdateStatus = exports.checkForUpdates = void 0;
const baileys = require("@neelegirly/baileys");
const pino = require("pino");
const path = require("path");
const fs = require("fs");
const Defaults_1 = require("../Defaults");
const save_media_1 = require("../Utils/save-media");
const Error_1 = require("../Error");
const message_status_1 = require("../Utils/message-status");
const credential_save_manager_1 = require("../Utils/credential-save-manager");
const session_paths_1 = require("../Utils/session-paths");
const SESSION_STATUS = Object.freeze({
    NEW: "new",
    STARTING: "starting",
    CONNECTING: "connecting",
    RUNNING: "running",
    PAUSED: "paused",
    STOPPED: "stopped",
    DELETED: "deleted",
    ERROR: "error"
});
const SESSION_REGISTRY_FILE = ".neelegirly-session-registry.json";
const DEFAULT_RETRY_LIMIT = 10;
const RETRY_BASE_DELAY_MS = 1400;
const RETRY_MAX_DELAY_MS = 8000;
// 1.9.0: bis zu +25 % Streuung je Wiederverbindung, damit viele Sitzungen in einem Prozess nach
// einem Netzaussetzer nicht alle im selben Augenblick bei WhatsApp anklopfen.
const RETRY_JITTER_RATIO = 0.25;
// 1.9.0: WA-Web-Version einmal je Prozess holen (mit Zeitgrenze) statt bei jedem Start/Reconnect jeder Sitzung.
const WA_VERSION_CACHE_MS = 10 * 60 * 1000;
// Rueckfallwert (GitHub nicht erreichbar) nur kurz merken, sonst wartet jeder Start/Neuversuch wieder bis zur Zeitgrenze.
const WA_VERSION_FALLBACK_CACHE_MS = 90 * 1000;
const WA_VERSION_FETCH_TIMEOUT_MS = 10000;
const WA_VERSION_OUTDATED_CODE = 405;
const START_ABORTED_CODE = "SESSION_START_ABORTED";
// Ein ersetzter Socket darf noch gepufferte Nachrichten abliefern. Laufende Baileys-Abfragen warten nach end()
// bis defaultQueryTimeoutMs (end() entfernt die close-Listener des WebSockets), daher etwas laenger warten.
const RETIRED_SOCKET_GRACE_MS = ((baileys.DEFAULT_CONNECTION_CONFIG && Number(baileys.DEFAULT_CONNECTION_CONFIG.defaultQueryTimeoutMs)) || 60000) + 10000;
const UPDATE_PANEL_MIN_WIDTH = 72;
const sessions = new Map();
const callback = new Map();
const retryCount = new Map();
const runtimeControls = new Map();
const sessionRegistry = new Map();
let waVersionCache = null;
let waVersionPromise = null;
let registryLoaded = false;
let updateStatusCache = null;
let updateStatusPromise = null;
let updateSummaryPrinted = false;
const UPDATE_NOTIFY_DISABLED = String(process.env.ONIMAI_HIDE_UPDATE_NOTIFY || "0").trim() === "1";
const UPDATE_NOTIFY_PRIMARY_ONLY = String(process.env.ONIMAI_UPDATE_NOTIFY_PRIMARY_ONLY || "1").trim() !== "0";
const UPDATE_NOTIFY_PRIMARY_SESSION = String(process.env.ONIMAI_PM2_BANNER_SESSION || process.env.ONIMAI_PM2_PRIMARY_SESSION || "Onimai_Neele").trim() || "Onimai_Neele";
const shouldLogUpdateSummary = () => {
    if (UPDATE_NOTIFY_DISABLED) {
        return false;
    }
    const currentPm2SessionId = String(process.env.ONIMAI_PM2_SESSION_ID || "").trim();
    if (!currentPm2SessionId) {
        return true;
    }
    if (!UPDATE_NOTIFY_PRIMARY_ONLY) {
        return true;
    }
    return currentPm2SessionId === UPDATE_NOTIFY_PRIMARY_SESSION;
};
const now = () => Date.now();
const normalizeSessionId = (value) => {
    let current = String(value || "").trim();
    if (!current) {
        return "";
    }
    if (typeof session_paths_1.extractSessionIdFromCredentialEntry !== "function") {
        return current;
    }
    while (current) {
        const next = String((0, session_paths_1.extractSessionIdFromCredentialEntry)(current) || "").trim();
        if (!next || next === current) {
            return current;
        }
        current = next;
    }
    return "";
};
const normalizeStatus = (value, fallback = SESSION_STATUS.NEW) => {
    const raw = String(value || "").trim().toLowerCase();
    return Object.values(SESSION_STATUS).includes(raw) ? raw : fallback;
};
const normalizePositiveNumber = (value, fallback) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};
const toTimestamp = (value) => {
    if (value == null || value === "")
        return null;
    const numeric = Number(value);
    if (Number.isFinite(numeric) && numeric > 0) {
        return numeric;
    }
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
};
const toNullableNumber = (value) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
};
const formatShortError = (value) => {
    if (!value)
        return null;
    const text = String(value.message || value || "").trim().replace(/\s+/g, " ");
    return text ? text.slice(0, 320) : null;
};
const safeArrayBrowser = (value) => Array.isArray(value) && value.length === 3
    ? value.map((entry) => String(entry || ""))
    : null;
const safePhoneNumber = (value) => {
    const text = String(value || "").trim();
    return text ? text : null;
};
const getCredentialsRoot = () => {
    const dir = (0, session_paths_1.getCredentialsDir)();
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
    return dir;
};
const getLegacyRegistryPaths = () => getCredentialRootDirectories()
    .filter((dirPath) => dirPath !== getCredentialsRoot())
    .map((dirPath) => path.resolve(dirPath, SESSION_REGISTRY_FILE));
const getRegistryPath = () => path.resolve(getCredentialsRoot(), SESSION_REGISTRY_FILE);
const stableWriteJson = (filePath, payload) => {
    const tempFile = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tempFile, JSON.stringify(payload, null, 2));
    fs.renameSync(tempFile, filePath);
};
const readJsonFile = (filePath) => {
    try {
        return JSON.parse(fs.readFileSync(filePath, "utf8"));
    }
    catch (_error) {
        return null;
    }
};
const readRegistryEntries = (filePath) => {
    const parsed = readJsonFile(filePath);
    return parsed && typeof parsed.sessions === "object" ? parsed.sessions : {};
};
const readPackageMeta = (candidate, fallback = {}) => {
    try {
        return require(candidate);
    }
    catch (_error) {
        return fallback;
    }
};
const WA_API_META = readPackageMeta("../../package.json", {
    name: "@neelegirly/wa-api",
    version: process.env.npm_package_version || "0.0.0"
});
const CURRENT_WA_API_VERSION = String(WA_API_META.version || process.env.npm_package_version || "0.0.0").trim() || "0.0.0";
const WA_API_PACKAGE_NAME = String(WA_API_META.name || "@neelegirly/wa-api").trim() || "@neelegirly/wa-api";
const resolveBaileysPackageMeta = () => {
    const pkg = readPackageMeta("@neelegirly/baileys/package.json", { name: "@neelegirly/baileys", version: null });
    return {
        packageName: String(pkg.name || "@neelegirly/baileys").trim() || "@neelegirly/baileys",
        version: String(pkg.version || "").trim() || null
    };
};
// Honest WhatsApp-Web baseline the fork ships/handshakes with (e.g. "2.3000.1035194821").
const resolveWaWebBaseline = () => {
    const meta = readPackageMeta("@neelegirly/baileys/lib/Defaults/baileys-version.json", null);
    const version = meta && Array.isArray(meta.version) ? meta.version : null;
    return version ? version.join(".") : null;
};
const getCredentialRootDirectories = () => {
    try {
        const dirs = typeof session_paths_1.getCredentialRootDirectories === "function"
            ? (0, session_paths_1.getCredentialRootDirectories)()
            : [(0, session_paths_1.getCredentialsDir)()];
        return Array.from(new Set((Array.isArray(dirs) ? dirs : [(0, session_paths_1.getCredentialsDir)()])
            .map((dirPath) => path.resolve(String(dirPath || "").trim()))
            .filter(Boolean)));
    }
    catch (_error) {
        return [(0, session_paths_1.getCredentialsDir)()];
    }
};
const buildPm2Name = (sessionId) => normalizeSessionId(sessionId).replace(/\s+/g, "_") || "neelegirly-session";
const normalizePm2Name = (value, fallbackSessionId) => {
    const raw = String(value || "").trim();
    if (!raw) {
        return buildPm2Name(fallbackSessionId);
    }
    const normalized = normalizeSessionId(raw);
    return normalized && normalized !== raw ? buildPm2Name(normalized) : raw;
};
const hasCredentialFiles = (credentialDirectory) => {
    try {
        // OniSelf SQLite Patch: also accept sibling <sessionId>.db file.
        // resolveCredentialDirectory returns "<root>/<sessionId><suffix>" (e.g.
        // "/sessions_neelegirly/OniSelf_neelegirly.json"). The SQLite backend
        // stores the entire session as "<root>/<sessionId>.db" instead.
        try {
            const __parts = require("path").parse(credentialDirectory);
            const __dbPath = require("path").join(__parts.dir, __parts.name + ".db");
            if (fs.existsSync(__dbPath) && fs.statSync(__dbPath).size > 1024) {
                return true;
            }
        } catch (_) { /* fall through to legacy check */ }

        // OniSelf SQLite central DB check: check if the session is recorded in sessionStore.db
        try {
            const __parts = require("path").parse(credentialDirectory);
            const __centralDbPath = require("path").join(__parts.dir, 'sessionStore.db');
            if (fs.existsSync(__centralDbPath)) {
                const Database = require('better-sqlite3');
                const db = new Database(__centralDbPath, { readonly: true });
                try {
                    const sessionId = __parts.name;
                    const SUFFIX = '_neelegirly';
                    const candidates = sessionId.endsWith(SUFFIX)
                        ? [sessionId, sessionId.slice(0, -SUFFIX.length)]
                        : [sessionId, sessionId + SUFFIX];
                    const stmt = db.prepare('SELECT creds FROM session_store WHERE sessionId = ?');
                    for (const c of candidates) {
                        const row = stmt.get(c);
                        if (row && row.creds) {
                            const creds = JSON.parse(row.creds);
                            if (creds && creds.me && creds.me.id) {
                                return true;
                            }
                        }
                    }
                } finally {
                    db.close();
                }
            }
        } catch (_) {}

        return fs.existsSync(credentialDirectory)
            && fs.lstatSync(credentialDirectory).isDirectory()
            && fs.readdirSync(credentialDirectory).length > 0;
    }
    catch (_error) {
        return false;
    }
};
const createLogger = () => {
    const factory = typeof pino === "function" ? pino : pino.default;
    return factory({ level: "silent" });
};
const createSocketAuthState = (state, logger) => ({
    creds: state === null || state === void 0 ? void 0 : state.creds,
    keys: (0, baileys.makeCacheableSignalKeyStore)(state.keys, logger)
});
const sanitizeStartMethod = (value) => {
    const raw = String(value || "").trim().toLowerCase();
    return raw === "pairing" || raw === "code" ? "pairing" : "qr";
};
const buildSessionRecord = (sessionId, seed = {}) => {
    const id = normalizeSessionId(sessionId || seed.id);
    if (!id) {
        throw new Error_1.WhatsappError(Defaults_1.Messages.paremetersRequired("sessionId"));
    }
    const credentialDirectory = (0, session_paths_1.resolveCredentialDirectory)(id, { migrateLegacy: true });
    const hasCredentials = hasCredentialFiles(credentialDirectory);
    let status = normalizeStatus(seed.status, hasCredentials ? SESSION_STATUS.STOPPED : SESSION_STATUS.NEW);
    if (status === SESSION_STATUS.DELETED && hasCredentials) {
        status = SESSION_STATUS.STOPPED;
    }
    let desiredState = normalizeStatus(seed.desiredState, hasCredentials ? SESSION_STATUS.RUNNING : SESSION_STATUS.STOPPED);
    if ((status === SESSION_STATUS.PAUSED || status === SESSION_STATUS.STOPPED) && seed.desiredState == null) {
        desiredState = status;
    }
    if (status === SESSION_STATUS.DELETED) {
        desiredState = SESSION_STATUS.DELETED;
    }
    return {
        id,
        status,
        desiredState,
        autoStart: seed.autoStart !== false,
        printQR: Boolean(seed.printQR),
        method: sanitizeStartMethod(seed.method || (seed.phoneNumber ? "pairing" : "qr")),
        credentialDirectory,
        credentialDirectoryName: path.basename(credentialDirectory),
        hasCredentials,
        phoneNumber: safePhoneNumber(seed.phoneNumber),
        pm2Name: normalizePm2Name(seed.pm2Name, id),
        createdAt: toTimestamp(seed.createdAt) || now(),
        updatedAt: toTimestamp(seed.updatedAt) || now(),
        lastStartedAt: toTimestamp(seed.lastStartedAt),
        lastConnectedAt: toTimestamp(seed.lastConnectedAt),
        lastDisconnectedAt: toTimestamp(seed.lastDisconnectedAt),
        lastPausedAt: toTimestamp(seed.lastPausedAt),
        lastStoppedAt: toTimestamp(seed.lastStoppedAt),
        lastDeletedAt: toTimestamp(seed.lastDeletedAt),
        lastPairingCodeAt: toTimestamp(seed.lastPairingCodeAt),
        lastError: formatShortError(seed.lastError),
        lastDisconnectCode: toNullableNumber(seed.lastDisconnectCode),
        runtimeOnline: false,
        retryCount: normalizePositiveNumber(seed.retryCount, 0),
        retryLimit: normalizePositiveNumber(seed.retryLimit, DEFAULT_RETRY_LIMIT),
        browser: safeArrayBrowser(seed.browser)
    };
};
const serializeRecord = (record) => ({
    id: record.id,
    status: record.status,
    desiredState: record.desiredState,
    autoStart: record.autoStart,
    printQR: record.printQR,
    method: record.method,
    phoneNumber: record.phoneNumber,
    pm2Name: record.pm2Name,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    lastStartedAt: record.lastStartedAt,
    lastConnectedAt: record.lastConnectedAt,
    lastDisconnectedAt: record.lastDisconnectedAt,
    lastPausedAt: record.lastPausedAt,
    lastStoppedAt: record.lastStoppedAt,
    lastDeletedAt: record.lastDeletedAt,
    lastPairingCodeAt: record.lastPairingCodeAt,
    lastError: record.lastError,
    lastDisconnectCode: record.lastDisconnectCode,
    retryCount: record.retryCount,
    retryLimit: record.retryLimit,
    browser: record.browser
});
const persistRegistry = () => {
    if (!registryLoaded) {
        return;
    }
    const entries = {};
    for (const [sessionId, record] of Array.from(sessionRegistry.entries()).sort((left, right) => left[0].localeCompare(right[0]))) {
        entries[sessionId] = serializeRecord(record);
    }
    stableWriteJson(getRegistryPath(), {
        version: 2,
        updatedAt: new Date().toISOString(),
        sessions: entries
    });
};
const ensureRegistryLoaded = () => {
    if (registryLoaded) {
        return;
    }
    registryLoaded = true;
    const registryPaths = Array.from(new Set([...getLegacyRegistryPaths(), getRegistryPath()]));
    for (const registryPath of registryPaths) {
        const entries = readRegistryEntries(registryPath);
        for (const [sessionId, record] of Object.entries(entries || {})) {
            try {
                const normalizedId = normalizeSessionId(sessionId || (record === null || record === void 0 ? void 0 : record.id));
                if (!normalizedId) {
                    continue;
                }
                const previous = sessionRegistry.get(normalizedId) || {};
                sessionRegistry.set(normalizedId, buildSessionRecord(normalizedId, Object.assign(Object.assign(Object.assign({}, previous), record), { id: normalizedId })));
            }
            catch (_error) { }
        }
    }
    for (const sessionId of (0, session_paths_1.listStoredSessionIds)()) {
        if (!sessionRegistry.has(sessionId)) {
            sessionRegistry.set(sessionId, buildSessionRecord(sessionId, {
                status: SESSION_STATUS.STOPPED,
                desiredState: SESSION_STATUS.RUNNING,
                autoStart: true
            }));
        }
    }
    persistRegistry();
};
const upsertSessionRecord = (sessionId, patch = {}, options = {}) => {
    ensureRegistryLoaded();
    const id = normalizeSessionId(sessionId);
    const existing = sessionRegistry.get(id);
    const next = buildSessionRecord(id, Object.assign(Object.assign({}, existing), patch));
    sessionRegistry.set(id, next);
    if (options.persist !== false) {
        persistRegistry();
    }
    return next;
};
const getStoredSessionRecord = (sessionId) => {
    ensureRegistryLoaded();
    const id = normalizeSessionId(sessionId);
    if (!id) {
        return null;
    }
    const existing = sessionRegistry.get(id);
    if (existing) {
        const refreshed = buildSessionRecord(id, existing);
        sessionRegistry.set(id, refreshed);
        return refreshed;
    }
    const hasCredentials = hasCredentialFiles((0, session_paths_1.resolveCredentialDirectory)(id, { migrateLegacy: true }));
    if (hasCredentials || sessions.has(id)) {
        return upsertSessionRecord(id, {
            status: sessions.has(id) ? SESSION_STATUS.RUNNING : SESSION_STATUS.STOPPED,
            desiredState: SESSION_STATUS.RUNNING
        });
    }
    return null;
};
const removeSessionRecord = (sessionId) => {
    ensureRegistryLoaded();
    sessionRegistry.delete(normalizeSessionId(sessionId));
    persistRegistry();
};
const buildSessionInfo = (record) => {
    if (!record) {
        return null;
    }
    const refreshed = buildSessionRecord(record.id, record);
    refreshed.runtimeOnline = sessions.has(refreshed.id);
    refreshed.retryCount = retryCount.get(refreshed.id) || refreshed.retryCount || 0;
    sessionRegistry.set(refreshed.id, refreshed);
    return {
        id: refreshed.id,
        status: refreshed.status,
        desiredState: refreshed.desiredState,
        autoStart: refreshed.autoStart,
        printQR: refreshed.printQR,
        hasCredentials: refreshed.hasCredentials,
        runtimeOnline: refreshed.runtimeOnline,
        retryCount: refreshed.retryCount,
        method: refreshed.method,
        credentialDirectory: refreshed.credentialDirectory,
        credentialDirectoryName: refreshed.credentialDirectoryName,
        phoneNumber: refreshed.phoneNumber,
        pm2Name: refreshed.pm2Name,
        createdAt: refreshed.createdAt,
        updatedAt: refreshed.updatedAt,
        lastStartedAt: refreshed.lastStartedAt,
        lastConnectedAt: refreshed.lastConnectedAt,
        lastDisconnectedAt: refreshed.lastDisconnectedAt,
        lastPausedAt: refreshed.lastPausedAt,
        lastStoppedAt: refreshed.lastStoppedAt,
        lastDeletedAt: refreshed.lastDeletedAt,
        lastPairingCodeAt: refreshed.lastPairingCodeAt,
        lastError: refreshed.lastError,
        lastDisconnectCode: refreshed.lastDisconnectCode
    };
};
const getCallbackListeners = (key) => {
    const entry = callback.get(key);
    if (typeof entry === "function") {
        return [entry];
    }
    if (Array.isArray(entry)) {
        return entry.filter((listener) => typeof listener === "function");
    }
    return [];
};
const registerCallbackListener = (key, listener) => {
    if (typeof listener !== "function") {
        return;
    }
    const listeners = getCallbackListeners(key);
    if (listeners.includes(listener)) {
        callback.set(key, listeners);
        return;
    }
    listeners.push(listener);
    callback.set(key, listeners);
};
const hasCallbackListeners = (key) => getCallbackListeners(key).length > 0;
const invokeCallback = async (key, ...args) => {
    const listeners = getCallbackListeners(key);
    if (!listeners.length) {
        return;
    }
    for (const listener of listeners) {
        try {
            await Promise.resolve(listener(...args));
        }
        catch (error) {
            console.warn(`[wa-api] callback ${String(key || "unknown")} failed:`, error === null || error === void 0 ? void 0 : error.message || error);
        }
    }
};
const padPanelLine = (value, width) => `│ ${String(value || "").padEnd(width, " ")} │`;
const printPanel = (title, rows = []) => {
    const safeRows = rows.filter(Boolean).map((row) => String(row));
    const width = Math.max(UPDATE_PANEL_MIN_WIDTH, title.length, ...safeRows.map((row) => row.length));
    console.log(`╭${"─".repeat(width + 2)}╮`);
    console.log(padPanelLine(title, width));
    if (safeRows.length) {
        console.log(`├${"─".repeat(width + 2)}┤`);
        for (const row of safeRows) {
            console.log(padPanelLine(row, width));
        }
    }
    console.log(`╰${"─".repeat(width + 2)}╯`);
};
// Upstream-Grundlage getrennt von den eigenen Versionsnummern (Neelegirly-Versionen sind unabhängig)
const NEELEGIRLY_UPSTREAM_BASELINE = "WhiskeySockets Baileys 7.1.1 (Sicherheit 7.0.2) · libsignal 6.0.1";
const resolveLibsignalVersion = () => {
    // libsignal liegt bei baileys (ggf. verschachtelt) — von baileys aus auflösen
    try {
        const baileysDir = path.dirname(require.resolve("@neelegirly/baileys/package.json"));
        const file = require.resolve("@neelegirly/libsignal/package.json", { paths: [baileysDir] });
        return String(require(file).version || "").trim() || null;
    }
    catch (_error) {
        const meta = readPackageMeta("@neelegirly/libsignal/package.json", null);
        return meta && meta.version ? String(meta.version).trim() : null;
    }
};
const bannerUsesColor = (stream = process.stdout) => {
    if ("NO_COLOR" in process.env) {
        return false;
    }
    if (process.env.FORCE_COLOR && process.env.FORCE_COLOR !== "0") {
        return true;
    }
    return Boolean(stream && stream.isTTY);
};
const updateLabel = (info) => {
    if (!info) {
        return "nicht erreichbar";
    }
    return info.hasUpdate ? `Update ${info.latest} verfügbar` : "aktuell";
};
/**
 * Start-Banner „NEELEGIRLY ULTRA“: nur echte Laufzeitwerte (installierte Versionen, WhatsApp-Web-Version,
 * Registry-Stand), nie Zugangsdaten, Sitzungsschlüssel oder Kontodaten. Ohne Farbe bei NO_COLOR bzw. ohne TTY.
 */
const formatUltraBanner = (snapshot, { color = false, connection = null } = {}) => {
    const pink = (t) => (color ? `\u001b[38;5;218m${t}\u001b[0m` : t);
    const lav = (t) => (color ? `\u001b[38;5;183m${t}\u001b[0m` : t);
    const line = lav("━".repeat(34));
    const baileysMeta = resolveBaileysPackageMeta();
    const waWeb = resolveWaWebBaseline();
    const waApiUpdate = snapshot && snapshot.waApi;
    const baileysUpdate = snapshot && snapshot.baileys;
    const updates = [];
    if (waApiUpdate && waApiUpdate.hasUpdate) {
        updates.push(`wa-api ${waApiUpdate.latest}`);
    }
    if (baileysUpdate && baileysUpdate.hasUpdate) {
        updates.push(`baileys ${baileysUpdate.latest}`);
    }
    const updateText = !snapshot || (!waApiUpdate && !baileysUpdate)
        ? "Registry nicht erreichbar"
        : updates.length
            ? `🆕 verfügbar: ${updates.join(", ")}`
            : `✅ ${updateLabel(waApiUpdate || baileysUpdate)}`;
    return [
        pink("🌸 NEELEGIRLY ULTRA DEVELOPMENT ♡"),
        line,
        `Baileys:      ${baileysMeta.version || "nicht gefunden"}`,
        `Libsignal:    ${resolveLibsignalVersion() || "nicht gefunden"}`,
        `WA-API:       ${CURRENT_WA_API_VERSION}`,
        `Upstream:     ${NEELEGIRLY_UPSTREAM_BASELINE}`,
        `WhatsApp Web: ${waWeb || "unbekannt"}`,
        connection ? `Connection:   ${connection}` : null,
        `Update:       ${updateText}`,
        line,
        "Developed and maintained by Neele",
        "Powered by Onimai · https://onimai.eu"
    ].filter(Boolean).join("\n");
};
exports.formatUltraBanner = formatUltraBanner;
const applyQrBrandContext = (snapshot) => {
    var _a, _b;
    process.env.NEELEGIRLY_WRAPPER_PACKAGE = WA_API_PACKAGE_NAME;
    process.env.NEELEGIRLY_WRAPPER_VERSION = CURRENT_WA_API_VERSION;
    const wrapperLatest = (snapshot === null || snapshot === void 0 ? void 0 : snapshot.waApi) && snapshot.waApi.hasUpdate
        ? ((_b = (_a = snapshot.waApi) === null || _a === void 0 ? void 0 : _a.latest) !== null && _b !== void 0 ? _b : "")
        : "";
    process.env.NEELEGIRLY_WRAPPER_LATEST = wrapperLatest;
    process.env.NEELEGIRLY_WRAPPER_UPDATE = wrapperLatest;
    process.env.NEELEGIRLY_WRAPPER_UPDATE_STATE = snapshot === null || snapshot === void 0 ? void 0 : snapshot.waApi ? (snapshot.waApi.hasUpdate ? "update-available" : "up-to-date") : "unknown";
    const baileysMeta = resolveBaileysPackageMeta();
    process.env.NEELEGIRLY_BAILEYS_VERSION = baileysMeta.version || "";
    process.env.NEELEGIRLY_BAILEYS_LATEST = (snapshot === null || snapshot === void 0 ? void 0 : snapshot.baileys) ? snapshot.baileys.latest : (baileysMeta.version || "");
    process.env.NEELEGIRLY_BAILEYS_UPDATE_STATE = snapshot === null || snapshot === void 0 ? void 0 : snapshot.baileys ? (snapshot.baileys.hasUpdate ? "update-available" : "up-to-date") : "unknown";
};
const summarizeUpdate = (label, info) => {
    if (!info) {
        return `⚪ ${label}: Update-Status derzeit nicht erreichbar`;
    }
    const state = info.hasUpdate ? "🆕 Update verfügbar" : "✅ Up to date";
    return `${state} · ${label} · installiert ${info.current} · latest ${info.latest}`;
};
const resolveOwnPackageUpdate = async () => {
    if (typeof baileys.checkNpmVersion !== "function") {
        return null;
    }
    const info = await baileys.checkNpmVersion(WA_API_PACKAGE_NAME, CURRENT_WA_API_VERSION, {
        githubRepo: "neelegirly/wa-api",
        timeoutMs: 5000
    });
    return info
        ? {
            packageName: WA_API_PACKAGE_NAME,
            current: info.current,
            latest: info.latest,
            hasUpdate: info.hasUpdate,
            source: info.source
        }
        : null;
};
const resolveBaileysPackageUpdate = async () => {
    const meta = resolveBaileysPackageMeta();
    if (!meta.version || typeof baileys.checkNpmVersion !== "function") {
        return meta.version
            ? {
                packageName: meta.packageName,
                current: meta.version,
                latest: meta.version,
                hasUpdate: false
            }
            : null;
    }
    const info = await baileys.checkNpmVersion(meta.packageName, meta.version, {
        githubRepo: "neelegirly/baileys",
        timeoutMs: 5000
    });
    return info
        ? {
            packageName: meta.packageName,
            current: info.current,
            latest: info.latest,
            hasUpdate: info.hasUpdate,
            source: info.source
        }
        : {
            packageName: meta.packageName,
            current: meta.version,
            latest: meta.version,
            hasUpdate: false
        };
};
const checkForUpdates = async ({ force = false } = {}) => {
    if (force) {
        updateStatusCache = null;
        updateStatusPromise = null;
        updateSummaryPrinted = false;
    }
    if (updateStatusCache) {
        return updateStatusCache;
    }
    if (updateStatusPromise) {
        return updateStatusPromise;
    }
    updateStatusPromise = Promise.all([resolveOwnPackageUpdate(), resolveBaileysPackageUpdate()])
        .then(([waApi, baileysInfo]) => {
        updateStatusCache = {
            checkedAt: now(),
            waApi,
            baileys: baileysInfo
        };
        applyQrBrandContext(updateStatusCache);
        return updateStatusCache;
    })
        .catch(() => {
        updateStatusCache = {
            checkedAt: now(),
            waApi: null,
            baileys: null
        };
        applyQrBrandContext(updateStatusCache);
        return updateStatusCache;
    })
        .finally(() => {
        updateStatusPromise = null;
    });
    return updateStatusPromise;
};
exports.checkForUpdates = checkForUpdates;
const getUpdateStatus = () => updateStatusCache;
exports.getUpdateStatus = getUpdateStatus;
const logUpdateSummaryOnce = async () => {
    if (updateSummaryPrinted) {
        return;
    }
    if (!shouldLogUpdateSummary()) {
        updateSummaryPrinted = true;
        return;
    }
    updateSummaryPrinted = true;
    const snapshot = await (0, exports.checkForUpdates)().catch(() => null);
    if (!snapshot) {
        return;
    }
    // NEELEGIRLY_BANNER=klassisch zeigt das alte Update-Panel
    if (String(process.env.NEELEGIRLY_BANNER || "").trim().toLowerCase() === "klassisch") {
        const waWebBaseline = resolveWaWebBaseline();
        printPanel("🌸 Neelegirly Update Notify", [
            summarizeUpdate(WA_API_PACKAGE_NAME, snapshot.waApi),
            summarizeUpdate("@neelegirly/baileys", snapshot.baileys),
            waWebBaseline
                ? `🌐 WhatsApp-Web-Baseline ${waWebBaseline} · Baileys-kompatibel · QR/Pair self-healing`
                : null
        ]);
        return;
    }
    console.log(formatUltraBanner(snapshot, { color: bannerUsesColor(process.stdout) }));
};
const normalizeStartOptions = (record, options = {}) => ({
    printQR: typeof options.printQR === "boolean" ? options.printQR : Boolean(record === null || record === void 0 ? void 0 : record.printQR),
    autoStart: typeof options.autoStart === "boolean" ? options.autoStart : !(record && record.autoStart === false),
    retryLimit: normalizePositiveNumber(options.retryLimit, normalizePositiveNumber(record === null || record === void 0 ? void 0 : record.retryLimit, DEFAULT_RETRY_LIMIT)),
    phoneNumber: safePhoneNumber(options.phoneNumber || (record === null || record === void 0 ? void 0 : record.phoneNumber)),
    pairingKey: safePhoneNumber(options.pairingKey),
    browser: safeArrayBrowser(options.browser || (record === null || record === void 0 ? void 0 : record.browser)),
    method: sanitizeStartMethod(options.method || (record === null || record === void 0 ? void 0 : record.method))
});
const removeCredentialArtifacts = (sessionId) => {
    const id = normalizeSessionId(sessionId);
    if (!id) {
        return;
    }
    const credentialDirs = getCredentialRootDirectories()
        .flatMap((rootDir) => (0, session_paths_1.getCredentialSuffixes)()
        .map((suffix) => path.resolve(rootDir, (0, session_paths_1.buildCredentialDirectoryName)(id, suffix))));
    for (const dirPath of Array.from(new Set(credentialDirs))) {
        try {
            if (fs.existsSync(dirPath)) {
                fs.rmSync(dirPath, { recursive: true, force: true });
            }
        }
        catch (_error) { }
    }
};
const clearRetryTimer = (control) => {
    if (control && control.retryTimer) {
        clearTimeout(control.retryTimer);
        control.retryTimer = null;
    }
};
const clearPairingTimer = (control) => {
    if (control && control.pairingTimer) {
        clearTimeout(control.pairingTimer);
        control.pairingTimer = null;
    }
};
const isSocketBuffering = (sock) => {
    try {
        return Boolean(sock && sock.ev && typeof sock.ev.isBuffering === "function" && sock.ev.isBuffering());
    }
    catch (_error) {
        return false;
    }
};
const finishSubscription = (subscription) => {
    if (!subscription || subscription.finished) {
        return;
    }
    subscription.finished = true;
    subscription.retired = true;
    if (subscription.graceTimer) {
        clearTimeout(subscription.graceTimer);
        subscription.graceTimer = null;
    }
    const unsubscribe = subscription.unsubscribe;
    subscription.unsubscribe = null;
    if (typeof unsubscribe === "function") {
        try {
            unsubscribe();
        }
        catch (_error) { }
    }
};
// 1.9.0: Baileys quittiert eingehende Nachrichten, BEVOR messages.upsert aus dem Ereignis-Puffer kommt. Wird der
// Handler eines abgebrochenen Sockets sofort abgemeldet, gehen noch gepufferte Nachrichten verloren. Darum:
// Socket als ersetzt markieren (connection.update/creds.update werden ab jetzt ignoriert), Nachrichten aber weiter
// zustellen, bis der Puffer leer ist oder die Schonfrist ablaeuft – erst dann abmelden.
const retireSubscription = (subscription) => {
    if (!subscription || subscription.finished) {
        return;
    }
    subscription.retired = true;
    if (!isSocketBuffering(subscription.sock)) {
        finishSubscription(subscription);
        return;
    }
    if (!subscription.graceTimer) {
        subscription.graceTimer = setTimeout(() => finishSubscription(subscription), RETIRED_SOCKET_GRACE_MS);
        if (typeof subscription.graceTimer.unref === "function") {
            subscription.graceTimer.unref();
        }
    }
};
const unsubscribeSocketEvents = (control) => {
    if (control && control.subscription) {
        retireSubscription(control.subscription);
    }
};
// Ist `control` noch die aktuelle Laufzeit dieser Sitzung? Spaete Ereignisse eines alten Sockets
// (z. B. das "close" nach stopSession + sofortigem Neustart) duerfen die neue Laufzeit nicht anfassen.
const isActiveControl = (sessionId, control) => Boolean(control) && !control.detached && runtimeControls.get(sessionId) === control;
// 1.9.0: raeumt nur die eigene Laufzeit ab (Timer, Listener, Map-Eintraege), nie die einer neueren.
const detachRuntimeState = (sessionId, control) => {
    if (!control) {
        runtimeControls.delete(sessionId);
        sessions.delete(sessionId);
        return;
    }
    clearRetryTimer(control);
    clearPairingTimer(control);
    unsubscribeSocketEvents(control);
    control.detached = true;
    control.starting = false;
    if (runtimeControls.get(sessionId) === control) {
        runtimeControls.delete(sessionId);
    }
    if (control.sock && sessions.get(sessionId) === control.sock) {
        sessions.delete(sessionId);
    }
};
// Socket ist zu, die Laufzeit wartet aber auf die naechste Wiederverbindung: die Steuerung bleibt
// registriert, damit stop/pause/delete/start den Backoff-Timer finden und abbrechen koennen.
const releaseSocketForRetry = (sessionId, control) => {
    clearPairingTimer(control);
    unsubscribeSocketEvents(control);
    if (control.sock && sessions.get(sessionId) === control.sock) {
        sessions.delete(sessionId);
    }
    control.sock = null;
};
const computeRetryDelay = (attempts, random = Math.random) => {
    const base = Math.min(RETRY_MAX_DELAY_MS, RETRY_BASE_DELAY_MS * Math.max(1, attempts));
    const roll = Number(random());
    const jitter = Number.isFinite(roll) && roll > 0 ? Math.min(roll, 1) * RETRY_JITTER_RATIO : 0;
    return Math.round(base * (1 + jitter));
};
const createStartAbortedError = (sessionId) => {
    const error = new Error_1.WhatsappError(`Session ${sessionId} was stopped while starting`);
    error.code = START_ABORTED_CODE;
    return error;
};
const isStartAbortedError = (error) => Boolean(error) && error.code === START_ABORTED_CODE;
// WhatsApp-Web-Version aus zwei Quellen (1.9.2). Der Pin im Original-Baileys-Repo (fetchLatestBaileysVersion) hinkt
// WhatsApp manchmal hinterher: Dann endet jede Verbindung mit 405, und das Neuholen nach 405 liefert wieder dieselbe
// veraltete Version — eine Endlosschleife (so am 01.12.2026 bei allen Sitzungen). Deshalb wird zusätzlich die
// Version abgefragt, die WhatsApp Web selbst ausliefert (fetchLatestWaWebVersion, sw.js). Online geholte Werte gehen
// vor eingebauten Rückfallwerten (isLatest === false), darunter gewinnt die neueste. Fällt eine Quelle aus, gilt die
// andere; ältere Baileys ohne fetchLatestWaWebVersion fragen nur den Pin.
// 1.9.3: Meldet fetchLatestBaileysVersion ein Feld `quelle` (Versionswächter ab @neelegirly/baileys 2.3.2), hat
// Baileys beide Quellen schon selbst gefragt; dann gilt sein Ergebnis allein (eine sw.js-Abfrage je Auflösung).
const compareWaVersions = (a, b) => {
    for (let i = 0; i < 3; i += 1) {
        const d = (Number(a && a[i]) || 0) - (Number(b && b[i]) || 0);
        if (d) {
            return d;
        }
    }
    return 0;
};
const pickNewestWaVersion = async () => {
    const ask = (fn) => (typeof fn === "function"
        ? Promise.resolve().then(() => fn({ timeout: WA_VERSION_FETCH_TIMEOUT_MS })).catch(() => null)
        : Promise.resolve(null));
    const isValid = (r) => Boolean(r) && Array.isArray(r.version) && r.version.length === 3;
    const pin = await ask(baileys.fetchLatestBaileysVersion);
    // 1.9.3: Ab @neelegirly/baileys 2.3.2 fragt fetchLatestBaileysVersion selbst WhatsApp Web (sw.js) und den Pin,
    // verwirft unplausible Werte, liefert nie eine ältere als die mitgelieferte Version und meldet `quelle`. Dann
    // ist eine zweite sw.js-Abfrage überflüssig — und würde die Plausibilitätsprüfung von Baileys umgehen.
    if (isValid(pin) && typeof pin.quelle === "string") {
        return pin;
    }
    const results = [pin, await ask(baileys.fetchLatestWaWebVersion)];
    const valid = results.filter(isValid);
    if (!valid.length) {
        // Beide Abfragen ohne verwertbares Ergebnis: die Version, die Baileys mitbringt (baileys-version.json),
        // als Rückfallwert (isLatest false → nur 90 s gemerkt). Fehlt auch sie, klar scheitern statt mit
        // `version: undefined` einen kaputten Socket zu bauen.
        const baseline = resolveWaWebBaseline();
        const version = baseline ? baseline.split(".").map(Number) : [];
        if (version.length === 3 && version.every(Number.isFinite)) {
            return { version, isLatest: false };
        }
        throw new Error("WhatsApp-Web-Version nicht bestimmbar (beide Abfragen gescheitert)");
    }
    const newestFirst = (a, b) => compareWaVersions(b.version, a.version);
    const online = valid.filter((r) => r.isLatest !== false).sort(newestFirst);
    return online.length ? online[0] : valid.sort(newestFirst)[0];
};
const resolveWaVersion = async () => {
    if (waVersionCache && now() - waVersionCache.at < waVersionCache.ttl) {
        return waVersionCache.value;
    }
    if (!waVersionPromise) {
        waVersionPromise = Promise.resolve()
            .then(() => pickNewestWaVersion())
            .then((result) => {
            // Online-Ergebnis 10 min merken, den eingebauten Rueckfallwert nur 90 s (dann neuer Versuch).
            if (result && Array.isArray(result.version)) {
                waVersionCache = {
                    value: result,
                    at: now(),
                    ttl: result.isLatest === false ? WA_VERSION_FALLBACK_CACHE_MS : WA_VERSION_CACHE_MS
                };
            }
            return result;
        })
            .finally(() => {
            waVersionPromise = null;
        });
    }
    return waVersionPromise;
};
const updateLifecycleRecord = (sessionId, patch = {}, options = {}) => {
    const record = upsertSessionRecord(sessionId, Object.assign({ updatedAt: now() }, patch), options);
    return buildSessionInfo(record);
};
const decorateIncomingMessage = (message, sessionId) => {
    if (!message) {
        return null;
    }
    message.sessionId = sessionId;
    message.saveImage = (targetPath) => (0, save_media_1.saveImageHandler)(message, targetPath);
    message.saveVideo = (targetPath) => (0, save_media_1.saveVideoHandler)(message, targetPath);
    message.saveDocument = (targetPath) => (0, save_media_1.saveDocumentHandler)(message, targetPath);
    return message;
};
const scheduleRetry = (sessionId, control) => {
    clearRetryTimer(control);
    const attempts = retryCount.get(sessionId) || 0;
    const delayMs = computeRetryDelay(attempts);
    control.retryTimer = setTimeout(() => {
        control.retryTimer = null;
        if (!isActiveControl(sessionId, control) || control.desiredState !== SESSION_STATUS.RUNNING) {
            return;
        }
        const latest = getStoredSessionRecord(sessionId);
        if (!(latest === null || latest === void 0 ? void 0 : latest.desiredState) || latest.desiredState !== SESSION_STATUS.RUNNING) {
            detachRuntimeState(sessionId, control);
            return;
        }
        openSessionRuntime(sessionId, control.startOptions, control.method, { isRetry: true }).catch((error) => {
            if (isStartAbortedError(error) || sessions.has(sessionId)) {
                return;
            }
            try {
                updateLifecycleRecord(sessionId, {
                    status: SESSION_STATUS.ERROR,
                    desiredState: SESSION_STATUS.RUNNING,
                    lastError: formatShortError(error)
                });
            }
            catch (_error) { }
        });
    }, delayMs);
    return delayMs;
};
const finalizeManualClose = (sessionId, control, targetStatus, code) => {
    const timestamp = now();
    detachRuntimeState(sessionId, control);
    if (runtimeControls.has(sessionId)) {
        // Inzwischen laeuft schon eine neue Laufzeit dieser Sitzung -> deren Zustand nicht ueberschreiben.
        return;
    }
    retryCount.delete(sessionId);
    if (targetStatus === SESSION_STATUS.DELETED) {
        return;
    }
    if (registryLoaded && !sessionRegistry.has(normalizeSessionId(sessionId))) {
        // Zwischen Stopp und spaetem "close" geloescht -> Registry-Eintrag nicht wiederbeleben.
        return;
    }
    const patch = {
        status: targetStatus,
        desiredState: targetStatus,
        runtimeOnline: false,
        lastDisconnectedAt: timestamp,
        lastDisconnectCode: toNullableNumber(code),
        retryCount: 0
    };
    if (targetStatus === SESSION_STATUS.PAUSED) {
        patch.lastPausedAt = timestamp;
    }
    if (targetStatus === SESSION_STATUS.STOPPED) {
        patch.lastStoppedAt = timestamp;
    }
    updateLifecycleRecord(sessionId, patch);
};
const attachSocketEventProcessor = (sessionId, sock, control) => {
    const managedSaveCreds = control.managedSaveCreds;
    const handleConnectionUpdate = async (update) => {
        var _a, _b;
        const connection = update.connection;
        const disconnectCode = (_b = (_a = update.lastDisconnect) === null || _a === void 0 ? void 0 : _a.error) === null || _b === void 0 ? void 0 : _b.output;
        const statusCode = toNullableNumber(disconnectCode === null || disconnectCode === void 0 ? void 0 : disconnectCode.statusCode);
        if (update.qr && isActiveControl(sessionId, control)) {
            updateLifecycleRecord(sessionId, {
                status: SESSION_STATUS.STARTING,
                desiredState: SESSION_STATUS.RUNNING,
                printQR: control.startOptions.printQR
            });
            await invokeCallback(Defaults_1.CALLBACK_KEY.ON_QR, { sessionId, qr: update.qr });
        }
        if (connection === "connecting" && isActiveControl(sessionId, control)) {
            updateLifecycleRecord(sessionId, {
                status: SESSION_STATUS.CONNECTING,
                desiredState: SESSION_STATUS.RUNNING,
                runtimeOnline: false
            });
            await invokeCallback(Defaults_1.CALLBACK_KEY.ON_CONNECTING, sessionId);
        }
        if (connection === "open" && isActiveControl(sessionId, control)) {
            await managedSaveCreds.flush("connection-open");
            retryCount.delete(sessionId);
            updateLifecycleRecord(sessionId, {
                status: SESSION_STATUS.RUNNING,
                desiredState: SESSION_STATUS.RUNNING,
                runtimeOnline: true,
                retryCount: 0,
                lastConnectedAt: now(),
                lastError: null,
                lastDisconnectCode: null
            });
            await invokeCallback(Defaults_1.CALLBACK_KEY.ON_CONNECTED, sessionId);
        }
        if (connection === "close") {
            await managedSaveCreds.flush("connection-close");
            const manualTarget = normalizeStatus(control.desiredState, SESSION_STATUS.RUNNING);
            if (manualTarget !== SESSION_STATUS.RUNNING) {
                finalizeManualClose(sessionId, control, manualTarget, statusCode);
                if (manualTarget !== SESSION_STATUS.DELETED) {
                    await invokeCallback(Defaults_1.CALLBACK_KEY.ON_DISCONNECTED, sessionId);
                }
                return;
            }
            if (!isActiveControl(sessionId, control) || control.sock !== sock) {
                // Close eines Sockets, der schon ersetzt wurde -> nichts mehr zu tun.
                return;
            }
            if (statusCode === WA_VERSION_OUTDATED_CODE) {
                waVersionCache = null;
            }
            const attempts = retryCount.get(sessionId) || 0;
            const canRetry = statusCode !== baileys.DisconnectReason.loggedOut && attempts < normalizePositiveNumber(control.startOptions.retryLimit, DEFAULT_RETRY_LIMIT);
            const lastError = formatShortError((update.lastDisconnect === null || update.lastDisconnect === void 0 ? void 0 : update.lastDisconnect.error) || `disconnect-${statusCode || "unknown"}`);
            if (canRetry) {
                releaseSocketForRetry(sessionId, control);
                retryCount.set(sessionId, attempts + 1);
                updateLifecycleRecord(sessionId, {
                    status: SESSION_STATUS.CONNECTING,
                    desiredState: SESSION_STATUS.RUNNING,
                    runtimeOnline: false,
                    retryCount: attempts + 1,
                    lastDisconnectedAt: now(),
                    lastDisconnectCode: statusCode,
                    lastError
                });
                scheduleRetry(sessionId, control);
                return;
            }
            detachRuntimeState(sessionId, control);
            retryCount.delete(sessionId);
            if (statusCode === baileys.DisconnectReason.loggedOut) {
                removeCredentialArtifacts(sessionId);
                updateLifecycleRecord(sessionId, {
                    status: SESSION_STATUS.DELETED,
                    desiredState: SESSION_STATUS.DELETED,
                    runtimeOnline: false,
                    lastDeletedAt: now(),
                    lastDisconnectedAt: now(),
                    lastDisconnectCode: statusCode,
                    lastError
                });
                removeSessionRecord(sessionId);
            }
            else {
                updateLifecycleRecord(sessionId, {
                    status: SESSION_STATUS.ERROR,
                    desiredState: SESSION_STATUS.RUNNING,
                    runtimeOnline: false,
                    retryCount: 0,
                    lastDisconnectedAt: now(),
                    lastDisconnectCode: statusCode,
                    lastError
                });
            }
            await invokeCallback(Defaults_1.CALLBACK_KEY.ON_DISCONNECTED, sessionId);
        }
    };
    const handleEvents = async (events, retired) => {
        if (!retired) {
            if (events["connection.update"]) {
                await handleConnectionUpdate(events["connection.update"]);
            }
            if (events["creds.update"]) {
                await managedSaveCreds();
            }
        }
        // Nachrichten auch von einem ersetzten Socket noch zustellen (gepufferte, bereits quittierte Nachrichten).
        await handleMessageEvents(events);
    };
    const handleMessageEvents = async (events) => {
        var _a;
        if (events["messages.update"]) {
            const updates = Array.isArray(events["messages.update"]) ? events["messages.update"] : [];
            for (const message of updates) {
                if (!message) {
                    continue;
                }
                await invokeCallback(Defaults_1.CALLBACK_KEY.ON_MESSAGE_UPDATED, sessionId, Object.assign({ sessionId, messageStatus: (0, message_status_1.parseMessageStatusCodeToReadable)((_a = message.update) === null || _a === void 0 ? void 0 : _a.status) }, message));
            }
        }
        if (events["messages.upsert"]) {
            const upsertMessages = Array.isArray(events["messages.upsert"].messages) ? events["messages.upsert"].messages : [];
            for (const rawMessage of upsertMessages) {
                const message = decorateIncomingMessage(rawMessage, sessionId);
                if (!message) {
                    continue;
                }
                message.upsertType = String((events["messages.upsert"] === null || events["messages.upsert"] === void 0 ? void 0 : events["messages.upsert"].type) || "");
                await invokeCallback(Defaults_1.CALLBACK_KEY.ON_MESSAGE_RECEIVED, Object.assign({}, message));
            }
        }
    };
    const subscription = {
        sock,
        unsubscribe: null,
        retired: false,
        finished: false,
        graceTimer: null
    };
    // 1.9.0: Baileys ruft den Handler ohne catch auf. Ein Fehler hier wurde zur unbehandelten
    // Promise-Ablehnung und konnte den ganzen Prozess beenden - samt aller anderen Sitzungen.
    const processEvents = async (events, retired) => {
        try {
            await handleEvents(events || {}, retired);
        }
        catch (error) {
            console.warn(`[wa-api] Ereignis fuer Session ${sessionId} fehlgeschlagen:`, (error === null || error === void 0 ? void 0 : error.message) || error);
            if (!retired && isActiveControl(sessionId, control)) {
                try {
                    updateLifecycleRecord(sessionId, { lastError: formatShortError(error) });
                }
                catch (_error) { }
            }
        }
        finally {
            // Ersetzter Socket: abmelden, sobald sein Puffer nach einem Flush leer ist.
            if (subscription.retired && !subscription.finished && !isSocketBuffering(sock)) {
                finishSubscription(subscription);
            }
        }
    };
    const unsubscribe = sock.ev.process((events) => {
        // Zustand beim EINTREFFEN zaehlt (synchron, vor jedem await): ersetzte Sockets duerfen weder
        // Verbindungsstatus noch Zugangsdaten der aktuellen Laufzeit anfassen.
        const retired = subscription.retired || control.sock !== sock || !isActiveControl(sessionId, control);
        return processEvents(events, retired);
    });
    subscription.unsubscribe = typeof unsubscribe === "function" ? unsubscribe : null;
    control.subscription = subscription;
};
const openSessionRuntime = async (sessionId, options = {}, mode = "qr", runtimeOptions = {}) => {
    const id = normalizeSessionId(sessionId);
    if (!id) {
        throw new Error_1.WhatsappError(Defaults_1.Messages.paremetersRequired("sessionId"));
    }
    if (sessions.has(id)) {
        throw new Error_1.WhatsappError(Defaults_1.Messages.sessionAlreadyExist(id));
    }
    const previousControl = runtimeControls.get(id);
    if (previousControl && previousControl.starting) {
        // 1.9.0: zweiter Start derselben Sitzung, waehrend der erste noch laeuft -> sonst zwei Sockets
        // mit doppelten Listenern fuer eine Sitzung.
        throw new Error_1.WhatsappError(Defaults_1.Messages.sessionAlreadyExist(id));
    }
    if (previousControl) {
        // Wartende Wiederverbindung: Timer anhalten, aber erst nach ERFOLGREICHEM Start abloesen.
        // Scheitert dieser Start, wird sie im catch wiederhergestellt (sonst: kein Socket, kein Neuversuch).
        clearRetryTimer(previousControl);
    }
    const control = {
        sessionId: id,
        desiredState: SESSION_STATUS.RUNNING,
        method: mode,
        startOptions: null,
        managedSaveCreds: null,
        logger: null,
        retryTimer: null,
        pairingTimer: null,
        subscription: null,
        sock: null,
        starting: true,
        detached: false
    };
    runtimeControls.set(id, control);
    const ensureStillStarting = () => {
        if (control.desiredState !== SESSION_STATUS.RUNNING || !isActiveControl(id, control)) {
            throw createStartAbortedError(id);
        }
    };
    let sock;
    let authState;
    let startOptions;
    try {
        await logUpdateSummaryOnce();
        ensureStillStarting();
        const currentRecord = getStoredSessionRecord(id);
        startOptions = normalizeStartOptions(currentRecord, options);
        const logger = createLogger();
        const credentialDirectory = (0, session_paths_1.resolveCredentialDirectory)(id, { create: true, migrateLegacy: true });
        // ╭─ Auth-State (1.8.14) ──────────────────────────────────────────╮
        // │  Standard: baileys' Multi-File-Ablage im Credential-Ordner.     │
        // │  Eigene Ablage optional ueber den Hook                          │
        // │    global.__neelegirlyWa.useAuthState(credentialDirectory, ctx) │
        // │  -> { state, saveCreds }. Bis 1.8.13 stand hier ein fester      │
        // │  Serverpfad (/root/OniSelf/...), der ausserhalb dieses einen    │
        // │  Rechners immer still fehlschlug.                               │
        // ╰────────────────────────────────────────────────────────────────╯
        const __authHooks = (typeof global !== "undefined" && global.__neelegirlyWa) || {};
        if (typeof __authHooks.useAuthState === "function") {
            try {
                authState = await __authHooks.useAuthState(credentialDirectory, { sessionId: id });
            }
            catch (__authErr) {
                console.warn("[wa-api] useAuthState-Hook fehlgeschlagen, nutze Dateiablage:", __authErr && __authErr.message);
                authState = undefined;
            }
        }
        if (!authState || !authState.state || typeof authState.saveCreds !== "function") {
            authState = await baileys.useMultiFileAuthState(credentialDirectory);
        }
        ensureStillStarting();
        if (mode === "pairing" && !authState.state.creds.registered && !startOptions.phoneNumber) {
            if (!hasCredentialFiles(credentialDirectory)) {
                try {
                    fs.rmSync(credentialDirectory, { recursive: true, force: true });
                }
                catch (_error) { }
            }
            throw new Error_1.WhatsappError(Defaults_1.Messages.paremetersRequired("phoneNumber"));
        }
        const managedSaveCreds = (0, credential_save_manager_1.createCredentialSaveManager)(authState.saveCreds, { label: id, logger });
        const latestVersion = await resolveWaVersion();
        ensureStillStarting();
        const shouldPrintQrInTerminal = mode !== "pairing"
            && Boolean(startOptions.printQR)
            && !hasCallbackListeners(Defaults_1.CALLBACK_KEY.ON_QR);
        // ╭─ OniSelf decrypt-retry wiring (Direction A resend + anti-loop) ───────╮
        // │  Reads an OPTIONAL global registered by OniSelf's message-store.      │
        // │  getMessage          → persistent plaintext store; lets Baileys       │
        // │                        re-encrypt + resend on an incoming retry       │
        // │                        receipt (recipient stuck on "Waiting for this  │
        // │                        message"). Default `async()=>undefined` left   │
        // │                        the recipient stuck forever.                   │
        // │  msgRetryCounterCache → ONE shared cache so maxMsgRetryCount actually  │
        // │                        bounds incoming-decrypt retries (no spam loop). │
        // │  cachedGroupMetadata  → group participants for sender-key resends.     │
        // │  If the global is absent (other consumer), all fall back to Baileys   │
        // │  defaults — no regression.                                            │
        // ╰───────────────────────────────────────────────────────────────────────╯
        const __oniHooks = (typeof global !== "undefined" && global.__neelegirlyWa) || {};
        sock = baileys.default({
            version: latestVersion.version,
            printQRInTerminal: shouldPrintQrInTerminal,
            auth: createSocketAuthState(authState.state, logger),
            logger,
            markOnlineOnConnect: false,
            patchMessageBeforeSending: baileys.patchMessageForMdIfRequired,
            browser: startOptions.browser || baileys.Browsers.ubuntu("Chrome"),
            // 1.8.15: nur gesetzte Hooks weiterreichen. `getMessage: undefined` ueberschrieb per
            // Spread den Baileys-Standard (async () => undefined) -> jede Retry-Anfrage endete mit
            // "getMessage is not a function" (Empfaenger: dauerhaft "Warte auf diese Nachricht").
            ...(typeof __oniHooks.getMessage === "function" ? { getMessage: __oniHooks.getMessage } : {}),
            ...(__oniHooks.msgRetryCounterCache ? { msgRetryCounterCache: __oniHooks.msgRetryCounterCache } : {}),
            ...(typeof __oniHooks.cachedGroupMetadata === "function" ? { cachedGroupMetadata: __oniHooks.cachedGroupMetadata } : {}),
            maxMsgRetryCount: 5,
            retryRequestDelayMs: 2000,
            // QR-Lebensdauer + Verbindungs-Timeout optional ueber dieselben Hooks.
            // Baileys gibt nur dem ERSTEN QR-Code 60 s, jedem weiteren 20 s; sind die
            // "refs" aufgebraucht, endet die Verbindung mit "QR refs attempts ended".
            ...(__oniHooks.qrTimeout ? { qrTimeout: __oniHooks.qrTimeout } : {}),
            ...(__oniHooks.connectTimeoutMs ? { connectTimeoutMs: __oniHooks.connectTimeoutMs } : {})
        });
        control.startOptions = startOptions;
        control.managedSaveCreds = managedSaveCreds;
        control.logger = logger;
        control.sock = sock;
        control.starting = false;
        sessions.set(id, sock);
        retryCount.set(id, runtimeOptions.isRetry === true ? (retryCount.get(id) || 0) : 0);
        attachSocketEventProcessor(id, sock, control);
        updateLifecycleRecord(id, {
            status: SESSION_STATUS.STARTING,
            desiredState: SESSION_STATUS.RUNNING,
            autoStart: startOptions.autoStart,
            printQR: startOptions.printQR,
            method: mode,
            browser: startOptions.browser,
            phoneNumber: startOptions.phoneNumber,
            retryLimit: startOptions.retryLimit,
            runtimeOnline: false,
            retryCount: retryCount.get(id) || 0,
            lastStartedAt: now(),
            lastError: null
        });
        if (previousControl) {
            detachRuntimeState(id, previousControl);
        }
    }
    catch (error) {
        if (sock && control.sock === sock) {
            try {
                sock.end(undefined);
            }
            catch (_error) { }
        }
        detachRuntimeState(id, control);
        const restorePrevious = previousControl
            && runtimeOptions.isRetry !== true
            && !isStartAbortedError(error)
            && !previousControl.detached
            && previousControl.desiredState === SESSION_STATUS.RUNNING
            && !runtimeControls.has(id)
            && !sessions.has(id);
        if (restorePrevious) {
            // Manueller Start ist gescheitert -> die vorher wartende Wiederverbindung laeuft weiter.
            runtimeControls.set(id, previousControl);
            scheduleRetry(id, previousControl);
        }
        else if (previousControl) {
            detachRuntimeState(id, previousControl);
        }
        throw error;
    }
    if (mode === "pairing" && startOptions.phoneNumber && !authState.state.creds.registered) {
        control.pairingTimer = setTimeout(async () => {
            control.pairingTimer = null;
            if (control.desiredState !== SESSION_STATUS.RUNNING || !isActiveControl(id, control) || control.sock !== sock) {
                return;
            }
            try {
                const code = await sock.requestPairingCode(startOptions.phoneNumber, startOptions.pairingKey);
                if (!isActiveControl(id, control)) {
                    return;
                }
                updateLifecycleRecord(id, {
                    lastPairingCodeAt: now(),
                    phoneNumber: startOptions.phoneNumber,
                    method: "pairing"
                });
                await invokeCallback(Defaults_1.CALLBACK_KEY.ON_PAIRING_CODE, id, code);
            }
            catch (error) {
                if (!isActiveControl(id, control)) {
                    return;
                }
                try {
                    updateLifecycleRecord(id, {
                        status: SESSION_STATUS.ERROR,
                        desiredState: SESSION_STATUS.RUNNING,
                        lastError: formatShortError(error)
                    });
                }
                catch (_error) { }
            }
        }, 1500);
    }
    return sock;
};
const startSession = async (sessionId = "mysession", options = { printQR: true }) => openSessionRuntime(sessionId, options || {}, sanitizeStartMethod(options === null || options === void 0 ? void 0 : options.method));
exports.startSession = startSession;
exports.startWhatsapp = exports.startSession;
const startSessionWithPairingCode = async (sessionId = "mysession", options = {}) => openSessionRuntime(sessionId, Object.assign(Object.assign({}, options), { method: "pairing" }), "pairing");
exports.startSessionWithPairingCode = startSessionWithPairingCode;
const pauseSession = async (sessionId) => {
    const id = normalizeSessionId(sessionId);
    if (!id) {
        throw new Error_1.WhatsappError(Defaults_1.Messages.paremetersRequired("sessionId"));
    }
    const record = getStoredSessionRecord(id);
    const control = runtimeControls.get(id);
    const sock = sessions.get(id);
    if (!record && !sock && !control) {
        throw new Error_1.WhatsappError(Defaults_1.Messages.sessionNotFound(id));
    }
    if (control) {
        control.desiredState = SESSION_STATUS.PAUSED;
        clearRetryTimer(control);
        await (control.managedSaveCreds === null || control.managedSaveCreds === void 0 ? void 0 : control.managedSaveCreds.flush("manual-pause"));
    }
    if (sock) {
        try {
            sock.end(undefined);
        }
        catch (_error) { }
        try {
            sock.ws && sock.ws.close && sock.ws.close();
        }
        catch (_error) { }
    }
    updateLifecycleRecord(id, {
        status: SESSION_STATUS.PAUSED,
        desiredState: SESSION_STATUS.PAUSED,
        runtimeOnline: false,
        lastPausedAt: now(),
        retryCount: 0,
        lastError: null
    });
    detachRuntimeState(id, control);
    retryCount.delete(id);
    return (0, exports.getSessionInfo)(id);
};
exports.pauseSession = pauseSession;
const stopSession = async (sessionId) => {
    const id = normalizeSessionId(sessionId);
    if (!id) {
        throw new Error_1.WhatsappError(Defaults_1.Messages.paremetersRequired("sessionId"));
    }
    const record = getStoredSessionRecord(id);
    const control = runtimeControls.get(id);
    const sock = sessions.get(id);
    if (!record && !sock && !control) {
        throw new Error_1.WhatsappError(Defaults_1.Messages.sessionNotFound(id));
    }
    if (control) {
        control.desiredState = SESSION_STATUS.STOPPED;
        clearRetryTimer(control);
        await (control.managedSaveCreds === null || control.managedSaveCreds === void 0 ? void 0 : control.managedSaveCreds.flush("manual-stop"));
    }
    if (sock) {
        try {
            sock.end(undefined);
        }
        catch (_error) { }
        try {
            sock.ws && sock.ws.close && sock.ws.close();
        }
        catch (_error) { }
    }
    updateLifecycleRecord(id, {
        status: SESSION_STATUS.STOPPED,
        desiredState: SESSION_STATUS.STOPPED,
        runtimeOnline: false,
        lastStoppedAt: now(),
        retryCount: 0,
        lastError: null
    });
    detachRuntimeState(id, control);
    retryCount.delete(id);
    return (0, exports.getSessionInfo)(id);
};
exports.stopSession = stopSession;
const resumeSession = async (sessionId, options = {}) => {
    const id = normalizeSessionId(sessionId);
    if (!id) {
        throw new Error_1.WhatsappError(Defaults_1.Messages.paremetersRequired("sessionId"));
    }
    const record = getStoredSessionRecord(id);
    if (!(record === null || record === void 0 ? void 0 : record.hasCredentials) && !sessions.has(id)) {
        throw new Error_1.WhatsappError(Defaults_1.Messages.sessionNotFound(id));
    }
    if (sessions.has(id)) {
        return sessions.get(id);
    }
    const mode = sanitizeStartMethod((options === null || options === void 0 ? void 0 : options.method) || (record === null || record === void 0 ? void 0 : record.method));
    return openSessionRuntime(id, Object.assign(Object.assign({}, record), options), mode);
};
exports.resumeSession = resumeSession;
const deleteSession = async (sessionId) => {
    const id = normalizeSessionId(sessionId);
    if (!id) {
        throw new Error_1.WhatsappError(Defaults_1.Messages.paremetersRequired("sessionId"));
    }
    const control = runtimeControls.get(id);
    const sock = sessions.get(id);
    if (control) {
        control.desiredState = SESSION_STATUS.DELETED;
        clearRetryTimer(control);
        await (control.managedSaveCreds === null || control.managedSaveCreds === void 0 ? void 0 : control.managedSaveCreds.flush("manual-delete"));
    }
    if (sock) {
        try {
            await (sock.logout === null || sock.logout === void 0 ? void 0 : sock.logout());
        }
        catch (_error) { }
        try {
            sock.end(undefined);
        }
        catch (_error) { }
        try {
            sock.ws && sock.ws.close && sock.ws.close();
        }
        catch (_error) { }
    }
    detachRuntimeState(id, control);
    retryCount.delete(id);
    removeCredentialArtifacts(id);
    removeSessionRecord(id);
};
exports.deleteSession = deleteSession;
const getAllSession = () => Array.from(sessions.keys());
exports.getAllSession = getAllSession;
const getSession = (key) => sessions.get(normalizeSessionId(key));
exports.getSession = getSession;
const getSessionInfo = (sessionId) => {
    const record = getStoredSessionRecord(sessionId);
    return buildSessionInfo(record);
};
exports.getSessionInfo = getSessionInfo;
const getSessionStatus = (sessionId) => {
    var _a;
    return (_a = (0, exports.getSessionInfo)(sessionId)) === null || _a === void 0 ? void 0 : _a.status;
};
exports.getSessionStatus = getSessionStatus;
const getAllManagedSessions = () => {
    ensureRegistryLoaded();
    const ids = new Set([...sessionRegistry.keys(), ...(0, session_paths_1.listStoredSessionIds)(), ...sessions.keys()]);
    const deduped = new Map();
    for (const sessionId of Array.from(ids)) {
        const sessionInfo = (0, exports.getSessionInfo)(sessionId);
        if (!sessionInfo || !sessionInfo.id) {
            continue;
        }
        deduped.set(sessionInfo.id, sessionInfo);
    }
    return Array.from(deduped.values())
        .sort((left, right) => String(left.id || "").localeCompare(String(right.id || "")));
};
exports.getAllManagedSessions = getAllManagedSessions;
const getAllSessionData = () => {
    const result = {};
    for (const sessionId of (0, exports.getAllSession)()) {
        result[sessionId] = (0, exports.getSession)(sessionId);
    }
    return result;
};
exports.getAllSessionData = getAllSessionData;
async function loadSessionsFromStorage(options = {}) {
    ensureRegistryLoaded();
    // 1.9.0: optionaler Abstand zwischen zwei Sitzungsstarts (viele Sitzungen in einem Prozess,
    // ohne dass alle gleichzeitig bei WhatsApp anmelden). Standard 0 = Verhalten wie bisher.
    const startDelayMs = Math.max(0, Number(options === null || options === void 0 ? void 0 : options.startDelayMs) || 0);
    const startedSessions = [];
    let attemptedStarts = 0;
    for (const sessionInfo of (0, exports.getAllManagedSessions)()) {
        if (!sessionInfo) {
            continue;
        }
        if (sessionInfo.autoStart === false) {
            continue;
        }
        if (sessionInfo.desiredState !== SESSION_STATUS.RUNNING) {
            continue;
        }
        if (sessions.has(sessionInfo.id) || runtimeControls.has(sessionInfo.id)) {
            startedSessions.push(sessionInfo.id);
            continue;
        }
        if (startDelayMs > 0 && attemptedStarts > 0) {
            await new Promise((resolve) => setTimeout(resolve, startDelayMs));
        }
        // Waehrend der Schleife (Abstaende, vorherige Starts) kann die Sitzung gestoppt, pausiert, geloescht oder
        // schon gestartet worden sein -> unmittelbar vor dem Start den aktuellen Stand lesen.
        const latest = (0, exports.getSessionInfo)(sessionInfo.id);
        if (!latest || latest.desiredState !== SESSION_STATUS.RUNNING || latest.autoStart === false) {
            continue;
        }
        if (sessions.has(sessionInfo.id) || runtimeControls.has(sessionInfo.id)) {
            startedSessions.push(sessionInfo.id);
            continue;
        }
        attemptedStarts += 1;
        try {
            await (0, exports.resumeSession)(sessionInfo.id, { printQR: sessionInfo.hasCredentials ? false : sessionInfo.printQR });
            startedSessions.push(sessionInfo.id);
        }
        catch (error) {
            if (isStartAbortedError(error)) {
                continue;
            }
            try {
                updateLifecycleRecord(sessionInfo.id, {
                    status: SESSION_STATUS.ERROR,
                    lastError: formatShortError(error)
                });
            }
            catch (_error) { }
        }
    }
    return startedSessions;
}
exports.loadSessionsFromStorage = loadSessionsFromStorage;
const onMessageReceived = (listener) => {
    registerCallbackListener(Defaults_1.CALLBACK_KEY.ON_MESSAGE_RECEIVED, listener);
};
exports.onMessageReceived = onMessageReceived;
const onQRUpdated = (listener) => {
    registerCallbackListener(Defaults_1.CALLBACK_KEY.ON_QR, listener);
};
exports.onQRUpdated = onQRUpdated;
const onConnected = (listener) => {
    registerCallbackListener(Defaults_1.CALLBACK_KEY.ON_CONNECTED, listener);
};
exports.onConnected = onConnected;
const onDisconnected = (listener) => {
    registerCallbackListener(Defaults_1.CALLBACK_KEY.ON_DISCONNECTED, listener);
};
exports.onDisconnected = onDisconnected;
const onConnecting = (listener) => {
    registerCallbackListener(Defaults_1.CALLBACK_KEY.ON_CONNECTING, listener);
};
exports.onConnecting = onConnecting;
const onMessageUpdate = (listener) => {
    registerCallbackListener(Defaults_1.CALLBACK_KEY.ON_MESSAGE_UPDATED, listener);
};
exports.onMessageUpdate = onMessageUpdate;
const onPairingCode = (listener) => {
    registerCallbackListener(Defaults_1.CALLBACK_KEY.ON_PAIRING_CODE, listener);
};
exports.onPairingCode = onPairingCode;
