"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { setupEnvironment, flush, readRegistry, writeStoredCredentials } = require("./support/env");

const env = setupEnvironment("wa-terminal-disconnect");
const { api, fake, credentialsDir } = env;
test.after(() => env.cleanup());

for (const [code, reason] of [[403, "forbidden"], [411, "multideviceMismatch"], [440, "connectionReplaced"]]) {
    test(`${reason}: no reconnect, credentials retained, explicit resume required`, async (t) => {
        t.mock.timers.enable({ apis: ["setTimeout"] });
        const id = `terminal-${code}`;
        writeStoredCredentials(credentialsDir, id);
        writeStoredCredentials(credentialsDir, `healthy-${code}`);
        const healthy = await api.startSession(`healthy-${code}`);
        healthy.emit({ "connection.update": { connection: "open" } });
        const socket = await api.startSession(id);
        socket.emit({ "connection.update": { connection: "open" } });
        await flush();
        const credentials = path.join(credentialsDir, `${id}_neelegirly`, "creds.json");
        const before = fs.readFileSync(credentials);
        socket.close(code);
        await flush();
        assert.equal(api.getSessionStatus(id), "error");
        assert.equal(api.getSessionInfo(id).lastDisconnectCode, code);
        assert.equal(api.getSessionInfo(id).desiredState, "stopped");
        assert.equal(readRegistry(credentialsDir).sessions[id].desiredState, "stopped", "persisted across restart");
        assert.deepEqual(fs.readFileSync(credentials), before, "no logout or auth deletion");
        assert.equal(socket.loggedOut, false);
        assert.equal(socket.listenerCount(), 0);
        t.mock.timers.tick(60_000);
        await flush();
        await api.loadSessionsFromStorage();
        assert.equal(fake.socketsFor(id).length, 1, "neither timer nor storage restore starts another socket");
        assert.equal(api.getSession(`healthy-${code}`), healthy, "unrelated sessions remain online");
        const resumed = await api.resumeSession(id);
        assert.equal(fake.socketsFor(id).length, 2, "explicitly authorized resume remains available");
        assert.equal(api.getSession(id), resumed);
        assert.equal(api.getSessionInfo(id).desiredState, "running");
        await api.stopSession(id);
        await api.stopSession(`healthy-${code}`);
    });
}

test("restartRequired after registration still reconnects without deleting credentials or requesting another code", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const id = "registered-restart";
    writeStoredCredentials(credentialsDir, id);
    const socket = await api.startSession(id);
    socket.emit({ "connection.update": { connection: "open" } });
    await flush();
    const credentials = path.join(credentialsDir, `${id}_neelegirly`, "creds.json");
    const before = fs.readFileSync(credentials);
    socket.close(515);
    await flush();
    assert.equal(api.getSessionStatus(id), "connecting");
    assert.equal(api.getSessionInfo(id).desiredState, "running");
    t.mock.timers.tick(1750);
    await flush();
    const resumed = fake.lastSocket(id);
    assert.notEqual(resumed, socket);
    assert.equal(fake.socketsFor(id).length, 2);
    assert.equal(resumed.authState.creds.registered, true);
    assert.equal(resumed.pairingRequests.length, 0);
    assert.deepEqual(fs.readFileSync(credentials), before);
    await api.stopSession(id);
});
