"use strict";
/**
 * Sitzungs-Lebenszyklus mit Baileys-Attrappe: anlegen, QR, verbinden, stoppen, pausieren,
 * fortsetzen, entfernen, Pairing-Code, Ereignisse, Senden – ohne WhatsApp-Verbindung.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { setupEnvironment, flush, waitFor, activeTimeouts, readRegistry } = require("./support/env");

const env = setupEnvironment("wa-lifecycle");
const { api, fake, credentialsDir } = env;
test.after(() => env.cleanup());

const events = { qr: [], connecting: [], connected: [], disconnected: [], pairing: [], received: [], updated: [] };
api.onQRUpdated((payload) => events.qr.push(payload));
api.onConnecting((id) => events.connecting.push(id));
api.onConnected((id) => events.connected.push(id));
api.onDisconnected((id) => events.disconnected.push(id));
api.onPairingCode((id, code) => events.pairing.push({ id, code }));
api.onMessageReceived((msg) => events.received.push(msg));
api.onMessageUpdate((id, data) => events.updated.push({ id, data }));

test("Sitzung anlegen → QR → verbunden", async () => {
    const sock = await api.startSession("alpha", { printQR: false });
    assert.equal(api.getSession("alpha"), sock);
    assert.deepEqual(api.getAllSession(), ["alpha"]);
    assert.equal(api.getSessionStatus("alpha"), "starting");
    assert.equal(sock.listenerCount(), 1, "genau ein Ereignis-Handler");
    assert.equal(sock.config.printQRInTerminal, false, "QR nicht im Terminal, wenn onQRUpdated-Listener existiert");
    assert.deepEqual(fake.versionCalls.at(-1), { timeout: 10000 }, "WA-Version mit Zeitgrenze geholt");

    sock.emit({ "connection.update": { qr: "QR-1" } });
    await flush();
    assert.deepEqual(events.qr.at(-1), { sessionId: "alpha", qr: "QR-1" });

    sock.emit({ "connection.update": { connection: "connecting" } });
    await flush();
    assert.equal(api.getSessionStatus("alpha"), "connecting");
    assert.equal(events.connecting.at(-1), "alpha");

    sock.emit({ "connection.update": { connection: "open" } });
    await flush();
    const info = api.getSessionInfo("alpha");
    assert.equal(info.status, "running");
    assert.equal(info.runtimeOnline, true);
    assert.equal(info.desiredState, "running");
    assert.equal(events.connected.at(-1), "alpha");
    assert.equal(readRegistry(credentialsDir).sessions.alpha.status, "running", "Registry gespeichert");
});

test("Nachrichten-Ereignisse werden mit sessionId und Helfern weitergereicht", async () => {
    const sock = api.getSession("alpha");
    sock.emit({ "messages.upsert": { type: "notify", messages: [{ key: { id: "M1" }, message: { conversation: "hi" } }] } });
    sock.emit({ "messages.update": [{ key: { id: "M1" }, update: { status: 4 } }, { key: { id: "M2" } }] });
    await flush();
    const received = events.received.at(-1);
    assert.equal(received.sessionId, "alpha");
    assert.equal(received.upsertType, "notify");
    assert.equal(typeof received.saveImage, "function");
    assert.equal(typeof received.saveVideo, "function");
    assert.equal(typeof received.saveDocument, "function");
    assert.equal(events.updated.length, 2);
    assert.equal(events.updated[0].data.messageStatus, "read");
    assert.equal(events.updated[1].data.messageStatus, "error", "Update ohne status wirft nicht mehr");
});

test("sendMessage: Telefonnummer wird zur JID, Fehler werden WhatsappError", async () => {
    const sock = api.getSession("alpha");
    await api.sendMessage("alpha", "49 151 1234567", { text: "hallo" });
    assert.equal(sock.sent.at(-1).jid, "491511234567@s.whatsapp.net");
    for (const variant of ["+49 151 1234567", "0049-151-1234567", "+49 (151) 123-4567", " 0049151/1234567 "]) {
        await api.sendMessage("alpha", variant, { text: "intl" });
        assert.equal(sock.sent.at(-1).jid, "491511234567@s.whatsapp.net", `Nummer ${JSON.stringify(variant)}`);
    }
    await api.relayMessage("alpha", "+49 151 1234567", { conversation: "roh" });
    assert.equal(sock.sent.at(-1).jid, "491511234567@s.whatsapp.net", "relayMessage normalisiert ebenso");
    await assert.rejects(api.sendMessage("alpha", "+999 1", { text: "x" }), /valid country code/, "ungültige Vorwahl bleibt ein Fehler");
    await api.sendMessage("alpha", "123@g.us", { text: "gruppe" });
    assert.equal(sock.sent.at(-1).jid, "123@g.us");
    await assert.rejects(api.sendMessage("nope", "123@g.us", { text: "x" }), (error) => error instanceof api.WhatsappError);
    assert.equal(await api.isExist({ sessionId: "alpha", to: "491511234567" }), true);
});

test("doppelter Start derselben Sitzung wird abgelehnt (auch gleichzeitig)", async () => {
    await assert.rejects(api.startSession("alpha"), /already exist/);
    const before = fake.socketsFor("gamma").length;
    const results = await Promise.allSettled([api.startSession("gamma"), api.startSession("gamma")]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.match(String(results.find((r) => r.status === "rejected").reason.message), /already exist/);
    assert.equal(fake.socketsFor("gamma").length - before, 1, "nur ein Socket für gamma");
    await api.stopSession("gamma");
});

test("stopSession: Socket zu, Listener weg, keine Timer, Zugangsdaten bleiben", async () => {
    const sock = api.getSession("alpha");
    sock.emit({ "creds.update": {} }); // startet den Speicher-Debounce-Timer
    const info = await api.stopSession("alpha");
    await flush();
    assert.equal(info.status, "stopped");
    assert.equal(info.desiredState, "stopped");
    assert.equal(sock.closed, true);
    assert.equal(sock.listenerCount(), 0, "Ereignis-Handler abgemeldet");
    assert.equal(api.getSession("alpha"), undefined);
    assert.deepEqual(api.getAllSession(), []);
    assert.equal(activeTimeouts(), 0, "keine hängenden Timer nach Stopp");
    assert.ok(fs.existsSync(path.join(credentialsDir, "alpha_neelegirly", "creds.json")), "creds bleiben");
    assert.equal(events.disconnected.at(-1), "alpha", "onDisconnected nach manuellem Stopp");
    assert.equal(api.getSessionInfo("alpha").status, "stopped");
});

test("pauseSession + resumeSession: neuer Socket, alter bleibt ohne Listener", async () => {
    const first = await api.resumeSession("alpha");
    first.emit({ "connection.update": { connection: "open" } });
    await flush();
    const paused = await api.pauseSession("alpha");
    assert.equal(paused.status, "paused");
    assert.equal(first.listenerCount(), 0);
    const second = await api.resumeSession("alpha");
    assert.notEqual(second, first);
    assert.equal(api.getSession("alpha"), second);
    assert.equal(second.listenerCount(), 1);
});

test("späte close-Meldung des alten Sockets stört die neu gestartete Sitzung nicht", async () => {
    const current = api.getSession("alpha");
    current.emit({ "connection.update": { connection: "open" } });
    await flush();
    await api.stopSession("alpha");
    const restarted = await api.startSession("alpha");
    restarted.emit({ "connection.update": { connection: "open" } });
    await flush();
    // Alter Socket meldet sich (verspätet) noch einmal
    current.emit({ "connection.update": { connection: "close", lastDisconnect: { error: { output: { statusCode: 428 } } } } });
    await flush();
    assert.equal(api.getSession("alpha"), restarted);
    assert.equal(api.getSessionStatus("alpha"), "running");
    await api.stopSession("alpha");
});

test("sendMessage nach Stopp + Neustart benutzt den neuen Socket (kein veralteter Cache)", async () => {
    const first = await api.startSession("delta");
    await api.sendMessage("delta", "1@s.whatsapp.net", { text: "eins" });
    await api.stopSession("delta");
    const second = await api.startSession("delta");
    await api.sendMessage("delta", "1@s.whatsapp.net", { text: "zwei" });
    assert.equal(first.sent.length, 1);
    assert.equal(second.sent.length, 1);
    assert.equal(second.sent[0].content.text, "zwei");
    await api.stopSession("delta");
});

test("Stopp während des Starts: kein Socket bleibt übrig", async () => {
    let release;
    fake.authGate = new Promise((resolve) => { release = resolve; });
    try {
        const pending = api.startSession("epsilon");
        await flush();
        const stopped = await api.stopSession("epsilon");
        assert.equal(stopped && stopped.status, "stopped");
        release();
        await assert.rejects(pending, (error) => error.code === "SESSION_START_ABORTED");
        assert.equal(api.getSession("epsilon"), undefined);
        assert.equal(fake.socketsFor("epsilon").length, 0);
        assert.equal(api.getSessionStatus("epsilon"), "stopped");
    }
    finally {
        fake.authGate = null;
    }
});

test("Pairing-Code: Telefonnummer nötig, Code kommt per onPairingCode, Stopp bricht den Timer ab", async (t) => {
    await assert.rejects(api.startSessionWithPairingCode("pair-missing"), /phoneNumber is required/);
    assert.equal(api.getSession("pair-missing"), undefined);

    t.mock.timers.enable({ apis: ["setTimeout"] });
    const sock = await api.startSessionWithPairingCode("pair", { phoneNumber: "4915112345678" });
    assert.equal(sock.config.printQRInTerminal, false);
    t.mock.timers.tick(1500);
    await waitFor(() => events.pairing.length > 0, { message: "kein Pairing-Code" });
    assert.deepEqual(events.pairing.at(-1), { id: "pair", code: "ABCD-1234" });
    assert.equal(api.getSessionInfo("pair").method, "pairing");
    assert.equal(api.getSessionInfo("pair").phoneNumber, "4915112345678");
    await api.stopSession("pair");

    const second = await api.startSessionWithPairingCode("pair2", { phoneNumber: "4915112345679" });
    await api.stopSession("pair2");
    t.mock.timers.tick(5000);
    await flush();
    assert.equal(second.pairingRequests.length, 0, "nach Stopp kein Pairing-Code mehr angefordert");
    t.mock.timers.reset();
    assert.equal(activeTimeouts(), 0);
});

test("deleteSession: abmelden, Zugangsdaten und Registry-Eintrag weg", async () => {
    const sock = await api.startSession("zeta");
    sock.emit({ "connection.update": { connection: "open" } });
    await flush();
    const dir = path.join(credentialsDir, "zeta_neelegirly");
    assert.ok(fs.existsSync(dir));
    await api.deleteSession("zeta");
    await flush();
    assert.equal(sock.loggedOut, true);
    assert.equal(sock.listenerCount(), 0);
    assert.equal(fs.existsSync(dir), false, "Credential-Ordner gelöscht");
    assert.equal(api.getSessionInfo("zeta"), null);
    assert.equal(readRegistry(credentialsDir).sessions.zeta, undefined, "Registry-Eintrag gelöscht");
    assert.equal(api.getSession("zeta"), undefined);
});

test("Statusabfragen: getAllManagedSessions / getAllSessionData", async () => {
    const managed = api.getAllManagedSessions();
    const ids = managed.map((info) => info.id);
    assert.ok(ids.includes("alpha"));
    assert.ok(!ids.includes("zeta"));
    assert.deepEqual(ids, [...ids].sort((a, b) => a.localeCompare(b)), "sortiert");
    const sock = await api.startSession("eta");
    assert.deepEqual(api.getAllSessionData(), { eta: sock });
    await api.stopSession("eta");
    assert.equal(activeTimeouts(), 0);
});
