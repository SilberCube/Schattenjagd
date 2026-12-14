# Blender-Überarbeitung der 3D-Karten – Fortschritt

Branch: `blender-premium` (main bleibt unberührt). Spiellogik/Felder/Regeln werden **nicht** verändert – nur Kulisse.

## Herzschlag
Zuletzt aktiv: 2026-12-14 20:57
Status: FREI
<!-- Status-Werte: AKTIV (eine Sitzung arbeitet), PAUSE (Nutzer hat pausiert – nicht weitermachen), FREI (niemand arbeitet, geplanter Auftrag darf übernehmen), FERTIG -->

## Regeln für jede Sitzung, die hier weitermacht
0. **Limit schonen (Nutzerwunsch 14.12.): Regeln in `CLAUDE.md` befolgen – gezielt lesen, Zahlenprüfung vor Fotos, Fotos klein und per Sonnet-Unteragent, Protokoll nur kurz.**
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
- Bildvergleich (Runde 3 Punkt 13): `node tools/bildvergleich.mjs <karte|alle> [--neu] [--uebernehmen]` – feste Kamerapunkte (Sommer, trocken, ohne Wolkenschatten), vergleicht mit dem letzten Stand in tools/.bildvergleich/ (nicht im Repo), gibt Zahlen je Foto aus und rahmt geänderte Kacheln rot. Erst `--neu` vor einer Änderung, danach ohne Option prüfen. `shot.mjs` kann jetzt `--season=sommer` und Prozentangaben („50%“).

## Leistungsbudget (Tablet)
- Zusätzlich je Karte höchstens ~250k Dreiecke sichtbar, Zeichenaufrufe über InstancedMesh bündeln
- Modelldateien gesamt je Karte < 3 MB
- Grafikstufe 0 bleibt bei den einfachen Formen

## Plan
- [x] VORRANG – erledigt 2026-12-10 (Volltext: docs/blender-protokoll.md)
- [~] Verkehrsmittel: Tram (a8af5ed), Fähre + Gondel (3e96957), Metro (8690a06) aus Blender erledigt (tools/blender/tram.py, fahrzeuge.py). Metro-Eingänge (e11e43d) und Tram-Wartehäuschen mit H-Schild (e671b5f) erledigt. NEU (Nutzerwunsch 2026-12-10): Verkehrsmittel aus Blender modellieren – Trams, Metro-Züge, Seilbahn-Gondeln (und Fähre; keine Busse) realistisch statt einfacher Formen (Platzierung/Bewegung in src/ui/vehicles3d.ts, life3d.ts, Seilbahn im Code suchen); Metro-Eingänge (Treppenabgang mit Geländer, U-Schild) an Metro-Haltestellen bauen; ggf. Tram-Haltestellen mit Wartehäuschen. Spiellogik nicht ändern.
- [x] erledigt 2026-12-10 (Volltext: docs/blender-protokoll.md)
- [ ] NEU (Nutzerwunsch 2026-12-10, nach Trams/Metro, Reihenfolge-Empfehlung 1 → 3 → 7, dann Rest): Gestaltungsideen
  1. [x] erledigt (3a15f69, src/ui/contactShade.ts) Kontaktschatten/Umgebungsverdeckung: Abdunklung unter Bäumen, an Hauskanten, in Gassen – möglichst vorberechnet (z. B. in die Bodentextur bzw. als Vertexfarbe), kein teures SSAO auf dem Tablet.
  2. [~] teils erledigt (f7c3b96 Schaum, c04a911 Bojen; Möwen gab es schon; echte Spiegelungen bewusst weggelassen – zu teuer fürs Tablet) Wasser: Spiegelungen (Häuser/Ufer), Schaum an Kaimauern und Strand, festgemachte Boote, Bojen, Möwen über dem Hafen.
  3. [x] erledigt (cdbce14, src/ui/diorama3d.ts) Diorama-Schnittkante am Kartenrand: Gelände sauber abgeschnitten mit Erdschichten, Fels, Wasser im Querschnitt (Modell auf dem Schreibtisch; ersetzt den Himmel).
  4. [x] erledigt (92e9ad8, src/ui/mist3d.ts) Bodennebel/Morgendunst in Tälern und über Wasser (kein Himmel nötig).
  5. [x] erledigt (Volltext: docs/blender-protokoll.md)
  6. [x] erledigt (676f959: nasse Straßen, Pfützen mit Himmelsspiegelung, Straßen-Shader uWet) Regen: nasse, glänzende Straßen und Pfützen mit Lichtspiegelungen (Regen gibt es schon).
  7. [x] erledigt (f6f98dc Fahrleitung/Masten/Schienen, 9f7392c Zebrastreifen/Gullys; Bordsteine gab es schon) Straßendetails: Tram-Fahrleitungen mit Masten, Schienen im Pflaster, Zebrastreifen, Bordsteine, Gullydeckel.
  8. [x] erledigt (356b315, life3d.ts: Wind dreht, Böen) Schornsteinrauch, der langsam mit dem Wind zieht.
  9. Spielbezogen OHNE Logikänderung: Haltestellenschilder als echte Schilder auf Pfosten; erreichbare Felder als weicher Lichtfleck auf dem Boden statt Ring (Klickflächen/Erkennbarkeit unbedingt erhalten, am Tablet gut sichtbar).
