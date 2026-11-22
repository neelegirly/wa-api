"use strict";
/**
 * Mehrere Sitzungen in EINEM Prozess: eine kaputte Sitzung darf die anderen (und den Prozess)
 * nicht mitreißen.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { setupEnvironment, flush, activeTimeouts } = require("./support/env");

const env = setupEnvironment("wa-isolation");
const { api, fake, credentialsDir } = env;
test.after(() => env.cleanup());

// Kaputte Registry-Datei aus einem früheren Absturz
fs.mkdirSync(credentialsDir, { recursive: true });
fs.writeFileSync(path.join(credentialsDir, ".neelegirly-session-registry.json"), "{ kaputt");

const unhandled = [];
const onUnhandled = (reason) => unhandled.push(reason);
process.on("unhandledRejection", onUnhandled);
test.after(() => process.off("unhandledRejection", onUnhandled));

const received = [];
api.onMessageReceived((msg) => {
    if (msg.message && msg.message.conversation === "boom") {
        throw new Error("Listener-Fehler");
    }
});
api.onMessageReceived((msg) => received.push(msg));

const open = async (id) => {
    const sock = await api.startSession(id);
    sock.emit({ "connection.update": { connection: "open" } });
    await flush();
    return sock;
};

test("kaputte Registry-Datei verhindert den Start nicht", async () => {
    assert.deepEqual(await api.loadSessionsFromStorage(), []);
    await open("a");
    await open("b");
    assert.deepEqual(api.getAllSession().sort(), ["a", "b"]);
});

test("Fehler im Ereignis-Handler einer Sitzung: keine unbehandelte Ablehnung, andere laufen weiter", async () => {
    const warn = console.warn;
    const warnings = [];
    console.warn = (...args) => warnings.push(args.join(" "));
    try {
        // eingefrorene Nachricht → wa-api kann sessionId nicht anhängen → TypeError im Handler
        const frozen = Object.freeze({ key: Object.freeze({ id: "F1" }), message: Object.freeze({ conversation: "x" }) });
        api.getSession("a").emit({ "messages.upsert": { type: "notify", messages: [frozen] } });
        await flush(10);
    }
    finally {
        console.warn = warn;
    }
    assert.deepEqual(unhandled, [], "keine unhandledRejection (hätte den Prozess beendet)");
    assert.ok(warnings.some((line) => line.includes("Session a")), "Fehler wird protokolliert");
    assert.ok(api.getSessionInfo("a").lastError, "lastError gesetzt");
    assert.ok(api.getSession("a"), "a läuft weiter");
    api.getSession("b").emit({ "messages.upsert": { type: "notify", messages: [{ key: { id: "B1" }, message: { conversation: "hi" } }] } });
    api.getSession("a").emit({ "messages.upsert": { type: "notify", messages: [{ key: { id: "A2" }, message: { conversation: "hi" } }] } });
    await flush();
    assert.deepEqual(received.map((m) => `${m.sessionId}:${m.key.id}`), ["b:B1", "a:A2"]);
});

test("werfender Listener stoppt die übrigen Listener nicht", async () => {
    const warn = console.warn;
    console.warn = () => { };
    try {
        api.getSession("b").emit({ "messages.upsert": { type: "notify", messages: [{ key: { id: "B2" }, message: { conversation: "boom" } }] } });
        await flush();
    }
    finally {
        console.warn = warn;
    }
    assert.equal(received.at(-1).key.id, "B2");
    assert.deepEqual(unhandled, []);
});

test("Socket-Erzeugung scheitert für eine Sitzung: Fehler an den Aufrufer, keine Reste, andere unberührt", async () => {
    fake.brokenSocket.set("c", new Error("Socket kaputt"));
    await assert.rejects(api.startSession("c"), /Socket kaputt/);
    assert.equal(api.getSession("c"), undefined);
    assert.equal(api.getSessionStatus("a"), "running");
    assert.equal(api.getSessionStatus("b"), "running");
    fake.brokenSocket.delete("c");
    const sock = await api.startSession("c");
    assert.ok(sock, "zweiter Versuch klappt (kein hängender Start-Zustand)");
    await api.stopSession("c");
});

test("Verbindungsabbruch einer Sitzung lässt die anderen online", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    api.getSession("a").close(428);
    await flush();
    assert.equal(api.getSessionStatus("a"), "connecting");
    assert.equal(api.getSessionStatus("b"), "running");
    assert.ok(api.getSession("b"));
    t.mock.timers.tick(2000);
    await flush(10);
    assert.ok(api.getSession("a"), "a hat sich neu verbunden");
    assert.equal(fake.socketsFor("b").length, 1, "b wurde nicht angefasst");
    t.mock.timers.reset();
});

test("alles stoppen: keine Timer, keine Listener", async () => {
    for (const id of api.getAllSession()) {
        await api.stopSession(id);
    }
    await flush();
    assert.deepEqual(api.getAllSession(), []);
    assert.equal(activeTimeouts(), 0);
    for (const sock of fake.sockets) {
        assert.equal(sock.listenerCount(), 0, `Socket ${sock.sessionId} ohne Listener`);
    }
    assert.deepEqual(unhandled, []);
});
