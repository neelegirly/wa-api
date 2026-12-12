# Changelog

## v1.10.1

- Abhängigkeit `@neelegirly/baileys` auf `2.5.1` angehoben (veröffentlicht).

- **baileys 2.5.1:** Nachrichten bleiben beim Empfänger nicht mehr auf „Warte auf diese Nachricht“ hängen. WhatsApp
  lehnt seit Anfang Dezember 2026 die Schlüsselabfrage beim Nachsenden ab, wenn sie eine Telefonnummer-Adresse enthält;
  baileys fragt dann nur noch die LID ab. Die API von wa-api bleibt gleich.

## v1.10.0

- Abhängigkeit `@neelegirly/baileys` auf `2.5.0` angehoben (veröffentlicht).

- **baileys 2.5.0 (Sicherheits-Release):** geprüfte Server-Zertifikate im Handshake, keine Prozessabstürze durch
  kaputte Stanzas oder abgebrochene Medien-Downloads, Medien nur von WhatsApp-Hosts mit MAC-Prüfung, keine
  Link-Vorschau ins lokale Netz, Auth-Dateien bleiben im Ordner (Details im CHANGELOG von `@neelegirly/baileys`).
  Die API von wa-api bleibt gleich; `downloadMediaMessage` wirft bei verfälschten oder gekürzten Medien jetzt einen
  Fehler, statt kaputte Daten zu liefern. Dazu Schutz vor gefälschten Nachrichten über placeholderResend
  (GHSA-qvv5-jq5g-4cgg, kritisch) und `@neelegirly/libsignal` 1.0.37. Enthält den nie einzeln veröffentlichten
  Stand 1.9.4 (unten).
- **Start-Banner „🌸 NEELEGIRLY ULTRA DEVELOPMENT ♡“:** ersetzt das Update-Panel beim ersten Start. Zeigt nur echte
  Laufzeitwerte: installierte baileys-, libsignal- und wa-api-Version, Upstream-Grundlage, WhatsApp-Web-Version und
  den Registry-Stand (bzw. „Registry nicht erreichbar“). Nie Zugangsdaten, Sitzungsschlüssel oder Kontodaten. Ohne
  Farbe bei `NO_COLOR` oder ohne TTY (pm2-Logs), `FORCE_COLOR` erzwingt Farbe. `NEELEGIRLY_BANNER=klassisch` zeigt das
  alte Panel. Neu exportiert: `formatUltraBanner` (3 Tests in `test/ultra-banner.test.js`).

## v1.9.4 (nicht einzeln veröffentlicht, in 1.10.0 enthalten)

- **baileys 2.4.0: neues WhatsApp-Web-Schema, Sound-Sticker.** Abhängigkeit `@neelegirly/baileys` `2.3.2` → `2.4.0`,
  weiterhin **exakt** gepinnt. Damit legt npm in Onimai V5 und DarkBot keine zweite baileys-Fassung mehr unter
  `@neelegirly/wa-api/node_modules` ab, sobald die Bots selbst 2.4.0 nutzen. baileys bringt das Schema
  `2.3000.1056665813` mit einem Dekoder mit Tiefengrenze; im Lockfile ändert sich sonst nur deren
  protobufjs-Bereich (`^7.6.6`, aufgelöst war schon `7.6.6`). `@neelegirly/libsignal` bleibt `1.0.35`.
- **Sound-Sticker kommen bis zu den Bots:** wa-api filtert keine Nachrichtentypen. Ein Sound-Sticker
  (`audioStickerMessage` → `stickerMessage` mit `audioMessage`) kommt vollständig und unverändert in
  `onMessageReceived` an, Nachrichten mit unbekannten künftigen Feldern ebenso. Den Ton liest man mit
  `extractStickerAudio` aus `@neelegirly/baileys`; wa-api reicht keine baileys-Helfer durch und tut das auch hier nicht.
- **Vertrag geprüft:** Alles, was wa-api aus baileys nutzt (`makeWASocket`, `makeCacheableSignalKeyStore`,
  `useMultiFileAuthState`, `fetchLatestBaileysVersion`, `patchMessageForMdIfRequired`, `downloadMediaMessage`,
  `Browsers`, `DisconnectReason`, `PHONENUMBER_MCC`, `proto.WebMessageInfo.Status`), gibt es in 2.4.0 unverändert;
  die Zustellstatus-Zahlen (PENDING 1 … PLAYED 5) sind gleich. Die in 2.4.0 verschobenen Proto-Pfade
  (`HistorySyncType`, `PollType`, `BotFeedbackMessage`, `CarouselCardType`) nutzt wa-api nicht. Der Zwei-Quellen-Fix
  aus 1.9.2/1.9.3 bleibt unverändert.