- [x] Viertel-Charakter (Volltext: docs/blender-protokoll.md)
  WICHTIG (Nutzer): Viertel dürfen NICHT abgegrenzt wirken – keine harten Grenzen, keine „Kacheln“/Quadrate, kein geplanter Schachbrett-Look. Übergänge fließend: Stilmerkmale, Farben, Hausgrößen und Beläge über 1–2 Blöcke ineinander mischen (gewichteter Zufall nach Abstand zum Viertelzentrum statt Ja/Nein), einzelne „Ausreißer“-Häuser anderer Stile, gewachsen und organisch wie eine echte Stadt.
  - altstadt (Altstadt, Burgviertel, Hafendorf, Kirchspiel): schmale hohe Giebelhäuser dicht an dicht, Fachwerk, vorkragende Obergeschosse, schiefe Dächer in leicht verschiedenen Höhen; enge krumme Gassen (prüfen, ob ohne Straßen-/Feldverschiebung machbar, sonst enge gerade), grobes Kopfsteinpflaster mit Rinnstein, Torbögen/Durchgänge; Marktplatz mit Brunnen, Rathaus mit Laubengang, Kirchturm; Nasenschilder (Bäcker, Schmied, Gasthaus), Blumenkästen, Wäscheleinen über Gassen; Wandlaternen.
  - blockrand (Nord-/Süd-/Unterstadt, Bahnhofs-, Parkviertel): Gründerzeit-Blocks mit Stuck, Erkern, Eckturm; Läden mit Markisen/Schaufenstern; breite Alleen, Litfaßsäulen, Kiosk; grüne Innenhöfe.
  - villen (Gartenstadt, Seepromenade, Sonnenhang …): freistehende Villen mit Walmdach, Türmchen, Wintergarten, Veranda; Hecken, schmiedeeiserne Zäune, Kiesauffahrten, Gärten mit Obstbäumen, Pavillon/Pool; am Wasser Bootshäuser und Promenade mit Bänken.
  - kanal (Hafen-, Kanal-, Klammviertel): schmale Backstein-Speicher mit Ladeluken und Kranbalken; Kaimauern mit Pollern, kleine Bogenbrücken, Kähne; Klammviertel an Felsen mit Treppen und Stegen.
  - industrie (Werft): Sägezahnhallen, Schornsteine mit Rauch, Kräne, Rumpf im Trockendock, Materialstapel, Rost-/Ölflecken, Gleisanschluss.
  - neubau (Neustadt): moderne Blocks mit Balkonreihen, Flachdach, Glas, heller Putz; Parkplätze, Spielplatz, Rasen mit jungen Bäumen, Fahrradständer.
  - wohn (Weststadt, Ostend, Uni-Viertel, Klosterdorf, Möwenheide): Reihen-/Doppelhäuser mit Vorgärten, Garagen, Hecken; Uni-Viertel: Fahrräder, Café mit Außentischen, Wohnheime; Klosterdorf: Steinmauern, Gemüsegärten, Kapelle.
  - übergreifend: eigene Farbpalette je Viertel (Altstadt warm-ocker/rote Ziegel, Hafen Backstein/Schiefer, Neustadt hell-kühl) und Straßenbelag je Viertel (Kopfstein/Asphalt/Kies) – jeweils weich überblendet.
