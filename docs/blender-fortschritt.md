# Blender-Überarbeitung der 3D-Karten – Fortschritt

Branch: `blender-premium` (main bleibt unberührt). Spiellogik/Felder/Regeln werden **nicht** verändert – nur Kulisse.

## Herzschlag
Zuletzt aktiv: 2026-12-10 18:01
Status: AKTIV
<!-- Status-Werte: AKTIV (eine Sitzung arbeitet), PAUSE (Nutzer hat pausiert – nicht weitermachen), FREI (niemand arbeitet, geplanter Auftrag darf übernehmen), FERTIG -->

## Regeln für jede Sitzung, die hier weitermacht
1. Erst den Herzschlag prüfen: Status AKTIV und jünger als 45 min → sofort beenden. PAUSE/FERTIG → beenden.
2. Sonst Status auf AKTIV + Uhrzeit setzen, alle ~20 min aktualisieren.
3. Nach jedem fertigen Teilschritt: `npm test`, `npm run build`, committen auf `blender-premium` (kein Push, kein Deploy).
4. Offene Fragen an den Nutzer unten eintragen und mit etwas anderem weitermachen.
5. Vor Browser-Tests den Spielstand (localStorage `schattenjagd.*`) sichern und danach zurückspielen.
6. Beim Aufhören: Status FREI, „Nächster Schritt" aktualisieren.

## Werkzeuge
- Blender 5.3: `C:\Program Files\Blender Foundation\Blender 5.3\blender.exe` (Hintergrund per Skript)
- Skripte in `tools/blender/`, Modelle nach `public/models/`, Platzierung in `src/ui/landmarks3d.ts`
- Vorschaubilder in `docs/blender-bilder/` (klein halten)

## Leistungsbudget (Tablet)
- Zusätzlich je Karte höchstens ~250k Dreiecke sichtbar, Zeichenaufrufe über InstancedMesh bündeln
- Modelldateien gesamt je Karte < 3 MB
- Grafikstufe 0 bleibt bei den einfachen Formen

## Plan
- [~] Vorher-Bilder: Felsenburg erledigt; Nebelhafen/Nebelinsel später aus einem main-Arbeitsbaum (git worktree) aufnehmen
- [x] Bäume & Vegetation, 1. Stufe: 9 Baumarten, 2 Büsche, 3 Felsen, je fein/grob (tools/blender/vegetation.py → public/models/vegetation.glb, src/ui/vegetation3d.ts)
- [ ] Vegetation, 2. Stufe: Hecken, Schilf am Wasser, Blumenbeete, Felder/Weinberge, Gras-Büschel
- [ ] Häuser-Baukasten (Altstadt, Villen, Blockrand, Industrie, Kanal, Neubau)
- [ ] Wahrzeichen Nebelhafen (Rest), Nebelinsel, Felsenburg
- [ ] Kleinteile (Laternen, Bänke, Boote, Brücken, Kaimauern, Marktstände, Zäune)
- [ ] Materialien & Licht
- [ ] Leistung prüfen, Nachher-Bilder

## Freigegebene Modellpakete
(noch keine – nur hier eingetragene Pakete dürfen heruntergeladen werden)

Zur Freigabe vorgeschlagen (alle CC0, kostenloser Standard-Download, nie die bezahlten Stufen):
- Quaternius „Stylized Nature MegaKit“ Standard – quaternius.itch.io/stylized-nature-megakit – ca. 99 MB zip
- Quaternius „Medieval Village MegaKit“ Standard – quaternius.itch.io/medieval-village-megakit – ca. 153 MB zip
- Kenney „Nature Kit“ – kenney.nl/assets/nature-kit – Größe vor Download prüfen (erfahrungsgemäß klein)

Verwendung: nur einzelne Modelle herauslösen, in Blender verkleinern/umfärben, als eigene .glb nach public/models; Lizenz/Quelle in `public/models/CREDITS.md`. Zip-Dateien bleiben außerhalb des Repos.

## Offene Fragen an den Nutzer
- Freigabe der obigen Modellpakete

## Protokoll
- 2026-12-10 18:00: Vegetation aus Blender eingebaut. Fein bis 210 Einheiten um die Kamera, sonst grob; Verteilung je 250 ms neu. Dreiecke Bäume ~180k je Durchgang (alt ~210k). Arten je Karte in pools() (Nebelinsel mit Windkiefern). Fällt auf alte Formen zurück, wenn die Datei nicht lädt. Ein Testlauf hatte einmal 1 Fehlschlag, beim Wiederholen alles grün (wackliger Test? beobachten).
- 2026-12-10: Branch angelegt, Fortschrittsdatei, geplanter Weiterarbeits-Auftrag.

## Nächster Schritt
Nebelhafen/Nebelinsel mit neuen Bäumen ansehen, dann Häuser-Baukasten (tools/blender/haeuser.py).