PATCH: kein Code in `dist/` geändert, Exporte gleich wie 1.9.3. Neu: `test/sound-sticker.test.js` (Sound-Sticker
und unbekannte Felder über die Attrappe, dazu eine mit dem echten 2.4.0-Schema kodierte Nachricht).
`test/exports.test.js`: Pin mindestens 2.4.0 und genau so installiert, Status-Zahlen und Sound-Sticker-Felder (134/26)
gegen die echte baileys.

## v1.9.3

- **baileys 2.3.2: Versionswächter in baileys selbst, mitgelieferte Version 2.3000.1056633114.** Abhängigkeit
  `@neelegirly/baileys` `2.3.1` → `2.3.2`, weiterhin **exakt** gepinnt (`@neelegirly/libsignal` bleibt `1.0.35`).
  `fetchLatestBaileysVersion` fragt dort WhatsApp Web (sw.js) und den Versions-Pin gleichzeitig, verwirft
  unplausible Werte, liefert nie eine ältere als die mitgelieferte Version und meldet die Herkunft im Feld `quelle`
  (`whatsapp-web`, `upstream-pin` oder `eingebaut`). Damit kommt der 405-Fix auch dort an, wo nur baileys gefragt wird.
- **Eine sw.js-Abfrage je Auflösung:** Meldet `fetchLatestBaileysVersion` ein Feld `quelle`, übernimmt wa-api dieses
  Ergebnis (samt `isLatest`) und fragt `fetchLatestWaWebVersion` nicht noch einmal. Vorher wurde sw.js doppelt
  gefragt, und eine unplausible sw.js-Revision hätte die Plausibilitätsprüfung von baileys über den direkten Ruf
  umgangen. Ohne `quelle` (ältere baileys, oder die Abfrage wirft) gilt weiter die Zwei-Quellen-Auswahl aus 1.9.2;
  die zweite Quelle wird dann nach der ersten gefragt (je höchstens 10 s).
- Zwischenspeicher (10 min online, 90 s Rückfall) und „nach 405 sofort neu holen“ bleiben gleich.

PATCH: keine Änderung an der Schnittstelle; sonst keine Abhängigkeit geändert. Neu: `test/version-quelle.test.js`
(Attrappe im Verhalten von baileys 2.3.2 mit `quelle`; gegen den Stand 1.9.2 rot, mit 1.9.3 grün).
`test/baileys-contract.test.js`: Der Pin im Optionen-Test liegt jetzt knapp über der mitgelieferten Version (2.3.2
nimmt nie eine ältere); neuer Vertrag „`quelle` vorhanden, nie älter als mitgeliefert“ gegen die echte baileys.

## v1.9.2

- **WhatsApp-Web-Version aus zwei Quellen (behebt die 405-Schleife):** Am 01.12.2026 ~00:24 UTC endeten alle
  Verbindungen mit Statuscode 405, weil WhatsApp die Client-Version `2.3000.1043857760` nicht mehr annahm. Die
  Selbstheilung (nach 405 neu holen) fragte nur den Versions-Pin im Original-Baileys-Repo
  (`fetchLatestBaileysVersion`) — dort stand noch dieselbe alte Version, also folgte 405 auf 405. Jetzt wird
  zusätzlich die Version abgefragt, die WhatsApp Web selbst ausliefert (`fetchLatestWaWebVersion`, damals
  `2.3000.1056616254`). Online geholte Werte gehen vor eingebauten Rückfallwerten, darunter gewinnt die neueste.
  Fällt eine Quelle aus, gilt die andere.
- Scheitern beide Abfragen, gilt die Version aus `baileys-version.json` (90 s gemerkt, wie bisher der Rückfallwert)
  statt eines Sockets ohne Version.
- Ältere Baileys ohne `fetchLatestWaWebVersion` fragen weiter nur den Pin. Zwischenspeicher (10 min online, 90 s
  Rückfall), Zeitgrenze (10 s je Abfrage, beide parallel) und „nach 405 sofort neu“ bleiben gleich.

PATCH: keine Änderung an Schnittstelle oder Abhängigkeiten (`@neelegirly/baileys` bleibt exakt `2.3.1`).
Neu: `test/version-sources.test.js` (gegen den Stand 1.9.1 rot, mit dem Fix grün); die Baileys-Attrappe kennt jetzt
`fetchLatestWaWebVersion`.