- [x] Vorher-Bilder: Felsenburg erledigt; Nebelhafen/Nebelinsel 14.12. aus einem Arbeitsbaum auf 03e5327 (Stand vor der Überarbeitung): vorher-nh-*.jpg, vorher-ni-*.jpg – gleiche Kamerapunkte wie nachher-gesamt-*.jpg
- [x] Bäume & Vegetation, 1. Stufe: 9 Baumarten, 2 Büsche, 3 Felsen, je fein/grob (tools/blender/vegetation.py → public/models/vegetation.glb, src/ui/vegetation3d.ts)
- [~] Vegetation, 2. Stufe: erledigt Schilf mit Rohrkolben (Hochmoor Nebelinsel, Parksee Nebelhafen) und Hecken um alle Friedhöfe (neue Laubkarten-Arten schilf/hecke in treeCards.ts, Plätze in vegetation3d.ts addReeds/addHedges). Dazu (Sitzung 2026-12-10 19:17): Laubkarten blumen/gras (Atlas-Zellen 5/6), Grasbüschel am Fuß vieler Laubbäume und fleckig auf Parkwiesen, Blumenbeete auf Rasenflecken der Gärten (Generator sammelt jetzt parts.lawns ohne Zufallsfolge zu ändern), Gartenhecken parallel zur Straße in Villen-/Wohnvierteln, Schilf an natürlichen Ufern (Felsenburg See/Bach, Nebelinsel Küste/Bucht; nicht an Häfen/Strandbad/Häusern/Straßen). Weinberge Felsenburg erledigt (8b74515: src/ui/vineyards.ts, Laubkarte „rebe“, Stadtplan mit Rebzeilen). Offen: ggf. weitere Felder
- [x] Wasser in echter Farbe (Boden-Shader city3d.ts): flach/grünlich am Ufer, tief blaugrün draußen, Tiefe aus verwischter Mip-Stufe der Wassermaske
- [x] Häuser-Baukasten, 1. Stufe: Fensterrahmen (klassisch, Läden in 3 Farben, Bogen, modern, Fachwerk), Türen (3 + Ladentür mit Markise), Gauben, Balkone (tools/blender/hauskit.py, src/ui/houseKit3d.ts; Raster aus wallWindows() in city3d.ts)
- [~] Häuser, 2. Stufe: Struktur im Shader, Fensterbank-Blumen, Dachrinnen mit Fallrohren (alle Satteldächer, d8ffb36) und Erker (über der Haustür mancher Altbauten ab 3 Geschossen, 28b119c) erledigt; Hausnummern-Schilder bewusst weggelassen (aus Spielentfernung unsichtbar)
- [x] Echte 3D-Straßen (Nutzerwunsch 2026-12-10 „richtige Straßen, ganze Map HD“): Kopfsteinpflaster, Rinnstein, Bordstein, Gehwegplatten, Kreuzungsplätze, Brückenbrüstungen – src/ui/roads3d.ts, Muster im Shader (scharf), Straßennamen aus dem Bodenbild
- [x] Boden in HD, 1. Stufe: Bodenbild wird aus der Nähe nachgeschärft, Wiesen-Maske (Blau) mit Grasflecken/-büscheln, Maske in doppelter Auflösung (MASK_STEP 1)
- [x] Wahrzeichen 2. Runde (Volltext: docs/blender-protokoll.md)
- [x] Wahrzeichen 3. Runde (tools/blender/wahrzeichen3.py): Burg (Burgberg Nebelhafen, Burg Felsenstein; ersetzt die einfache Burg aus city3d.castle), Burgruine, Kloster, Strandbad, Fischerhafen mit Kutter
- [x] Kleinkram 1. Stufe (tools/blender/props.py → props.glb, src/ui/props3d.ts): Grabsteine/Kreuze/Grabplatten auf allen Friedhöfen, Marktstände (ersetzen die Buden-Klötze), Parkbänke am Parkrand (in dichten Parks kaum sichtbar)
- [x] Häuser Stufe 2, Teil 1: Feinmuster im Shader (houseDetail in city3d.ts, Attribut aSurf): Dachziegelreihen, Backstein mit Fugen, Sockelquader, fleckiger Putz, Kies auf Flachdächern
- [x] Realismus 1. Stufe (Volltext: docs/blender-protokoll.md)
- [x] Offen bei Wahrzeichen: Rennbahn (Tribüne, Zäune, Zielrichterturm; tools/blender/wahrzeichen4.py), Containerhafen-Container, Moor-Steg, Felswände (props.py felswand_a/b/c, props3d cliffs())
- [~] Kleinteile: erledigt Laternen (gusseisern, ab Stufe 1), Bänke, Marktstände, Bootsverleih am Parksee (Steg + Ruderboote). Ruderboote auf dem Klarsee (Felsenburg, lakeBoats in landmarks3d.ts). Gartenzäune (886fbad: props.py zaun_weiss/zaun_holz je _hi/_lo, ersetzen in vegetation3d addGardens einen Teil der Gartenhecken; fenceFor je Stadt). Kaimauern an Kanälen und am städtischen Flussufer erledigt (2fde2a9, ec3b9a5; src/ui/quaywall3d.ts)
- [x] Materialien & Licht: Sonnenlauf erledigt (Volltext: docs/blender-protokoll.md)
- [x] Leistung prüfen, Nachher-Bilder (Volltext: docs/blender-protokoll.md)

