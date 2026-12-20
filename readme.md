<div align="center">

<img src="https://raw.githubusercontent.com/neelegirly/wa-api/main/docs/banner-ultra.svg" width="100%" alt="NEELEGIRLY WA-API ULTRA · @neelegirly/wa-api" />

# 💌 @neelegirly/wa-api

**Multi-Session-WhatsApp für Bots — mit echtem Lifecycle-Management** 🌸<br/>
QR · Pairing-Code · Pause/Resume · PM2-freundliche Neustarts · Selbstheilung gegen 405

[![npm](https://img.shields.io/npm/v/%40neelegirly%2Fwa-api?style=for-the-badge&logo=npm&label=npm&color=ff8fc7)](https://www.npmjs.com/package/@neelegirly/wa-api)
[![Downloads](https://img.shields.io/npm/dm/%40neelegirly%2Fwa-api?style=for-the-badge&label=Downloads&color=c9a7ff)](https://www.npmjs.com/package/@neelegirly/wa-api)
[![Node](https://img.shields.io/badge/Node-22%20%C2%B7%2024%20(CI)-ffb7d5?style=for-the-badge&logo=node.js&logoColor=white)](#-kompatibilität)
[![Lizenz](https://img.shields.io/npm/l/%40neelegirly%2Fwa-api?style=for-the-badge&label=Lizenz&color=b39ddb)](LICENSE)
[![Release](https://img.shields.io/github/actions/workflow/status/neelegirly/wa-api/npm-veroeffentlichen.yml?style=for-the-badge&label=Release&logo=githubactions&logoColor=white&color=ff8fc7)](https://github.com/neelegirly/wa-api/actions/workflows/npm-veroeffentlichen.yml)

[![baileys](https://img.shields.io/npm/v/%40neelegirly%2Fbaileys?style=flat-square&label=%40neelegirly%2Fbaileys&color=ffb7d5)](https://www.npmjs.com/package/@neelegirly/baileys)
[![libsignal](https://img.shields.io/npm/v/%40neelegirly%2Flibsignal?style=flat-square&label=%40neelegirly%2Flibsignal&color=c9a7ff)](https://www.npmjs.com/package/@neelegirly/libsignal)

[**✨ Neu**](#-whats-new-in-neelegirly-ultra) · [**📦 Installation**](#-installation) · [**⚡ Schnellstart**](#-schnellstart) · [**🔀 Lifecycle**](#-multi-session-lifecycle) · [**🧠 PM2**](#-pm2--warm-restart) · [**🔔 Update & Banner**](#-update-notify--start-banner) · [**🔒 Sicherheit**](#-sicherheit) · [**🧭 Kompatibilität**](#-kompatibilität) · [**🔁 Migration**](#-migration-von-19x) · [**📝 Release Notes**](#-release-notes)

</div>

---

## 💖 Was ist `@neelegirly/wa-api`?

`@neelegirly/wa-api` ist die komfortable Multi-Session-Schicht über
[`@neelegirly/baileys`](https://www.npmjs.com/package/@neelegirly/baileys). Der Wrapper nimmt dir den nervigen Teil ab:
Session-Lifecycle, Zugangsdaten-Ablage, QR-/Pairing-Callbacks, Update-Status und das Wiederanlaufen nach Neustarts —
viele Nummern in **einem** Prozess.

> 🌷 Die Neelegirly-Versionsnummern sind **unabhängig** von WhiskeySockets. Upstream-Grundlage des Stacks:
> **WhiskeySockets Baileys 7.1.1** (Sicherheitsteil aus **7.0.2** portiert) und **WhiskeySockets libsignal 6.0.1**.

---

## ✨ WHAT'S NEW IN NEELEGIRLY ULTRA

**Version `1.10.0`** — wa-api auf **`@neelegirly/baileys` 2.5.0** (Sicherheits-Release) und damit
**`@neelegirly/libsignal` 1.0.37**. Die API von wa-api bleibt gleich.

### 🛡️ Aus Upstream — über baileys 2.5.0 (Sicherheitsteil aus WhiskeySockets 7.0.2 + 7.0.0-rc12, von Hand portiert)

| | Was | Wirkung |
|---|---|---|
| 🚫 | **Keine gefälschten Nachrichten** (GHSA-qvv5, kritisch) | Verlaufs-, App-State- und placeholderResend-Nachrichten zählen nur noch vom eigenen Gerät. |
| 🔏 | **Geprüfte Server-Zertifikate** | Der Noise-Handshake prüft jetzt die Signaturen der Zertifikatskette bis zur festen WhatsApp-Wurzel. |
| 💥 | **Keine Abstürze durch kaputte Stanzas** | Ein werfender Listener oder ein abgebrochener Medien-Download beendet weder Verbindung noch Prozess. |
| 🖼️ | **Medien nur von WhatsApp-Hosts, mit MAC-Prüfung** | `downloadMediaMessage` wirft bei verfälschten oder gekürzten Medien, statt kaputte Daten zu liefern. |
| 🌐 | **Keine Link-Vorschau ins lokale Netz** | Blockierte Ziele ergeben einfach keine Vorschau. |
| 📁 | **Auth-Dateien bleiben im Ordner** | Sender-Key-IDs nur als Gruppen-/Broadcast-JID, `\` wird im Dateinamen ersetzt. |
| 🔌 | **Stabilität aus 7.1.1** | WebSocket-Upgrade ohne 101 hängt nicht mehr in CONNECTING; Anruf-Ereignisse robuster. |

### 🌸 Neelegirly-eigene Erweiterungen

| | Was | Seit |
|---|---|---|
| 🎵 | **Neues WhatsApp-Web-Schema `2.3000.1056665813`, Sound-Sticker** kommen ungefiltert in `onMessageReceived` an (enthält den nie einzeln veröffentlichten Stand 1.9.4) | `1.10.0` |
| 🎀 | **Start-Banner** mit den installierten Stack-Versionen und dem Update-Status ([mehr](#-start-banner)) | `1.10.0` |
| 🩹 | **WhatsApp-Web-Version aus zwei Quellen** — WhatsApp Web selbst und Versions-Pin; behebt die 405-Schleife vom 01.12.2026 | `1.9.2` · `1.9.3` |
| ⏱️ | **Kein Hänger bei vielen alten Signal-Sitzungen** (über libsignal 1.0.35) | `1.9.1` |
| 📦 | **Schlanke Laufzeit:** `jest` raus, 399 → 131 Pakete; robuste Sitzungen in einem Prozess, `startDelayMs` | `1.9.0` |

### 🚧 Noch nicht enthalten

Aus WhiskeySockets 7.1.1 bewusst **nicht** übernommen (eigene Prüfung am echten Kanal nötig, laut CHANGELOG von
baileys 2.5.0): **Kanal-/Newsletter-Medien, -Umfragen und -Bearbeiten**, **HD-Doppel-Uploads**, `protococktail` und der
**Rust-Kern** (`@whiskeysockets/baileys-core`, noch 0.x).

---

## 📦 Installation

```bash
npm install @neelegirly/wa-api
```

```bash
pnpm add @neelegirly/wa-api
```

```bash
yarn add @neelegirly/wa-api
```

`@neelegirly/baileys` und `@neelegirly/libsignal` kommen exakt gepinnt mit — du musst sie nicht selbst installieren.

**Bestehendes Setup aktualisieren** ✨

```bash
npm install @neelegirly/wa-api@latest --save-exact
```

Danach die App einmal neu starten; die Sessions laufen mit ihren gespeicherten Zugangsdaten weiter.

---

## ⚡ Schnellstart

```js
const waApi = require('@neelegirly/wa-api')

// Verbunden 💚
waApi.onConnected((sessionId) => {
  console.log(`✅ ${sessionId} ist verbunden`)
})

// Jede eingehende Nachricht – mit msg.sessionId
waApi.onMessageReceived(async (msg) => {
  const text = msg.message?.conversation || msg.message?.extendedTextMessage?.text || ''
  const jid = msg.key?.remoteJid
  if (!jid || msg.key?.fromMe) return

  if (text.toLowerCase() === 'ping') {
    await waApi.sendMessage(msg.sessionId, jid, { text: 'pong 🌸' })
  }
})

async function start() {
  await waApi.checkForUpdates()
  await waApi.startSession('main-session', {
    printQR: true,     // QR im Terminal
    autoStart: true,   // nach einem Neustart wieder starten
    retryLimit: 10     // Wiederverbindungen bis zum Fehlerstatus
  })
}

start().catch(console.error)
```

```ts
// TypeScript / ESM
import * as waApi from '@neelegirly/wa-api'
```

---

## 🔀 Multi-Session-Lifecycle

```js
const waApi = require('@neelegirly/wa-api')

async function verwalten() {
  // Session per QR
  await waApi.startSession('verkauf', { printQR: true, autoStart: true })

  // Session per Pairing-Code (Nummer kommt aus deiner Konfiguration)
  await waApi.startSessionWithPairingCode('support', {
    phoneNumber: process.env.SUPPORT_NUMMER,
    autoStart: true
  })

  await waApi.pauseSession('verkauf')     // aus, Zugangsdaten bleiben
  await waApi.resumeSession('verkauf')    // wieder an
  await waApi.stopSession('support')      // aus, Zugangsdaten bleiben

  console.log(waApi.getSessionStatus('verkauf'))   // z. B. 'running'
  console.log(waApi.getSessionInfo('verkauf'))     // Metadaten aus der Registry
  console.log(waApi.getAllManagedSessions())       // alle bekannten Sessions, auch offline

  await waApi.deleteSession('support')    // Session, Registry-Eintrag und Zugangsdaten weg
}

verwalten().catch(console.error)
```

### Status einer Session

| Status | Bedeutung |
| --- | --- |
| `new` | bekannt, aber noch nie erfolgreich gestartet |
| `starting` | Start ausgelöst, QR/Initialisierung läuft |
| `connecting` | Socket verbindet sich oder wartet auf eine Wiederverbindung |
| `running` | online |
| `paused` | bewusst pausiert, bleibt aus |
| `stopped` | bewusst gestoppt, bleibt aus |
| `deleted` | Session und Zugangsdaten entfernt |
| `error` | Fehlerzustand (z. B. `retryLimit` erreicht, Start gescheitert) |

### Was der Lifecycle für dich erledigt 🧁

- **Isolation:** Ein Fehler in der Ereignis-Verarbeitung einer Session wird protokolliert (`lastError`) und beendet nicht
  den ganzen Prozess. Eine Session, die nicht startet, wird `error` — die übrigen starten trotzdem.
- **Wiederverbindung:** 1,4 s × Versuch (höchstens 8 s) plus bis zu 25 % Zufallsstreuung, bis `retryLimit`
  (Standard 10). Stop, Pause, Löschen oder ein neuer Start brechen eine wartende Wiederverbindung sauber ab.
- **Keine verlorenen Nachrichten beim Abbruch:** Der alte Socket liefert gepufferte Nachrichten noch an
  `onMessageReceived`/`onMessageUpdate`; Status und Zugangsdaten kommen nur vom aktuellen Socket.
- **Kein Doppelstart:** Ein zweiter (auch gleichzeitiger) Start derselben Session wird abgelehnt.

### Ablage der Zugangsdaten 💾

| | Standard | Weiter erkannt (Altbestand) |
| --- | --- | --- |
| Wurzelordner (relativ zum Arbeitsordner) | `Neelegirly_Sessions` | `sessions_neelegirly`, `wa_credentials` |
| Ordner je Session | `${sessionId}_neelegirly` | `${sessionId}_credentials_neelegirly`, `${sessionId}_credentials` |
| Registry | `Neelegirly_Sessions/.neelegirly-session-registry.json` | Registry in den alten Wurzelordnern |

Alte Ordner werden bei Bedarf ins neue Schema überführt, leere Ordner ignoriert (keine Phantom-Sessions).
`pauseSession()`/`stopSession()` behalten die Zugangsdaten, `deleteSession()` entfernt neue und alte Ordner.

---

## 🧠 PM2 & Warm-Restart

**Ein** PM2-Prozess für die App — nicht einer pro Session. Die Sessions verwaltet wa-api im Prozess:

```bash
pm2 start index.js --name bot
```

```js
const waApi = require('@neelegirly/wa-api')

async function wiederherstellen() {
  // startet nur Sessions mit desiredState 'running' und autoStart !== false
  // startDelayMs: Abstand zwischen zwei Starts, damit sich nicht alle gleichzeitig anmelden
  const gestartet = await waApi.loadSessionsFromStorage({ startDelayMs: 500 })
  console.log('♻️ Wiederhergestellt:', gestartet)
}

wiederherstellen().catch(console.error)
```

Pausierte oder gestoppte Sessions bleiben auch nach einem Neustart absichtlich ruhig. Sessions, die während der Schleife
gestoppt, pausiert oder gelöscht werden, werden nicht mehr gestartet.

---

## 🔔 Update Notify & Start-Banner

```js
const waApi = require('@neelegirly/wa-api')

async function updates() {
  const snapshot = await waApi.checkForUpdates({ force: true })
  console.log(snapshot.waApi)          // { current, latest, hasUpdate, … } oder null
  console.log(snapshot.baileys)
  console.log(waApi.getUpdateStatus()) // zuletzt gespeicherter Snapshot
}

updates().catch(console.error)
```

- `checkForUpdates()` prüft `@neelegirly/wa-api` und `@neelegirly/baileys`: zuerst die npm-Registry, sonst die letzte
  GitHub-Veröffentlichung (je 5 s Zeitgrenze).
- Das Ergebnis wird zwischengespeichert; `{ force: true }` holt es neu.

### 🎀 Start-Banner

Beim ersten Session-Start im Prozess gibt wa-api ein kompaktes Banner aus. Es zeigt die **installierten** Versionen von
Baileys, Libsignal und WA-API, die Upstream-Grundlage, die verwendete WhatsApp-Web-Version und den Update-Status. Ohne
Terminal (z. B. in PM2-Logs) oder mit gesetztem `NO_COLOR` erscheint es ohne Farbcodes. Zugangsdaten, Schlüssel oder
Kontodaten stehen nie darin.

---

## 🎧 Ereignisse

```js
const waApi = require('@neelegirly/wa-api')

waApi.onQRUpdated(({ sessionId, qr }) => console.log('📱 QR für', sessionId, qr))
waApi.onPairingCode((sessionId, code) => console.log('🔑 Pairing-Code', sessionId, code))
waApi.onConnecting((sessionId) => console.log('🟡 verbindet', sessionId))
waApi.onConnected((sessionId) => console.log('🟢 verbunden', sessionId))
waApi.onDisconnected((sessionId) => console.log('🔴 getrennt', sessionId))
waApi.onMessageUpdate((sessionId, update) => console.log('📬', sessionId, update.messageStatus))
```

Mehrere Listener je Ereignis sind erlaubt; `messages.upsert`/`messages.update` kommen als vollständige Batches an.

---

## 📚 API-Übersicht

| Funktion | Beschreibung |
| --- | --- |
| `startSession(id, options)` | Session per QR (oder `options.method`) starten |
| `startSessionWithPairingCode(id, options)` | Session per Pairing-Code starten (`phoneNumber` nötig) |
| `startWhatsapp(id, options)` | veralteter Alias für `startSession()` |
| `pauseSession(id)` · `stopSession(id)` | ausschalten, Zugangsdaten bleiben |
| `resumeSession(id, options?)` | pausierte/gestoppte Session wieder starten |
| `deleteSession(id)` | Session, Registry-Eintrag und Zugangsdaten löschen |
| `getSession(id)` · `getAllSession()` | aktiver Socket einer Session · alle online laufenden |
| `getSessionInfo(id)` · `getSessionStatus(id)` | Metadaten · nur der Status |
| `getAllManagedSessions()` | alle bekannten Sessions mit Metadaten, auch offline |
| `getAllSessionData()` | alle online laufenden Sockets als Objekt `{ [id]: socket }` |
| `loadSessionsFromStorage(options?)` | Sessions nach Neustart wiederherstellen (`{ startDelayMs }`) |
| `sendMessage(sessionId, jid, content, options?)` | senden — `jid` darf auch eine Telefonnummer sein (`+49 …`, `0049-…`) |
| `relayMessage(sessionId, jid, content, options?)` | rohes Nachrichten-Stanza senden |
| `sendStatusMentions(sessionId, content, options?)` | Status-Erwähnung |
| `checkForUpdates(options?)` · `getUpdateStatus()` | Update-Prüfung · letzter Snapshot |
| `onMessageReceived` · `onMessageUpdate` · `onQRUpdated` · `onConnected` · `onDisconnected` · `onConnecting` · `onPairingCode` | Ereignis-Listener |

`content` ist ein Baileys-`AnyMessageContent`, z. B. `{ text }`, `{ image: { url }, caption }`, `{ video: { url } }`,
`{ audio, mimetype, ptt }`, `{ document: { url }, mimetype }`, `{ poll: { name, values, selectableCount } }`,
`{ react: { text, key } }`, `{ delete: key }`, `{ location: { degreesLatitude, degreesLongitude } }`.
Sound-Sticker liest du mit `extractStickerAudio` direkt aus `@neelegirly/baileys` — wa-api reicht keine baileys-Helfer
durch.

---

## 🔒 Sicherheit

### Behoben über `@neelegirly/baileys` 2.5.0 (Upstream-Advisories aus WhiskeySockets 7.0.2 und 7.0.0-rc12)

| Advisory | Schwere | Kurz |
| --- | --- | --- |
| [GHSA-qvv5-jq5g-4cgg](https://github.com/advisories/GHSA-qvv5-jq5g-4cgg) | kritisch | Keine gefälschten Nachrichten, App-State-Schlüssel oder Verläufe von fremden Absendern (Protokoll-Typen nur vom eigenen Gerät) |
| [GHSA-xq6x-f65q-gm4j](https://github.com/advisories/GHSA-xq6x-f65q-gm4j) | hoch | Server-Zertifikat im Noise-Handshake wird jetzt vollständig per Signatur geprüft; `Curve.verify` liefert bei falscher Signatur `false` |
| [GHSA-mpch-h3qj-2v56](https://github.com/advisories/GHSA-mpch-h3qj-2v56) | hoch | Keine Prozessabstürze durch werfende Listener, abgebrochene Medien-Downloads oder Präsenz ohne Kind |
| [GHSA-j837-5w38-8ccf](https://github.com/advisories/GHSA-j837-5w38-8ccf) | mittel | Medien nur von `https://*.whatsapp.net`, sichere Weiterleitungen, Medien-MAC bei vollen Downloads |
| [GHSA-cwvh-p3gm-x27q](https://github.com/advisories/GHSA-cwvh-p3gm-x27q) | mittel | Link-Vorschau: kein Zugriff auf interne Adressen (auch gegen DNS-Umbindung) |
| [GHSA-6v5f-rv4q-qmqr](https://github.com/advisories/GHSA-6v5f-rv4q-qmqr) | niedrig | Auth-Dateien bleiben im Auth-Ordner |

Über `@neelegirly/libsignal` 1.0.37 (Upstream libsignal 6.0.1):
[GHSA-26m9-5cgg-jg63](https://github.com/advisories/GHSA-26m9-5cgg-jg63) — keine Sitzungsschlüssel in Logs, dazu
strenge MAC-Länge mit Vergleich in konstanter Zeit.

### ⚠️ `getMessage`-Filter (GHSA-mchp-4q3r-rw7m)

Für Retry-Receipts ([GHSA-mchp-4q3r-rw7m](https://github.com/advisories/GHSA-mchp-4q3r-rw7m)) gibt es in baileys 2.5.0
**keinen** Code-Fix: Der eingebaute Cache enthielt schon immer nur eigene gesendete Nachrichten. wa-api reicht aber einen
eigenen `getMessage`-Hook aus `global.__neelegirlyWa` an den Socket weiter. Wer dort auch **empfangene** Nachrichten
liefert, muss selbst auf eigene Nachrichten filtern:

```js
const meinSpeicher = new Map() // deine eigene Ablage gesendeter Nachrichten: id → proto.IMessage

global.__neelegirlyWa = {
  ...(global.__neelegirlyWa || {}),
  // Nur eigene, gesendete Nachrichten für Retry-Anfragen herausgeben
  getMessage: async (key) => (key && key.fromMe ? meinSpeicher.get(key.id) : undefined)
}
// erst danach startSession(...) aufrufen
```

**Grundregeln** 🔐 — Session-Ordner und `creds.json` immer privat halten · kein Spam, keine unerlaubte Überwachung.

---

## 🧭 Kompatibilität

### Node.js

`package.json` von wa-api enthält **kein** `engines`-Feld; `@neelegirly/baileys` 2.5.0 erklärt `node >= 16.0.0`. Belegt
getestet ist: Die Release-Pipeline ([`.github/workflows/npm-veroeffentlichen.yml`](.github/workflows/npm-veroeffentlichen.yml)) installiert frisch
und führt `npm test` mit **Node 22 und Node 24** aus, bevor veröffentlicht wird.

### Paketversionen

| `@neelegirly/wa-api` | `@neelegirly/baileys` (exakt gepinnt) | `@neelegirly/libsignal` | Hinweis |
| --- | --- | --- | --- |
| **`1.10.0`** | **`2.5.0`** | **`1.0.37`** | Sicherheits-Release, enthält 1.9.4 |
| `1.9.4` | `2.4.0` | `1.0.35` | nie einzeln veröffentlicht |
| `1.9.3` | `2.3.2` | `1.0.35` | Versionswächter in baileys (`quelle`) |
| `1.9.2` | `2.3.1` | `1.0.35` | WhatsApp-Web-Version aus zwei Quellen |
| `1.9.1` | `2.3.1` | `1.0.35` | Event-Loop-Freigabe |
| `1.9.0` | `2.3.0` | `1.0.34` | schlanke Laufzeit |

Quelle: CHANGELOG dieses Pakets und von `@neelegirly/baileys`. Upstream-Grundlage: WhiskeySockets Baileys 7.1.1
(Sicherheit 7.0.2), WhiskeySockets libsignal 6.0.1.

### Geräte

In dieser Runde gab es **keine Gerätetests**. Die Abnahme-Vorlage für Sound-Sticker im baileys-Repository
(`docs/onimai-abnahme-sound-sticker.md`) ist noch nicht ausgefüllt; einen anderen schriftlichen Gerätebeleg gibt es nicht.

| Plattform | Status |
| --- | --- |
| 🤖 Android | Not Tested |
| 🍎 iOS | Not Tested |
| 🖥️ WhatsApp Desktop | Not Tested |
| 🌐 WhatsApp Web | Not Tested |

---

## 🔁 Migration von 1.9.x

Die API von wa-api ist gleich geblieben. Verhaltensänderungen kommen aus baileys 2.4.0/2.5.0:

- **Medien:** `downloadMediaMessage` (aus `@neelegirly/baileys`) wirft bei verfälschten oder gekürzten Medien
  (`Media MAC mismatch` / `Media file is truncated or malformed`), statt kaputte Daten zu liefern. Teil-Downloads
  (`startByte`/`endByte`) werden nicht per MAC geprüft. Eine `url` zählt nur auf `https://*.whatsapp.net`, `directPath`
  muss mit genau einem `/` beginnen.
- **Link-Vorschau:** Ziele im lokalen Netz liefern keine Vorschau mehr — ohne Fehler.
- **Sound-Sticker:** `{ sticker, audio }` sendet seit baileys 2.4.0 einen Sound-Sticker statt still nur den Sticker.
  Eingehende Sound-Sticker liegen unter `message.audioStickerMessage.message.stickerMessage.audioMessage`.
- **Schema:** Die in baileys 2.4.0 verschobenen Proto-Pfade (`HistorySyncType`, `PollType`, `BotFeedbackMessage`,
  `CarouselCardType`) nutzt wa-api nicht — prüfe sie nur, wenn deine App sie direkt aus baileys liest.
- **Sitzungen und Auth-Ordner** bleiben unverändert, kein neuer QR nötig.

---

## 📝 Release Notes

- **`1.10.0`** — 🛡️ baileys `2.5.0` (Sicherheits-Port WhiskeySockets 7.0.2), libsignal `1.0.37`, enthält 1.9.4.
- **`1.9.4`** *(nicht einzeln veröffentlicht)* — 🎵 baileys `2.4.0`: Schema `2.3000.1056665813`, Sound-Sticker.
- **`1.9.3`** — 🛡️ baileys `2.3.2` mit Versionswächter; nur noch eine sw.js-Abfrage je Auflösung.
- **`1.9.2`** — 🩹 WhatsApp-Web-Version aus zwei Quellen: behebt die 405-Schleife vom 01.12.2026.
- **`1.9.1`** — ⏱️ baileys `2.3.1` → libsignal `1.0.35` mit Event-Loop-Freigabe.
- **`1.9.0`** — 📦 baileys `2.3.0`, `jest` raus aus der Laufzeit, robustere Sessions.

Alle Details: [CHANGELOG.md](CHANGELOG.md) · Tags und Releases auf
[GitHub](https://github.com/neelegirly/wa-api/releases)

---

## 🔗 Links

| | |
| --- | --- |
| 📦 npm | [@neelegirly/wa-api](https://www.npmjs.com/package/@neelegirly/wa-api) |
| 🐙 GitHub | [neelegirly/wa-api](https://github.com/neelegirly/wa-api) · [Issues](https://github.com/neelegirly/wa-api/issues) |
| 🌸 Schwesterpakete | [@neelegirly/baileys](https://www.npmjs.com/package/@neelegirly/baileys) · [@neelegirly/libsignal](https://www.npmjs.com/package/@neelegirly/libsignal) |
| 💜 Onimai | [onimai.eu](https://onimai.eu) |

---

## ⚖️ Lizenz & Herkunft

- Lizenztext dieses Pakets: [LICENSE](LICENSE).
- Baut auf **[WhiskeySockets/Baileys](https://github.com/WhiskeySockets/Baileys)** (MIT) auf — über den Fork
  `@neelegirly/baileys`; das Signal-Protokoll kommt aus `@neelegirly/libsignal` (Grundlage
  [libsignal-node](https://github.com/WhiskeySockets/libsignal-node)).
- Nicht offiziell mit WhatsApp oder Meta verbunden. Nur für erlaubte Zwecke — kein Spam, keine Stalkerware.

---

<div align="center">

<img src="https://raw.githubusercontent.com/neelegirly/wa-api/main/docs/bilder/neele.jpg" width="140" alt="Neele" />

**🌸 Entwickelt und gepflegt von Neele · Powered by Onimai · [onimai.eu](https://onimai.eu) 💜**

<sub>© 2026 – @neelegirly/wa-api · Made with 🎀 by Neelegirly</sub>

</div>
