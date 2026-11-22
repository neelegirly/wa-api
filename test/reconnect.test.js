"use strict";
/**
 * Wiederverbindung mit Backoff (Baileys-Attrappe, gemockte Timer).
 * Backoff: 1400 ms × Versuch, höchstens 8000 ms, plus 0–25 % Streuung (hier per Math.random gesteuert).
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { setupEnvironment, flush, activeTimeouts, readRegistry } = require("./support/env");

const env = setupEnvironment("wa-reconnect");
const { api, fake, credentialsDir } = env;
const originalRandom = Math.random;
Math.random = () => 0; // ohne Streuung → exakte Stufen prüfbar
test.after(() => {
    Math.random = originalRandom;
    env.cleanup();
});

const disconnected = [];
api.onDisconnected((id) => disconnected.push(id));

/** Zeit vorspulen und die angestoßenen async-Starts durchlaufen lassen */
const advance = async (t, ms) => {
    t.mock.timers.tick(ms);
    await flush(10);
};

const openSession = async (id, options) => {
    const sock = await api.startSession(id, options);
    sock.emit({ "connection.update": { connection: "open" } });
    await flush();
    return sock;
};

test("Abbruch → Status connecting, Socket freigegeben, neuer Versuch nach 1400 ms", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const first = await openSession("r1");
    first.close(428);
    await flush();
    const info = api.getSessionInfo("r1");
    assert.equal(info.status, "connecting");
    assert.equal(info.desiredState, "running");
    assert.equal(info.retryCount, 1);
    assert.equal(info.lastDisconnectCode, 428);
    assert.equal(api.getSession("r1"), undefined, "während des Wartens kein Socket");
    assert.equal(first.listenerCount(), 0, "Handler des alten Sockets abgemeldet");

    await advance(t, 1399);
    assert.equal(fake.socketsFor("r1").length, 1, "noch kein neuer Versuch");
    await advance(t, 1);
    assert.equal(fake.socketsFor("r1").length, 2, "neuer Socket nach 1400 ms");
    const second = fake.lastSocket("r1");
    assert.equal(api.getSession("r1"), second);
    assert.equal(second.listenerCount(), 1);
    assert.equal(api.getSessionInfo("r1").retryCount, 1, "Versuchszähler bleibt bis zur Verbindung");

    second.emit({ "connection.update": { connection: "open" } });
    await flush();
    assert.equal(api.getSessionInfo("r1").retryCount, 0, "Verbindung setzt den Zähler zurück");
    assert.equal(api.getSessionStatus("r1"), "running");
    await api.stopSession("r1");
});

test("Backoff steigt je Versuch und ist bei 8000 ms gedeckelt", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    await openSession("r2", { retryLimit: 10 });
    const expected = [1400, 2800, 4200, 5600, 7000, 8000, 8000];
    for (const delay of expected) {
        const count = fake.socketsFor("r2").length;
        fake.lastSocket("r2").close(428);
        await flush();
        await advance(t, delay - 1);
        assert.equal(fake.socketsFor("r2").length, count, `vor ${delay} ms kein Versuch`);
        await advance(t, 1);
        assert.equal(fake.socketsFor("r2").length, count + 1, `Versuch nach ${delay} ms`);
    }
    await api.stopSession("r2");
});

test("Streuung: höchstens +25 % auf die Wartezeit", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    Math.random = () => 1;
    try {
        await openSession("r3");
        fake.lastSocket("r3").close(428);
        await flush();
        await advance(t, 1749);
        assert.equal(fake.socketsFor("r3").length, 1);
        await advance(t, 1);
        assert.equal(fake.socketsFor("r3").length, 2, "1400 ms × 1,25 = 1750 ms");
    }
    finally {
        Math.random = () => 0;
    }
    await api.stopSession("r3");
});

test("nach retryLimit Versuchen: Status error, onDisconnected, kein weiterer Timer", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    await openSession("r4", { retryLimit: 2 });
    for (const delay of [1400, 2800]) {
        fake.lastSocket("r4").close(428);
        await flush();
        await advance(t, delay);
    }
    assert.equal(fake.socketsFor("r4").length, 3);
    const last = fake.lastSocket("r4");
    last.close(428);
    await flush();
    const info = api.getSessionInfo("r4");
    assert.equal(info.status, "error");
    assert.equal(info.desiredState, "running", "bleibt für loadSessionsFromStorage startbar");
    assert.equal(info.retryCount, 0);
    assert.equal(disconnected.at(-1), "r4");
    assert.equal(last.listenerCount(), 0);
    await advance(t, 60000);
    assert.equal(fake.socketsFor("r4").length, 3, "kein weiterer Versuch");
});

test("Abmeldung am Telefon (401): Zugangsdaten + Registry weg, keine Wiederverbindung", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const sock = await openSession("r5");
    const dir = path.join(credentialsDir, "r5_neelegirly");
    assert.ok(fs.existsSync(dir));
    sock.close(401);
    await flush();
    assert.equal(fs.existsSync(dir), false);
    assert.equal(api.getSessionInfo("r5"), null);
    assert.equal(readRegistry(credentialsDir).sessions.r5, undefined);
    assert.equal(disconnected.at(-1), "r5");
    await advance(t, 60000);
    assert.equal(fake.socketsFor("r5").length, 1);
});

