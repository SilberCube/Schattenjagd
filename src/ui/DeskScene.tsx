import { useState } from 'react';
import { loadRecords } from './records';
import type { LastSighting } from './records';

/**
 * Hintergrund für Startseite und Lobby: oben ein Stück Pinnwand der Soko, darunter der
 * Ermittlerschreibtisch im Lampenlicht. Rein dekorativ – liegt fest hinter dem Aktendeckel,
 * fängt keine Tipps ab und steht still, wenn das Gerät „Bewegung reduzieren“ wünscht.
 */
export function DeskScene({ subtle = false }: { subtle?: boolean }) {
  // Einmal beim Öffnen lesen: der Zettel zeigt die letzte Partie dieses Geräts
  const [sighting] = useState(() => loadRecords().lastSighting);
  return (
    <div className={subtle ? 'desk-scene subtle' : 'desk-scene'} aria-hidden="true">
      <div className="scene-board">
        <BoardLeft />
        {/* Langer Faden quer über die Wand, von der Karte links zum Zettel rechts */}
        <svg className="scene-string" viewBox="0 0 100 40" preserveAspectRatio="none">
          <path d="M0 6 Q50 40 100 4" fill="none" stroke="#c0262b" strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
        </svg>
        <BoardRight sighting={sighting} />
      </div>

      <Cup />
      <Matches />
      <Clip />
      <Tickets />
      {!subtle && (
        <div className="scene-passer">
        <svg viewBox="0 0 120 300">
          <path d="M0 300V190l22-14 8-34H8l4-8h22l3-26q18-8 36 0l3 26h22l4 8H80l8 34 22 14v110z" />
        </svg>
        </div>
      )}
    </div>
  );
}

/** Pins in den Spielerfarben */
const Pin = ({ x, y, c }: { x: number; y: number; c: string }) => (
  <g>
    <circle cx={x + 1} cy={y + 2} r={6} fill="#0006" />
    <circle cx={x} cy={y} r={6} fill={c} />
    <circle cx={x - 2} cy={y - 2} r={2} fill="#fff9" />
  </g>
);

function BoardLeft() {
  return (
    <svg className="board-left" viewBox="0 0 300 140">
      {/* Fahndungsfoto */}
      <g transform="rotate(-6 60 70)">
        <rect x="16" y="16" width="90" height="104" fill="#f4efe6" />
        <rect x="24" y="24" width="74" height="70" fill="#2b2f36" />
        <g fill="#0b0c10" transform="translate(61 64) scale(0.7)">
          <path d="M-30 -8 Q0 -17 30 -8 Q0 -1 -30 -8Z" />
          <path d="M-18 -11 L-15 -31 Q-6 -35 0 -31 Q6 -35 15 -31 L18 -11Z" />
          <path d="M-12 -5 L12 -5 L10 9 Q0 15 -10 9Z" />
          <path d="M-36 40 L-22 10 L-7 15 L0 27 L7 15 L22 10 L36 40Z" />
        </g>
        <text x="61" y="112" textAnchor="middle" className="sc-head" fontSize="14" fill="var(--blut)">
          gesucht?
        </text>
      </g>
      {/* Kartenausschnitt mit eingekreistem Feld */}
      <g transform="rotate(3 210 72)">
        <rect x="136" y="22" width="146" height="96" fill="#eee2c6" />
        <g fill="none" strokeWidth={4} strokeLinecap="round">
          <path d="M148 98 L188 58 L232 74 L272 40" stroke="var(--metro)" />
          <path d="M150 44 L200 92 L270 106" stroke="var(--tram)" />
          <path d="M140 72 H280" stroke="var(--rad)" strokeWidth={3} />
          <path d="M136 112 Q180 100 220 114 T282 108" stroke="var(--faehre)" strokeWidth={5} />
        </g>
        <circle cx="232" cy="74" r="9" fill="none" stroke="var(--blut)" strokeWidth={2} />
      </g>
      <path d="M58 20 Q120 40 210 26" fill="none" stroke="#c0262b" strokeWidth={1.6} />
      <path d="M210 26 Q250 34 292 10" fill="none" stroke="#c0262b" strokeWidth={1.6} />
      <Pin x={58} y={20} c="#7b00ff" />
      <Pin x={210} y={26} c="#4f8cff" />
    </svg>
  );
}

/** Ohne gespeicherte Partie hängt ein Beispielzettel an der Wand. */
const SAMPLE: LastSighting = { place: 'am Hafen', round: 8, caught: false };