- [ ] Visuelle Ideen Runde 2 (Nutzer 2026-12-10: „Alle 10“; Tilt-Shift gibt es schon in src/ui/tiltshift3d.ts – nur prüfen/ggf. verfeinern, nicht neu bauen). Reihenfolge frei, jeweils mit shot.mjs prüfen, Tablet-Leistung beachten (teure Dinge an Qualitätsstufen koppeln):
  - [~] teils erledigt (3545014: Passanten mit Beinen/Armen/Mantel/Haaren und Schrittbewegung im Shader, Radfahrer mit echtem Rad, Fußgänger auf dem Gehweg; d257efd: plaudernde Grüppchen und pickende Tauben auf den Marktplätzen; offen ggf. Tauben vor Kloster/Kapellen) Leben in der Stadt: Fußgänger, Radfahrer und Möwen GIBT ES SCHON (src/ui/life3d.ts), aber sehr einfach (Körper+Kopf in einer Form). Aufgabe: bestehende Figuren in Blender besser modellieren (Beine/Arme, Kleidung, Mantel/Hut, Gehbewegung z. B. Beinschwung im Vertex-Shader; Radfahrer mit echtem Rad), nicht doppelt bauen. Zusätzlich: Gruppen, die auf Plätzen stehen, Tauben vor Kirchen. Günstig als Instanzen, nicht mit Spielfiguren verwechselbar
  - [~] teils erledigt (835e688: alle Laubkarten wiegen sich im Rauch-Wind, Schatten mit; 4b17f2a: wehende Fahnen – src/ui/flags3d.ts, Burgen + Stadion, weitere per Placement.flags; 75f93c1: Rathausgiebel, Strandbad; 60bfb2b: Wäsche an den Altstadt-Leinen flattert – eigene Instanzen in src/ui/laundry3d.ts; 0fa6d07: Fahnen am Hauptbahnhof) Wind: Baumkronen, Reben, Schilf wiegen sich (Vertex-Shader), Fahnen und Wäscheleinen flattern
  - [~] Look fertig, Auslösung offen (245e16f Herbst, a894656 Frühling: cardSeason in treeCards.ts, Shader je Baum; Winter mit Schnee gab es schon, kommt per Zufall jede 5. Partie; Herbst/Frühling vorerst nur per ?herbst bzw. ?fruehling auf dem Entwicklungsserver – siehe Offene Fragen) Jahreszeiten-Schalter (Herbstlaub, Schnee auf Dächern, Frühlingsblüte) über Atlas-Umfärbung – Einstellung, Standard bleibt Sommer
  - [x] erledigt (Volltext: docs/blender-protokoll.md)
  - [x] erledigt (Volltext: docs/blender-protokoll.md)
  - [x] erledigt (dc3a528: Moos/Schlieren im Shader) Patina: Moos/Flechten auf alten Dächern und Mauern, Regenschlieren unter Simsen, dunklere Sockel (Shader)
  - [x] erledigt (Ladentür mit Markise im Häuser-Baukasten, Fensterbank-Blumen, Nasenschilder 412069f; 8199e0e: Schaufenster mit gestreifter Markise neben den Ladentüren) Markisen, Blumenkästen, Ladenschilder im Erdgeschoss (Altstadt/Blockrand)
  - [x] geprüft 2026-12-11: Tilt-Shift (tiltshift3d.ts) ist stimmig, nur in der Schrägansicht, bei Grafikstufe 0 aus und per Schalter (setMiniature) abschaltbar – nichts geändert
  - [~] teils erledigt (233478f + 81b6bf6: Findlinge im Flachwasser natürlicher Ufer; Schaum gab es schon; 5e7da86: Fähren nicht mehr über den gezeichneten Sandstrand, Einfahrt der Hafenbucht offen; 6935e3d: Badestege am Klarsee; Stege auf der Nebelinsel gab es schon (199cb70); Sandbänke erledigt 842580b; Bootshäuser e2f7cde und Uferbänke b18aa4c am Klarsee) Ufer & Küste: Schaumkante an der Brandung, Kies/Felsen im Flachwasser, Stege, Sandbänke, fließender Übergang ins Wasser
  - [x] Felsenburg lebendiger (Volltext: docs/blender-protokoll.md)

