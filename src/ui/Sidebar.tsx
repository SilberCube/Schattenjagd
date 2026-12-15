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
import { TicketIcon } from './TicketIcon';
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

/** Merkt sich, ob die Akte offen oder zugeklappt ist */
const AKTE_KEY = 'schattenjagd.akteOffen';
function akteOpen(): boolean {
  try {
    return localStorage.getItem(AKTE_KEY) !== '0';
  } catch {
    return true;
  }
}

function ChevronIcon({ dir }: { dir: 1 | -1 }) {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
      <path d={dir > 0 ? 'M7 4l6 6-6 6' : 'M13 4l-6 6 6 6'} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Tür mit Pfeil: Partie verlassen */
function QuitIcon() {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M11 3H5.5A1.5 1.5 0 0 0 4 4.5v11A1.5 1.5 0 0 0 5.5 17H11" />
      <path d="M9 10h8M14 7l3 3-3 3" />
    </svg>
  );
}

/** Drei Striche: Menü mit Regeln und Klängen */
function MenuIcon() {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
      <path d="M3 5h14M3 10h14M3 15h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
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
  const [menuOpen, setMenuOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const [open, setOpen] = useState(akteOpen);
  const toggle = (on: boolean) => {
    setOpen(on);
    setMenuOpen(false);
    try {
      localStorage.setItem(AKTE_KEY, on ? '1' : '0');
    } catch {
      /* privater Modus: dann eben nicht merken */
    }
  };
  const moveTickets = moveTicketsOf(view.rules);
  const running = view.status === 'running';
  const current = view.players[view.turn];
  const isSchatten = view.turn === 0;
  const nextReveal = view.rules.revealRounds.find((r) => r > view.round);
  const names = view.players.map((p) => p.name);

  const menu = menuOpen && (
    <>
      <div className="akte-menu-shade" onClick={() => setMenuOpen(false)} />
      <div className="akte-menu" role="menu">
        <button
          className="link-btn rules-link"
          role="menuitem"
          onClick={() => {
            setMenuOpen(false);
            setRulesOpen(true);
          }}
        >
          ? Spielregeln
        </button>
        <SoundToggles />
      </div>
    </>
  );
  const menuButton = (
    <button
      className={menuOpen ? 'akte-btn menu-btn on' : 'akte-btn menu-btn'}
      aria-label="Menü"
      aria-expanded={menuOpen}
      title="Menü"
      onClick={() => setMenuOpen(!menuOpen)}
    >
      <MenuIcon />
    </button>
  );
  const roundShown = Math.min(view.round + (isSchatten && running ? 1 : 0), view.rules.maxRounds);

  return (
    <>
      <div className="turn-dock">
      {running ? (
        <section className="turn-card" style={{ borderColor: playerColor(view.turn, names) }}>
          <div className="turn-who">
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

          </div>
          <div className="turn-act">
          <Collapse open={!!waitingFor || selected === null}>
            <p className="turn-hint">{waitingFor ? `Warte auf ${waitingFor} …` : 'Tippe auf ein leuchtendes Feld.'}</p>
          </Collapse>
          <Collapse open={!waitingFor && selected !== null}>
            <div className="ticket-choice">
              <div>
                Nach <strong>Feld {selected}</strong>:
              </div>
              <div className="ticket-buttons">
                {options.map((m) => (
                  <button
                    key={m.ticket}
                    className="ticket-btn"
                    style={{ ['--tk' as string]: TICKET_COLOR[m.ticket] }}
                    onClick={() => onTicket(m.ticket)}
                  >
                    <span className="tk-name">{m.ticket === 'schatten' && view.turn !== 0 ? 'Fähre' : TICKET_LABEL[m.ticket]}</span>
                    <TicketIcon type={m.ticket === 'schatten' && view.turn !== 0 ? 'faehre' : m.ticket} />
                    {!(m.ticket === 'schatten' && view.turn !== 0) && <span className="tk-count">{current.tickets[m.ticket]}</span>}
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
          </div>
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
      </div>
    <aside className={open ? 'sidebar akte open' : 'sidebar akte closed'}>
      {!open && (
        <div className="akte-strip">
          <button className="akte-btn" aria-label="Akte aufklappen" title="Akte aufklappen" onClick={() => toggle(true)}>
            <ChevronIcon dir={-1} />
          </button>
          <div className="strip-round" title={`Runde ${roundShown} von ${view.rules.maxRounds}`}>
            <span className="num">{roundShown}</span>
            <small>/{view.rules.maxRounds}</small>
          </div>
          <div className="strip-players" aria-label="Spieler">
            {view.players.map((p, i) => (
              <button
                key={p.id}
                className={i === view.turn && running ? 'strip-player on' : 'strip-player'}
                title={i === view.turn && running ? `${p.name} – am Zug` : p.name}
                aria-label={p.name}
                onClick={() => toggle(true)}
              >
                <span className="dot" style={{ background: playerColor(i, names), borderColor: i === 0 ? 'var(--blut)' : undefined }} />
              </button>
            ))}
          </div>
          <div className="strip-menu">
            {menuButton}
            {menu}
          </div>
          <button className="akte-btn strip-quit" aria-label={quitLabel} title={quitLabel} onClick={onNewGame}>
            <QuitIcon />
          </button>
        </div>
      )}
      {open && (
      <>
      <div className="akte-head">
      <div className="round-seal" title={`Runde ${roundShown} von ${view.rules.maxRounds}`}>
        <img className="seal-img" src={`${import.meta.env.BASE_URL}ui/siegel.png`} alt="" draggable={false} />
        {/* Schrift eingeprägt: helle Unterkante, dunkle Vertiefung darüber */}
        <svg className="seal-svg" viewBox="0 0 100 100" aria-hidden="true">
          <defs>
            <path id="seal-top" d="M 23.5 50 A 26.5 26.5 0 0 1 76.5 50" />
            <path id="seal-bot" d="M 18 50 A 32 32 0 0 0 82 50" />
          </defs>
          <g className="seal-hi">
            <text className="seal-arc"><textPath href="#seal-top" startOffset="50%" textAnchor="middle">RUNDE</textPath></text>
            <text className="seal-arc"><textPath href="#seal-bot" startOffset="50%" textAnchor="middle">VON {view.rules.maxRounds}</textPath></text>
            <text className="seal-num" x="50" y="62.5" textAnchor="middle">{roundShown}</text>
          </g>
          <g className="seal-lo">
            <text className="seal-arc"><textPath href="#seal-top" startOffset="50%" textAnchor="middle">RUNDE</textPath></text>
            <text className="seal-arc"><textPath href="#seal-bot" startOffset="50%" textAnchor="middle">VON {view.rules.maxRounds}</textPath></text>
            <text className="seal-num" x="50" y="62.5" textAnchor="middle">{roundShown}</text>
          </g>
        </svg>
      </div>
      <div className="round-info">
        {running && hour !== undefined && <div className="round-clock">{clockLabel(hour)} Uhr</div>}
        {nextReveal && running && (
          <div className={nextReveal === view.round + 1 && isSchatten ? 'round-next now' : 'round-next'}>
            {nextReveal === view.round + 1 && isSchatten ? 'Auftauchen – jetzt!' : `Auftauchen in Runde ${nextReveal}`}
          </div>
        )}
      </div>
        {menuButton}
        <button className="akte-btn" aria-label="Akte zuklappen" title="Akte zuklappen" onClick={() => toggle(false)}>
          <ChevronIcon dir={1} />
        </button>
        {menu}
      </div>


      <div className="akte-body">
      <div className="akte-part">
      <section>
        <h3>Spieler</h3>
        <ul className="players compact">
          {view.players.map((p, i) => {
            const shown: TicketType[] =
              i === 0 && !secret ? ['schatten', 'doppel'] : i === 0 ? [...moveTickets, 'doppel'] : moveTickets.filter((t) => t !== 'schatten');
            return (
              <li key={p.id} className={i === view.turn && running ? 'active' : ''} style={{ ['--pc' as string]: playerColor(i, names) }}>
                <span className="dot" style={{ background: playerColor(i, names), borderColor: i === 0 ? 'var(--blut)' : undefined }} />
                <span className="pname">
                  {p.name}
                  {i > 0 && p.position !== UNKNOWN && <span className="type">Feld {p.position}</span>}
                  {i === 0 && secret && <span className="type">Feld {p.position}</span>}
                  {offline.includes(i) && <span className="offline"> · offline</span>}
                  <RoleTag view={view} index={i} />
                </span>
                {i === view.turn && running && <span className="am-zug">am Zug</span>}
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
      </div>

      <div className="akte-part fahrten">
      <section>
        <h3>Fahrtenbuch</h3>
        <div className="logboard compact">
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
                {entry ? (
                  <>
                    {posShown ? <span className="slot-eye"><EyeIcon /></span> : <TicketIcon type={entry.ticket} />}
                    <span className="slot-label">{posShown ? `Feld ${entry.position}` : TICKET_LABEL[entry.ticket]}</span>
                  </>
                ) : reveal ? (
                  <>
                    <span className="slot-eye"><EyeIcon /></span>
                    <span className="slot-label ghost">Auftauchen</span>
                  </>
                ) : null}
              </div>
            );
          })}
        </div>
        <button className="link-btn legend-toggle" aria-expanded={legendOpen} onClick={() => setLegendOpen(!legendOpen)}>
          {legendOpen ? '▾' : '▸'} Legende
        </button>
        <Collapse open={legendOpen}>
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
        </Collapse>
      </section>
      </div>
      </div>
      <button className="ghost-btn quit akte-quit" onClick={onNewGame}>
        <QuitIcon /> {quitLabel}
      </button>
      </>
      )}
      {rulesOpen && <RulesSheet view={view} city={city} onClose={() => setRulesOpen(false)} />}
    </aside>
    </>
  );
}
