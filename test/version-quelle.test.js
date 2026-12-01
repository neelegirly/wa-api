"use strict";
/**
 * Zusammenspiel mit dem Versionswächter von @neelegirly/baileys 2.3.2 (1.9.3): fetchLatestBaileysVersion fragt dort
 * selbst WhatsApp Web (sw.js) und den Pin, verwirft unplausible Werte, liefert nie eine ältere als die mitgelieferte
 * Version und meldet `quelle`. Dann fragt wa-api sw.js nicht noch einmal (eine sw.js-Abfrage je Auflösung) und
 * übernimmt das Ergebnis samt isLatest. Zwischenspeicher (10 min / 90 s) und „nach 405 neu holen“ bleiben.
 * Ohne `quelle` (ältere Baileys oder die Abfrage wirft) gilt weiter die Zwei-Quellen-Auswahl aus 1.9.2.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { setupEnvironment, flush } = require("./support/env");

const env = setupEnvironment("wa-version-quelle");
const { api, fake } = env;
const originalRandom = Math.random;
Math.random = () => 0;
test.after(() => {
    Math.random = originalRandom;
    env.cleanup();
});

// Attrappe im Verhalten von baileys 2.3.2 (lib/Utils/generics.js, fetchLatestBaileysVersion).
const MITGELIEFERT = [2, 3000, 100];
const MAX_VORSPRUNG = 500000000;
const vergleichen = (a, b) => {
    for (let i = 0; i < 3; i += 1) {
        const d = a[i] - b[i];
        if (d) {
            return d;
        }
    }
    return 0;
};
const plausibel = (v) => Array.isArray(v) && v.length === 3 && v.every((n) => Number.isSafeInteger(n) && n >= 0)
    && !(v[0] === MITGELIEFERT[0] && v[1] === MITGELIEFERT[1] && v[2] > MITGELIEFERT[2] + MAX_VORSPRUNG);
/** was „das Netz“ gerade liefert: null = nicht erreichbar */
const netz = { swJs: null, pin: null };
let swJsAbrufe = 0;
const swJs = () => {
    swJsAbrufe += 1;
    return netz.swJs == null
        ? { version: MITGELIEFERT, isLatest: false, error: new Error("sw.js nicht erreichbar") }
        : { version: [2, 3000, netz.swJs], isLatest: true };
};
const baileys232 = async (options) => {
    fake.versionCalls.push(options);
    const web = swJs();
    const pin = netz.pin == null ? { isLatest: false, error: new Error("Pin nicht erreichbar") } : { version: [2, 3000, netz.pin], isLatest: true };
    let version = [...MITGELIEFERT];
    let quelle = "eingebaut";
    let online = false;
    for (const [name, kandidat] of [["whatsapp-web", web], ["upstream-pin", pin]]) {
        if (kandidat.isLatest !== true || !plausibel(kandidat.version)) {
            continue;
        }
        online = true;
        if (vergleichen(kandidat.version, version) > 0) {
            version = kandidat.version;
            quelle = name;
        }
    }
    return online ? { version, isLatest: true, quelle } : { version, isLatest: false, quelle, error: web.error };
};
const waWeb232 = async (options) => {
    fake.webVersionCalls.push(options);
    return swJs();
};

const versionFuer = async (id) => {
    await api.startSession(id);
    const version = fake.lastSocket(id).config.version;
    await api.stopSession(id);
    return version;
};

