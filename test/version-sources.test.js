"use strict";
/**
 * WhatsApp-Web-Version aus zwei Quellen (1.9.2): Pin im Baileys-Repo (fetchLatestBaileysVersion) und die Version,
 * die WhatsApp Web selbst ausliefert (fetchLatestWaWebVersion). Online geholte Werte gehen vor Rückfallwerten,
 * darunter gewinnt die neueste. Hintergrund: Am 01.12.2026 hinkte der Pin hinterher, jede Verbindung endete mit 405,
 * und das Neuholen nach 405 brachte wieder dieselbe veraltete Version.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { setupEnvironment, flush } = require("./support/env");

const env = setupEnvironment("wa-version-quellen");
const { api, fake } = env;
const originalRandom = Math.random;
Math.random = () => 0;
test.after(() => {
    Math.random = originalRandom;
    env.cleanup();
});

const ONLINE = (n) => ({ version: [2, 3000, n], isLatest: true });
const RUECKFALL = (n) => ({ version: [2, 3000, n], isLatest: false, error: new Error("offline") });

const versionFuer = async (id) => {
    await api.startSession(id);
    const version = fake.lastSocket(id).config.version;
    await api.stopSession(id);
    return version;
};

test("die neuere Version gewinnt, Ausfälle werden überbrückt, 405 fragt beide Quellen neu", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.now() });
    // Zwischenspeicher (höchstens 10 min) zwischen den Abschnitten sicher ablaufen lassen.
    const naechsterAbschnitt = () => t.mock.timers.tick(11 * 60 * 1000);

    fake.versionResult = ONLINE(8);
    fake.webVersionResult = ONLINE(9);
    assert.deepEqual(await versionFuer("b1"), [2, 3000, 9], "WhatsApp Web neuer als der Pin → WhatsApp-Web-Version");
    assert.equal(fake.versionCalls.length, 1, "Pin einmal gefragt");
    assert.equal(fake.webVersionCalls.length, 1, "WhatsApp Web einmal gefragt");
    assert.ok(fake.webVersionCalls[0] && fake.webVersionCalls[0].timeout > 0, "auch WhatsApp Web mit Zeitgrenze");

    naechsterAbschnitt();
    fake.versionResult = ONLINE(9);
    fake.webVersionResult = ONLINE(8);
    assert.deepEqual(await versionFuer("b2"), [2, 3000, 9], "Pin neuer → Pin");

    naechsterAbschnitt();
    fake.versionResult = ONLINE(8);
    fake.webVersionResult = RUECKFALL(0);
    assert.deepEqual(await versionFuer("b3"), [2, 3000, 8], "WhatsApp Web nicht erreichbar → Pin");

    naechsterAbschnitt();
    fake.versionResult = RUECKFALL(7);
    fake.webVersionResult = ONLINE(9);
    assert.deepEqual(await versionFuer("b4"), [2, 3000, 9], "Pin nicht erreichbar, WhatsApp Web online → WhatsApp Web");
    const vorher = fake.webVersionCalls.length;
    t.mock.timers.tick(9 * 60 * 1000);
    assert.deepEqual(await versionFuer("b5"), [2, 3000, 9]);
    assert.equal(fake.webVersionCalls.length, vorher, "online geholte Version 10 min gemerkt");

    naechsterAbschnitt();
    fake.versionResult = RUECKFALL(7);
    fake.webVersionResult = RUECKFALL(0);
    assert.deepEqual(await versionFuer("b6"), [2, 3000, 7], "beide offline → neuester Rückfallwert");
    const nachRueckfall = fake.versionCalls.length;
    t.mock.timers.tick(91 * 1000);
    await versionFuer("b7");
    assert.equal(fake.versionCalls.length, nachRueckfall + 1, "Rückfallwert nur 90 s gemerkt");

    naechsterAbschnitt();
    fake.versionError = new Error("Pin-Abfrage geplatzt");
    fake.webVersionError = new Error("sw.js-Abfrage geplatzt");
    const eingebaut = require("@neelegirly/baileys/lib/Defaults/baileys-version.json").version;
    assert.deepEqual(await versionFuer("b8"), eingebaut, "beide werfen → Version aus baileys-version.json statt Absturz");
    fake.versionError = null;
    fake.webVersionError = null;

    naechsterAbschnitt();
    const webAbfrage = fake.module.fetchLatestWaWebVersion;
    delete fake.module.fetchLatestWaWebVersion;
    try {
        fake.versionResult = ONLINE(8);
        const webAufrufe = fake.webVersionCalls.length;
        assert.deepEqual(await versionFuer("b9"), [2, 3000, 8], "ältere Baileys ohne fetchLatestWaWebVersion → nur der Pin");
        assert.equal(fake.webVersionCalls.length, webAufrufe);
    } finally {
        fake.module.fetchLatestWaWebVersion = webAbfrage;
    }

    naechsterAbschnitt();
    fake.versionResult = ONLINE(8);
    fake.webVersionResult = ONLINE(8);
    const sock = await api.startSession("b10");
    sock.emit({ "connection.update": { connection: "open" } });
    await flush();
    const pinVorher = fake.versionCalls.length;
    const webVorher = fake.webVersionCalls.length;
    fake.webVersionResult = ONLINE(10);
    sock.close(405);
    await flush();
    t.mock.timers.tick(1400);
    await flush(10);
    assert.equal(fake.versionCalls.length, pinVorher + 1, "nach 405 Pin neu gefragt");
    assert.equal(fake.webVersionCalls.length, webVorher + 1, "nach 405 WhatsApp Web neu gefragt");
    assert.deepEqual(fake.lastSocket("b10").config.version, [2, 3000, 10], "nach 405 neue WhatsApp-Web-Version benutzt");
    await api.stopSession("b10");
});
