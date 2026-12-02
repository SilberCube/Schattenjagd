import { useState } from 'react';
import type { CityId, GameState, Move, MoveTicket, TicketType } from '../game';
import { UNKNOWN, canUseAbility } from '../game';
import { AbilityNotes, AbilityPanel, RoleTag } from './Abilities';
import type { AbilityControls } from './Abilities';
import { Collapse } from './Collapse';
import { EyeIcon } from './Paper';
import { SoundToggles } from './SoundToggles';
import { RulesSheet } from './RulesSheet';
import { TICKET_COLOR, TICKET_LABEL, moveTicketsOf, playerColor } from './theme';
import { clockLabel } from './daytime';

interface SidebarProps {
  view: GameState;
  /** Stadt der Karte (für die Regeln kleiner Runden) */
  city?: CityId;
  /** Uhrzeit auf der Karte (Tag und Nacht) */
  hour?: number;
  secret: boolean;
  selected: number | null;
  options: Move[];
  canDouble: boolean;
  canUndo: boolean;
  onTicket: (t: MoveTicket) => void;
  onCancel: () => void;
  onDouble: () => void;
  onUndo: () => void;
  onNewGame: () => void;
  /** Online: Name dessen, auf den dieses Gerät wartet (statt „Tippe auf ein Feld“). */
  waitingFor?: string | null;
  /** Online: Plätze, deren Gerät gerade nicht verbunden ist. */
  offline?: number[];
  /** Beschriftung des Knopfs am Spielende bzw. ganz unten. */
  endLabel?: string;
  quitLabel?: string;
  /** Spielende: Tathergang abspielen */
  onReplay?: () => void;
  /** Spielende am Tablet: gleich noch eine Partie mit denselben Leuten */
  onRematch?: (swap: boolean) => void;
  /** Fähigkeit des Spielers am Zug – nur auf dem Gerät, das gerade zieht */
  ability?: AbilityControls;
}