- **REIHENFOLGE (Nutzerwunsch 2026-12-14 15:00): Nach der Pause zuerst alle offenen Reste aus Runde 1 und 2 (oben, [~]/[ ]) so gut es geht abschließen, erst danach Runde 3 weitermachen.** Reste: ~~Erker-/Türglas nachts~~ (1187889), ~~Tauben vor Kapellen~~ (292443f; Bergkloster bewusst ohne – Modell füllt die ganze Zone), ~~Stege Nebelinsel~~ (gab es schon, 199cb70), ~~Viertel-Charakter-Kleinkram~~ (alle sieben Viertel-Stile + Kleinteile erledigt, 14.12. abgeschlossen), ~~Fassadenmaterialien/Umgebungslicht~~ (abgeschlossen, siehe Materialien & Licht), ~~Vorher-Bilder Nebelhafen/Nebelinsel, Leistung prüfen + Nachher-Bilder~~ (erledigt). **Runde 1+2 damit abgeschlossen (14.12. abends) – weiter mit Runde 3.**
- [ ] NEU (Nutzerwunsch 2026-12-14, „alle vermerken und umsetzen“) – Runde 3, 10 visuelle Punkte + 5 Verbesserungen. **Übernimmt die Chat-Sitzung vom 14.12. ab 11:55 – geplante Aufträge bitte NICHT doppelt anfangen**, sondern nur Punkte, die hier als frei markiert sind. Leistung: Nutzer hat am Handy getestet, „relativ flüssig“ – Tablet unkritisch, trotzdem teure Dinge an Qualitätsstufen koppeln.
  1. [x] (Chat-Sitzung 983bf95) Nebelschwaden: flache Nebelbänke morgens/abends über Hafen, Kanälen, Moor
  2. [x] (Chat-Sitzung 9bde39c) Wolkenschatten: große weiche Schatten wandern über die Stadt
  3. [x] (Chat-Sitzung 4d813eb: Bäume/Häuser am Ufer spiegeln; geplanter Auftrag 54e1ec7: Sonnenglitzern nach Sonnenstand) Wasser: Spiegelung von Ufer/Kais/Booten, Sonnenglitzern
  4. [x] (Chat-Sitzung b62f40c, per Foto geprüft + korrigiert 8b6dd27; Auffliegen bei Figur näher als 22 – Zahlenprüfung: 0 → 12 fliegende Tauben) Möwen und Tauben im Flug (Hafen, Küste, Märkte), fliegen auf, wenn eine Figur kommt
  5. [x] (Chat-Sitzung 6c594ca: src/ui/streetFurniture3d.ts) Litfaßsäulen mit „Gesucht“-Plakaten des Schattens, Briefkästen, Telefonzellen, Handkarren
  6. [x] (Erker-/Türglas erledigt 858af78 + 1187889; e38c151 Fenster gehen spät nach und nach aus; 0672ca6 Laternen spiegeln sich als Lichtstreifen in Pfützen) Nachtstimmung Rest: Erker-/Türglas leuchtet, Fenster gehen nachts nach und nach aus, Pfützen spiegeln Laternen
  7. [x] (Chat-Sitzung d8929a7: Fabrikschlote; geplanter Auftrag 14.12. abends: 69bac19 Kanaldeckel mit Dampf im Winter, d0a0359 Rauchfahne der Fähren. Hinweis: Rauch liegt bei shot.mjs oft über dem Bildrand – Zielpunkt per eval höher setzen) Rauch und Dampf: Fabrikschornsteine, Dampfer, im Winter dampfende Gullys
  8. [x] (geplanter Auftrag 14.12. abends: src/ui/bridges3d.ts – Strompfeiler mit Wellenbrechern, Bögen an den Stirnseiten, Abdeckplatte, Pfeileraufsätze, Laternenpaare an den Brückenenden) Brücken mit Charakter: Steinbögen, Geländer, Laternen
  9. [x] (geplanter Auftrag 14.12. abends: Spielplätze 7cdcf3e, Gartenmöbel 0f8dc8b) Spielplätze in Parks, Gartenmöbel (Gemüsebeete gibt es schon: c306daa)
  10. [x] (geplanter Auftrag 14.12. abends, 6494531: Dachterrassen, Gründächer, weitere Ziegeltöne in city3d.ts; c7e68e1 Schlepp- und Spitzgauben) Dächer abwechslungsreicher: Dachterrassen, Gaubenformen, Ziegeltöne, Bewuchs
  11. [x] (geplanter Auftrag 14.12. 21:15, 081c04c: einfache Fahrzeugformen je Fahrzeug ein Mesh, Tram-Scheinwerfer tagsüber aus, ruhende Wahrzeichen je 350er-Kachel zusammengefasst → Übersicht Stufe 0 530 → 501; Rest sind bewegte Boote/Gondeln. Vorher Chat-Sitzung 14.12.: automatische Grafikstufe gab es schon – quality3d.ts; neu: Stufe 0 schaltet Uferspiegelung, Wolkenschatten, Vögel ab und dünnt Nebel auf 1/3. OFFEN: Zeichenaufrufe Nebelhafen-Übersicht Stufe 0 von 450 auf 758 gestiegen – Wahrzeichen bestehen aus vielen Einzelteilen (z. B. pavillon 26, kran 16, werft_helling 15, spielplatz 13 Meshes je Szene) → je Modell zu wenigen Meshes zusammenfassen) Verbesserung: Leistung absichern (Fernstufen, automatische Grafikstufe) – niedrige Priorität laut Nutzer
  12. [x] (geplanter Auftrag 14.12. abends: Modelle beim Build gzip-gepackt 3,55 → 0,64 MB, Entpacken im Browser in src/ui/modelFetch.ts, dünner Ladebalken unten in Board3D; Bilder sind schon JPG) Verbesserung: Ladezeit (Modelle/Bilder komprimieren, Ladebalken)
  13. [x] (6ab1189: tools/bildvergleich.mjs, siehe Werkzeuge) Verbesserung: automatische Bildprüfung (feste Kamerapunkte je Karte, Vergleich mit letztem Stand)
  14. [x] (gab es schon: „Tathergang“ seit 3b02fb8/b73b897 – Reconstruction.tsx spielt alle Züge in der Modellstadt ab, Figuren fahren, Schattenroute als Linie, Scheinwerfer beim Auftauchen, Kamera folgt bei „Karte folgt“; Chat-Sitzung 14.12. geprüft, nichts neu gebaut) Verbesserung: Wiederholung der Schattenroute nach Spielende (Kamerafahrt, keine Logikänderung)
  15. [ ] Verbesserung: 2D-Stadtplan an 3D angleichen (siehe GANZ ZULETZT – kommt als letzter Punkt)
