# Schattenjagd – Spielregeln

Ein Versteckspiel auf dem Stadtplan von **Nebelhafen**: Ein Spieler ist der **Schatten**, der sich unsichtbar
durch die Stadt bewegt. 1–5 **Detektive** versuchen, ihn zu stellen.

## Ziel
- **Detektive gewinnen**, wenn ein Detektiv auf das Feld des Schattens zieht – oder der Schatten nicht mehr ziehen kann.
- **Der Schatten gewinnt**, wenn er nach der letzten Runde (Standard: **22**) noch frei ist – oder kein Detektiv mehr ziehen kann.

## Verkehrsmittel
| Verkehrsmittel | Auf der Karte | Reichweite | Wer darf?                    |
|----------------|---------------|------------|------------------------------|
| Rad            | jede Straße, bis zum nächsten Schild | kurz | alle            |
| Tram           | orange Spur auf der Straße; hält nur an Schildern mit **orangem Band** | mittel | alle |
| Metro          | violette Linie; hält nur an Schildern mit **M-Plakette** | weit | alle |
| Fähre          | türkis gestrichelt; Anleger mit **Anker-Plakette** | den Fluss entlang | **nur der Schatten mit Schattenticket** |

Jeder Zug kostet ein Ticket des benutzten Verkehrsmittels. Die Tram fährt an Schildern ohne orangem
Band vorbei – mit ihr kommt man also weiter als mit dem Rad. Sind zwei Felder sowohl per Rad als auch
per Tram verbunden, wählt man das Ticket selbst (z. B. Tramtickets sparen).

## Stadtplan Nebelhafen
150 Felder in einer Hafenstadt: Der Fluss „Nebel" teilt die Stadt, nur wenige Brücken führen hinüber.
Dazu Burgberg, Stadtpark mit See, Rennbahn, Festwiese, Stadion und Containerhafen – dort führen keine
Straßen hindurch, man muss außen herum.

## Tickets zu Spielbeginn
| | Rad | Tram | Metro | Schatten | Doppelzug |
|---|---|---|---|---|---|
| Detektiv | 10 | 8 | 4 | – | – |
| Schatten | 4 | 3 | 3 | 5 | 2 |

- Tickets, die Detektive verbrauchen, **gehen an den Schatten**.
- **Schattenticket:** gilt für jedes Verkehrsmittel inkl. Fähre – die Detektive sehen nur „Schatten", nicht welches Verkehrsmittel.
- **Doppelzug:** Der Schatten zieht zweimal hintereinander (zählt als zwei Runden). Nur möglich, wenn noch mindestens zwei Runden übrig sind.

## Ablauf einer Runde
1. Der Schatten zieht verdeckt. Auf der **Fahrtentafel** erscheint nur das benutzte Ticket.
2. Danach ziehen die Detektive nacheinander. Detektive können nicht auf ein Feld, auf dem schon ein Detektiv steht.
   Wer keinen gültigen Zug hat, setzt aus.
3. Der Schatten darf nicht auf ein Feld mit Detektiv ziehen.

## Auftauchen
In den Runden **3, 8, 13, 18 und 22** muss sich der Schatten nach seinem Zug zeigen: Seine Position wird für alle sichtbar.

## Start
Startfelder werden zufällig aus festen Startfeld-Listen gezogen (getrennt für Schatten und Detektive).

Alle Zahlen stehen in `src/game/rules.ts` und können angepasst werden.

## Spezialfähigkeiten (optional)

Vor dem Spiel einschaltbar („Fähigkeiten: Zufällig" oder „Wählen"). Jeder Detektiv bekommt eine
Rolle, jede Rolle gibt es nur einmal. Jede Fähigkeit wirkt **einmal im Spiel** und wird im eigenen
Zug **vor** dem Ziehen eingesetzt.

| Rolle | Fähigkeit | Wirkung |
|---|---|---|
| Einsatzleitung | Straßensperre | Ein Nachbarfeld ist 2 Runden lang für den Schatten gesperrt. |
| Streife | Sprint | Nach dem Zug sofort ein zweiter Zug (mit normalen Tickets). |
| Funkzentrale | Ortung | Verrät, in welchem Viertel der Schatten gerade ist. |
| Hundestaffel | Witterung | Verrät, ob der Schatten höchstens 2 Felder entfernt ist. |
| Fahrkartenkontrolle | Kontrolle | Beim nächsten Schattenticket wird aufgedeckt, womit er wirklich fuhr. |
| Hafenpolizei | Fähre | In diesem Zug einmal kostenlos mit der Fähre fahren. |

Als Ausgleich hat der **Schatten** die Fähigkeit **Falsche Zeugen**: Einmal im Spiel verschiebt er
sein nächstes Auftauchen um 1 oder 2 Runden nach vorn oder hinten. Die Detektive erfahren davon.

Nach Ortung, Witterung oder einer Kontrolle kann man nicht mehr zurücknehmen.
