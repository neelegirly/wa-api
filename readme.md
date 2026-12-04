<div align="center">

# 💌 @neelegirly/wa-api 💌

### *Multi-Session-WhatsApp für Bots — mit echtem Lifecycle-Management*
### *QR · Pairing-Code · Pause/Resume · PM2-ready · Self-Healing gegen 405*

[![npm](https://img.shields.io/npm/v/%40neelegirly%2Fwa-api?style=for-the-badge&color=c77dff&logo=npm)](https://www.npmjs.com/package/@neelegirly/wa-api)
[![baileys](https://img.shields.io/npm/v/%40neelegirly%2Fbaileys?style=for-the-badge&color=ff69b4&label=baileys)](https://www.npmjs.com/package/@neelegirly/baileys)
[![libsignal](https://img.shields.io/npm/v/%40neelegirly%2Flibsignal?style=for-the-badge&color=f4a261&label=libsignal)](https://www.npmjs.com/package/@neelegirly/libsignal)
[![Node](https://img.shields.io/badge/Node-22%20%C2%B7%2024%20getestet-4caf50?style=for-the-badge&logo=node.js)](https://nodejs.org)

<p align="center">
  <img src="https://raw.githubusercontent.com/neelegirly/wa-api/main/docs/bilder/neele.jpg" width="320" alt="Neele · @neelegirly/wa-api" />
</p>

<p align="center"><sub>gepflegt von <strong>Neele Girl</strong> · Session Registry · <code>_neelegirly</code> · läuft auf <strong>@neelegirly/baileys</strong> + <strong>@neelegirly/libsignal</strong></sub></p>

[**Neu**](#-neu-in-19) · [**Installation**](#-installation) · [**Quickstart**](#-quickstart) · [**Lifecycle**](#-session-management) · [**Storage**](#-storage--credential-migration) · [**API**](#-api-overview) · [**Release Notes**](#-release-notes)

</div>

---

## ✨ Neu in 1.9

| | Was | Kurz erklärt |
|---|---|---|
| 🩹 | **Schluss mit der 405-Schleife** (`1.9.2`, `1.9.3`) | Die WhatsApp-Web-Version kommt aus zwei Quellen — direkt von WhatsApp Web und vom Versions-Pin. Die neueste plausible gewinnt, fällt eine Quelle aus, gilt die andere. Nach einem 405 wird sofort neu geholt. |
| ⏱️ | **Kein Hänger bei vielen alten Sessions** (`1.9.1`) | Über libsignal `1.0.35` bekommt der Event-Loop beim Durchprobieren tausender Sessions regelmäßig Luft — andere Sessions und Timer laufen weiter. |
| 📦 | **Schlanke Laufzeit** (`1.9.0`) | `jest` ist keine Laufzeit-Abhängigkeit mehr, Tests laufen mit `node --test`; alle Exporte aus 1.8.15 bleiben, per Test abgesichert. |
| 🎵 | **Als Nächstes: baileys 2.4** | Neues WhatsApp-Schema, Sound-Sticker und Umfragen V5/V6 kommen mit wa-api `1.9.4` bis zu deinen Bots. |

## 💖 Was ist `@neelegirly/wa-api`?

`@neelegirly/wa-api` ist die komfortable Multi-Session-Schicht über `@neelegirly/baileys`. Der Wrapper nimmt dir den nervigen Teil ab: Session-Lifecycle, Credential-Handling, QR-/Pairing-Callbacks, Update-Status und PM2-freundliches Wiederanlaufen nach Neustarts.

```text
@neelegirly/libsignal   🔐 Krypto-Kern
        ↓
@neelegirly/baileys     🌸 WhatsApp-Web-Socket, Nachrichten, Events
        ↓
@neelegirly/wa-api      💌 Multi-Session, QR/Pairing, Neustarts (dieses Paket)
        ↓
deine App               PM2 startet nur die App — die Sessions verwaltet wa-api
```

> **PM2-Regel:** `pm2 start index.js --name bot` — **ein** Prozess für die App, nicht einer pro Session.

### Highlights auf einen Blick

| Feature | Beschreibung | Status |
|---------|--------------|--------|
| 🔀 Managed Multi-Session | Mehrere Sessions parallel inklusive Registry und Offline-Sicht | ✅ |
| ⏯️ Lifecycle API | `start`, `pause`, `stop`, `resume`, `delete` pro Session | ✅ |
| 💾 Credential-Migration | Standard ist `_neelegirly`, Legacy `_credentials_neelegirly` und `_credentials` bleiben kompatibel | ✅ |
| 🧠 PM2 Ready | `desiredState`, `autoStart` und `loadSessionsFromStorage()` für Warm-Restarts | ✅ |
| 🔔 Update Notify | Wrapper- und Baileys-Status im Start- und QR-Flow | ✅ |
| 📱 QR & Pairing | QR-Login, Pairing-Code, Retry-Limits und Callbacks | ✅ |
| 🌐 Self-Healing Version | aktuelle WhatsApp-Web-Version aus zwei Quellen, Neuversuch nach 405 | ✅ |

---

## 🚀 Installation

```bash
npm install @neelegirly/wa-api
```

`@neelegirly/baileys` und `@neelegirly/libsignal` kommen exakt gepinnt mit — du musst sie nicht selbst installieren.

### Update eines bestehenden Setups

```bash
npm install @neelegirly/wa-api@latest --save-exact
```

Danach die App einmal neu starten; die Sessions laufen mit ihren gespeicherten Zugangsdaten weiter (kein neuer QR nötig).

### Import

```js
const waApi = require('@neelegirly/wa-api')
```

```ts
import * as waApi from '@neelegirly/wa-api'
```

---

## 📖 Quickstart

```js
const waApi = require('@neelegirly/wa-api')

waApi.onConnected((sessionId) => {
  console.log(`✅ ${sessionId} ist verbunden`)
})

waApi.onMessageReceived(async (msg) => {
  const text = msg.message?.conversation || msg.message?.extendedTextMessage?.text || ''
  const jid = msg.key?.remoteJid

  if (!jid) return

  if (text.toLowerCase() === 'ping') {
    await waApi.sendMessage(msg.sessionId, jid, {
      text: 'pong 💖 aus dem Neelegirly Glow-up'
    })
  }
})

async function boot() {
  await waApi.checkForUpdates()

  await waApi.startSession('main-session', {
    printQR: true,
    autoStart: true,
    retryLimit: 10
  })
}

boot().catch(console.error)
```

### PM2 / Warm-Restart

```js
async function restoreSessions() {
  const restored = await waApi.loadSessionsFromStorage()
  console.log('♻️ Wiederhergestellt:', restored)
}

restoreSessions().catch(console.error)
```

`loadSessionsFromStorage()` startet nur Sessions neu, deren `desiredState` auf `running` steht. Pausierte oder gestoppte Sessions bleiben also auch nach einem Neustart absichtlich ruhig. Kleine Sache, große Wirkung.

Viele Sessions in **einem** Prozess (seit `1.9.0`):

```js
// 500 ms Abstand zwischen zwei Session-Starts – nicht alle melden sich gleichzeitig bei WhatsApp an
await waApi.loadSessionsFromStorage({ startDelayMs: 500 })
```

- Eine Session, die nicht startet (z. B. kaputte `creds.json`), wird als `error` markiert – die übrigen starten trotzdem.
- Fehler in der Ereignis-Verarbeitung einer Session werden protokolliert (`lastError`) und beenden nicht mehr den ganzen Prozess.
- Wiederverbindung: 1,4 s × Versuch (höchstens 8 s) plus bis zu 25 % Zufallsstreuung, bis `retryLimit` (Standard 10). `stopSession()`, `pauseSession()`, `deleteSession()` und ein neuer Start brechen eine wartende Wiederverbindung sauber ab.
- Die WhatsApp-Web-Version wird einmal je Prozess geholt (10 s Zeitgrenze, 10 min Zwischenspeicher, Rückfallwert 90 s, nach Statuscode 405 neu). Gefragt werden zwei Quellen: der Versions-Pin im Baileys-Repo und die Version, die WhatsApp Web selbst ausliefert; die neuere online geholte gewinnt (ab 1.9.2 — ein veralteter Pin führt nicht mehr zur 405-Schleife). Ab 1.9.3 (mit `@neelegirly/baileys` 2.3.2) fragt Baileys beide Quellen selbst, prüft die Werte auf Plausibilität und liefert nie eine ältere als die mitgelieferte Version; wa-api übernimmt dieses Ergebnis (Feld `quelle`) ohne zweite Abfrage bei WhatsApp Web.
- Bricht eine Verbindung ab oder wird eine Session gestoppt, liefert der alte Socket noch gepufferte Nachrichten an `onMessageReceived`/`onMessageUpdate`, bevor er abgemeldet wird; Verbindungsstatus und Zugangsdaten kommen nur noch vom aktuellen Socket.

---

## 📲 Session Management

```js
await waApi.startSession('sales', {
  printQR: true,
  autoStart: true
})

await waApi.startSessionWithPairingCode('support', {
  phoneNumber: '491234567890',
  autoStart: true
})

await waApi.pauseSession('sales')
await waApi.resumeSession('sales')
await waApi.stopSession('support')

const info = waApi.getSessionInfo('sales')
const status = waApi.getSessionStatus('support')
const managed = waApi.getAllManagedSessions()

console.log(info, status, managed)

await waApi.deleteSession('support')
```

### Lifecycle-Status

| Status | Bedeutung |
|--------|-----------|
| `new` | Session ist bekannt, aber noch nie erfolgreich gestartet worden |
| `starting` | Start wurde ausgelöst, QR/Initialisierung läuft |
| `connecting` | Socket verbindet sich oder retryt gerade |
| `running` | Session ist online |
| `paused` | Session wurde bewusst pausiert und bleibt aus |
| `stopped` | Session wurde bewusst gestoppt und bleibt aus |
| `deleted` | Session und Credentials wurden entfernt |
| `error` | Session hat einen Fehlerzustand erreicht |

---

## 💾 Storage & Credential-Migration

- Credential-Root ist jetzt standardmäßig `sessions_neelegirly`
- Neuer Standard-Ordnername: `${sessionId}_neelegirly`
- Legacy-Ordner `${sessionId}_credentials_neelegirly` und `${sessionId}_credentials` werden weiterhin erkannt
- Falls nötig, werden Legacy-Ordner automatisch in das neue Schema überführt
- Leere Credential-Ordner werden ignoriert, damit keine Phantom-Sessions entstehen
- Die Session-Registry liegt standardmäßig in `sessions_neelegirly/.neelegirly-session-registry.json`

`deleteSession()` entfernt sowohl neue als auch alte Credential-Ordner. `pauseSession()` und `stopSession()` behalten die Credentials dagegen bewusst bei.

---

## 🎧 Event Listener

```js
waApi.onQRUpdated(({ sessionId, qr }) => {
  console.log('📱 Neuer QR-Code für', sessionId)
  console.log(qr)
})

waApi.onPairingCode((sessionId, code) => {
  console.log('🔑 Pairing-Code:', sessionId, code)
})

waApi.onConnecting((sessionId) => {
  console.log('🟡 Verbinde:', sessionId)
})

waApi.onDisconnected((sessionId) => {
  console.log('🔴 Getrennt:', sessionId)
})
```

Verfügbare Listener:

- `onMessageReceived(listener)`
- `onMessageUpdate(listener)`
- `onQRUpdated(listener)`
- `onConnected(listener)`
- `onDisconnected(listener)`
- `onConnecting(listener)`
- `onPairingCode(listener)`

---

## 🔔 Update Notify

```js
const snapshot = await waApi.checkForUpdates({ force: true })

console.log(snapshot.waApi)
console.log(snapshot.baileys)
console.log(waApi.getUpdateStatus())
```

- `checkForUpdates()` prüft `@neelegirly/wa-api` und `@neelegirly/baileys`
- npm wird bevorzugt, GitHub dient als Fallback
- Das Ergebnis wird gecacht, kann aber mit `{ force: true }` neu geladen werden
- Der Wrapper setzt automatisch Branding-Kontext für QR- und Statusausgaben im Baileys-Stack

---

## 📚 API Overview

| Funktion | Beschreibung |
|----------|--------------|
| `checkForUpdates(options?)` | Prüft Wrapper- und Baileys-Versionen |
| `getUpdateStatus()` | Liefert den zuletzt gecachten Update-Snapshot |
| `startSession(id, options)` | Startet eine Session via QR oder `options.method` |
| `startWhatsapp(id, options)` | Veralteter Alias für `startSession()` |
| `startSessionWithPairingCode(id, options)` | Startet eine Session direkt per Pairing-Code |
| `pauseSession(id)` | Pausiert eine Session ohne Credentials zu löschen |
| `stopSession(id)` | Stoppt eine Session ohne Credentials zu löschen |
| `resumeSession(id, options?)` | Startet eine pausierte/gestoppte Session erneut |
| `deleteSession(id)` | Löscht Session, Registry-Eintrag und Credentials |
| `getAllSession()` | Listet aktuell online laufende Sessions |
| `getSession(id)` | Liefert den aktiven Socket einer Session |
| `getSessionInfo(id)` | Liefert detaillierte Session-Metadaten |
| `getSessionStatus(id)` | Liefert nur den Lifecycle-Status |
| `getAllManagedSessions()` | Listet alle bekannten Sessions, auch offline |
| `loadSessionsFromStorage(options?)` | Stellt autostartbare Sessions nach Neustart wieder her (`{ startDelayMs }` optional) |
| `sendMessage(sessionId, jid, content, options)` | Sendet Nachrichten über eine Session (Telefonnummer oder JID) |
| `sendStatusMentions(sessionId, content, options)` | Status-Erwähnung über eine Session |
| `relayMessage(sessionId, jid, content, options)` | Rohes Nachrichten-Stanza über eine Session senden |

### Unterstützte Content-Typen

- `{ text: string }`
- `{ image: { url: string }, caption?: string }`
- `{ video: { url: string }, caption?: string, gifPlayback?: boolean }`
- `{ audio: Stream, mimetype: string, ptt?: boolean }`
- `{ document: { url: string, filename?: string }, mimetype: string }`
- `{ poll: { name: string, values: string[], selectableCount: number } }`
- `{ react: { text: string, key: MessageKey } }`
- `{ delete: MessageKey }`
- `{ pin: { type: number, time: number, key: MessageKey } }`
- `{ contacts: { displayName: string, contacts: Array } }`
- `{ location: { degreesLatitude: number, degreesLongitude: number } }`
- `{ forward: Message }`

---

## ⚠️ Wichtige Hinweise

> Diese Library ist ausschließlich für `@neelegirly/baileys` gedacht.

- ✖️ Kein Spam oder Missbrauch
- ✖️ Keine unerlaubte Überwachung oder Stalkerware
- ✔️ Session-Dateien und `creds.json` immer privat halten
- ✔️ Für frische Pairing-Boots muss eine `phoneNumber` gesetzt sein
- ✔️ `pauseSession()`/`stopSession()` behalten Credentials, `deleteSession()` räumt komplett auf

---

## 📝 Release Notes

- **`1.9.3`** — 🛡️ baileys `2.3.2` mit Versionswächter; nur noch eine sw.js-Abfrage je Auflösung, Herkunft im Feld `quelle`.
- **`1.9.2`** — 🩹 WhatsApp-Web-Version aus zwei Quellen: behebt die 405-Schleife vom 01.12.2026.
- **`1.9.1`** — ⏱️ baileys `2.3.1` → libsignal `1.0.35` mit Event-Loop-Freigabe.
- **`1.9.0`** — 📦 baileys `2.3.0`, `jest` raus aus der Laufzeit, Tests mit `node --test`.

Alle Details: [CHANGELOG.md](CHANGELOG.md)

## 📝 Frühere Release Notes `1.8.6`

- Stack-Dependency auf `@neelegirly/baileys 2.2.22` angehoben
- Damit wird `@neelegirly/libsignal 1.0.31` mit WhiskeySockets-TypeScript-Definitionen und ProtocolAddress-Typen genutzt
- Baileys-Unterbau enthält den Link-Preview-Retry-Fix und serverseitige MEX-Updates
- Keine Änderungen am stabilen WhatsApp-Web-/Private-Chat-/Lifecycle-Verhalten

## 📝 Frühere Release Notes `1.8.4`

- `messages.upsert` und `messages.update` liefern jetzt vollständige Batches an deine Bot-Logik weiter
- Mehrere Callback-Listener koexistieren sauber, statt sich gegenseitig zu überschreiben
- Besonders wichtig für Bots mit Placeholder-/Retry-/Stub-Handling und PM2-/Multi-Session-Runtimes

## 📝 Frühere Release Notes `1.8.2`

- 💖 Echter Session-Lifecycle statt nur „an oder aus“
- 🧠 Persistente Registry für PM2- und Restart-freundliches Verhalten
- 📂 Neuer Default-Root `sessions_neelegirly` mit Legacy-Migration aus `wa_credentials`
- 🗂️ Default-Credential-Suffix auf `_neelegirly` korrigiert
- 🔁 Legacy-Credential-Ordner `_credentials_neelegirly` und `_credentials` bleiben kompatibel und werden migriert
- 🔔 Update-Notify jetzt wrapper- und baileys-aware
- ✨ README auf neuen Runtime-Stand, Storage-Flow und API-Surface gebracht

---

<div align="center">

[![GitHub](https://img.shields.io/badge/GitHub-neelegirly-pink?style=for-the-badge&logo=github)](https://github.com/neelegirly)
[![npm](https://img.shields.io/npm/v/%40neelegirly%2Fwa-api?style=for-the-badge&color=ff69b4&logo=npm)](https://www.npmjs.com/package/@neelegirly/wa-api)

**© 2026 – @neelegirly/wa-api** · Made with 🎀 by Neelegirly

</div>