- [ ] GANZ ZULETZT (Nutzerwunsch 2026-12-10, erst wenn alles andere erledigt ist): 2D-Karten (Stadtplan) an die fertigen 3D-Karten angleichen (Viertelcharakter, Weinberge, Gewässer, Wahrzeichen usw.). Felder, Kanten und Spiellogik NICHT ändern. Bis dahin gilt: kleine 3D-Änderungen, die im Stadtplan sichtbar anders sein müssten (z. B. Weinberge statt Wald), im Stadtplan direkt mit anpassen.

## Freigegebene Modellpakete
Vom Nutzer am 2026-12-10 freigegeben („Alles freigegeben“) – nur diese, nur kostenlose Standard-Stufe:
- Quaternius „Stylized Nature MegaKit“ Standard – quaternius.itch.io/stylized-nature-megakit – ca. 99 MB zip
- Quaternius „Medieval Village MegaKit“ Standard – quaternius.itch.io/medieval-village-megakit – ca. 153 MB zip
- Kenney „Nature Kit“ – kenney.nl/assets/nature-kit – Größe vor Download prüfen (erfahrungsgemäß klein)

Verwendung: nur einzelne Modelle herauslösen, in Blender verkleinern/umfärben, als eigene .glb nach public/models; Lizenz/Quelle in `public/models/CREDITS.md`. Zip-Dateien bleiben außerhalb des Repos.

