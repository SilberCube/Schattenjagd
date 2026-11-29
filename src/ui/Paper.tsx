import type { ReactNode } from 'react';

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
