# Blender-Überarbeitung der 3D-Karten – Fortschritt

Branch: `blender-premium` (main bleibt unberührt). Spiellogik/Felder/Regeln werden **nicht** verändert – nur Kulisse.

## Herzschlag
Zuletzt aktiv: 2026-12-10 21:15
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
- `--plan` fotografiert den Stadtplan (2D) statt der Modellstadt; `--eval="JS"` gibt Ergebnisse (außer true) aus – praktisch zum Suchen (z. B. Lage eines Hausteils: scene.traverse nach `hauskit-erker`, getMatrixAt) oder um eine Fahrt zu starten (s.routes.ride + s.walk + s.board, walk.dur groß, start zurückdatieren).
- Bildschirmfotos OHNE Browser-Werkzeug (geplante Sitzungen haben keins): `node tools/shot.mjs <nebelhafen|nebelinsel|felsenburg> <ordner> "x,z,abstand,neigung,drehung,name" ...` – startet eigenen Vite-Server und unsichtbares Chrome mit leerem Profil (Spielstand des Nutzers bleibt unberührt, kein Sichern nötig), neues Spiel, Tageszeit 13 Uhr (--hour=), Grafik 2 (--quality=). Gibt Dreiecke/Aufrufe aus. Bilder danach mit dem Read-Werkzeug ansehen. Dauer ~30 s.
- Blender 5.3: `C:\Program Files\Blender Foundation\Blender 5.3\blender.exe` (Hintergrund per Skript)
- Skripte in `tools/blender/`, Modelle nach `public/models/`, Platzierung in `src/ui/landmarks3d.ts`
- Vorschaubilder in `docs/blender-bilder/` (klein halten)

## Leistungsbudget (Tablet)
- Zusätzlich je Karte höchstens ~250k Dreiecke sichtbar, Zeichenaufrufe über InstancedMesh bündeln
- Modelldateien gesamt je Karte < 3 MB
- Grafikstufe 0 bleibt bei den einfachen Formen