export function Sidebar({
  view,
  city,
  hour,
  secret,
  selected,
  options,
  canDouble,
  canUndo,
  onTicket,
  onCancel,
  onDouble,
  onUndo,
  onNewGame,
  waitingFor,
  offline = [],
  endLabel = 'Neues Spiel',
  quitLabel = 'Spiel beenden',
  onReplay,
  onRematch,
  ability,
}: SidebarProps) {
  const [rulesOpen, setRulesOpen] = useState(false);
  const moveTickets = moveTicketsOf(view.rules);
  const running = view.status === 'running';
  const current = view.players[view.turn];
  const isSchatten = view.turn === 0;
  const nextReveal = view.rules.revealRounds.find((r) => r > view.round);
  const names = view.players.map((p) => p.name);

  return (
    <aside className="sidebar">
      <div className="round-info">
        <div className="round-now">
          Runde <span className="num">{Math.min(view.round + (isSchatten && running ? 1 : 0), view.rules.maxRounds)}</span>
          <span className="muted"> von <span className="num">{view.rules.maxRounds}</span></span>
          {running && hour !== undefined && <span className="round-clock">{clockLabel(hour)} Uhr</span>}
        </div>
        {nextReveal && running && (
          <div className={nextReveal === view.round + 1 && isSchatten ? 'round-next now' : 'round-next'}>
            {nextReveal === view.round + 1 && isSchatten ? 'Auftauchen – jetzt!' : `Auftauchen in Runde ${nextReveal}`}
          </div>
        )}
      </div>

      {running ? (
        <section className="turn-card" style={{ borderColor: playerColor(view.turn, names) }}>
          <div className="turn-title">
            <span className="dot" style={{ background: playerColor(view.turn, names), borderColor: isSchatten ? 'var(--blut)' : undefined }} />
            <span>{current.name} ist am Zug</span>
          </div>
          {/* Alles, was kommt und geht, klappt weich auf und zu – die Leiste springt nicht */}
          <Collapse open={isSchatten && view.double !== 'none'}>
            <div className="badge">Doppelzug – {view.double === 'first' ? '1.' : '2.'} Zug</div>
          </Collapse>
          <Collapse open={!!view.abilities?.sprint}>
            <div className="badge">Sprint – nach diesem Zug gleich noch einer</div>
          </Collapse>
          <Collapse open={!!view.abilities?.ferry}>
            <div className="badge">Fähre bereit – kostenlos übersetzen</div>
          </Collapse>

          <Collapse open={!!waitingFor || selected === null}>
            <p className="turn-hint">{waitingFor ? `Warte auf ${waitingFor} …` : 'Tippe auf ein leuchtendes Feld.'}</p>
          </Collapse>
          <Collapse open={!waitingFor && selected !== null}>
            <div className="ticket-choice">
              <div>
                Nach <strong>Feld {selected}</strong> – Fahrschein lösen:
              </div>
              <div className="ticket-buttons">
                {options.map((m) => (
                  <button
                    key={m.ticket}
                    className="ticket-btn"
                    style={{ ['--tk' as string]: TICKET_COLOR[m.ticket] }}
                    onClick={() => onTicket(m.ticket)}
                  >
                    {m.ticket === 'schatten' && view.turn !== 0 ? 'Fähre' : TICKET_LABEL[m.ticket]}
                  </button>
                ))}
                <button className="ghost-btn" onClick={onCancel}>
                  Abbrechen
                </button>
              </div>
            </div>
          </Collapse>

          <Collapse open={!!ability && !waitingFor && selected === null && (isSchatten ? secret : true) && canUseAbility(view)}>
            {ability && <AbilityPanel view={view} controls={ability} />}
          </Collapse>

          <Collapse open={isSchatten && secret && canDouble && selected === null}>
            <button className="double-btn" onClick={onDouble}>
              Doppelzug einsetzen ({current.tickets.doppel})
            </button>
          </Collapse>

          <Collapse open={canUndo && selected === null}>
            <button className="link-btn" onClick={onUndo}>
              ↶ Letzten Zug zurücknehmen
            </button>
          </Collapse>
        </section>
      ) : (
        <section className="turn-card">
          <div className={view.status === 'detectives_won' ? 'stamp green' : 'stamp'}>Akte geschlossen</div>
          <div className="turn-title">{view.status === 'detectives_won' ? 'Die Detektive gewinnen' : 'Der Schatten entkommt'}</div>
          <p className="small">{view.endReason}</p>
          <div className="editor-row">
            {onReplay && (
              <button className="ghost-btn" onClick={onReplay}>
                Tathergang ansehen
              </button>
            )}
            {onRematch ? (
              <button className="primary" onClick={() => onRematch(false)}>
                Revanche
              </button>
            ) : (
              <button className="primary" onClick={onNewGame}>
                {endLabel}
              </button>
            )}
          </div>
        </section>
      )}

      <section>
        <h3>Spieler</h3>
        <ul className="players">
          {view.players.map((p, i) => {
            const shown: TicketType[] =
              i === 0 && !secret ? ['schatten', 'doppel'] : i === 0 ? [...moveTickets, 'doppel'] : moveTickets.filter((t) => t !== 'schatten');
            return (
              <li key={p.id} className={i === view.turn && running ? 'active' : ''}>
                <span className="dot" style={{ background: playerColor(i, names), borderColor: i === 0 ? 'var(--blut)' : undefined }} />
                <span className="pname">
                  {p.name}
                  {i > 0 && p.position !== UNKNOWN && <span className="type">Feld {p.position}</span>}
                  {i === 0 && secret && <span className="type">Feld {p.position}</span>}
                  {offline.includes(i) && <span className="offline"> · offline</span>}
                  <RoleTag view={view} index={i} />
                </span>
                <span className="tickets">
                  {shown.map((t) => (
                    <span key={t} className="tk" style={{ ['--tk' as string]: TICKET_COLOR[t] }} title={TICKET_LABEL[t]}>
                      {p.tickets[t]}
                    </span>
                  ))}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <Collapse open={!!view.abilities?.notes.length}>
        <AbilityNotes view={view} />
      </Collapse>

      <section>
        <h3>Fahrtenbuch des Schattens</h3>
        <div className="logboard">
          {Array.from({ length: view.rules.maxRounds }, (_, i) => i + 1).map((round) => {
            const entry = view.log[round - 1];
            const reveal = view.rules.revealRounds.includes(round);
            const posShown = entry && entry.position !== UNKNOWN;
            return (
              <div
                key={round}
                className={`slot${reveal ? ' reveal' : ''}${entry ? ' used' : ''}`}
                style={entry ? { ['--tk' as string]: TICKET_COLOR[entry.ticket] } : undefined}
                title={entry ? TICKET_LABEL[entry.ticket] : undefined}
              >
                <span className="slot-round">{round}</span>
                <span className="slot-pos">{posShown ? entry.position : reveal && !entry ? <EyeIcon /> : ''}</span>
              </div>
            );
          })}
        </div>
        <div className="legend small">
          <span>
            <i className="sign" /> Rad: alle Straßen
          </span>
          <span>
            <i className="sign band" style={{ ['--band' as string]: 'var(--tram)' }} /> Tramhalt
          </span>
          {moveTickets.includes('metro') && (
            <span>
              <i className="sign band" style={{ ['--band' as string]: 'var(--metro)' }}>
                <b className="badge-m">M</b>
              </i>{' '}
              Metro
            </span>
          )}
          {moveTickets.includes('seilbahn') && (
            <span>
              <i className="sign band" style={{ ['--band' as string]: 'var(--seilbahn)' }}>
                <b className="badge-m badge-s" />
              </i>{' '}
              Seilbahn
            </span>
          )}
          <span>
            <i className="swatch" style={{ background: 'repeating-linear-gradient(90deg, var(--faehre) 0 6px, transparent 6px 10px)' }} /> Fähre
            (nur {TICKET_LABEL.schatten})
          </span>
        </div>
        <p className="muted small legend-hint">
          Die Tram fährt die Straße entlang und hält nur an Schildern mit orangem Band. Halten Rad und Tram am selben
          Ziel, wählst du das Ticket.
        </p>
      </section>

      <button className="link-btn rules-link" onClick={() => setRulesOpen(true)}>
        ? Spielregeln
      </button>
      <SoundToggles />
      <button className="ghost-btn quit" onClick={onNewGame}>
        {quitLabel}
      </button>
      {rulesOpen && <RulesSheet view={view} city={city} onClose={() => setRulesOpen(false)} />}
    </aside>
  );
}