## v1.9.1

- Abhängigkeit `@neelegirly/baileys` `2.3.0` → `2.3.1`, weiterhin **exakt** gepinnt. Damit kommt
  `@neelegirly/libsignal` `1.0.35` (statt `1.0.34`) bei wa-api-Nutzern an.
- **Event-Loop-Freigabe:** libsignal 1.0.35 gibt beim Durchprobieren vieler Sitzungen (z. B. „Bad MAC“ gegen
  einen Datensatz mit Tausenden Sitzungen) den Event-Loop regelmäßig frei. Andere Sitzungen und Timer im selben
  Prozess laufen in der Zwischenzeit weiter, statt sekundenlang zu warten. Reihenfolge und Ergebnis der
  Entschlüsselung bleiben gleich.
- Sonst keine Änderung an Code, Schnittstelle oder anderen Abhängigkeiten.

PATCH: nur die Baileys-Version angehoben. `test/baileys-contract.test.js` ist gegen das echte Baileys 2.3.1 grün.
Frisches `npm ci --omit=dev --ignore-scripts` (Node 22.22.3, npm 10.9.8): 123 Pakete, 65 MB `node_modules` –
gleich wie 1.9.0.

## v1.9.0

- Abhängigkeit `@neelegirly/baileys` auf `2.3.0` angehoben (veröffentlicht).

MINOR: Abhängigkeiten geändert, Schnittstelle nur erweitert. Alle Exporte aus 1.8.15 bleiben (per Test abgesichert).

### 📦 Schlanke Laufzeit

- `jest` war eine **Laufzeit**-Abhängigkeit → entfernt (Tests laufen jetzt mit `node --test`, ohne Zusatzpaket).
- Entfernt, weil nirgends geladen: `@hapi/boom`, `@adiwajshing/keyed-db`, `mime` (und `@types/mime`).
  Baileys bringt `@hapi/boom`/`keyed-db` weiterhin selbst mit.
- `pino` `^8.11.0` → `^7.11.0` (gleiche Linie wie Baileys) → nur noch **eine** pino- und eine `@hapi/boom`-Kopie im Baum.
- `@neelegirly/baileys` `2.2.31` → `2.2.33`, weiterhin **exakt** gepinnt (wie Baileys es mit libsignal hält): wa-api
  stützt sich auf Baileys-Interna (Ereignis-Puffer, synchrones `close` in `end()`, Optionen der Versionsabfrage), die
  `test/baileys-contract.test.js` gegen das echte Baileys prüft – vor jedem Anheben muss dieser Test grün sein.
  Die wirkungslosen `overrides` sind raus (in einem Abhängigkeitspaket greifen sie nicht).
- Gemessen (frisches `npm ci --omit=dev --ignore-scripts`, Node 22.22.3, npm 10.9.8): **399 → 131 Pakete,
  121 MB → 85 MB** `node_modules`. In einem leeren Verbraucherprojekt (`npm install <tarball>`): 400 → 132 Pakete,
  121 MB → 86 MB. `require`-Zeit: Median 496 → 439 ms (Verbraucher 481 → 454 ms) – die Streubereiche überlappen,
  das ist kein belastbarer Gewinn.

### 🧵 Sitzungen robuster (mehrere Sitzungen in einem Prozess)

- **Ein Fehler in der Ereignis-Verarbeitung einer Sitzung konnte den ganzen Prozess beenden.** Baileys ruft den
  Handler ohne `catch` auf; jede Ausnahme (z. B. eine eingefrorene Nachricht) wurde zur unbehandelten
  Promise-Ablehnung. Jetzt abgefangen, protokolliert und als `lastError` der Sitzung vermerkt.
- **`sendMessage`/`relayMessage`/`sendStatusMentions` nach einer Wiederverbindung**: ein interner Cache hielt den
  alten, geschlossenen Socket fest → „Connection Closed“ bis zum Prozess-Neustart. Cache entfernt.
- `sendMessage` mit Telefonnummer statt JID warf `phoneToJid is not defined` – repariert.
- Doppelter (auch gleichzeitiger) Start derselben Sitzung wird abgelehnt statt zwei Sockets mit doppelten
  Listenern zu erzeugen.
- Stopp/Pause/Löschen **während des Starts** oder **während des Wartens auf eine Wiederverbindung** bricht sauber ab:
  kein Socket, kein Timer bleibt übrig, der Status wird nicht nachträglich auf `error` gesetzt.
