import { useMemo, useState } from 'react';
import { gameStats } from '../game';
import type { GameMap, GameState, MoveTicket } from '../game';
import { loadRecords } from './records';
import { TICKET_COLOR, TICKET_LABEL, playerColor } from './theme';

const TICKETS: MoveTicket[] = ['rad', 'tram', 'metro', 'seilbahn', 'schatten'];

const km = (v: number) => `${v.toFixed(1).replace('.', ',')} km`;

/** „Zahlen zum Fall": Statistik der Partie und Ewige Tabelle dieses Geräts. */
export function CaseFile({ map, state, onClose }: { map: GameMap; state: GameState; onClose: () => void }) {
  const st = useMemo(() => gameStats(state, map), [state, map]);
  const [records] = useState(loadRecords);
  const total = records.schatten + records.detektive;

  const closest = st.closest;
  const closestText = !closest
    ? '–'
    : closest.hops === 0
      ? `${state.players[closest.player].name} stellt den Schatten in Runde ${closest.round}.`
      : `${state.players[closest.player].name} – nur ${closest.hops} ${closest.hops === 1 ? 'Feld' : 'Felder'} entfernt (Runde ${closest.round}).`;

  const busiest = st.players.slice(1).reduce((a, b) => (b.km > a.km ? b : a), st.players[1]);

  return (
    <div className="overlay" onClick={onClose}>
      <div className="overlay-card casefile" onClick={(e) => e.stopPropagation()}>
        <div className="casefile-tab">Akte · Zahlen zum Fall</div>
        <h2>{state.status === 'detectives_won' ? 'Fall gelöst' : 'Fall ungelöst'}</h2>

        <table className="casefile-table">
          <thead>
            <tr>
              <th>Person</th>
              <th>Züge</th>
              <th>Strecke</th>
              <th>Fahrscheine</th>
            </tr>
          </thead>
          <tbody>
            {st.players.map((p) => (
              <tr key={p.index}>
                <td className="casefile-name">
                  <span className="dot" style={{ background: playerColor(p.index, state.players.map((q) => q.name)), borderColor: p.index === 0 ? 'var(--blut)' : undefined }} />
                  {p.name}
                </td>
                <td>{p.moves}</td>
                <td>{km(p.km)}</td>
                <td>
                  <span className="tickets">
                    {TICKETS.filter((t) => p.tickets[t] > 0).map((t) => (
                      <span key={t} className="tk" style={{ ['--tk' as string]: TICKET_COLOR[t] }} title={TICKET_LABEL[t]}>
                        {p.tickets[t]}
                      </span>
                    ))}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="casefile-facts">
          <dt>Am nächsten dran</dt>
          <dd>{closestText}</dd>
          <dt>Fleißigster Ermittler</dt>
          <dd>
            {busiest ? `${busiest.name} mit ${km(busiest.km)}` : '–'}
          </dd>
          <dt>Gesichtet</dt>
          <dd>
            {st.sightings}× · Doppelzüge: {st.doubles}
          </dd>
        </dl>

        <div className="casefile-records">
          <div className="casefile-records-head">Ewige Tabelle dieses Geräts</div>
          <div className="casefile-score">
            <span>
              Schatten <b>{records.schatten}</b>
            </span>
            <span className="casefile-colon">:</span>
            <span>
              <b>{records.detektive}</b> Detektive
            </span>
          </div>
          <div className="type">
            {total} {total === 1 ? 'Partie' : 'Partien'}
            {records.fastestCatch !== null && ` · schnellste Festnahme in Runde ${records.fastestCatch}`}
          </div>
        </div>

        <div className="overlay-buttons">
          <button className="primary" onClick={onClose}>
            Akte schließen
          </button>
        </div>
      </div>
    </div>
  );
}
