"use strict";
/**
 * Kein Nachrichtenverlust bei Verbindungsabbruch/Stopp.
 *
 * Baileys quittiert eingehende Nachrichten, BEVOR messages.upsert aus dem Ereignis-Puffer kommt
 * (processNodeWithBuffer → ev.buffer → handleMessage → ev.flush). Läuft beim Abbruch noch eine gepufferte
 * Aufgabe, steht das upsert erst danach zur Zustellung an. Diese Tests nutzen den ECHTEN makeEventBuffer
 * von @neelegirly/baileys in der Socket-Attrappe.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { makeEventBuffer } = require("@neelegirly/baileys");
const { setupEnvironment, flush } = require("./support/env");

const env = setupEnvironment("wa-buffered", { makeEventBuffer });
const { api, fake } = env;
const originalRandom = Math.random;
Math.random = () => 0;
test.after(() => {
    Math.random = originalRandom;
    env.cleanup();
});

const received = [];
const updated = [];
api.onMessageReceived((msg) => received.push(`${msg.sessionId}:${msg.key.id}`));
api.onMessageUpdate((id, data) => updated.push(`${id}:${data.key.id}:${data.messageStatus}`));

const message = (id) => ({
    key: { remoteJid: "491511234567@s.whatsapp.net", fromMe: false, id },
    messageTimestamp: 1700000000,
    message: { conversation: `text ${id}` }
});

const openSession = async (id) => {
    const sock = await api.startSession(id);
    sock.emit({ "connection.update": { connection: "open" } });
    await flush();
    return sock;
};

test("gepuffertes upsert nach Abbruch kommt genau einmal an; späte creds/connection.update des alten Sockets ändern nichts", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const old = await openSession("buf");
    assert.equal(old.listenerCount(), 1);

    // Baileys verarbeitet gerade einen Knoten gepuffert (z. B. groupMetadata einer LID-Gruppe) …
    old.ev.buffer();
    old.ev.emit("messages.upsert", { type: "notify", messages: [message("LOST1")] });
    // (Status-Update einer ÄLTEREN Nachricht – Updates zur gepufferten Nachricht selbst verschmilzt Baileys mit dem upsert)
    old.ev.emit("messages.update", [{ key: message("OLD0").key, update: { status: 4 } }]);
    await flush();
    assert.deepEqual(received, [], "noch im Puffer");

    // … und genau jetzt bricht die Verbindung ab
    old.close(428);
    await flush();
    assert.equal(api.getSessionStatus("buf"), "connecting");
    assert.equal(api.getSessionInfo("buf").retryCount, 1);
    assert.equal(old.listenerCount(), 1, "Handler bleibt, solange der alte Puffer noch Nachrichten hält");

    // späte Ereignisse des ersetzten Sockets dürfen Zustand und Zugangsdaten nicht anfassen
    const savesBefore = fake.saveCount;
    old.emit({ "creds.update": { me: { id: "fremd" } } });
    old.emit({ "connection.update": { connection: "open" } });
    await flush();
    t.mock.timers.tick(500); // Speicher-Debounce (300 ms) wäre abgelaufen
    await flush();
    assert.equal(fake.saveCount, savesBefore, "creds.update des alten Sockets wird ignoriert");
    assert.equal(api.getSessionStatus("buf"), "connecting", "connection.update des alten Sockets wird ignoriert");
    assert.equal(api.getSessionInfo("buf").retryCount, 1);

    // Baileys' gepufferte Aufgabe endet → flush → Zustellung
    old.ev.flush();
    await flush();
    assert.deepEqual(received, ["buf:LOST1"], "genau einmal zugestellt, mit sessionId");
    assert.deepEqual(updated, ["buf:OLD0:read"], "messages.update ebenfalls genau einmal");
    assert.equal(old.listenerCount(), 0, "nach dem Flush (Puffer leer) abgemeldet");

    // nichts doppelt: weitere Ereignisse des alten Sockets kommen nicht mehr an
    old.ev.emit("messages.upsert", { type: "notify", messages: [message("LATE")] });
    await flush();
    assert.deepEqual(received, ["buf:LOST1"]);

    // Wiederverbindung läuft normal weiter
    t.mock.timers.tick(1400);
    await flush(10);
    const next = fake.lastSocket("buf");
    assert.notEqual(next, old);
    assert.equal(api.getSession("buf"), next);
    next.emit({ "messages.upsert": { type: "notify", messages: [message("NEW1")] } });
    await flush();
    assert.deepEqual(received, ["buf:LOST1", "buf:NEW1"]);
    await api.stopSession("buf");
});

test("Stopp mit gepufferter Nachricht: Zustellung nach dem Flush, Status bleibt stopped", async () => {
    const sock = await openSession("stopbuf");
    sock.ev.buffer();
    sock.ev.emit("messages.upsert", { type: "notify", messages: [message("S1")] });
    const info = await api.stopSession("stopbuf");
    await flush();
    assert.equal(info.status, "stopped");
    assert.equal(sock.listenerCount(), 1, "wartet auf den Puffer");
    sock.emit({ "connection.update": { connection: "open" } });
    await flush();
    assert.equal(api.getSessionStatus("stopbuf"), "stopped", "spätes open des gestoppten Sockets ignoriert");
    sock.ev.flush();
    await flush();
    assert.ok(received.includes("stopbuf:S1"));
    assert.equal(received.filter((entry) => entry === "stopbuf:S1").length, 1);
    assert.equal(sock.listenerCount(), 0);
    assert.equal(api.getSession("stopbuf"), undefined);
});

test("Schonfrist: ohne Flush wird der alte Socket nach Ablauf abgemeldet (länger als defaultQueryTimeoutMs)", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const sock = await openSession("grace");
    sock.ev.buffer();
    sock.ev.emit("messages.upsert", { type: "notify", messages: [message("G1")] });
    await api.stopSession("grace");
    await flush();
    t.mock.timers.tick(60000);
    await flush();
    assert.equal(sock.listenerCount(), 1, "nach 60 s (Abfrage-Zeitlimit) noch angemeldet");
    t.mock.timers.tick(10000);
    await flush();
    assert.equal(sock.listenerCount(), 0, "nach 70 s abgemeldet");
    assert.ok(!received.includes("grace:G1"), "nie geflusht → nie zugestellt (kein Phantom)");
});

test("ohne offenen Puffer wird der alte Socket sofort abgemeldet", async () => {
    const sock = await openSession("plain");
    await api.stopSession("plain");
    await flush();
    assert.equal(sock.listenerCount(), 0);
});
