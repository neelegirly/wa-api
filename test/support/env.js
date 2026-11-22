"use strict";
/**
 * Gemeinsame Testumgebung: eigenes Temp-Verzeichnis (auch als cwd, weil wa-api die Legacy-Ordner
 * relativ zum cwd sucht), Update-Hinweis aus (kein Netz), Baileys-Attrappe, frisch geladenes dist/.
 *
 * Jede Testdatei läuft unter `node --test` in einem eigenen Prozess → eigener Modul-Zustand.
 */
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { installFakeBaileys } = require("./fake-baileys");

const ROOT = path.resolve(__dirname, "..", "..");

const setupEnvironment = (label = "wa-api", fakeOptions = {}) => {
    process.env.ONIMAI_HIDE_UPDATE_NOTIFY = "1";
    const baseDir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), `${label}-`));
    const previousCwd = process.cwd();
    process.chdir(baseDir);
    const credentialsDir = path.join(baseDir, "Neelegirly_Sessions");
    const fake = installFakeBaileys(fakeOptions);
    const api = require(ROOT);
    api.setCredentialsDir(credentialsDir);
    const cleanup = () => {
        process.chdir(previousCwd);
        fs.rmSync(baseDir, { recursive: true, force: true });
    };
    return { api, fake, baseDir, credentialsDir, cleanup, ROOT };
};

/** Ein paar Runden Mikro-/Makrotasks abwarten (setImmediate wird von mock.timers nicht angefasst). */
const flush = async (rounds = 5) => {
    for (let i = 0; i < rounds; i += 1) {
        await new Promise((resolve) => setImmediate(resolve));
    }
};

const waitFor = async (condition, { rounds = 200, message = "Bedingung nicht erfüllt" } = {}) => {
    for (let i = 0; i < rounds; i += 1) {
        if (await condition()) {
            return;
        }
        await flush(1);
    }
    throw new Error(message);
};

/** Steuerbares Promise (z. B. für langsames saveCreds) */
const deferred = () => {
    let resolve;
    const promise = new Promise((res) => { resolve = res; });
    return { promise, resolve };
};

const activeTimeouts = () => process.getActiveResourcesInfo().filter((name) => name === "Timeout").length;

/** Gespeicherte Zugangsdaten einer Sitzung anlegen (so, wie Baileys' Multi-File-Ablage es täte). */
const writeStoredCredentials = (credentialsDir, sessionId, creds = { registered: true, me: { id: "4912345@s.whatsapp.net" } }) => {
    const dir = path.join(credentialsDir, `${sessionId}_neelegirly`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "creds.json"), JSON.stringify(creds));
    return dir;
};

const writeRegistry = (credentialsDir, sessions) => {
    fs.mkdirSync(credentialsDir, { recursive: true });
    fs.writeFileSync(path.join(credentialsDir, ".neelegirly-session-registry.json"), JSON.stringify({ version: 2, sessions }, null, 2));
};

const readRegistry = (credentialsDir) => JSON.parse(fs.readFileSync(path.join(credentialsDir, ".neelegirly-session-registry.json"), "utf8"));

module.exports = { setupEnvironment, deferred, flush, waitFor, activeTimeouts, writeStoredCredentials, writeRegistry, readRegistry, ROOT };
