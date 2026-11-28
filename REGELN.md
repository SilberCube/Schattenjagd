# Schattenjagd – Spielregeln

Ein Versteckspiel auf dem Stadtplan von **Nebelhafen**: Ein Spieler ist der **Schatten**, der sich unsichtbar
durch die Stadt bewegt. 1–5 **Detektive** versuchen, ihn zu stellen.

## Ziel
- **Detektive gewinnen**, wenn ein Detektiv auf das Feld des Schattens zieht – oder der Schatten nicht mehr ziehen kann.
- **Der Schatten gewinnt**, wenn er nach der letzten Runde (Standard: **22**) noch frei ist – oder kein Detektiv mehr ziehen kann.

## Verkehrsmittel
| Verkehrsmittel | Farbe   | Reichweite | Wer darf?                    |
|----------------|---------|------------|------------------------------|
| Rad            | Grün    | kurz       | alle                         |
| Tram           | Orange  | mittel     | alle                         |
| Metro          | Violett | weit       | alle                         |
| Fähre          | Türkis  | quer über den Fluss | **nur der Schatten mit Schattenticket** |

Jeder Zug kostet ein Ticket des benutzten Verkehrsmittels.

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
