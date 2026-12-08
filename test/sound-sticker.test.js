"use strict";
/**
 * 1.9.4: Sound-Sticker (ab @neelegirly/baileys 2.4.0) kommen vollständig bis zu den Bots.
 *
 * wa-api filtert keine Nachrichtentypen: messages.upsert geht an ON_MESSAGE_RECEIVED. Diese Tests belegen das über die
 * Baileys-Attrappe – für einen Sound-Sticker (`audioStickerMessage` 134 mit `stickerMessage.audioMessage` 26) und für
 * Nachrichten mit Feldern, die es heute noch nicht gibt. Zusätzlich wird eine Nachricht mit dem ECHTEN Schema von
 * baileys kodiert und dekodiert (so, wie sie aus dem Netz käme) und danach mit dem echten `extractStickerAudio` gelesen.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
// Echtes baileys VOR der Attrappe laden (setupEnvironment ersetzt danach den require-Cache-Eintrag).
const realBaileys = require("@neelegirly/baileys");
const { setupEnvironment, flush } = require("./support/env");

const env = setupEnvironment("wa-sound-sticker");
const { api } = env;
test.after(() => env.cleanup());

const received = [];
api.onMessageReceived((msg) => received.push(msg));

const JID = "491511234567@s.whatsapp.net";

const soundSticker = (id) => ({
    key: { remoteJid: JID, fromMe: false, id },
    messageTimestamp: 1764800000,
    pushName: "Neele",
    message: {
        audioStickerMessage: {
            message: {
                stickerMessage: {
                    url: "https://mmg.whatsapp.net/v/t62.15575-24/sticker.enc",
                    fileSha256: Buffer.from("a".repeat(32)),
                    fileEncSha256: Buffer.from("b".repeat(32)),
                    mediaKey: Buffer.from("c".repeat(32)),
                    mimetype: "image/webp",
                    height: 512,
                    width: 512,
                    directPath: "/v/t62.15575-24/sticker.enc",
                    fileLength: 24680,
                    isAnimated: false,
                    audioMessage: {
                        url: "https://mmg.whatsapp.net/v/t62.7114-24/ton.enc",
                        mimetype: "audio/ogg; codecs=opus",
                        fileSha256: Buffer.from("d".repeat(32)),
                        fileLength: 13579,
                        seconds: 3,
                        ptt: false,
                        mediaKey: Buffer.from("e".repeat(32)),
                        fileEncSha256: Buffer.from("f".repeat(32)),
                        directPath: "/v/t62.7114-24/ton.enc",
                        waveform: Buffer.from(Array.from({ length: 64 }, (_, i) => i))
                    }
                }
            }
        }
    }
});

const openSession = async (id) => {
    const sock = await api.startSession(id);
    sock.emit({ "connection.update": { connection: "open" } });
    await flush();
    return sock;
};

const take = (id) => received.find((msg) => msg.key && msg.key.id === id);

test("Sound-Sticker kommt vollständig und unverändert in ON_MESSAGE_RECEIVED an", async () => {
    const sock = await openSession("snd");
    const raw = soundSticker("SND1");
    // Vergleich gegen eine frisch gebaute, gleiche Nachricht (structuredClone würde Buffer zu Uint8Array machen)
    const snapshot = soundSticker("SND1");

    sock.emit({ "messages.upsert": { type: "notify", messages: [raw] } });
    await flush();

    const msg = take("SND1");
    assert.ok(msg, "Sound-Sticker wurde zugestellt");
    assert.equal(msg.sessionId, "snd");
    assert.equal(msg.upsertType, "notify");
    assert.deepEqual(msg.key, snapshot.key);
    assert.equal(msg.messageTimestamp, snapshot.messageTimestamp);
    assert.equal(msg.pushName, snapshot.pushName);
    // Inhalt: dasselbe Objekt, das Baileys geliefert hat, und inhaltlich unverändert (kein Feld entfernt oder umgebaut)
    assert.equal(msg.message, raw.message, "message wird durchgereicht, nicht kopiert oder umgebaut");
    assert.deepEqual(msg.message, snapshot.message);
    const sticker = msg.message.audioStickerMessage.message.stickerMessage;
    assert.equal(sticker.mimetype, "image/webp");
    assert.equal(sticker.audioMessage.mimetype, "audio/ogg; codecs=opus");
    assert.equal(sticker.audioMessage.seconds, 3);
    assert.equal(sticker.audioMessage.waveform.length, 64);
    // Die gewohnten Helfer hängen trotzdem dran
    assert.equal(typeof msg.saveImage, "function");
    assert.equal(api.getSessionStatus("snd"), "running");
});

test("Sound-Sticker aus dem echten Schema von baileys (kodiert → dekodiert) kommt an und ist mit extractStickerAudio lesbar", async () => {
    const { proto, extractStickerAudio } = realBaileys;
    assert.equal(typeof extractStickerAudio, "function", "baileys bietet extractStickerAudio (ab 2.4.0)");
    const sock = await openSession("snd-proto");
    const source = soundSticker("SND2");
    const wire = proto.Message.encode(proto.Message.fromObject(source.message)).finish();
    // Feld 134, Länge-begrenzt: Schlüssel 134 << 3 | 2 = 0x432 → Varint b2 08
    assert.equal(Buffer.from(wire.subarray(0, 2)).toString("hex"), "b208", "audioStickerMessage hat Feldnummer 134");
    const decoded = proto.Message.decode(wire);
    const raw = { key: source.key, messageTimestamp: source.messageTimestamp, message: decoded };

    sock.emit({ "messages.upsert": { type: "notify", messages: [raw] } });
    await flush();

    const msg = take("SND2");
    assert.ok(msg, "dekodierter Sound-Sticker wurde zugestellt");
    assert.equal(msg.message, decoded);
    const teile = extractStickerAudio(msg);
    assert.ok(teile && teile.isAudioSticker, "extractStickerAudio erkennt den Sound-Sticker in der zugestellten Nachricht");
    assert.equal(teile.audio.mimetype, "audio/ogg; codecs=opus");
    assert.equal(teile.audio.seconds, 3);
});

test("unbekannte künftige Felder brechen die Verarbeitung nicht ab", async () => {
    const sock = await openSession("future");
    const future = {
        key: { remoteJid: JID, fromMe: false, id: "FUT1" },
        messageTimestamp: 1764800001,
        message: { zukunftsNachricht9999: { irgendwas: { tief: [1, 2, 3] } }, messageContextInfo: { neuesFeld: true } },
        neuesTopLevelFeld: { wert: 42 }
    };
    const ohneInhalt = { key: { remoteJid: JID, fromMe: false, id: "FUT2" }, messageTimestamp: 1764800002 };
    const danach = {
        key: { remoteJid: JID, fromMe: false, id: "FUT3" },
        messageTimestamp: 1764800003,
        message: { conversation: "nach dem unbekannten Feld" }
    };
    const snapshot = structuredClone(future.message);

    sock.emit({ "messages.upsert": { type: "notify", messages: [future, ohneInhalt, null, danach] } });
    await flush();

    const msg = take("FUT1");
    assert.ok(msg, "Nachricht mit unbekanntem Feld wurde zugestellt");
    assert.deepEqual(msg.message, snapshot);
    assert.deepEqual(msg.neuesTopLevelFeld, { wert: 42 });
    assert.ok(take("FUT2"), "Nachricht ohne message-Inhalt wurde zugestellt");
    assert.equal(take("FUT3")?.message?.conversation, "nach dem unbekannten Feld", "folgende Nachricht kommt trotzdem an");
    assert.equal(api.getSessionStatus("future"), "running");
    assert.equal(api.getSessionInfo("future").lastError ?? null, null, "kein Fehler vermerkt");

    // Unbekanntes Feld auf dem Draht (Feldnummer 9999): der echte Dekoder überspringt es, die Nachricht kommt an
    const { proto } = realBaileys;
    const known = proto.Message.encode(proto.Message.fromObject({ conversation: "mit Zukunftsfeld" })).finish();
    // Schlüssel 9999 << 3 | 2 = 79994 → Varint fa f0 04, dann Länge 3 und drei Byte Inhalt
    const wire = Buffer.concat([Buffer.from(known), Buffer.from([0xfa, 0xf0, 0x04, 0x03, 0x01, 0x02, 0x03])]);
    const decoded = proto.Message.decode(wire);
    assert.equal(decoded.conversation, "mit Zukunftsfeld");
    sock.emit({ "messages.upsert": { type: "notify", messages: [{ key: { remoteJid: JID, fromMe: false, id: "FUT4" }, message: decoded }] }});
    await flush();
    assert.equal(take("FUT4")?.message?.conversation, "mit Zukunftsfeld");
});

test("ein werfender Bot-Rückruf hält die anderen Nachrichten nicht auf", async () => {
    const sock = await openSession("throwing");
    let calls = 0;
    api.onMessageReceived((msg) => {
        if (msg.sessionId === "throwing") {
            calls += 1;
            throw new Error("Bot kennt audioStickerMessage nicht");
        }
    });
    const originalWarn = console.warn;
    console.warn = () => { };
    try {
        sock.emit({ "messages.upsert": { type: "notify", messages: [soundSticker("THR1"), soundSticker("THR2")] } });
        await flush();
    }
    finally {
        console.warn = originalWarn;
    }
    assert.equal(calls, 2, "beide Nachrichten erreichen auch den werfenden Rückruf");
    assert.ok(take("THR1") && take("THR2"), "der andere Rückruf bekommt beide");
    assert.equal(api.getSessionStatus("throwing"), "running");
});