test("stopSession während des Wartens bricht den Backoff-Timer ab", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    await openSession("r6");
    fake.lastSocket("r6").close(428);
    await flush();
    const info = await api.stopSession("r6");
    assert.equal(info.status, "stopped");
    await advance(t, 60000);
    assert.equal(fake.socketsFor("r6").length, 1, "kein neuer Socket nach Stopp");
    assert.equal(api.getSessionStatus("r6"), "stopped");
});

test("pauseSession / deleteSession während des Wartens: kein Neuversuch", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    await openSession("r7");
    fake.lastSocket("r7").close(428);
    await flush();
    assert.equal((await api.pauseSession("r7")).status, "paused");
    await openSession("r8");
    fake.lastSocket("r8").close(428);
    await flush();
    await api.deleteSession("r8");
    await advance(t, 60000);
    assert.equal(fake.socketsFor("r7").length, 1);
    assert.equal(fake.socketsFor("r8").length, 1);
    assert.equal(api.getSessionInfo("r8"), null);
});

test("manueller Start während des Wartens ersetzt den Neuversuch (nur ein Socket)", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    await openSession("r9");
    fake.lastSocket("r9").close(428);
    await flush();
    const manual = await api.startSession("r9");
    await advance(t, 60000);
    assert.equal(fake.socketsFor("r9").length, 2, "kein zusätzlicher Socket durch den alten Timer");
    assert.equal(api.getSession("r9"), manual);
    assert.equal(api.getSessionInfo("r9").retryCount, 0, "manueller Start setzt den Zähler zurück");
    assert.notEqual(api.getSessionStatus("r9"), "error");
    await api.stopSession("r9");
});

test("echte Timer: nach Stopp im Backoff hängt kein Timeout mehr", async () => {
    await openSession("r10");
    fake.lastSocket("r10").close(428);
    await flush();
    assert.ok(activeTimeouts() >= 1, "Backoff-Timer läuft");
    await api.stopSession("r10");
    await flush();
    assert.equal(activeTimeouts(), 0);
});

test("WA-Version wird geteilt und nach 405 (Version veraltet) neu geholt", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const callsBefore = fake.versionCalls.length;
    await openSession("v1");
    await openSession("v2");
    assert.equal(fake.versionCalls.length, callsBefore, "Version aus dem Zwischenspeicher");
    fake.lastSocket("v1").close(405);
    await flush();
    await advance(t, 1400);
    assert.equal(fake.versionCalls.length, callsBefore + 1, "nach 405 frisch geholt");
    await api.stopSession("v1");
    await api.stopSession("v2");
});

test("gescheiterter Pairing-Start (ohne Nummer) während des Wartens: Wiederverbindung läuft weiter", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    await openSession("w1");
    fake.lastSocket("w1").close(428);
    await flush();
    await assert.rejects(api.startSessionWithPairingCode("w1"), /phoneNumber is required/);
    assert.equal(api.getSessionStatus("w1"), "connecting", "Status bleibt connecting …");
    assert.equal(api.getSessionInfo("w1").retryCount, 1);
    await advance(t, 1399);
    assert.equal(fake.socketsFor("w1").length, 1);
    await advance(t, 1);
    assert.equal(fake.socketsFor("w1").length, 2, "… und der Neuversuch kommt trotzdem");
    assert.equal(api.getSession("w1"), fake.lastSocket("w1"));
    await api.stopSession("w1");
});

test("gescheiterter manueller Start (Auth-Fehler) während des Wartens: Neuversuch neu geplant", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    await openSession("w2");
    fake.lastSocket("w2").close(428);
    await flush();
    fake.brokenAuth.set("w2", new Error("Platte voll"));
    await assert.rejects(api.startSession("w2"), /Platte voll/);
    fake.brokenAuth.delete("w2");
    await advance(t, 1400);
    assert.equal(fake.socketsFor("w2").length, 2, "Neuversuch nach dem gescheiterten Start");
    assert.equal(api.getSession("w2"), fake.lastSocket("w2"));
    await api.stopSession("w2");
});

test("scheitert der Neuversuch selbst: Status error, keine Endlosschleife", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    await openSession("w3");
    fake.lastSocket("w3").close(428);
    await flush();
    fake.brokenAuth.set("w3", new Error("creds kaputt"));
    await advance(t, 1400);
    const info = api.getSessionInfo("w3");
    assert.equal(info.status, "error");
    assert.match(info.lastError, /creds kaputt/);
    await advance(t, 60000);
    assert.equal(fake.socketsFor("w3").length, 1, "keine weiteren Versuche");
    fake.brokenAuth.delete("w3");
});

test("Stopp während eines manuellen Starts über einer wartenden Wiederverbindung: nichts lebt weiter", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    await openSession("w4");
    fake.lastSocket("w4").close(428);
    await flush();
    let release;
    fake.authGate = new Promise((resolve) => { release = resolve; });
    try {
        const pending = api.startSession("w4");
        await flush();
        await api.stopSession("w4");
        release();
        await assert.rejects(pending, (error) => error.code === "SESSION_START_ABORTED");
    }
    finally {
        fake.authGate = null;
    }
    await advance(t, 60000);
    assert.equal(fake.socketsFor("w4").length, 1, "weder Start noch alter Neuversuch erzeugen einen Socket");
    assert.equal(api.getSessionStatus("w4"), "stopped");
});