## Plan
- [x] VORRANG – erledigt 2026-12-10 (9a5ab02): Fährwege per Wegsuche nur übers Wasser (src/ui/waterway.ts), Figur geht zu Fuß zum Anleger, Stadtplan + 3D-Boden zeigen Wasserweg + gepunkteten Fußweg; Test waterway.test.ts prüft Fähren und alle schwimmenden Kulissen-Boote; gezeichnete Segelboote/Kutter im Stadtplan geprüft (alle im Wasser). Ursprünglicher Auftrag (Nutzerwunsch 2026-12-10): Auf allen Karten, besonders Nebelinsel, prüfen, dass Boote nie über Land fahren oder an Land liegen – Fähre (Spielzug-Fahrt in vehicles3d.ts), Kulissen-Boote/Kutter/Ruderboote (life3d.ts, landmarks3d.ts, Bootsverleih), schaukelnde Boote. Am besten per Test-Skript: Fahrwege fein abtasten und jeden Punkt gegen die Wasserfläche prüfen (dieselbe Wasser-Maske wie im Boden-Shader / geography: inShape, coastX, river…); Fundstellen mit tools/shot.mjs ansehen. Bei Fehlern den Weg ums Land herum führen (Bogen über Wasser) – Fährverbindungen/Felder selbst NICHT ändern.
- [ ] NEU (Nutzerwunsch 2026-12-10): Verkehrsmittel aus Blender modellieren – Trams, Metro-Züge, Seilbahn-Gondeln (und Fähre; keine Busse) realistisch statt einfacher Formen (Platzierung/Bewegung in src/ui/vehicles3d.ts, life3d.ts, Seilbahn im Code suchen); Metro-Eingänge (Treppenabgang mit Geländer, U-Schild) an Metro-Haltestellen bauen; ggf. Tram-Haltestellen mit Wartehäuschen. Spiellogik nicht ändern.
- [ ] NEU (Nutzerwunsch 2026-12-10, korrigiert): KEINE Busse oder Autos einfügen! Gemeint sind die Trams (und analog Metro): realistisch fahren – Neigung am Hang mitmachen (Nicken aus Gleishöhe an vorderem/hinterem Drehgestell, in Kurven leicht rollen), Räder/Drehgestelle als eigene Teile, die sich passend zur gefahrenen Strecke drehen (Winkel = Weg / Radius) und in Kurven mit dem Gleis einschwenken, sanftes Anfahren/Bremsen an Haltestellen. Tram-Modell aus Blender mit getrennten Drehgestellen/Rädern. Bewegung in src/ui/vehicles3d.ts (Spielzüge) und ggf. life3d.ts; Spiellogik nicht ändern.
- [ ] NEU (Nutzerwunsch 2026-12-10, nach Trams/Metro, Reihenfolge-Empfehlung 1 → 3 → 7, dann Rest): Gestaltungsideen
  1. Kontaktschatten/Umgebungsverdeckung: Abdunklung unter Bäumen, an Hauskanten, in Gassen – möglichst vorberechnet (z. B. in die Bodentextur bzw. als Vertexfarbe), kein teures SSAO auf dem Tablet.
  2. Wasser: Spiegelungen (Häuser/Ufer), Schaum an Kaimauern und Strand, festgemachte Boote, Bojen, Möwen über dem Hafen.
  3. Diorama-Schnittkante am Kartenrand: Gelände sauber abgeschnitten mit Erdschichten, Fels, Wasser im Querschnitt (Modell auf dem Schreibtisch; ersetzt den Himmel).
  4. Bodennebel/Morgendunst in Tälern und über Wasser (kein Himmel nötig).
  5. Nachtstimmung: Laternen-Lichtkegel auf dem Pflaster, Tram-Scheinwerfer, drehender Leuchtturmstrahl, unterschiedlich warm beleuchtete Fenster.
  6. Regen: nasse, glänzende Straßen und Pfützen mit Lichtspiegelungen (Regen gibt es schon).
  7. Straßendetails: Tram-Fahrleitungen mit Masten, Schienen im Pflaster, Zebrastreifen, Bordsteine, Gullydeckel.
  8. Schornsteinrauch, der langsam mit dem Wind zieht.
  9. Spielbezogen OHNE Logikänderung: Haltestellenschilder als echte Schilder auf Pfosten; erreichbare Felder als weicher Lichtfleck auf dem Boden statt Ring (Klickflächen/Erkennbarkeit unbedingt erhalten, am Tablet gut sichtbar).
