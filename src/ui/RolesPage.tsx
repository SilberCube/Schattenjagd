import { ABILITY_INFO, DETECTIVE_ABILITIES } from '../game';
import { softRole } from './theme';
import type { DetectiveAbility } from '../game';

/** Ein Detektiv auf der Rollenseite. */
export interface RoleMember {
  name: string;
  color: string;
  role: DetectiveAbility | null;
  /** Darf dieses Gerät seine Rolle ändern? (online: eigener Platz oder Gastgeber) */
  editable: boolean;
}

/**
 * Rollenwahl als eigene Seite („Dienstmarken verteilen“): links die Detektive, rechts große
 * Rollenkarten für den gerade gewählten. Vergebene Rollen sind blass und nennen, wer sie hat.
 * Liegt über der Akte (Startseite) bzw. über dem ganzen Bildschirm (Warteraum, `fixed`).
 */
export function RolesPage({
  open,
  members,
  active,
  onActive,
  onAssign,
  onDice,
  onClose,
  fixed,
}: {
  open: boolean;
  members: RoleMember[];
  active: number;
  onActive: (i: number) => void;
  onAssign: (i: number, r: DetectiveAbility | null) => void;
  /** Alle Rollen auswürfeln (fehlt = Knopf ausgeblendet) */
  onDice?: () => void;
  onClose: () => void;
  fixed?: boolean;
}) {
  const a = Math.max(0, Math.min(active, members.length - 1));
  const me = members[a];
  const assign = (r: DetectiveAbility | null) => {
    onAssign(a, r);
    // gleich weiter zum nächsten Detektiv, den dieses Gerät einstellen darf
    const next = members.findIndex((m, j) => j > a && m.editable);
    if (next >= 0) onActive(next);
  };

  const page = (
    <div className={`roles-page${fixed ? ' fixed' : ''}${open ? '' : ' hidden'}`} aria-hidden={!open} inert={!open}>
      <div className="roles-head">
        <div>
          <span className="case-note-tag">Dienstmarken verteilen</span>
          <h2>Wer übernimmt welche Abteilung?</h2>
        </div>
        <button className="primary" onClick={onClose}>
          Fertig
        </button>
      </div>
      <div className="roles-body">
        <div className="roles-team" role="tablist" aria-label="Detektive">
          {members.map((m, i) => (
            <button key={i} role="tab" aria-selected={i === a} className={i === a ? 'roles-member active' : 'roles-member'} onClick={() => onActive(i)}>
              <span className="dot" style={{ background: m.color }} />
              <span className="roles-member-text">
                <strong>{m.name}</strong>
                <span className={m.role ? '' : 'random'}>{m.role ? `${ABILITY_INFO[m.role].role} · ${ABILITY_INFO[m.role].name}` : 'Zufall'}</span>
              </span>
            </button>
          ))}
          {onDice && (
            <button className="ghost-btn small-btn roles-dice" onClick={onDice}>
              Alle auswürfeln
            </button>
          )}
        </div>
        <div className="roles-side">
          {me && !me.editable && <p className="roles-locked">Diese Rolle wählt {me.name} am eigenen Gerät (oder der Gastgeber).</p>}
          <div className="role-cards roles-grid" role="radiogroup" aria-label={me ? `Rolle für ${me.name}` : 'Rolle'}>
            <button
              className={me?.role === null ? 'role-card random chosen' : 'role-card random'}
              role="radio"
              aria-checked={me?.role === null}
              disabled={!me?.editable}
              onClick={() => assign(null)}
            >
              <span className="role-card-role">Zufall</span>
              <span className="role-card-skill">Los ziehen</span>
              <span className="role-card-text">Beim Start wird eine der freien Rollen ausgelost.</span>
            </button>
            {DETECTIVE_ABILITIES.map((r) => {
              const owner = members.findIndex((m, j) => m.role === r && j !== a);
              const chosen = me?.role === r;
              return (
                <button
                  key={r}
                  className={chosen ? 'role-card chosen' : owner >= 0 ? 'role-card taken' : 'role-card'}
                  role="radio"
                  aria-checked={chosen}
                  disabled={owner >= 0 || !me?.editable}
                  onClick={() => assign(r)}
                >
                  <span className="role-card-role">{softRole(ABILITY_INFO[r].role)}</span>
                  <span className="role-card-skill">{ABILITY_INFO[r].name}</span>
                  <span className="role-card-text">{ABILITY_INFO[r].text}</span>
                  {owner >= 0 && <span className="role-card-owner">bei {members[owner].name}</span>}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <p className="roles-foot muted small">
        Jede Fähigkeit wirkt einmal im Spiel, im eigenen Zug vor dem Ziehen. Der Schatten bekommt dafür „{ABILITY_INFO.zeugen.name}“: {ABILITY_INFO.zeugen.text}
      </p>
    </div>
  );
  // Im Warteraum über dem ganzen Bildschirm, mit abgedunkeltem Hintergrund
  return fixed ? <div className={open ? 'roles-backdrop' : 'roles-backdrop hidden'}>{page}</div> : page;
}
