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
- `src/App.tsx` – vorerst nur Kartenansicht zum Prüfen des Plans

## Fahrplan
| Phase | Inhalt | Stand |
|---|---|---|
| 0 | Regeln, Testkarte | ✅ |
| 1 | Spiellogik + Tests | ✅ |
| 2 | Tablet-Oberfläche (Hot-Seat, Übergabe-Bildschirm, Fahrtentafel) | offen |
| 3 | Feinschliff: Animationen, Rückgängig, Spielstand speichern, PWA/offline | offen |
| 4 | Karten-Editor, größere Karte | offen |
| 5 | Hybrid-/Online-Modus | offen |
| 6 | KI-Gegner, Statistiken, Sound | offen |
