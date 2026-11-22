"use strict";
/**
 * Echter später close-Wettlauf: das close des alten Sockets hängt noch im (langsamen) Speichern der
 * Zugangsdaten, während die Sitzung schon gestoppt und neu gestartet wurde. Wenn das alte close danach
 * weiterläuft, darf es die neue Laufzeit weder austragen noch ihren Status überschreiben.
 *
 * Gegenprobe (Mutation): ohne die Schutzabfragen in finalizeManualClose/detachRuntimeState wird dieser
 * Test rot (Status "stopped" bzw. getSession() leer).
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { setupEnvironment, deferred, flush } = require("./support/env");

const env = setupEnvironment("wa-late-close");
const { api, fake } = env;
test.after(() => env.cleanup());

const disconnected = [];
api.onDisconnected((id) => disconnected.push(id));

test("altes close mit langsamem saveCreds läuft während des Neustarts weiter – neue Sitzung bleibt unberührt", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const old = await api.startSession("race");
    old.emit({ "connection.update": { connection: "open" } });
    await flush();

    // 1) Zugangsdaten ändern sich, Speichern ist langsam (Platte/Hook)
    const save1 = deferred();
    const save2 = deferred();
    fake.saveGates.push(save1.promise, save2.promise);
    old.emit({ "creds.update": { me: { id: "a" } } });
    await flush();
    t.mock.timers.tick(300); // Debounce → Speichern #1 beginnt und hängt
    await flush();
    assert.equal(fake.saveCount, 1);

    // 2) Stopp wartet auf das laufende Speichern; derweil kommt noch ein creds.update
    const stopping = api.stopSession("race");
    await flush();
    old.emit({ "creds.update": { me: { id: "b" } } });
    await flush();

    // 3) Speichern #1 fertig → Stopp beendet den Socket → close-Handler hängt in Speichern #2
    save1.resolve();
    const stopped = await stopping;
    assert.equal(stopped.status, "stopped");
    await flush();
    assert.equal(fake.saveCount, 2, "close-Handler steckt im zweiten (langsamen) Speichern");

    // 4) Neustart, während das alte close noch läuft
    const fresh = await api.startSession("race");
    fresh.emit({ "connection.update": { connection: "open" } });
    await flush();
    assert.equal(api.getSessionStatus("race"), "running");

    // 5) altes close läuft zu Ende
    save2.resolve();
    await flush(10);
    assert.equal(api.getSession("race"), fresh, "neue Laufzeit bleibt eingetragen");
    assert.deepEqual(api.getAllSession(), ["race"]);
    const info = api.getSessionInfo("race");
    assert.equal(info.status, "running", "Status der neuen Laufzeit nicht überschrieben");
    assert.equal(info.desiredState, "running");
    assert.equal(info.runtimeOnline, true);
    assert.equal(fresh.listenerCount(), 1);
    assert.equal(old.listenerCount(), 0);

    // neue Laufzeit funktioniert normal weiter (Abbruch → Neuversuch)
    fresh.close(428);
    await flush();
    assert.equal(api.getSessionStatus("race"), "connecting");
    t.mock.timers.tick(2000);
    await flush(10);
    assert.notEqual(api.getSession("race"), fresh);
    assert.ok(api.getSession("race"));
    await api.stopSession("race");
});
