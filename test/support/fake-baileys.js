"use strict";
/**
 * Attrappe für @neelegirly/baileys: kein Netz, keine WhatsApp-Verbindung.
 *
 * `installFakeBaileys()` setzt die Attrappe in den require-Cache, BEVOR `dist/` geladen wird.
 * Danach liefert jedes `require("@neelegirly/baileys")` in wa-api dieses Objekt.
 *
 * Jeder erzeugte Socket landet in `fake.sockets` und lässt sich steuern:
 *   sock.emit({ "connection.update": { connection: "open" } })
 *   sock.close(428)              // Verbindung bricht mit Statuscode ab
 *   sock.listenerCount()         // aktive ev.process-Handler
 *
 * Mit `installFakeBaileys({ makeEventBuffer })` bekommt jeder Socket den ECHTEN Ereignis-Puffer von Baileys
 * (buffer/flush/isBuffering wie im Original), z. B. für gepufferte messages.upsert beim Verbindungsabbruch.
 */
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const path = require("node:path");

const DisconnectReason = Object.freeze({
    connectionClosed: 428,
    connectionLost: 408,
    connectionReplaced: 440,
    timedOut: 408,
    loggedOut: 401,
    badSession: 500,
    restartRequired: 515,
    multideviceMismatch: 411,
    forbidden: 403,
    unavailableService: 503
});

const Status = Object.freeze({ ERROR: 0, PENDING: 1, SERVER_ACK: 2, DELIVERY_ACK: 3, READ: 4, PLAYED: 5 });

class FakeSocket {
    constructor(config, fake) {
        this.config = config;
        this.fake = fake;
        this.emitter = new EventEmitter();
        this.closed = false;
        this.loggedOut = false;
        this.sent = [];
        this.pairingRequests = [];
        this.authState = config.auth;
        this.user = undefined;
        this.ws = { closeCalls: 0, close: () => { this.ws.closeCalls += 1; } };
        const emitter = this.emitter;
        if (typeof fake.makeEventBuffer === "function") {
            this.useRealEventBuffer(fake.makeEventBuffer);
            return;
        }
        this.ev = {
            process(handler) {
                const listener = (map) => {
                    // wie Baileys: Rückgabe (Promise) wird NICHT abgefangen
                    handler(map);
                };
                emitter.on("event", listener);
                return () => emitter.off("event", listener);
            },
            emit(event, data) {
                return emitter.emit("event", { [event]: data });
            },
            on: (...args) => emitter.on(...args),
            off: (...args) => emitter.off(...args),
            removeAllListeners: (...args) => emitter.removeAllListeners(...args)
        };
    }
    useRealEventBuffer(makeEventBuffer) {
        const realEv = makeEventBuffer(silentLogger());
        let active = 0;
        this.realEv = realEv;
        this.ev = Object.assign({}, realEv, {
            process(handler) {
                const off = realEv.process(handler);
                active += 1;
                let done = false;
                return () => {
                    if (!done) {
                        done = true;
                        active -= 1;
                        off();
                    }
                };
            }
        });
        this.activeHandlers = () => active;
    }
    emit(map) {
        if (this.realEv) {
            for (const [event, data] of Object.entries(map)) {
                this.realEv.emit(event, data);
            }
            return;
        }
        this.emitter.emit("event", map);
    }
    listenerCount() {
        return this.activeHandlers ? this.activeHandlers() : this.emitter.listenerCount("event");
    }
    /** wie Baileys' end(): emittiert synchron connection.update/close (ohne Fehler = ohne Statuscode) */
    end(error) {
        if (this.closed) {
            return;
        }
        this.closed = true;
        this.emit({ "connection.update": { connection: "close", lastDisconnect: { error, date: new Date() } } });
    }
    /** Verbindung bricht von außen ab (Netz, Server, Abmeldung am Telefon …) */
    close(statusCode, message = `closed ${statusCode}`) {
        const error = new Error(message);
        error.output = { statusCode };
        this.end(error);
    }
    async logout() {
        this.loggedOut = true;
        this.end(Object.assign(new Error("Intentional Logout"), { output: { statusCode: DisconnectReason.loggedOut } }));
    }
    async requestPairingCode(phoneNumber, pairingKey) {
        this.pairingRequests.push({ phoneNumber, pairingKey });
        if (this.fake.pairingError) {
            throw this.fake.pairingError;
        }
        return "ABCD-1234";
    }
    async sendMessage(jid, content, options) {
        if (this.closed) {
            const error = new Error("Connection Closed");
            error.output = { statusCode: DisconnectReason.connectionClosed };
            throw error;
        }
        this.sent.push({ jid, content, options });
        return { key: { id: `MSG${this.sent.length}`, remoteJid: jid } };
    }
    async relayMessage(jid, content, options) {
        this.sent.push({ jid, content, options, relay: true });
        return `RELAY${this.sent.length}`;
    }
    async onWhatsApp(jid) {
        return [{ jid, exists: true }];
    }
    async groupMetadata(jid) {
        return { id: jid, participants: [] };
    }
}