function BoardRight({ sighting }: { sighting: LastSighting | null }) {
  const s = sighting ?? SAMPLE;
  const NOTE_W = 114; // nutzbare Breite auf dem Zettel
  const squeeze = s.place.length * 7.2 > NOTE_W; // lange Ortsnamen schmaler setzen statt überstehen lassen
  return (
    <svg className="board-right" viewBox="0 0 300 140">
      <path d="M8 10 Q40 30 76 28" fill="none" stroke="#c0262b" strokeWidth={1.6} />
      <path d="M76 28 Q160 54 240 18" fill="none" stroke="#c0262b" strokeWidth={1.6} />
      {/* Notizzettel */}
      <g transform="rotate(-3 80 60)">
        <rect x="14" y="28" width="132" height="74" fill="#fff8c4" />
        <text x="24" y="47" className="sc-type" fontSize="10" fill="var(--ink)">
          {s.caught ? 'GEFASST:' : 'ZULETZT GESEHEN:'}
        </text>
        <text
          x="24"
          y="68"
          className="sc-head"
          fontSize="15"
          fill="var(--blut)"
          {...(squeeze && { textLength: NOTE_W, lengthAdjust: 'spacingAndGlyphs' })}
        >
          {s.place}
        </text>
        <text x="24" y="88" className="sc-type" fontSize="10" fill="var(--ink-soft)">
          {s.caught ? `in Runde ${s.round}` : `Runde ${s.round}`}
        </text>
        {s.caught && <path d="M112 78 l6 6 l12 -14" fill="none" stroke="var(--blut)" strokeWidth={2.4} strokeLinecap="round" />}
      </g>
      {/* Leuchtturm-Foto, schaukelt an der Nadel */}
      <g className="scene-swing">
        <g transform="rotate(5 240 18)">
          <rect x="194" y="18" width="92" height="106" fill="#f4efe6" />
          <rect x="202" y="26" width="76" height="72" fill="#c8d4dc" />
          <path d="M202 80 q20 -10 40 0 t36 -4 v22 h-76z" fill="var(--water)" />
          <rect x="216" y="48" width="9" height="34" fill="var(--ink)" />
          <path d="M212 48 h17 l-8.5 -11z" fill="var(--blut)" />
          <text x="240" y="114" textAnchor="middle" className="sc-type" fontSize="9" fill="var(--ink)">
            LEUCHTTURM
          </text>
        </g>
      </g>
      <Pin x={76} y={28} c="#ff5fa2" />
      <Pin x={240} y={18} c="#ffe14d" />
      <Pin x={8} y={10} c="#f4f4f4" />
    </svg>
  );
}

function Cup() {
  return (
    <svg className="prop-cup" viewBox="0 0 180 180">
      {/* Kaffeerand von früher */}
      <circle cx="132" cy="140" r="24" fill="none" stroke="#1a0f08" strokeWidth={3} strokeDasharray="120 30" opacity={0.5} />
      <circle cx="80" cy="80" r="44" fill="#00000040" transform="translate(4 6)" />
      <circle cx="80" cy="80" r="44" fill="#e8dcc4" />
      <circle cx="80" cy="80" r="32" fill="#f6efe2" />
      <circle cx="80" cy="80" r="24" fill="#3b2412" />
      <ellipse cx="73" cy="73" rx="8" ry="4" fill="#ffffff2a" />
      <rect x="110" y="73" width="20" height="13" rx="6" fill="#f6efe2" />
      <path className="steam s1" d="M70 52 q-7 -9 0 -17 t0 -17" />
      <path className="steam s2" d="M90 52 q7 -9 0 -17 t0 -17" />
    </svg>
  );
}

function Matches() {
  return (
    <svg className="prop-matches" viewBox="0 0 110 80">
      <g transform="rotate(-18 55 40)">
        <rect x="14" y="20" width="80" height="44" rx="3" fill="var(--blut)" />
        <rect x="14" y="51" width="80" height="13" fill="var(--blut-dark)" />
        <text x="22" y="42" className="sc-head" fontSize="13" fill="#eee2c6">
          Hafen-Bar
        </text>
      </g>
    </svg>
  );
}

function Clip() {
  return (
    <svg className="prop-clip" viewBox="0 0 60 24">
      <path d="M6 4h40a8 8 0 0 1 0 16H8a5 5 0 0 1 0-10h34" fill="none" stroke="#c9c9c9" strokeWidth={2} />
    </svg>
  );
}

function Tickets() {
  const t = (label: string, color: string, x: number, y: number, rot: number) => (
    <g transform={`rotate(${rot} ${x + 36} ${y + 15})`}>
      <rect x={x + 2} y={y + 3} width={72} height={30} rx={2} fill="#0005" />
      <rect x={x} y={y} width={72} height={30} rx={2} fill={color} />
      <path d={`M${x + 18} ${y}v30`} stroke="#fff9" strokeDasharray="2 2" />
      <text x={x + 24} y={y + 20} className="sc-type" fontSize="11" fill="var(--ink)">
        {label}
      </text>
    </g>
  );
  return (
    <svg className="prop-tickets" viewBox="0 0 220 190">
      {t('TRAM', 'var(--tram)', 30, 16, -14)}
      {t('RAD', 'var(--rad)', 100, 44, 9)}
      {t('METRO', 'var(--metro)', 40, 72, -4)}
      {/* Fingerabdruck */}
      <g fill="none" stroke="#00000050" strokeWidth={1.4}>
        <ellipse cx="160" cy="146" rx="8" ry="11" />
        <ellipse cx="160" cy="146" rx="13" ry="17" />
        <ellipse cx="160" cy="147" rx="18" ry="23" />
        <ellipse cx="160" cy="148" rx="23" ry="29" />
      </g>
    </svg>
  );
}