## Offene Fragen an den Nutzer
- (beantwortet 2026-12-14) Jahreszeiten: Nutzer wählt (a) Zufall je Partie, umgesetzt in scene3d.ts (je ein Fünftel Winter/Herbst/Frühling aus startedAt, ?herbst/?fruehling erzwingen weiter). Frage war: Herbstlaub und Frühlingsblüte sind fertig gebaut (Bilder docs/blender-bilder/nachher-herbst.jpg, nachher-fruehling.jpg), kommen im Spiel aber noch nicht vor. Wie sollen sie ausgelöst werden? (a) per Zufall je Partie wie der Winter (z. B. je ein Fünftel Herbst und Frühling, Rest Sommer), (b) als Einstellung auf der Startseite (Standard Sommer), (c) nach echtem Datum. Bis zur Antwort nur per ?herbst / ?fruehling auf dem Entwicklungsserver.
- (beantwortet 2026-12-11) UI-Gestaltung: Nutzer wählt C (Dossier mit großem Stadtfoto), umgesetzt in be8e31b; Rollenwahl ist jetzt eine eigene Seite („Dienstmarken verteilen“). Andere Varianten und Umschalter entfernt.
- (beantwortet 2026-12-10) Weinberge in Felsenburg: JA, einige Waldstücke am Hang dürfen zu Weinbergen werden. Nutzer will dabei, dass die 2D-Karten (Stadtplan) immer mit angepasst werden (siehe Plan, letzter Punkt).
- (beantwortet 2026-12-10) Bildschirmfotos in geplanten Läufen: Erlaubnis für `node tools/shot.mjs …` ist in .claude/settings.local.json eingetragen (startet eigenen Vite-Server + unsichtbares Chrome). `npm run dev` bleibt NICHT erlaubt – immer tools/shot.mjs verwenden. Falls es trotzdem abgelehnt wird: hier eintragen.
- (beantwortet 2026-12-10) Himmel/Dunst: Nutzer will vorerst KEINEN Himmel – die Stadt bleibt auf dem Schreibtisch, Himmel weglassen. Dagegen JA zu realistischeren Häusern und realistischerem Licht (Entscheidung des Nutzers, so umsetzen).

## Protokoll
Ausgelagert nach `docs/blender-protokoll.md` (nur gezielt per grep durchsuchen). Neue Einträge dort unten anhängen, je höchstens 3 Zeilen.

