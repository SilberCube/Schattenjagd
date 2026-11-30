import { useState } from 'react';
import type { ReactNode } from 'react';
import { Collapse } from './Collapse';
import { ABILITY_INFO, DETECTIVE_ABILITIES, abilityOf, canUseAbility, nextReveal, zeugenTargets } from '../game';
import type { AbilityAction, DetectiveAbility, GameState } from '../game';

export type AbilityMode = 'aus' | 'zufall' | 'wahl';

/** Drei Knöpfe: Fähigkeiten aus, zufällig verteilt oder selbst gewählt. */
export function AbilityModeRow({ mode, onChange, disabled }: { mode: AbilityMode; onChange: (m: AbilityMode) => void; disabled?: boolean }) {
  const opts: [AbilityMode, string][] = [
    ['aus', 'Aus'],
    ['zufall', 'Zufällig'],
    ['wahl', 'Wählen'],
  ];
  return (
    <div className="count-row ability-row">
      <span>Fähigkeiten</span>
      {opts.map(([m, label]) => (
        <button key={m} className={m === mode ? 'chip wide active' : 'chip wide'} disabled={disabled} onClick={() => onChange(m)}>
          {label}
        </button>
      ))}
    </div>
  );
}

/** Auswahl der Rolle für einen Detektiv; schon vergebene Rollen sind ausgegraut. */
export function RoleSelect({
  value,
  taken,
  onChange,
  disabled,
}: {
  value: DetectiveAbility | null;
  taken: (DetectiveAbility | null)[];
  onChange: (r: DetectiveAbility | null) => void;
  disabled?: boolean;
}) {
  return (
    <select
      className="role-select"
      value={value ?? ''}
      disabled={disabled}
      aria-label="Rolle"
      onChange={(e) => onChange((e.target.value || null) as DetectiveAbility | null)}
    >
      <option value="">Zufällige Rolle</option>
      {DETECTIVE_ABILITIES.map((a) => (
        <option key={a} value={a} disabled={a !== value && taken.includes(a)}>
          {ABILITY_INFO[a].role} – {ABILITY_INFO[a].name}
        </option>
      ))}
    </select>
  );
}

/** Kurze Erklärung aller Rollen zum Aufklappen. */
export function AbilityHelp() {
  const [open, setOpen] = useState(false);
  return (
    <div className="ability-help">
      <button className={open ? 'ability-help-toggle open' : 'ability-help-toggle'} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        Was können die Rollen?
      </button>
      <Collapse open={open}>
        <ul>
          {[...DETECTIVE_ABILITIES, 'zeugen' as const].map((a) => (
            <li key={a}>
              <strong>
                {ABILITY_INFO[a].role} · {ABILITY_INFO[a].name}:
              </strong>{' '}
              {ABILITY_INFO[a].text}
            </li>
          ))}
        </ul>
        <p className="small">Jede Fähigkeit wirkt einmal im Spiel und wird im eigenen Zug vor dem Ziehen eingesetzt.</p>
      </Collapse>
    </div>
  );
}

/** Zufällige, verschiedene Rollen für `count` Detektive. */
export function randomRoles(count: number): DetectiveAbility[] {
  const pool = [...DETECTIVE_ABILITIES];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}

/** Gewählte Rollen vervollständigen: leere Plätze bekommen zufällig eine der freien Rollen. */
export function completeRoles(roles: (DetectiveAbility | null)[]): DetectiveAbility[] {
  const free = randomRoles(DETECTIVE_ABILITIES.length).filter((a) => !roles.includes(a));
  return roles.map((r) => r ?? free.pop()!);
}

/** Steuerung für die Fähigkeit des Spielers am Zug (nur auf dem Gerät, das gerade zieht). */
export interface AbilityControls {
  /** Einsatzleitung wählt gerade das Feld für die Sperre */
  picking: boolean;
  onUse: (a: AbilityAction) => void;
  onPick: () => void;
  onCancelPick: () => void;
}

export function AbilityPanel({ view, controls }: { view: GameState; controls: AbilityControls }) {
  if (!canUseAbility(view)) return null;
  const kind = abilityOf(view, view.turn)!;
  const info = ABILITY_INFO[kind];

  let body: ReactNode;
  if (kind === 'sperre') {
    body = controls.picking ? (
      <>
        <p className="ability-text">Tippe auf ein Nachbarfeld, um es zu sperren.</p>
        <button className="ghost-btn small-btn" onClick={controls.onCancelPick}>
          Abbrechen
        </button>
      </>
    ) : (
      <button className="ability-btn" onClick={controls.onPick}>
        Straßensperre setzen
      </button>
    );
  } else if (kind === 'zeugen') {
    const from = nextReveal(view);
    body = (
      <>
        <p className="ability-text">Auftauchen in Runde {from} verlegen auf:</p>
        <div className="ability-choices">
          {zeugenTargets(view).map((r) => (
            <button key={r} className="ability-btn small" onClick={() => controls.onUse({ kind: 'zeugen', to: r })}>
              Runde {r}
            </button>
          ))}
        </div>
      </>
    );
  } else {
    body = (
      <button className="ability-btn" onClick={() => controls.onUse({ kind })}>
        {info.name} einsetzen
      </button>
    );
  }

  return (
    <div className="ability-card">
      <div className="ability-head">
        <span className="ability-role">{kind === 'zeugen' ? info.name : info.role}</span>
        <span className="ability-once">einmal im Spiel</span>
      </div>
      {!controls.picking && kind !== 'zeugen' && <p className="ability-text">{info.text}</p>}
      {body}
    </div>
  );
}

/** Rolle unter dem Namen in der Spielerliste. */
export function RoleTag({ view, index }: { view: GameState; index: number }) {
  const kind = abilityOf(view, index);
  if (!kind) return null;
  const used = view.abilities!.used[index];
  return (
    <span className={used ? 'role-tag used' : 'role-tag'} title={ABILITY_INFO[kind].text}>
      {index === 0 ? ABILITY_INFO[kind].name : ABILITY_INFO[kind].role}
      {used && ' · eingesetzt'}
    </span>
  );
}

/** Meldungen aus den Fähigkeiten, neueste zuerst. */
export function AbilityNotes({ view }: { view: GameState }) {
  const notes = view.abilities?.notes ?? [];
  if (!notes.length) return null;
  return (
    <section>
      <h3>Funksprüche</h3>
      <ul className="ability-notes">
        {[...notes].reverse().map((n, i) => (
          <li key={notes.length - i} className={n.intel ? 'intel' : undefined}>
            <span className="note-round">R{n.round}</span> {n.text}
          </li>
        ))}
      </ul>
    </section>
  );
}
