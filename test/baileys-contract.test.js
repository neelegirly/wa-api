"use strict";
/**
 * Vertrag mit dem ECHTEN @neelegirly/baileys (keine Attrappe). wa-api verlässt sich auf diese Interna;
 * ändert eine neue Baileys-Version eines davon, muss dieser Test vor dem Anheben rot werden.
 *
 * Kein WhatsApp-Kontakt: der echte Socket zeigt auf ws://127.0.0.1:9 und wird sofort beendet,
 * die Versionsabfrage läuft über einen axios-Adapter ohne Netz.
 */
const test = require("node:test");
const assert = require("node:assert/strict");

process.env.ONIMAI_HIDE_UPDATE_NOTIFY = "1";
const baileys = require("@neelegirly/baileys");
const pino = require("pino");

const logger = () => (typeof pino === "function" ? pino : pino.default)({ level: "silent" });
const message = (id) => ({
    key: { remoteJid: "491511234567@s.whatsapp.net", fromMe: false, id },
    messageTimestamp: 1700000000,
    message: { conversation: `text ${id}` }
});

test("makeEventBuffer().process(fn) liefert eine Abmeldefunktion, die wirklich abmeldet", () => {
    assert.equal(typeof baileys.makeEventBuffer, "function");
    const ev = baileys.makeEventBuffer(logger());
    const seen = [];
    const off = ev.process((map) => seen.push(Object.keys(map)));
    assert.equal(typeof off, "function", "process() gibt eine Funktion zurück");
    ev.emit("creds.update", { me: {} });
    assert.equal(seen.length, 1);
    off();
    ev.emit("creds.update", { me: {} });
    assert.equal(seen.length, 1, "nach der Abmeldung keine Ereignisse mehr");
});

test("Puffer: messages.upsert wartet bis flush(), connection.update kommt sofort; isBuffering() meldet den Zustand", () => {
    const ev = baileys.makeEventBuffer(logger());
    const seen = [];
    ev.process((map) => seen.push(map));
    assert.equal(typeof ev.isBuffering, "function");
    assert.equal(ev.isBuffering(), false);
    ev.buffer();
    assert.equal(ev.isBuffering(), true);
    ev.emit("messages.upsert", { type: "notify", messages: [message("B1")] });
    assert.equal(seen.length, 0, "upsert bleibt im Puffer");
    ev.emit("connection.update", { connection: "close" });
    assert.equal(seen.length, 1, "connection.update ist nicht pufferbar");
    assert.equal(seen[0]["connection.update"].connection, "close");
    ev.flush();
    assert.equal(ev.isBuffering(), false);
    const upserts = seen.filter((map) => map["messages.upsert"]);
    assert.equal(upserts.length, 1, "nach flush genau eine Zustellung");
    assert.deepEqual(upserts[0]["messages.upsert"].messages.map((m) => m.key.id), ["B1"]);
});

test("echter Socket: end() meldet connection.update/close synchron über ev.process", async () => {
    const sock = baileys.default({
        auth: { creds: baileys.initAuthCreds(), keys: { get: async () => ({}), set: async () => { } } },
        logger: logger(),
        printQRInTerminal: false,
        waWebSocketUrl: "ws://127.0.0.1:9/ws",
        version: [2, 3000, 1],
        browser: baileys.Browsers.ubuntu("Chrome")
    });
    const seen = [];
    const off = sock.ev.process((map) => {
        if (map["connection.update"]) {
            seen.push(map["connection.update"].connection);
        }
    });
    assert.equal(typeof off, "function");
    assert.equal(typeof sock.ev.isBuffering, "function");
    sock.end(undefined);
    assert.ok(seen.includes("close"), `close direkt nach end() (gesehen: ${seen.join(",")})`);
    off();
    // dem beendeten Socket kurz Zeit für späte Ereignisse geben, ohne Listener
    await new Promise((resolve) => setTimeout(resolve, 50));
});

test("fetchLatestBaileysVersion reicht Optionen an axios weiter (Zeitgrenze kommt an)", async () => {
    let received = null;
    const result = await baileys.fetchLatestBaileysVersion({
        timeout: 10000,
        adapter: async (config) => {
            received = config;
            return { data: { version: [2, 3000, 4242] }, status: 200, statusText: "OK", headers: {}, config };
        }
    });
    assert.ok(received, "eigener axios-Adapter wurde benutzt (Optionen kommen an)");
    assert.equal(received.timeout, 10000);
    assert.deepEqual(result.version, [2, 3000, 4242]);
    assert.notEqual(result.isLatest, false);
});

test("Rückfall: Fehler bei der Versionsabfrage liefert isLatest === false und eine eingebaute Version", async () => {
    const result = await baileys.fetchLatestBaileysVersion({
        adapter: async () => {
            throw new Error("offline");
        }
    });
    assert.equal(result.isLatest, false);
    assert.ok(Array.isArray(result.version) && result.version.length === 3);
});

test("DEFAULT_CONNECTION_CONFIG.defaultQueryTimeoutMs ist eine Zahl (Schonfrist ersetzter Sockets baut darauf auf)", () => {
    assert.equal(typeof baileys.DEFAULT_CONNECTION_CONFIG?.defaultQueryTimeoutMs, "number");
});