test("baileys 2.3.2 mit `quelle`: sein Ergebnis gilt, sw.js nur einmal je Auflösung, Speicher und 405 wie bisher", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.now() });
    const naechsterAbschnitt = () => t.mock.timers.tick(11 * 60 * 1000);
    const vorher = { pin: fake.module.fetchLatestBaileysVersion, web: fake.module.fetchLatestWaWebVersion };
    fake.module.fetchLatestBaileysVersion = baileys232;
    fake.module.fetchLatestWaWebVersion = waWeb232;
    try {
        netz.swJs = 300;
        netz.pin = 200;
        assert.deepEqual(await versionFuer("q1"), [2, 3000, 300], "WhatsApp Web neuer als der Pin → WhatsApp-Web-Version");
        assert.equal(fake.versionCalls.length, 1, "fetchLatestBaileysVersion einmal gefragt");
        assert.ok(fake.versionCalls[0] && fake.versionCalls[0].timeout > 0, "mit Zeitgrenze");
        assert.equal(fake.webVersionCalls.length, 0, "kein zweiter direkter sw.js-Ruf");
        assert.equal(swJsAbrufe, 1, "sw.js genau einmal je Auflösung");

        // online geholt (isLatest true) → 10 min gemerkt
        t.mock.timers.tick(9 * 60 * 1000);
        assert.deepEqual(await versionFuer("q2"), [2, 3000, 300]);
        assert.equal(fake.versionCalls.length, 1, "online geholte Version 10 min gemerkt");

        // unplausible sw.js-Revision: Baileys verwirft sie, wa-api übernimmt das nicht an Baileys vorbei
        naechsterAbschnitt();
        netz.swJs = MITGELIEFERT[2] + MAX_VORSPRUNG + 1;
        netz.pin = 200;
        assert.deepEqual(await versionFuer("q3"), [2, 3000, 200], "unplausible sw.js-Revision verworfen → Pin");
        assert.equal(fake.webVersionCalls.length, 0);

        // online, aber älter als mitgeliefert → nie älter als mitgeliefert
        naechsterAbschnitt();
        netz.swJs = 50;
        netz.pin = 60;
        assert.deepEqual(await versionFuer("q4"), MITGELIEFERT, "nie älter als die mitgelieferte Version");

        // beide offline → mitgelieferte Version, isLatest false → nur 90 s gemerkt
        naechsterAbschnitt();
        netz.swJs = null;
        netz.pin = null;
        const abrufeVorRueckfall = fake.versionCalls.length;
        assert.deepEqual(await versionFuer("q5"), MITGELIEFERT, "beide offline → mitgelieferte Version");
        assert.equal(fake.versionCalls.length, abrufeVorRueckfall + 1);
        assert.equal(fake.webVersionCalls.length, 0, "auch offline kein zweiter sw.js-Ruf");
        t.mock.timers.tick(89 * 1000);
        await versionFuer("q6");
        assert.equal(fake.versionCalls.length, abrufeVorRueckfall + 1, "nach 89 s noch gemerkt");
        t.mock.timers.tick(2 * 1000);
        netz.swJs = 400;
        assert.deepEqual(await versionFuer("q7"), [2, 3000, 400], "nach 91 s neu gefragt");
        assert.equal(fake.versionCalls.length, abrufeVorRueckfall + 2, "Rückfallwert nur 90 s gemerkt");

        // nach 405 sofort neu, wieder genau eine sw.js-Abfrage
        naechsterAbschnitt();
        netz.swJs = 400;
        netz.pin = 200;
        const sock = await api.startSession("q8");
        sock.emit({ "connection.update": { connection: "open" } });
        await flush();
        const pinVorher = fake.versionCalls.length;
        const swVorher = swJsAbrufe;
        netz.swJs = 500;
        sock.close(405);
        await flush();
        t.mock.timers.tick(1400);
        await flush(10);
        assert.equal(fake.versionCalls.length, pinVorher + 1, "nach 405 neu gefragt");
        assert.equal(swJsAbrufe, swVorher + 1, "nach 405 sw.js genau einmal");
        assert.deepEqual(fake.lastSocket("q8").config.version, [2, 3000, 500], "nach 405 neue WhatsApp-Web-Version benutzt");
        await api.stopSession("q8");
        assert.equal(fake.webVersionCalls.length, 0, "fetchLatestWaWebVersion nie direkt gerufen");

        // fetchLatestBaileysVersion wirft (kein `quelle`) → zweite Quelle wie in 1.9.2
        naechsterAbschnitt();
        fake.module.fetchLatestBaileysVersion = async () => {
            throw new Error("geplatzt");
        };
        netz.swJs = 600;
        assert.deepEqual(await versionFuer("q9"), [2, 3000, 600], "Pin-Abfrage wirft → fetchLatestWaWebVersion als zweite Quelle");
        assert.equal(fake.webVersionCalls.length, 1);
    }
    finally {
        fake.module.fetchLatestBaileysVersion = vorher.pin;
        fake.module.fetchLatestWaWebVersion = vorher.web;
    }
});