## Nächster Schritt
- (geplanter Auftrag 14.12. 20:57) Punkt 15 läuft: Park-Plätze (0f1f88b) und Werft (6ab9b30) im Stadtplan. Neue 2D-Dinge in planExtras() am Ende von cityGenerator.ts (nur 2D, ohne rng, über den Bäumen). Weiter: Bootshäuser Klarsee/Seepromenade/Nebelinsel, Badestege, Klamm-Fußbrücken, Brückenpfeiler, Spielplätze/Gartenmöbel – Lagen dafür aus props3d (braucht boxes/hf → dort Lagefunktionen ggf. wie parkSpots.ts three-frei auslagern). Prüfen: Ausschnitt per vitest-Hilfstest als SVG schreiben, mit chrome --headless --screenshot rendern.
- (geplanter Auftrag 14.12. 21:25) Kleine Reste erledigt: Öl-/Rostflecken Industrie (ee207fe), Bootshäuser Villenküste Nebelinsel (42d994f). Außerhalb von Punkt 15 ist nichts Freies mehr offen. Als Nächstes: Punkt 15 / GANZ ZULETZT – 2D-Stadtplan an 3D angleichen (großer Block, Felder/Kanten/Logik nicht ändern). Am Tablet ansehen: Flecken am Werft-Gleis, Bootshäuser Moorrand/Südstrand.
- (geplanter Auftrag 14.12. 21:15) Punkt 11 abgeschlossen (081c04c). Runde 3 bis auf 15 fertig. Als Nächstes: Punkt 15 / GANZ ZULETZT – 2D-Stadtplan an 3D angleichen (Felder/Kanten/Logik nicht ändern). Kleine freie Reste: Bootshäuser an Villenküsten Nebelinsel, Rost-/Ölflecken Industrie. Hinweis: Stufe 0 zeichnet in der Übersicht ~1,2 Mio. Dreiecke – falls das Tablet ruckelt, dort ansetzen.
- (geplanter Auftrag 14.12. ~20 Uhr) Punkt 12 Ladezeit fertig (Modelle gzip beim Build, Ladebalken). Am Tablet nach dem nächsten Deploy prüfen: Modelle erscheinen, Ladebalken unten. Weiter mit 14, dann 11, zuletzt 15.
- (geplanter Auftrag 14.12. ab 19:33) Punkte 6, 10, 13 fertig (0672ca6 Laternen in Pfützen, c7e68e1 Gaubenformen, 6ab1189 Bildvergleich). Als Nächstes frei: 12 Ladezeit (Modelle/Bilder komprimieren, Ladebalken), dann 14 Wiederholung der Schattenroute, 11 Leistung (niedrig), zuletzt 15. Vor sichtbaren Änderungen `node tools/bildvergleich.mjs <karte> --neu`, danach ohne Option vergleichen. Am Tablet ansehen: Laternenstreifen bei Regen nachts, neue Gauben.
- Schrift (Nutzer 2026-12-14): Variante D gewählt – Abril Fatface (Titel) · IBM Plex Mono (Bedienung/Zahlen) · Literata (Text), docs/schrift-vorschlaege.html. ERST SPÄTER umsetzen, wenn der Nutzer es sagt: dann als @fontsource-Pakete einbinden (--f-head/--f-type/--f-body in src/styles.css).
- (erledigt 2026-12-14, 41aa509) Gelände in Wahrzeichen am Hang geprüft; nur Fischerhafen Nebelinsel musste korrigiert werden. Am Tablet ansehen: Fischerhafen-Ufer und Übergang zum Hang.
0. ZUERST „Runde 3“ im Plan beachten (Chat-Sitzung ab 14.12. 11:55 arbeitet daran – nur frei markierte Punkte übernehmen; letzter Chat-Commit 12:07 – wenn der Nutzer Runde 3 für geplante Aufträge freigibt, mit Punkt 5 Litfaßsäulen/Briefkästen weitermachen). Erledigt 14.12. nachmittags: Bootshäuser Klarsee (e2f7cde), Werft (0bde412), Klamm-Fußbrücken (2d18ed7), Uferbänke (b18aa4c), Straßencafés Uni-Viertel (96d3f17), Bahnhofsfahnen (0fa6d07), Studentenwohnheime (c203ce7), Schaufenster mit Markisen (8199e0e), Kaimauern an Kanälen und Fluss (2fde2a9, ec3b9a5). Außerhalb von Runde 3 ist kaum noch etwas offen (Idee 9 Schilder/Lichtfleck berührt die Spielanzeige – nur mit Nutzer; Leistung/Nachher-Bilder). Visuelle Ideen Runde 2: Stege Nebelinsel gab es schon (199cb70). Noch frei außerhalb von Runde 3: Kiosk am Blockrand (Achtung: ähnelt Runde-3-Straßenmöbeln der Chat-Sitzung, src/ui/streetFurniture3d.ts – lieber dort mit abstimmen), Bootshäuser an Villenküsten der Nebelinsel, Rost-/Ölflecken im Industrieviertel. Erledigt 14.12.: Sandbänke Nebelinsel (842580b), Vogel-Korrektur (8b6dd27), Wäsche flattert (60bfb2b), Fahrradständer Uni-Viertel (c859e67), Wiesen je Jahreszeit (aea8575), Tauben Uni/Kloster (d742b0b); Markisen erledigt (8199e0e).
1. Viertel-Feinschliff: Farbpalette/Straßenbelag je Viertel weich überblendet (Kopfstein Altstadt, Asphalt Neubau, Kies Villen), Altstadt-Kleinkram (Wäscheleinen über Gassen, Wandlaternen, Brunnen), Eckturm an Gründerzeit-Eckhäusern, Garagen im Wohnviertel. Danach „Visuelle Ideen Runde 2“ (Leben in der Stadt zuerst: Figuren aus life3d.ts besser modellieren).
2. Gestaltungsidee 5 Rest: Laternen-Lichtkegel auf dem Pflaster, Tram-Scheinwerfer, Erker-/Türglas nachts leuchtend.
3. Gestaltungsidee 9 (Haltestellenschilder, Lichtfleck statt Ring) – berührt die Spielanzeige, Klickflächen/Erkennbarkeit unbedingt erhalten; vorsichtig und mit Vorher/Nachher-Bildern.
4. Leistung am Tablet prüfen lassen (Liste im Protokoll), danach ggf. Fernstufen sparsamer.
Kleinigkeiten: (erledigt aa21177) Laternenflecken bei Nässe heller; offen ggf. echte Spiegelstreifen der Laternen in Pfützen (teurer).