const silentLogger = () => {
    const logger = { level: "silent" };
    for (const name of ["trace", "debug", "info", "warn", "error", "fatal"]) {
        logger[name] = () => { };
    }
    logger.child = () => logger;
    return logger;
};

const createFakeBaileys = (options = {}) => {
    const fake = {
        makeEventBuffer: options.makeEventBuffer || null,
        /** Anzahl saveCreds-Aufrufe (über alle Sitzungen) */
        saveCount: 0,
        /** Promises: jeder saveCreds-Aufruf wartet auf das nächste (langsame Platte simulieren) */
        saveGates: [],
        sockets: [],
        versionCalls: [],
        authCalls: [],
        /** sessionId → Error: useMultiFileAuthState wirft für diese Sitzung */
        brokenAuth: new Map(),
        /** sessionId → Error: makeWASocket wirft für diese Sitzung */
        brokenSocket: new Map(),
        /** wenn gesetzt: fetchLatestBaileysVersion wartet auf dieses Promise */
        versionGate: null,
        /** wenn gesetzt: useMultiFileAuthState wartet auf dieses Promise */
        authGate: null,
        versionResult: { version: [2, 3000, 1], isLatest: true },
        /** wenn gesetzt: fetchLatestBaileysVersion wirft diesen Fehler */
        versionError: null,
        /** Aufrufe von fetchLatestWaWebVersion (Version, die WhatsApp Web selbst ausliefert) */
        webVersionCalls: [],
        /** Vorgabe: sw.js nicht erreichbar → eingebauter Rückfallwert (älter als jede Testversion) */
        webVersionResult: { version: [2, 3000, 0], isLatest: false, error: new Error("sw.js nicht erreichbar") },
        /** wenn gesetzt: fetchLatestWaWebVersion wirft diesen Fehler */
        webVersionError: null,
        pairingError: null,
        socketsFor(sessionId) {
            return fake.sockets.filter((sock) => sock.sessionId === sessionId);
        },
        lastSocket(sessionId) {
            const list = fake.socketsFor(sessionId);
            return list[list.length - 1];
        }
    };
    const sessionIdFromDir = (dir) => path.basename(String(dir)).replace(/_neelegirly$/, "");
    const mod = {
        __esModule: true,
        DisconnectReason,
        proto: { WebMessageInfo: { Status } },
        PHONENUMBER_MCC: { "49": 262, "1": 310, "62": 510 },
        Browsers: { ubuntu: (name) => ["Ubuntu", name, "22.04"] },
        patchMessageForMdIfRequired: (msg) => msg,
        makeCacheableSignalKeyStore: (keys) => keys,
        downloadMediaMessage: async () => Buffer.from("media"),
        checkNpmVersion: async (name, current) => ({ current, latest: current, hasUpdate: false, source: "npm" }),
        fetchLatestBaileysVersion: async (options) => {
            fake.versionCalls.push(options);
            if (fake.versionGate) {
                await fake.versionGate;
            }
            if (fake.versionError) {
                throw fake.versionError;
            }
            return fake.versionResult;
        },
        fetchLatestWaWebVersion: async (options) => {
            fake.webVersionCalls.push(options);
            if (fake.webVersionError) {
                throw fake.webVersionError;
            }
            return fake.webVersionResult;
        },
        useMultiFileAuthState: async (dir) => {
            const sessionId = sessionIdFromDir(dir);
            fake.authCalls.push(sessionId);
            if (fake.authGate) {
                await fake.authGate;
            }
            if (fake.brokenAuth.has(sessionId)) {
                throw fake.brokenAuth.get(sessionId);
            }
            fs.mkdirSync(dir, { recursive: true });
            const credsFile = path.join(dir, "creds.json");
            let creds = { registered: false };
            try {
                creds = JSON.parse(fs.readFileSync(credsFile, "utf8"));
            }
            catch (_error) { }
            return {
                state: { creds, keys: { __sessionId: sessionId } },
                saveCreds: async () => {
                    fake.saveCount += 1;
                    const gate = fake.saveGates.shift();
                    if (gate) {
                        await gate;
                    }
                    fs.writeFileSync(credsFile, JSON.stringify(creds));
                }
            };
        },
        default: (config) => {
            const sock = new FakeSocket(config, fake);
            // Sitzung über den Auth-State zuordnen (makeCacheableSignalKeyStore reicht keys durch)
            sock.sessionId = config && config.auth && config.auth.keys ? config.auth.keys.__sessionId : undefined;
            if (fake.brokenSocket.has(sock.sessionId)) {
                throw fake.brokenSocket.get(sock.sessionId);
            }
            fake.sockets.push(sock);
            return sock;
        }
    };
    mod.makeWASocket = mod.default;
    fake.module = mod;
    return fake;
};

const installFakeBaileys = (options = {}) => {
    const fake = createFakeBaileys(options);
    const resolved = require.resolve("@neelegirly/baileys");
    require.cache[resolved] = {
        id: resolved,
        filename: resolved,
        loaded: true,
        exports: fake.module,
        children: [],
        paths: []
    };
    return fake;
};

module.exports = { installFakeBaileys, createFakeBaileys, DisconnectReason, FakeSocket };
