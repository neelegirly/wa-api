"use strict";
/**
 * Öffentliche Schnittstelle: echtes dist/ + echtes @neelegirly/baileys (keine Attrappe).
 * Verbraucher (Onimai V5, DarkBot …) dürfen durch ein MINOR-Release nichts verlieren.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

process.env.ONIMAI_HIDE_UPDATE_NOTIFY = "1";
const ROOT = path.resolve(__dirname, "..");
const pkg = require(path.join(ROOT, "package.json"));

// Stand 1.8.15 – jede dieser Funktionen muss es weiterhin geben.
const EXPECTED_EXPORTS = [
    "WhatsappError",
    "buildCredentialDirectoryName",
    "checkForUpdates",
    "createDelay",
    "deleteSession",
    "extractSessionIdFromCredentialEntry",
    "getAllManagedSessions",
    "getAllSession",
    "getAllSessionData",
    "getCredentialRootDirectories",
    "getCredentialSuffix",
    "getCredentialSuffixes",
    "getCredentialsDir",
    "getLegacyCredentialSuffix",
    "getLegacyCredentialsDirs",
    "getSession",
    "getSessionInfo",
    "getSessionStatus",
    "getUpdateStatus",
    "isCredentialDirectoryEntry",
    "isExist",
    "listCredentialDirectoryEntries",
    "listStoredSessionIds",
    "loadSessionsFromStorage",
    "migrateLegacyCredentialDirectory",
    "onConnected",
    "onConnecting",
    "onDisconnected",
    "onMessageReceived",
    "onMessageUpdate",
    "onPairingCode",
    "onQRUpdated",
    "pauseSession",
    "phoneToJid",
    "relayMessage",
    "resolveCredentialDirectory",
    "resolveCredentialFile",
    "resumeSession",
    "sendMessage",
    "sendStatusMentions",
    "setCredentials",
    "setCredentialsDir",
    "startSession",
    "startSessionWithPairingCode",
    "startWhatsapp",
    "stopSession"
];

test("alle öffentlichen Exporte von 1.8.15 sind vorhanden und Funktionen", () => {
    const api = require(ROOT);
    const missing = EXPECTED_EXPORTS.filter((name) => typeof api[name] !== "function");
    assert.deepEqual(missing, [], `fehlende/kaputte Exporte: ${missing.join(", ")}`);
    assert.equal(api.startWhatsapp, api.startSession, "startWhatsapp bleibt Alias von startSession");
});

test("Paket-Einstieg über package.json-exports ist auflösbar", () => {
    assert.equal(require.resolve(ROOT), path.join(ROOT, "dist", "index.js"));
    assert.ok(fs.existsSync(path.join(ROOT, pkg.types)), "types-Datei existiert");
});

test("jeder Laufzeit-Export ist in den .d.ts-Dateien deklariert", () => {
    const api = require(ROOT);
    const declarations = [];
    const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                walk(full);
            }
            else if (entry.name.endsWith(".d.ts")) {
                declarations.push(fs.readFileSync(full, "utf8"));
            }
        }
    };
    walk(path.join(ROOT, "dist"));
    const text = declarations.join("\n");
    const undeclared = Object.keys(api).filter((name) => {
        const pattern = new RegExp(`export\\s+(declare\\s+)?(const|function|class|let|var)\\s+${name}\\b`);
        return !pattern.test(text);
    });
    assert.deepEqual(undeclared, [], `ohne Typdeklaration: ${undeclared.join(", ")}`);
});

test("installiertes @neelegirly/baileys bietet alles, was wa-api benutzt", () => {
    const baileys = require("@neelegirly/baileys");
    for (const name of [
        "default",
        "makeCacheableSignalKeyStore",
        "useMultiFileAuthState",
        "fetchLatestBaileysVersion",
        "patchMessageForMdIfRequired",
        "downloadMediaMessage"
    ]) {
        assert.equal(typeof baileys[name], "function", `baileys.${name}`);
    }
    assert.equal(typeof baileys.Browsers?.ubuntu, "function", "baileys.Browsers.ubuntu");
    assert.equal(baileys.DisconnectReason?.loggedOut, 401, "baileys.DisconnectReason.loggedOut");
    assert.ok(baileys.proto?.WebMessageInfo?.Status, "baileys.proto.WebMessageInfo.Status");
    assert.equal(typeof baileys.PHONENUMBER_MCC, "object", "baileys.PHONENUMBER_MCC");
});

test("Schema von baileys 2.4.0: Zustellstatus hat dieselben Zahlen, Sound-Sticker sind bekannt", () => {
    const baileys = require("@neelegirly/baileys");
    // dist/Utils/message-status.js vergleicht mit diesen Werten – sie dürfen sich mit dem neuen Schema nicht verschieben
    const { Status } = baileys.proto.WebMessageInfo;
    assert.deepEqual({ PENDING: Status.PENDING, SERVER_ACK: Status.SERVER_ACK, DELIVERY_ACK: Status.DELIVERY_ACK, READ: Status.READ, PLAYED: Status.PLAYED }, { PENDING: 1, SERVER_ACK: 2, DELIVERY_ACK: 3, READ: 4, PLAYED: 5 });
    const { parseMessageStatusCodeToReadable } = require(path.join(ROOT, "dist", "Utils", "message-status.js"));
    assert.deepEqual([0, 1, 2, 3, 4, 5].map(parseMessageStatusCodeToReadable), ["error", "pending", "server", "delivered", "read", "played"]);
    // Sound-Sticker: Message.audioStickerMessage (134) mit StickerMessage.audioMessage (26) und der Helfer dazu
    const encoded = baileys.proto.Message.encode({ audioStickerMessage: { message: { stickerMessage: { audioMessage: { seconds: 1 } } } } }).finish();
    assert.equal(Buffer.from(encoded.subarray(0, 2)).toString("hex"), "b208", "audioStickerMessage = Feld 134");
    const sticker = baileys.proto.Message.StickerMessage.encode({ audioMessage: { seconds: 1 } }).finish();
    assert.equal(sticker[0], (26 << 3 | 2) & 0x7f | 0x80, "StickerMessage.audioMessage = Feld 26");
    assert.equal(sticker[1], (26 << 3 | 2) >> 7);
    assert.equal(typeof baileys.extractStickerAudio, "function", "baileys.extractStickerAudio");
});

test("Laufzeit-Abhängigkeiten: schlank, keine Testwerkzeuge, keine wirkungslosen overrides", () => {
    const deps = pkg.dependencies || {};
    for (const forbidden of ["jest", "@hapi/boom", "@adiwajshing/keyed-db", "mime"]) {
        assert.equal(deps[forbidden], undefined, `${forbidden} gehört nicht in dependencies`);
    }
    assert.equal(pkg.overrides, undefined, "overrides wirken in einem Abhängigkeitspaket nicht");
    // wa-api haengt an Baileys-Interna (Ereignis-Puffer, end(), Versionsabfrage) -> exakt pinnen, wie Baileys
    // es mit libsignal haelt; beim Release auf die dann veroeffentlichte, mit baileys-contract.test.js gepruefte Version heben.
    const pinned = deps["@neelegirly/baileys"];
    assert.match(pinned, /^\d+\.\d+\.\d+$/, "Baileys exakt gepinnt (kein ^/~)");
    const [major, minor] = pinned.split(".").map(Number);
    // 1.9.4: mindestens 2.4.0 (neues WhatsApp-Schema, Sound-Sticker)
    assert.ok(major > 2 || (major === 2 && minor >= 4), `Baileys >= 2.4.0 (ist ${pinned})`);
    assert.equal(require("@neelegirly/baileys/package.json").version, pinned, "installiert ist genau die gepinnte Fassung");
    // Jedes require() in dist/ muss als Abhängigkeit deklariert (oder Node-eigen / optional) sein.
    const builtin = new Set(require("node:module").builtinModules);
    const optional = new Set(["better-sqlite3"]);
    const used = new Set();
    const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                walk(full);
                continue;
            }
            if (!entry.name.endsWith(".js")) {
                continue;
            }
            const source = fs.readFileSync(full, "utf8")
                .split("\n")
                .filter((line) => !line.trim().startsWith("//"))
                .join("\n");
            for (const match of source.matchAll(/require\(\s*["']([^"'.][^"']*)["']\s*\)/g)) {
                const name = match[1].startsWith("@") ? match[1].split("/").slice(0, 2).join("/") : match[1].split("/")[0];
                used.add(name);
            }
        }
    };
    walk(path.join(ROOT, "dist"));
    const undeclared = [...used].filter((name) => !builtin.has(name) && !builtin.has(name.replace(/^node:/, "")) && !optional.has(name) && !deps[name]);
    assert.deepEqual(undeclared, [], `nicht deklariert: ${undeclared.join(", ")}`);
    const unused = Object.keys(deps).filter((name) => !used.has(name) && name !== "qrcode-terminal");
    assert.deepEqual(unused, [], `deklariert, aber nie geladen: ${unused.join(", ")}`);
});
