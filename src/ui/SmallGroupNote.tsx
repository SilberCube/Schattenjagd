import { smallGroupRules } from '../game/rules';
import { Collapse } from './Collapse';

/** Kurzer Hinweis, wenn für die gewählte Detektivzahl Ausgleichsregeln gelten. */
export function SmallGroupNote({ detectives }: { detectives: number }) {
  const r = smallGroupRules(detectives);
  return (
    <Collapse open={!!r.revealRounds}>
      <p className="hint left small-group-note">
        <b>Kleine Runde:</b> Der Schatten taucht öfter auf (alle 2–3 Runden), die Detektive haben mehr Fahrscheine und der
        Schatten weniger Tricks.
      </p>
    </Collapse>
  );
}
