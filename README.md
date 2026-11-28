# Schattenjagd

Digitales Versteck-Brettspiel für das Android-Tablet: ein unsichtbarer Schatten gegen Detektive
auf dem ausgedachten Stadtplan „Nebelhafen". Regeln: siehe [REGELN.md](REGELN.md).

## Befehle
```
npm install      # einmalig
npm run dev      # Entwicklungsserver (auch im WLAN erreichbar → Tablet)
npm test         # Tests der Spiellogik
npm run build    # Produktions-Build (inkl. Service Worker für offline)
npm run preview  # fertigen Build lokal ansehen
npm run icons    # App-Icons neu erzeugen
npm run server   # Online-Server lokal (Cloudflare, Port 8787) – zusammen mit npm run dev
npm run test:server   # Ende-zu-Ende-Test gegen den lokalen Server
npm run deploy:server # App + Server zu Cloudflare veröffentlichen
npm run map      # Karte Nebelhafen neu erzeugen (schreibt src/game/nebelhafen.data.ts;
                 # nach Bearbeitung im Editor nur mit: npm run map -- --force)
```

## Aufbau
- `src/game/` – reine Spiellogik ohne Oberfläche (später auch für Server/KI nutzbar)
  - `types.ts` – Datentypen
  - `rules.ts` – Regelwerte (Runden, Tickets, Auftauchrunden)
  - `geography.ts` – Fluss, Küste, Kanal, Bahn, Viertel, Wahrzeichen-Flächen
  - `generator.ts` – erzeugt die Karte (Felder, Straßennetz, Linien, Startfelder)
  - `nebelhafen.data.ts` – die erzeugte Karte (150 Felder, nicht von Hand ändern – dafür gibt es den Karten-Editor)
  - `mapData.ts` – Kartendaten bauen, prüfen (Import) und als Quelltext schreiben
  - `editor.ts` – Bearbeitungsschritte und Prüfung des Karten-Editors
  - `map.ts` – baut daraus die Spielkarte
  - `testkarte.ts` – kleine feste Karte nur für die Engine-Tests
  - `engine.ts` – Spielablauf: Spiel anlegen, gültige Züge, Zug ausführen, Doppelzug, Sieg
  - `view.ts` – Sicht der Detektive (Position des Schattens versteckt)
- `src/online/` – Online-/Hybrid-Modus
  - `protocol.ts` – Nachrichten zwischen Gerät und Server
  - `room.ts` – Spielraum: Plätze, Start, Züge prüfen, gefilterte Sicht je Gerät (läuft im Server)
  - `client.ts` – Verbindung der App (Raum eröffnen/beitreten, automatisch neu verbinden)
- `server/worker.ts` – Cloudflare Worker + Durable Object (ein Objekt je Spielraum); Einstellungen in `wrangler.jsonc`
- `src/ui/` – Oberfläche
  - `Setup.tsx` – Spieler anlegen
  - `Game.tsx` – Spielablauf inkl. Übergabe-Bildschirmen (Schatten ↔ Detektive)
  - `Board.tsx` + `useZoomPan.ts` – Stadtplan mit Pinch-Zoom und Verschieben
  - `Sidebar.tsx` – Zug-/Ticketwahl, Spieler, Fahrtentafel
  - `savegame.ts` – automatisches Speichern/Fortsetzen (localStorage, inkl. gespielter Karte)
  - `OnlineRoom.tsx` + `QrCode.tsx` – Warteraum (Code, QR-Code, Plätze) und Online-Spiel
  - `Editor.tsx` + `editorStore.ts` – Karten-Editor, Entwurf und eigene Karte speichern, Export/Import
  - `useWakeLock.ts` – Bildschirm bleibt während des Spiels an
- `public/` – Web-App-Manifest und Icons; `vite.config.ts` erzeugt beim Build den Service Worker

## Auf dem Android-Tablet spielen
**Schnell im WLAN:** PC und Tablet im selben WLAN, `npm run dev` starten und auf dem Tablet die angezeigte
„Network"-Adresse (z. B. `http://192.168.x.x:5173`) im Chrome öffnen. Spielstände werden gespeichert,
offline/Installieren geht so aber nicht (Browser erlauben das nur über HTTPS).

**Als App installieren (offline):** Die App liegt auf GitHub Pages (HTTPS). Jeder Push auf `main`
startet `.github/workflows/deploy.yml`: Tests → Build → Veröffentlichen (Dauer ca. 1 Minute).
Auf dem Tablet die Pages-Adresse einmal in Chrome öffnen → Menü (⋮) → „App installieren".
Danach startet Schattenjagd im Vollbild vom Startbildschirm, auch ohne Internet. Neue Versionen
lädt die App im Hintergrund, sobald sie mit Internet gestartet wird; aktiv werden sie beim nächsten Start.