- [ ] NEU (Nutzerwunsch 2026-12-10): Mehr Charakter je Viertel (Stil aus geography.ts / city/*.ts: altstadt, blockrand, villen, kanal, industrie, neubau, wohn). Altstadt zuerst. Nur Bebauung/Aussehen ändern – Felder, Straßenverlauf, Viertelnamen NICHT.
  WICHTIG (Nutzer): Viertel dürfen NICHT abgegrenzt wirken – keine harten Grenzen, keine „Kacheln“/Quadrate, kein geplanter Schachbrett-Look. Übergänge fließend: Stilmerkmale, Farben, Hausgrößen und Beläge über 1–2 Blöcke ineinander mischen (gewichteter Zufall nach Abstand zum Viertelzentrum statt Ja/Nein), einzelne „Ausreißer“-Häuser anderer Stile, gewachsen und organisch wie eine echte Stadt.
  - altstadt (Altstadt, Burgviertel, Hafendorf, Kirchspiel): schmale hohe Giebelhäuser dicht an dicht, Fachwerk, vorkragende Obergeschosse, schiefe Dächer in leicht verschiedenen Höhen; enge krumme Gassen (prüfen, ob ohne Straßen-/Feldverschiebung machbar, sonst enge gerade), grobes Kopfsteinpflaster mit Rinnstein, Torbögen/Durchgänge; Marktplatz mit Brunnen, Rathaus mit Laubengang, Kirchturm; Nasenschilder (Bäcker, Schmied, Gasthaus), Blumenkästen, Wäscheleinen über Gassen; Wandlaternen.
  - blockrand (Nord-/Süd-/Unterstadt, Bahnhofs-, Parkviertel): Gründerzeit-Blocks mit Stuck, Erkern, Eckturm; Läden mit Markisen/Schaufenstern; breite Alleen, Litfaßsäulen, Kiosk; grüne Innenhöfe.
  - villen (Gartenstadt, Seepromenade, Sonnenhang …): freistehende Villen mit Walmdach, Türmchen, Wintergarten, Veranda; Hecken, schmiedeeiserne Zäune, Kiesauffahrten, Gärten mit Obstbäumen, Pavillon/Pool; am Wasser Bootshäuser und Promenade mit Bänken.
  - kanal (Hafen-, Kanal-, Klammviertel): schmale Backstein-Speicher mit Ladeluken und Kranbalken; Kaimauern mit Pollern, kleine Bogenbrücken, Kähne; Klammviertel an Felsen mit Treppen und Stegen.
  - industrie (Werft): Sägezahnhallen, Schornsteine mit Rauch, Kräne, Rumpf im Trockendock, Materialstapel, Rost-/Ölflecken, Gleisanschluss.
  - neubau (Neustadt): moderne Blocks mit Balkonreihen, Flachdach, Glas, heller Putz; Parkplätze, Spielplatz, Rasen mit jungen Bäumen, Fahrradständer.
  - wohn (Weststadt, Ostend, Uni-Viertel, Klosterdorf, Möwenheide): Reihen-/Doppelhäuser mit Vorgärten, Garagen, Hecken; Uni-Viertel: Fahrräder, Café mit Außentischen, Wohnheime; Klosterdorf: Steinmauern, Gemüsegärten, Kapelle.
  - übergreifend: eigene Farbpalette je Viertel (Altstadt warm-ocker/rote Ziegel, Hafen Backstein/Schiefer, Neustadt hell-kühl) und Straßenbelag je Viertel (Kopfstein/Asphalt/Kies) – jeweils weich überblendet.
- [~] Vorher-Bilder: Felsenburg erledigt; Nebelhafen/Nebelinsel später aus einem main-Arbeitsbaum (git worktree) aufnehmen
- [x] Bäume & Vegetation, 1. Stufe: 9 Baumarten, 2 Büsche, 3 Felsen, je fein/grob (tools/blender/vegetation.py → public/models/vegetation.glb, src/ui/vegetation3d.ts)
- [~] Vegetation, 2. Stufe: erledigt Schilf mit Rohrkolben (Hochmoor Nebelinsel, Parksee Nebelhafen) und Hecken um alle Friedhöfe (neue Laubkarten-Arten schilf/hecke in treeCards.ts, Plätze in vegetation3d.ts addReeds/addHedges). Dazu (Sitzung 2026-12-10 19:17): Laubkarten blumen/gras (Atlas-Zellen 5/6), Grasbüschel am Fuß vieler Laubbäume und fleckig auf Parkwiesen, Blumenbeete auf Rasenflecken der Gärten (Generator sammelt jetzt parts.lawns ohne Zufallsfolge zu ändern), Gartenhecken parallel zur Straße in Villen-/Wohnvierteln, Schilf an natürlichen Ufern (Felsenburg See/Bach, Nebelinsel Küste/Bucht; nicht an Häfen/Strandbad/Häusern/Straßen). Offen: Felder/Weinberge
- [x] Wasser in echter Farbe (Boden-Shader city3d.ts): flach/grünlich am Ufer, tief blaugrün draußen, Tiefe aus verwischter Mip-Stufe der Wassermaske
- [x] Häuser-Baukasten, 1. Stufe: Fensterrahmen (klassisch, Läden in 3 Farben, Bogen, modern, Fachwerk), Türen (3 + Ladentür mit Markise), Gauben, Balkone (tools/blender/hauskit.py, src/ui/houseKit3d.ts; Raster aus wallWindows() in city3d.ts)
- [~] Häuser, 2. Stufe: Struktur im Shader, Fensterbank-Blumen, Dachrinnen mit Fallrohren (alle Satteldächer, d8ffb36) und Erker (über der Haustür mancher Altbauten ab 3 Geschossen, 28b119c) erledigt; Hausnummern-Schilder bewusst weggelassen (aus Spielentfernung unsichtbar)
- [x] Echte 3D-Straßen (Nutzerwunsch 2026-12-10 „richtige Straßen, ganze Map HD“): Kopfsteinpflaster, Rinnstein, Bordstein, Gehwegplatten, Kreuzungsplätze, Brückenbrüstungen – src/ui/roads3d.ts, Muster im Shader (scharf), Straßennamen aus dem Bodenbild
- [x] Boden in HD, 1. Stufe: Bodenbild wird aus der Nähe nachgeschärft, Wiesen-Maske (Blau) mit Grasflecken/-büscheln, Maske in doppelter Auflösung (MASK_STEP 1)
- [x] Wahrzeichen 2. Runde (tools/blender/wahrzeichen2.py, ~716 KB): Hauptbahnhof mit Glashalle, Universität mit Kuppel, Stadion, Festwiese (Riesenrad mit Gondeln, Karussell – drehen sich), Windmühle mit drehenden Flügeln (Nebelhafen + Nebelinsel), Friedhofskapelle (alle Karten). Platzierung je Zonenart in landmarks3d.ts (zonePlaces)
- [x] Wahrzeichen 3. Runde (tools/blender/wahrzeichen3.py): Burg (Burgberg Nebelhafen, Burg Felsenstein; ersetzt die einfache Burg aus city3d.castle), Burgruine, Kloster, Strandbad, Fischerhafen mit Kutter
- [x] Kleinkram 1. Stufe (tools/blender/props.py → props.glb, src/ui/props3d.ts): Grabsteine/Kreuze/Grabplatten auf allen Friedhöfen, Marktstände (ersetzen die Buden-Klötze), Parkbänke am Parkrand (in dichten Parks kaum sichtbar)
- [x] Häuser Stufe 2, Teil 1: Feinmuster im Shader (houseDetail in city3d.ts, Attribut aSurf): Dachziegelreihen, Backstein mit Fugen, Sockelquader, fleckiger Putz, Kies auf Flachdächern
- [x] Realismus 1. Stufe (Wunsch 2026-12-10: „hyperrealistisch“, weg vom Dreiecks-Look): Boden-Shader ersetzt die Papierfläche durch Wiese/Erde/Sand/Fels (fbm-Rauschen, Fels nach Hangneigung und Höhe), Ortsnamen ohne Papier-Hof; Bäume und Büsche als Laubkarten mit gezeichnetem Blatt-/Nadel-/Rindenatlas (src/ui/treeCards.ts, prozedural statt Blender – schneller anzupassen), Felsen mit glatten Normalen. Messung Übersicht Felsenburg: ~1 Mio. Dreiecke inkl. Schatten, 132 Zeichenaufrufe
- [x] Offen bei Wahrzeichen: Rennbahn (Tribüne, Zäune, Zielrichterturm; tools/blender/wahrzeichen4.py), Containerhafen-Container, Moor-Steg, Felswände (props.py felswand_a/b/c, props3d cliffs())
- [~] Kleinteile: erledigt Laternen (gusseisern, ab Stufe 1), Bänke, Marktstände, Bootsverleih am Parksee (Steg + Ruderboote). Ruderboote auf dem Klarsee (Felsenburg, lakeBoats in landmarks3d.ts). Gartenzäune (886fbad: props.py zaun_weiss/zaun_holz je _hi/_lo, ersetzen in vegetation3d addGardens einen Teil der Gartenhecken; fenceFor je Stadt). Offen: Kaimauern (Nebelhafen ist flach, Ufer liegen auf Höhe 0 – lohnt erst mit Geländestufe)
- [~] Materialien & Licht: Sonnenlauf erledigt (src/ui/sunPath3d.ts: Sonne wandert mit der Spieluhr, 13 Uhr = altes festes Licht, abends tief/golden mit langen Schatten, nachts Mondlicht von 38°), Himmelslicht kühler (#e9eef8), Bodenlicht erdig, Schattenkanten weicher (shadow.radius 2). Offen: Fassaden-Materialien, ggf. Umgebungslicht für Modelle
- [ ] Leistung prüfen, Nachher-Bilder

- [ ] GANZ ZULETZT (Nutzerwunsch 2026-12-10, erst wenn alles andere erledigt ist): 2D-Karten (Stadtplan) an die fertigen 3D-Karten angleichen (Viertelcharakter, Weinberge, Gewässer, Wahrzeichen usw.). Felder, Kanten und Spiellogik NICHT ändern. Bis dahin gilt: kleine 3D-Änderungen, die im Stadtplan sichtbar anders sein müssten (z. B. Weinberge statt Wald), im Stadtplan direkt mit anpassen.

## Freigegebene Modellpakete
Vom Nutzer am 2026-12-10 freigegeben („Alles freigegeben“) – nur diese, nur kostenlose Standard-Stufe:
- Quaternius „Stylized Nature MegaKit“ Standard – quaternius.itch.io/stylized-nature-megakit – ca. 99 MB zip
- Quaternius „Medieval Village MegaKit“ Standard – quaternius.itch.io/medieval-village-megakit – ca. 153 MB zip
- Kenney „Nature Kit“ – kenney.nl/assets/nature-kit – Größe vor Download prüfen (erfahrungsgemäß klein)

Verwendung: nur einzelne Modelle herauslösen, in Blender verkleinern/umfärben, als eigene .glb nach public/models; Lizenz/Quelle in `public/models/CREDITS.md`. Zip-Dateien bleiben außerhalb des Repos.

## Offene Fragen an den Nutzer
- (beantwortet 2026-12-10) Weinberge in Felsenburg: JA, einige Waldstücke am Hang dürfen zu Weinbergen werden. Nutzer will dabei, dass die 2D-Karten (Stadtplan) immer mit angepasst werden (siehe Plan, letzter Punkt).
- (beantwortet 2026-12-10) Bildschirmfotos in geplanten Läufen: Erlaubnis für `node tools/shot.mjs …` ist in .claude/settings.local.json eingetragen (startet eigenen Vite-Server + unsichtbares Chrome). `npm run dev` bleibt NICHT erlaubt – immer tools/shot.mjs verwenden. Falls es trotzdem abgelehnt wird: hier eintragen.
- (beantwortet 2026-12-10) Himmel/Dunst: Nutzer will vorerst KEINEN Himmel – die Stadt bleibt auf dem Schreibtisch, Himmel weglassen. Dagegen JA zu realistischeren Häusern und realistischerem Licht (Entscheidung des Nutzers, so umsetzen).

## Protokoll
- 2026-12-10 21:15 (geplanter Auftrag): Erstmals alles per tools/shot.mjs angesehen (läuft jetzt in geplanten Läufen). In Ordnung: Dachrinnen/Fallrohre, Gauben, Gartenzäune, Ruderboote Klarsee, Laternen. Behoben: Erker saßen teils in engen Höfen → nur noch mit freiem Blick vor der Tür, dafür 45 % statt 30 % (2dc23e2); Felswände hatten hängende „Zapfen“ → neues Profil (7965130, vorher/nachher-felswand.jpg); Fachwerk-Balken stachen durchs Dach → fenster_fachwerk_oben im obersten Geschoss (8e9e1e1). VORRANG Boote über Land: Fährwege führten großteils über Land (Nebelinsel 22–67 quer durch Kirchspiel) → Wasserwege (9a5ab02, Bilder vorher-faehre-ueber-land.jpg, nachher-faehre-*.jpg). Hinweis: Alle Fotos zeigen ~2,5 Mio. Dreiecke in Nebelhafen nah (inkl. Schatten) – Leistungsprüfung am Tablet steht aus.
- 2026-12-10 20:52 (geplanter Auftrag): Dachrinnen + Fallrohre (d8ffb36), Erker (28b119c), Gartenzäune (886fbad), alles im Hausbaukasten bzw. Kleinkram aus Blender. Dev-Server-Start erneut abgelehnt → NICHT im Browser gesehen; geprüft nur per Blender-Nahansicht (docs/blender-bilder/vorschau-dachrinne.jpg, vorschau-erker.jpg, vorschau-gartenzaun.jpg), Tests und Build. Dreiecke Rinnen/Rohre geschätzt: in Kameranähe (380) ~54k Nebelhafen, ~47k Nebelinsel, ~96k Felsenburg (ohne Schatten); Erker 146 je Geschoss+Fuß+Dach, wenige Häuser. Weinberge geprüft und zurückgestellt: Felsenburg ist außerhalb des Sees fast lückenlos mit Häusern und Wald belegt (Rasterauswertung 25er-Zellen), Weinberge gingen nur auf Kosten von Waldflächen → Frage an den Nutzer.
- 2026-12-10 20:43 (geplanter Auftrag): Sonnenlauf + kühleres Himmelslicht + weichere Schatten (e4c4023), Ruderboote auf dem Klarsee (d439780, 2 am Strandbad-Steg + 8 draußen, Abstand zu Fährkurven ≥ 26 und Anlegern ≥ 22). Dev-Server-Start wieder abgelehnt → NICHT im Browser gesehen, nur Tests/Build. Am Tablet prüfen: Gesamtfarbe (wirkt das Himmelslicht zu kühl? sonst SKY_LIGHT in scene3d.ts wärmer), Abendschatten (ab ~19 Uhr lang; bei Streifen/Flimmern MIN_EL in sunPath3d.ts anheben), Schattenkörnung durch radius 2.
- 2026-12-10 20:30 (geplanter Auftrag): Moor-Steg fertig committet (lag uncommittet von der vorigen Sitzung), Rennbahn aus Blender, Felswände in Felsenburg, gusseiserne Laternen, Bootsverleih am Parksee, Blumenkästen. Alles NUR per Blender-Vorschau und rechnerisch geprüft – Start des Dev-Servers wurde abgelehnt. Am Tablet/Browser prüfen: Felswände (Lage an der Kante, Fallhöhe 6–29), Rennbahn-Tribüne nördlich außerhalb der Zone (Klotz bei 1205/155 entfällt), Laternen-Dreiecke (246 je Laterne, Stufe 0 weiter einfache Form). Um 20:28 lief parallel eine andere Sitzung auf demselben Branch (Commit a8914ea, uncommittete Änderung an treeCards.ts) – deshalb hier aufgehört; deren Änderungen nicht angefasst.
- 2026-12-10 19:17: Gras, Blumenbeete, Gartenhecken, Ufer-Schilf eingebaut. NICHT im Browser angesehen (Dev-Server durfte in dieser Sitzung nicht starten, im Ordner lief einer aus einem anderen Chat) – nur rechnerisch geprüft: Nebelhafen ~2400 Gras, ~1800 Blumen, ~980 Heckenstücke, 180 Schilf; Nebelinsel 620/930/870/770; Felsenburg 1290/2100/1320/410. Dreiecke aller Vegetation in grober Fassung 362k/125k/342k (vorher ohne Neues ca. 60–90k weniger). Blumenbeete nach der ersten Zählung halbiert (wirkten zu dicht); Gartenhecken benachbarter Gärten werden nicht doppelt gesetzt.
- 2026-12-10 19:10 (Uhr laut date): Laubkarten-Rückseiten repariert (Ersetzung von faceDirection griff ins Leere, weil normal_fragment_begin noch als #include dastand → schwarze Ränder an Kronen; Bilder vorher/nachher-laubkarten-rueckseite.jpg). Schilf (Moor, Parksee), Wasserfarbe, Hecken um Friedhöfe. Hinweis: Vite lieferte einmal eine halbfertige treeCards.ts aus (zwischen zwei Edits gelesen) → 3D fiel still auf 2D zurück; touch auf die Datei half. Beim lokalen Test ist schattenjagd.grafik=0, d. h. nur grobe Fassungen sichtbar – grobe Fassungen müssen allein gut aussehen. Grabsteine (props) waren in Stufe 0 nicht zu sehen – prüfen, ob gewollt.
- 2026-12-10 22:10: Realismus Stufe 1 (Boden, Bäume, Felsen). Bilder real-*.jpg. Offen: Häuser/Straßen noch im Modellstil – Frage an Nutzer, ob alles realistisch werden soll (Himmel, Licht, Hausfassaden).
- 2026-12-10 21:25: Parks im 3D-Modus gelichtet (Hälfte der Parkbäume entfällt, Stadtplan unverändert).
- 2026-12-10 21:10: Häuser-Feinmuster eingebaut, nah und mittel geprüft (kein Flimmern). Bilder nachher-haeuser-ziegel.jpg, nachher-felsenburg-markt.jpg.
- 2026-12-10 20:45: Kleinkram eingebaut, Friedhof (Nebelinsel) und Markt (Felsenburg) geprüft. Parks in Felsenburg/Nebelinsel sind dichter Wald – Bänke dort verdeckt; Idee: Lichtungen/Wege im Park freihalten.
- 2026-12-10 20:15: Wahrzeichen 3. Runde in Felsenburg und Nebelinsel geprüft (Bilder nachher-wahrzeichen-burg/kloster/ruine.jpg). Burgberg Nebelhafen nicht eigens angesehen (gleiches Modell).
- 2026-12-10 19:40: Wahrzeichen 2. Runde eingebaut und im Browser geprüft (Bilder nachher-wahrzeichen-*.jpg). Niedrige Flachdach-Buden bekommen keine Hausfenster mehr. Glasdach der Bahnhofshalle halbdurchsichtig.
- 2026-12-10 18:35: Boden-Shader: Nachschärfen (4 Nachbarn, nur solange vergrößert), Grasrauschen in Grünflächen. Wirkt im Tuschestil dezent.
- 2026-12-10 18:25: 3D-Straßen eingebaut (ein Körper, ein Zeichenaufruf). snow3d: Programmschlüssel behält eigene Shader-Schlüssel (sonst teilten Boden/Straßen ein Programm). Straßen-Mesh heißt ground-roads (Schnee nur leicht).
- 2026-12-10 18:10: Häuser-Baukasten eingebaut. Häuser bleiben Generator-Körper (Raster/Nachtlicht/Schnee), Teile werden auf wallWindows() gesetzt; Tür ersetzt das mittlere EG-Fenster einer Längsseite. Nur bis 170 um die Kamera (Stufe 1: 110, Stufe 0: aus); Bäume fein bis 210/140/0. City3D.setDetail(q) aus scene3d.applyQuality. Nachtlicht geprüft. Dreiecke Baukasten ~170k nah.
- 2026-12-10 18:00: Vegetation aus Blender eingebaut. Fein bis 210 Einheiten um die Kamera, sonst grob; Verteilung je 250 ms neu. Dreiecke Bäume ~180k je Durchgang (alt ~210k). Arten je Karte in pools() (Nebelinsel mit Windkiefern). Fällt auf alte Formen zurück, wenn die Datei nicht lädt. Ein Testlauf hatte einmal 1 Fehlschlag, beim Wiederholen alles grün (wackliger Test? beobachten).
- 2026-12-10: Branch angelegt, Fortschrittsdatei, geplanter Weiterarbeits-Auftrag.

## Nächster Schritt
Fotos gehen jetzt mit tools/shot.mjs (auch --plan für den Stadtplan). Noch nicht angesehen: Sonnenlauf/Abendlicht (--hour=19), Nacht (--hour=23: Erkerfenster dunkel? Laternen), Rennbahn (Nebelhafen), Gras/Blumen/Ufer-Schilf aus der Nähe, Grafikstufe 0/1.
Dann in dieser Reihenfolge:
1. Weinberge in Felsenburg (Nutzer: JA, Waldstücke am Hang; Stadtplan gleich mit anpassen).
2. Verkehrsmittel aus Blender (Tram mit Drehgestellen, Metro, Gondel, Fähre) + realistische Tram-Fahrt (Plan).
3. Gestaltungsideen 1 → 3 → 7, Viertel-Charakter (Plan).
Offene Kleinigkeiten: Erker-Fenster leuchten nachts nicht; Fallrohre an Reihenhäusern evtl. in Nachbarwänden (bisher auf Fotos nicht gesehen); Leistung am Tablet (Fotos zeigen bis ~2,6 Mio. Dreiecke inkl. Schatten in Nebelhafen nah).
