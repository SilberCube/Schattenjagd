# Schattenjagd

Digitales Versteck-Brettspiel für das Android-Tablet: ein unsichtbarer Schatten gegen Detektive
auf dem ausgedachten Stadtplan „Nebelhafen". Regeln: siehe [REGELN.md](REGELN.md).

## Befehle
```
npm install      # einmalig
npm run dev      # Entwicklungsserver (auch im WLAN erreichbar → Tablet)
npm test         # Tests der Spiellogik
npm run build    # Produktions-Build
```

## Aufbau
- `src/game/` – reine Spiellogik ohne Oberfläche (später auch für Server/KI nutzbar)
  - `types.ts` – Datentypen
  - `rules.ts` – Regelwerte (Runden, Tickets, Auftauchrunden)
  - `map.ts` – Stadtplan Nebelhafen (Knoten, Linien, Startfelder)
  - `engine.ts` – Spielablauf: Spiel anlegen, gültige Züge, Zug ausführen, Doppelzug, Sieg
  - `view.ts` – Sicht der Detektive (Position des Schattens versteckt)
- `src/ui/` – Oberfläche
  - `Setup.tsx` – Spieler anlegen
  - `Game.tsx` – Spielablauf inkl. Übergabe-Bildschirmen (Schatten ↔ Detektive)
  - `Board.tsx` + `useZoomPan.ts` – Stadtplan mit Pinch-Zoom und Verschieben
  - `Sidebar.tsx` – Zug-/Ticketwahl, Spieler, Fahrtentafel

## Auf dem Android-Tablet spielen (vorerst)
PC und Tablet im selben WLAN: `npm run dev` starten und auf dem Tablet die angezeigte
„Network"-Adresse (z. B. `http://192.168.x.x:5173`) im Chrome öffnen.

## Fahrplan
| Phase | Inhalt | Stand |
|---|---|---|
| 0 | Regeln, Testkarte | ✅ |
| 1 | Spiellogik + Tests | ✅ |
| 2 | Tablet-Oberfläche (Hot-Seat, Übergabe-Bildschirm, Fahrtentafel) | ✅ |
| 3 | Feinschliff: Animationen, Rückgängig, Spielstand speichern, PWA/offline | offen |
| 4 | Karten-Editor, größere Karte | offen |
| 5 | Hybrid-/Online-Modus | offen |
| 6 | KI-Gegner, Statistiken, Sound | offen |
