import { useRef } from 'react';
import type { CityId } from '../game';
import { smallGroupRules } from '../game/rules';
import { Collapse } from './Collapse';

/** Beschreibung der Ausgleichsregeln für 1 oder 2 Detektive auf dieser Karte – oder null. */
export function smallGroupText(detectives: number, city: CityId = 'nebelhafen'): { title: string; text: string } | null {
  const r = smallGroupRules(detectives, city);
  if (!Object.keys(r).length) return null;
  const solo = detectives === 1;
  const parts: string[] = [];
  if (r.revealRounds) parts.push(r.revealRounds.length >= 8 ? 'der Schatten taucht jede zweite Runde auf' : 'der Schatten taucht öfter auf (alle 2–3 Runden)');
  if (r.maxRounds) parts.push(`die Partie dauert ${r.maxRounds} Runden`);
  if (r.detectiveTickets) parts.push(solo ? 'du hast mehr Fahrscheine' : 'die Detektive haben mehr Fahrscheine');
  if (r.schattenTickets) parts.push('der Schatten hat weniger Tricks');
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} und ${parts.at(-1)}` : parts[0];
  return { title: solo ? 'Allein auf Streife:' : 'Kleine Runde:', text: list.charAt(0).toUpperCase() + list.slice(1) + '.' };
}

/** Kurzer Hinweis, wenn für die gewählte Detektivzahl Ausgleichsregeln gelten. */
export function SmallGroupNote({ detectives, city }: { detectives: number; city?: CityId }) {
  const note = smallGroupText(detectives, city);
  // Beim Zuklappen den letzten Text stehen lassen, sonst springt der Inhalt vorher weg
  const last = useRef(note);
  if (note) last.current = note;
  const shown = note ?? last.current;
  return (
    <Collapse open={!!note}>
      <p className="hint left small-group-note">
        {shown && (
          <>
            <b>{shown.title}</b> {shown.text}
          </>
        )}
      </p>
    </Collapse>
  );
}
