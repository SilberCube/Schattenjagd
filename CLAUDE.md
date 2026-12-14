# Schattenjagd – Arbeitsregeln (kurz halten!)

Deutsch antworten. React/TS/Vite, 3D-Modellstadt mit three.js in `src/ui/*3d.ts`, Spiellogik in `src/game/`.
Spiellogik, Felder, Kanten und Regeln nicht ändern, wenn es um Kulisse geht.

## Limit schonen (Nutzerwunsch)
- **Gezielt lesen:** grep mit Zeilennummern, dann nur den Abschnitt lesen (`sed -n a,bp`). Große Dateien wie `city3d.ts` oder `scene3d.ts` nie ganz lesen.
- **Stand:** nur `docs/blender-fortschritt.md` lesen (Herzschlag, Plan, Nächster Schritt). `docs/blender-protokoll.md` ist ein Archiv und wird nur per grep durchsucht.
- **Prüfen ohne Bild zuerst:** `npx tsc --noEmit -p .`, `npx vitest run`, dazu Zahlen aus dem Spiel per
  `node tools/shot.mjs <karte> <ordner> "x,z,abstand,neigung,drehung,name" --size=320x200 --eval="JS"`
  (`window.__szene` = Scene3D; die eval-Rückgabe wird ausgegeben, z. B. Anzahl/Lage platzierter Teile).
- **Fotos:** höchstens eins pro Änderung, `--size=640x400`. Ansehen und beurteilen soll ein Unteragent mit `model: "sonnet"` und nur Text zurückmelden. Bilder nur dann selbst ansehen oder schicken, wenn der Nutzer sie sehen soll.
- **Keine Unteragenten auf Opus** für Routine (Fotos, Platzieren, Protokoll).
- **Kurz antworten:** keine langen Zusammenfassungen, keine Wiederholungen.
- **Bei neuer Aufgabe:** Nutzer auf eine frische Sitzung hinweisen statt endlos weiterzuarbeiten.

## Ablauf
- Committen ohne Rückfrage (eigene Dateien, Doku nur eigene Zeilen); Push und Deploy (`npm run deploy:server`) nur nach großen Blöcken und auf Wunsch.
- `npm run dev` nicht starten; für Bilder `tools/shot.mjs`.
- Herzschlag in `docs/blender-fortschritt.md` beachten (AKTIV/FREI/PAUSE). Bei PAUSE nichts tun.
- Protokolleinträge: höchstens 3 Zeilen, unten in `docs/blender-protokoll.md`.
