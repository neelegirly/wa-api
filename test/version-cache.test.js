"use strict";
/**
 * WhatsApp-Web-Version: einmal je Prozess holen. Auch der Rückfallwert (GitHub nicht erreichbar) wird kurz
 * (90 s) gemerkt, damit nicht jeder Start/Neuversuch wieder bis zur Zeitgrenze (10 s) wartet.
 * Erfolg: 10 min. Nach Statuscode 405 (Version veraltet) sofort neu.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { setupEnvironment, flush } = require("./support/env");

const env = setupEnvironment("wa-version");
const { api, fake } = env;
const originalRandom = Math.random;
Math.random = () => 0;
test.after(() => {
    Math.random = originalRandom;
    env.cleanup();
});

const startStop = async (id) => {
    await api.startSession(id);
    await api.stopSession(id);
};

test("Rückfallwert 90 s merken, Online-Ergebnis 10 min, nach 405 neu", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.now() });
    fake.versionResult = { version: [2, 3000, 7], isLatest: false, error: new Error("offline") };

    await startStop("a1");
    assert.equal(fake.versionCalls.length, 1);
    assert.deepEqual(fake.lastSocket("a1").config.version, [2, 3000, 7], "Rückfallversion wird benutzt");
    await startStop("a2");
    assert.equal(fake.versionCalls.length, 1, "Rückfall gemerkt – kein zweiter Versuch sofort");
    t.mock.timers.tick(89000);
    await startStop("a3");
    assert.equal(fake.versionCalls.length, 1, "nach 89 s noch gemerkt");
    t.mock.timers.tick(2000);

    fake.versionResult = { version: [2, 3000, 8], isLatest: true };
    await startStop("a4");
    assert.equal(fake.versionCalls.length, 2, "nach 91 s neuer Versuch");
    assert.deepEqual(fake.lastSocket("a4").config.version, [2, 3000, 8]);
    t.mock.timers.tick(9 * 60 * 1000);
    await startStop("a5");
    assert.equal(fake.versionCalls.length, 2, "Online-Ergebnis 10 min gemerkt");

    const sock = await api.startSession("a6");
    sock.emit({ "connection.update": { connection: "open" } });
    await flush();
    sock.close(405);
    await flush();
    t.mock.timers.tick(1400);
    await flush(10);
    assert.equal(fake.versionCalls.length, 3, "nach 405 sofort neu geholt");
    await api.stopSession("a6");
});
