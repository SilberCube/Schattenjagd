import type { ReactNode } from 'react';

/** Spiel-Logo „Lupe im Nebel“ ohne Kachel, für Papierflächen. Vorlage: scripts/make-icons.mjs */
export function LogoMark() {
  return (
    <svg className="logo-mark" viewBox="20 20 124 124" aria-hidden="true">
      <defs>
        <clipPath id="logo-glas">
          <circle cx={66} cy={66} r={42} />
        </clipPath>
      </defs>
      <line x1={100} y1={100} x2={136} y2={136} stroke="#6f4a2a" strokeWidth={15} strokeLinecap="round" />
      <line x1={98} y1={98} x2={108} y2={108} stroke="#c9963a" strokeWidth={17} />
      <circle cx={66} cy={66} r={42} fill="#f6eedb" />
      <g clipPath="url(#logo-glas)">
        <g fill="var(--ink)" transform="translate(66,70) scale(0.95)">
          <path d="M-30 -8 Q0 -17 30 -8 Q0 -1 -30 -8Z" />
          <path d="M-18 -11 L-15 -31 Q-6 -35 0 -31 Q6 -35 15 -31 L18 -11Z" />
          <path d="M-12 -5 L12 -5 L10 9 Q0 15 -10 9Z" />
          <path d="M-36 40 L-22 10 L-7 15 L0 27 L7 15 L22 10 L36 40Z" />
        </g>
        <circle cx={61} cy={65} r={2.2} fill="var(--blut)" />
        <circle cx={71} cy={65} r={2.2} fill="var(--blut)" />
        <g fill="none" stroke="#f6eedb" strokeWidth={4} strokeLinecap="round">
          <path d="M20 92 Q40 86 60 92 T100 92 T120 92" />
          <path d="M14 102 Q34 96 54 102 T94 102 T120 102" />
        </g>
      </g>
      <circle cx={66} cy={66} r={42} fill="none" stroke="#c9963a" strokeWidth={7} />
    </svg>
  );
}

/** Kleines Auge für Auftauch-Runden im Fahrtenbuch (statt Emoji). */
export function EyeIcon() {
  return (
    <svg className="eye" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-label="Auftauchen">
      <path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12Z" />
      <circle cx={12} cy={12} r={3} />
    </svg>
  );
}

interface NewspaperProps {
  detectivesWon: boolean;
  round: number;
  children: ReactNode;
  buttons: ReactNode;
  footer?: ReactNode;
}

/** Spielende als Titelseite des Nebelhafener Abendblatts. */
export function Newspaper({ detectivesWon, round, children, buttons, footer }: NewspaperProps) {
  return (
    <div className="overlay-card newspaper">
      <div className="masthead">Nebelhafener Abendblatt</div>
      <div className="dateline">
        <span>Sonderausgabe</span>
        <span>Nach Runde {round}</span>
        <span>Preis 10 Pf.</span>
      </div>
      <h2>{detectivesWon ? 'Schatten gefasst!' : 'Schatten entkommt im Nebel!'}</h2>
      <p>{children}</p>
      <div className="overlay-buttons">{buttons}</div>
      {footer}
    </div>
  );
}
