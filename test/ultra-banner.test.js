"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const wa = require("../dist/Socket/index.js");
const pkg = require("../package.json");

test("Ultra-Banner: echte Versionen, Upstream getrennt, ohne Farbe ohne ANSI", () => {
    const text = wa.formatUltraBanner({ waApi: { current: pkg.version, latest: pkg.version, hasUpdate: false }, baileys: { current: "x", latest: "x", hasUpdate: false } });
    assert.match(text, /NEELEGIRLY ULTRA DEVELOPMENT/);
    assert.match(text, new RegExp(`WA-API:\\s+${pkg.version.replace(/\./g, "\\.")}`));
    assert.match(text, /Baileys:\s+\d+\.\d+\.\d+/);
    assert.match(text, /Libsignal:\s+\d+\.\d+\.\d+/);
    assert.match(text, /Upstream:\s+WhiskeySockets/);
    assert.match(text, /Update:\s+✅ aktuell/);
    assert.match(text, /Developed and maintained by Neele/);
    assert.equal(/\u001b\[/.test(text), false, "keine Farbcodes");
});

test("Ultra-Banner: Update verfügbar, Registry nicht erreichbar, Farbe nur auf Wunsch", () => {
    assert.match(wa.formatUltraBanner({ waApi: { hasUpdate: true, latest: "9.9.9" }, baileys: null }), /🆕 verfügbar: wa-api 9\.9\.9/);
    assert.match(wa.formatUltraBanner(null), /Registry nicht erreichbar/);
    assert.equal(/\u001b\[/.test(wa.formatUltraBanner(null, { color: true })), true);
    assert.match(wa.formatUltraBanner(null, { connection: "verbunden" }), /Connection:\s+verbunden/);
});

test("Ultra-Banner: keine Geheimnis-artigen Felder", () => {
    const text = wa.formatUltraBanner({ waApi: { hasUpdate: false, latest: "1" }, baileys: { hasUpdate: false, latest: "1" } });
    assert.equal(/creds|noiseKey|signedIdentityKey|@s\.whatsapp\.net|\+\d{6,}/i.test(text), false);
});
