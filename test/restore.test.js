"use strict";
/**
 * Wiederherstellen nach Neustart: loadSessionsFromStorage() liest Registry + Credential-Ordner
 * (wie nach einem PM2-/Server-Neustart) und startet nur, was laufen soll.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { setupEnvironment, flush, writeStoredCredentials, writeRegistry, activeTimeouts } = require("./support/env");

const env = setupEnvironment("wa-restore");
const { api, fake, credentialsDir, baseDir } = env;
test.after(() => env.cleanup());

// Zustand "vor dem Neustart" anlegen – bevor wa-api die Registry zum ersten Mal liest.
for (const id of ["auto", "paused", "stopped", "manual", "orphan", "broken"]) {
    writeStoredCredentials(credentialsDir, id);
}
// Altes Ablageformat: <cwd>/sessions_neelegirly/<id>_credentials
const legacyDir = path.join(baseDir, "sessions_neelegirly", "legacy_credentials");
fs.mkdirSync(legacyDir, { recursive: true });
fs.writeFileSync(path.join(legacyDir, "creds.json"), JSON.stringify({ registered: true }));
writeRegistry(credentialsDir, {
    auto: { id: "auto", status: "running", desiredState: "running", autoStart: true, method: "qr" },
    paused: { id: "paused", status: "paused", desiredState: "paused", autoStart: true },
    stopped: { id: "stopped", status: "stopped", desiredState: "stopped", autoStart: true },
    manual: { id: "manual", status: "running", desiredState: "running", autoStart: false },
    broken: { id: "broken", status: "running", desiredState: "running", autoStart: true },
    pairer: { id: "pairer", status: "running", desiredState: "running", autoStart: true, method: "pairing", phoneNumber: "4915100000000" }
});
writeStoredCredentials(credentialsDir, "pairer");
fake.brokenAuth.set("broken", new Error("creds.json kaputt"));

let started;
test("startet nur Sitzungen mit desiredState running + autoStart, kaputte reißt andere nicht mit", async () => {
    started = await api.loadSessionsFromStorage();
    assert.deepEqual(started, ["auto", "legacy", "orphan", "pairer"]);
    for (const id of started) {
        assert.ok(api.getSession(id), `${id} läuft`);
        assert.equal(fake.socketsFor(id).length, 1, `${id}: genau ein Socket`);
    }
    for (const id of ["paused", "stopped", "manual", "broken"]) {
        assert.equal(api.getSession(id), undefined, `${id} läuft nicht`);
    }
    const broken = api.getSessionInfo("broken");
    assert.equal(broken.status, "error");
    assert.match(broken.lastError, /creds\.json kaputt/);
    assert.equal(api.getSessionInfo("paused").status, "paused");
    assert.equal(api.getSessionInfo("stopped").status, "stopped");
});

test("gespeicherte Einstellungen werden übernommen (Methode, Telefonnummer, kein QR im Terminal)", () => {
    const pairer = api.getSessionInfo("pairer");
    assert.equal(pairer.method, "pairing");
    assert.equal(pairer.phoneNumber, "4915100000000");
    for (const id of started) {
        assert.equal(fake.lastSocket(id).config.printQRInTerminal, false, `${id}: vorhandene creds → kein QR`);
    }
    assert.equal(fake.lastSocket("pairer").pairingRequests.length, 0, "registrierte Sitzung fordert keinen Pairing-Code an");
});

test("Legacy-Ordner wird in die neue Ablage übernommen", () => {
    assert.equal(fs.existsSync(legacyDir), false);
    assert.ok(fs.existsSync(path.join(credentialsDir, "legacy_neelegirly", "creds.json")));
    assert.equal(api.getSessionInfo("legacy").credentialDirectoryName, "legacy_neelegirly");
});

test("zweiter Aufruf startet nichts doppelt", async () => {
    const again = await api.loadSessionsFromStorage();
    assert.deepEqual(again, started);
    for (const id of started) {
        assert.equal(fake.socketsFor(id).length, 1, `${id}: kein zweiter Socket`);
    }
});

test("startDelayMs verteilt die Starts zeitlich", async () => {
    for (const id of started) {
        await api.stopSession(id);
    }
    // neue gespeicherte Sitzungen (ohne Registry-Eintrag → sollen laufen)
    const ids = ["late1", "late2", "late3"];
    for (const id of ids) {
        writeStoredCredentials(credentialsDir, id);
    }
    const before = Date.now();
    const restored = await api.loadSessionsFromStorage({ startDelayMs: 40 });
    const elapsed = Date.now() - before;
    assert.deepEqual(restored, ids, "gestoppte/pausierte bleiben aus, \"broken\" scheitert weiter");
    assert.ok(elapsed >= 75, `mindestens zwei Abstände à 40 ms (gemessen ${elapsed} ms)`);
    const starts = ids.map((id) => api.getSessionInfo(id).lastStartedAt);
    assert.ok(starts[1] - starts[0] >= 35 && starts[2] - starts[1] >= 35, `Startzeiten ${starts.join(", ")}`);
    for (const id of ids) {
        await api.stopSession(id);
    }
    await flush();
    assert.equal(activeTimeouts(), 0);
});

test("während der Schleife gestoppte/pausierte Sitzung wird nicht mehr gestartet", async () => {
    for (const id of ["loop1", "loop2", "loop3"]) {
        writeStoredCredentials(credentialsDir, id);
    }
    const loading = api.loadSessionsFromStorage({ startDelayMs: 150 });
    // warten, bis loop1 läuft (dann wartet die Schleife 150 ms vor loop2)
    for (let i = 0; i < 200 && fake.socketsFor("loop1").length === 0; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 5));
    }
    assert.equal(fake.socketsFor("loop1").length, 1, "loop1 gestartet");
    await api.stopSession("loop2");
    await api.pauseSession("loop3");
    const restored = await loading;
    assert.deepEqual(restored, ["loop1"]);
    assert.equal(fake.socketsFor("loop2").length, 0, "gestoppte Sitzung nicht gestartet");
    assert.equal(fake.socketsFor("loop3").length, 0, "pausierte Sitzung nicht gestartet");
    assert.equal(api.getSessionStatus("loop2"), "stopped");
    assert.equal(api.getSessionStatus("loop3"), "paused");
    await api.stopSession("loop1");
    await flush();
    assert.equal(activeTimeouts(), 0);
});