- Ein verspätetes `close` eines alten Sockets überschreibt nicht mehr den Zustand einer inzwischen neu
  gestarteten Sitzung und belebt keinen gelöschten Registry-Eintrag wieder.
- Ereignis-Handler alter Sockets werden abgemeldet; der Pairing-Code-Timer wird bei Stopp abgeräumt.
- `messages.update` ohne `update`-Feld wirft nicht mehr.
- **Kein Nachrichtenverlust bei Verbindungsabbruch oder Stopp.** Baileys quittiert eingehende Nachrichten, bevor
  `messages.upsert` aus seinem Ereignis-Puffer kommt. Lief beim Abbruch noch eine gepufferte Aufgabe (z. B. Gruppen-
  Metadaten, ein Receipt), wurde der Handler des alten Sockets zu früh abgemeldet und die Nachricht kam nie bei
  `onMessageReceived` an. Jetzt wird der alte Socket nur als ersetzt markiert: `messages.upsert`/`messages.update`
  werden weiter (mit `sessionId`) zugestellt, bis sein Puffer nach einem Flush leer ist oder eine Schonfrist
  (`defaultQueryTimeoutMs` + 10 s) abläuft; `connection.update` und `creds.update` eines ersetzten Sockets werden
  ignoriert (keine veralteten Zugangsdaten, kein falscher Status).
- Scheitert ein manueller Start, während eine Wiederverbindung im Backoff wartet (z. B. Pairing ohne Nummer,
  Auth-Fehler, Platte voll), läuft die Wiederverbindung weiter (vorher: kein Socket, kein Neuversuch, Status hing
  auf `connecting`). Scheitert der Neuversuch selbst, endet er wie bisher mit `error`.
- `loadSessionsFromStorage()` liest vor jedem einzelnen Start den aktuellen Stand: während der Schleife gestoppte,
  pausierte oder gelöschte Sitzungen werden nicht mehr gestartet.
- `sendMessage`/`relayMessage` akzeptieren Nummern wie `+49 151 …`, `0049-151-…` oder `(0151)`-Schreibweisen mit
  Vorwahl: Leerzeichen, Bindestriche, Klammern, Punkte, Schrägstriche sowie führendes `+`/`00` werden entfernt.

### 🌐 Anbieter-Grenzen

- Wiederverbindung: wie bisher 1,4 s × Versuch (höchstens 8 s), neu mit bis zu **+25 % Zufallsstreuung**, damit
  viele Sitzungen nach einem Netzaussetzer nicht gleichzeitig anklopfen.
- WhatsApp-Web-Version wird **einmal je Prozess** geholt (10 s Zeitgrenze, 10 min Zwischenspeicher, nach
  Statuscode 405 neu) statt bei jedem Start/Reconnect jeder Sitzung ohne Zeitgrenze. Ist GitHub nicht erreichbar,
  wird auch der eingebaute Rückfallwert 90 s gemerkt – sonst wartete jeder Start erneut bis zur Zeitgrenze.
- Neu: `loadSessionsFromStorage({ startDelayMs })` – optionaler Abstand zwischen Sitzungsstarts (Standard 0 = wie bisher).

### 🧪 Tests

- `npm test` = `node --check` + 55 Tests (`node --test`) ohne WhatsApp-Verbindung: Lebenszyklus, Wiederherstellen aus
  gespeicherten Daten, Wiederverbindung mit Backoff, Isolation zwischen Sitzungen, keine hängenden Timer/Listener nach
  Stopp, gepufferte Nachrichten beim Abbruch (mit dem echten Baileys-Ereignis-Puffer), später close-Wettlauf mit
  langsamem Speichern, Versions-Zwischenspeicher, vollständige Exporte + Typdeklarationen.
- Vertragstest gegen das echte `@neelegirly/baileys`: `makeEventBuffer().process()` liefert eine Abmeldefunktion,
  Puffer/Flush/`isBuffering()`, `end()` meldet `close` synchron (Socket gegen `ws://127.0.0.1:9`, kein WhatsApp-Kontakt),
  `fetchLatestBaileysVersion` reicht Optionen an axios weiter (Adapter, kein Netz).

### 🧾 Typen

- `sendStatusMentions` war zur Laufzeit exportiert, aber nicht deklariert – nachgetragen.
- `loadSessionsFromStorage(options?: LoadSessionsOptions)`.