## Bedienung
- **Rückgängig:** Wer gerade am Tablet ist, kann seinen letzten Zug zurücknehmen – Detektive nie über den
  Schatten-Zug hinweg, der Schatten nur, bevor er das Tablet zurückgibt.
- **Pausieren:** App einfach schließen. Beim nächsten Start erscheint „Fortsetzen".

## Online- und Hybrid-Modus
Startseite → „Online & Hybrid“ → „Online-Spiel eröffnen“. Es erscheint ein Raum-Code mit QR-Code; die anderen
scannen ihn oder geben den Code unter „Beitreten“ ein. Jeder übernimmt im Warteraum seinen Platz.
- **Online:** jeder am eigenen Gerät. **Hybrid:** das Tablet tippt „Alle freien Detektive auf diesem Gerät“, der Schatten
  übernimmt seinen Platz am eigenen Handy. Der Schatten braucht immer ein eigenes Gerät.
- Den Standort des Schattens kennen nur der Server und das Schatten-Gerät – die anderen Geräte bekommen ihn nie zu sehen.
- Verbindung weg (Standby, Funkloch)? Die App verbindet sich selbst neu; nach Neustart geht es direkt zurück in den Raum.
  Ist ein Gerät verloren, kann der Gastgeber dessen Platz „Rauswerfen“ – ein anderes Gerät übernimmt ihn, auch mitten im Spiel.
- Nach Spielende startet der Gastgeber eine Revanche mit denselben Plätzen. Räume verfallen nach 3 Tagen ohne Zug.

**Lokal testen:** zwei Terminals – `npm run server` und `npm run dev`. Im WLAN erreichbar wie gewohnt über die
„Network“-Adresse von `npm run dev`.

**Veröffentlichen (einmalig einrichten):**
1. Kostenloses Konto auf https://dash.cloudflare.com anlegen.
2. `npx wrangler login` – öffnet den Browser zum Anmelden.
3. `npm run deploy:server` – baut die App und veröffentlicht App + Server unter
   `https://schattenjagd.<dein-name>.workers.dev`. Diese Adresse auf dem Tablet öffnen und als App installieren.
4. Optional, damit auch die GitHub-Pages-Version online spielen kann: auf GitHub unter Settings → Secrets and variables →
   Actions → Variables die Variable `SERVER_URL` mit der workers.dev-Adresse anlegen (die GitHub-Pages-Adresse steht schon
   in `wrangler.jsonc` unter `ALLOWED_ORIGINS`).

Nach Änderungen am Server erneut `npm run deploy:server`. Der kostenlose Cloudflare-Plan reicht für private Spiele.

## Karten-Editor
Auf der Startseite unten „Karten-Editor". Werkzeuge: **Verschieben** (Feld ziehen; antippen → Startfeld setzen/löschen),
**Neues Feld**, **Straße** (zwei Felder antippen schaltet die Straße an/aus), **Linie** (Linie wählen, Felder antippen
hängt Halte an bzw. nimmt sie heraus; die Tram sucht sich ihren Weg über die Straßen), **Startfelder**.
Rückgängig/Wieder, der Entwurf wird automatisch gespeichert. Die **Prüfung** zeigt Fehler (✕, Karte unspielbar) und
Hinweise (!, z. B. kreuzende Straßen, zu dichte Felder) – antippen markiert die betroffenen Felder.
- **Zum Spielen übernehmen:** auf der Startseite erscheint dann die Wahl „Nebelhafen / Eigene Karte".
- **Exportieren/Importieren:** Karte als JSON-Datei, z. B. vom Tablet auf den PC.
- **Ins Projekt speichern (nur `npm run dev` am PC):** schreibt `src/game/nebelhafen.data.ts` – nach dem Push
  spielen alle mit der bearbeiteten Karte. Ein laufendes Spiel speichert seine Karte mit und bleibt fortsetzbar.

## Fahrplan
| Phase | Inhalt | Stand |
|---|---|---|
| 0 | Regeln, Testkarte | ✅ |
| 1 | Spiellogik + Tests | ✅ |
| 2 | Tablet-Oberfläche (Hot-Seat, Übergabe-Bildschirm, Fahrtentafel) | ✅ |
| 3 | Feinschliff: Animationen, Rückgängig, Spielstand speichern, PWA/offline | ✅ |
| 4 | Größere Karte (150 Felder), Haltestellenschilder, Tram auf Straßen, Karten-Editor | ✅ |
| 5 | Online-Modus (jeder am eigenen Gerät) und Hybrid (Detektive am Tablet, Schatten am Handy) | ✅ lokal – Cloudflare-Veröffentlichung offen |
| 6 | KI-Gegner, Statistiken, Sound | offen |