## v1.8.15

### 🔁 Fix: Retry-Anfragen ohne Hooks scheiterten immer

- Seit 1.8.11 reichte `openSessionRuntime` `getMessage`, `msgRetryCounterCache` und `cachedGroupMetadata` aus
  `global.__neelegirlyWa` IMMER an den Socket — auch als `undefined`, wenn kein Hook gesetzt war. Per Spread
  überschrieb `getMessage: undefined` den Baileys-Standard `async () => undefined`; jede eingehende Retry-Anfrage
  endete mit `getMessage is not a function`, der Empfänger blieb auf „Warte auf diese Nachricht“. Betraf jeden
  Nutzer ohne eigene Hooks (im Feld: DarkBot). Jetzt werden nur gesetzte Hooks weitergereicht.

## v1.8.14

### 🔗 baileys 2.2.31 (Message Recovery & Decryption Stability)

- `@neelegirly/baileys` dependency + override → **2.2.31** (1.8.13 zeigte noch auf 2.2.29). 2.2.31 behebt die
  Hauptursachen für dauerhaftes „Warte auf diese Nachricht" (Gerät beim Entschlüsseln, Retry-Adressierung, LID/PN).

### 🧹 Kein fester Serverpfad mehr

- `openSessionRuntime` und die Legacy-Klasse in `dist/whatsapp/index.js` versuchten
  `require("/root/OniSelf/src/sessions/sqlite-auth-state.js")` — ein Pfad auf genau einem Rechner, der überall sonst still
  fehlschlug. Ersetzt durch den optionalen Hook `global.__neelegirlyWa.useAuthState(credentialDirectory, { sessionId })`
  → `{ state, saveCreds }`. Ohne Hook (oder wenn er fehlschlägt): baileys' Multi-File-Ablage wie bisher.

### 📦 Frische Installation lief nicht

- `dist/Messaging/index.js` lud `qrcode`, ohne es zu benutzen oder zu deklarieren → `Cannot find module 'qrcode'` bei
  jedem frischen `npm i @neelegirly/wa-api`. Zeile entfernt. (`better-sqlite3` bleibt optional, nur in `try/catch`.)

### ⏱️ QR-/Verbindungs-Zeitgrenzen durchreichbar

- `global.__neelegirlyWa.qrTimeout` / `.connectTimeoutMs` werden an den Socket gereicht. Baileys gibt sonst nur dem
  ersten QR-Code 60 s, jedem weiteren 20 s („QR refs attempts ended"). Ohne Hook: Baileys-Standard.

## v1.8.13

### 🔗 Bump baileys dependency to 2.2.29 (device-change fix)

- Declared `@neelegirly/baileys` dependency (and override) → **2.2.29** so a clean install pulls the instant device-change detection fix. Code identical to 1.8.12.

## v1.8.12

### 🔗 Fix: dependency pin so a clean install pulls the WFTM fix

- Bumped declared `@neelegirly/baileys` dependency (and matching override) 2.2.26 → **2.2.28**.
- Identical code to 1.8.11; `npm install @neelegirly/wa-api` now transitively resolves baileys 2.2.28 → libsignal 1.0.33.

## v1.8.11

### 🔌 Wire persistent getMessage + retry config into the socket

- The socket now passes `getMessage`, `msgRetryCounterCache` and `cachedGroupMetadata`
  from `global.__neelegirlyWa` into Baileys, plus `maxMsgRetryCount: 5` and
  `retryRequestDelayMs: 2000`.
- Lets a host app supply a persistent plaintext store so incoming retry receipts can be
  answered even after a restart — the wa-api side of the "Waiting for this message" fix
  (pairs with baileys **2.2.27**'s `sendMessagesAgain` fallback).

## v1.8.10

### 🛠️ QR-/Pairing-Login-Fix + Modern Boot-Banner

- Aligned with `@neelegirly/baileys@2.2.26` (QR/pairing `405` fix + self-healing WA-Web version).
- Boot banner now shows the active WhatsApp-Web baseline (`2.3000.1035194821 · QR/Pair self-healing`).
- Dependency pin bumped to `@neelegirly/baileys@2.2.26`.

## v1.8.8-ecosystem-clean

### 💖 Neelegirly Ecosystem Clean Stability Update

- Removed workspace/core confusion from documentation.
- Clarified the 4-package architecture.
- Clarified that PM2 only runs the app.
- Clarified that WA-API handles sessions internally.
- Improved beginner-facing usage documentation.
