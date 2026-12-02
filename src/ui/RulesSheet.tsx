import type { CityId, GameState } from '../game';
import { smallGroupText } from './SmallGroupNote';
import { TICKET_LABEL, moveTicketsOf } from './theme';

/**
 * Spielregeln zum Nachschlagen während der Partie – als Merkblatt aus der Akte.
 * Zahlen (Runden, Fahrscheine, Auftauchen) kommen aus dem laufenden Spiel, gelten also
 * auch für die Regeln kleiner Runden.
 */
export function RulesSheet({ view, city, onClose }: { view: GameState; city?: CityId; onClose: () => void }) {
  const r = view.rules;
  const det = r.detectiveTickets;
  const sch = r.schattenTickets;
  const moves = moveTicketsOf(r).filter((t) => t !== 'schatten');
  const detList = moves.map((t) => `${det[t]} ${TICKET_LABEL[t]}`);
  const smallGroup = smallGroupText(view.players.length - 1, city);
  return (
    <div className="overlay" onClick={onClose}>
      <div className="overlay-card casefile rules-sheet" role="dialog" aria-label="Spielregeln" onClick={(e) => e.stopPropagation()}>
        <div className="casefile-tab">Merkblatt · Spielregeln</div>
        <h2>So wird gespielt</h2>

        <h3>Ziel</h3>
        <p>
          Die <b>Detektive</b> gewinnen, wenn einer von ihnen auf das Feld des Schattens zieht – oder wenn der Schatten
          eingekesselt ist und nicht mehr ziehen kann. Der <b>Schatten</b> gewinnt, wenn er {r.maxRounds} Runden
          durchhält oder kein Detektiv mehr ziehen kann.
        </p>

        <h3>Ablauf einer Runde</h3>
        <p>
          Erst zieht der Schatten geheim (nur er schaut aufs Tablet), dann ziehen die Detektive der Reihe nach. Jeder Zug
          führt zur nächsten Station des gewählten Verkehrsmittels und kostet einen Fahrschein dafür. Zwei Detektive dürfen nie auf demselben Feld
          stehen.
        </p>

        <h3>Verkehrsmittel</h3>
        <dl className="casefile-facts">
          <dt>Rad</dt>
          <dd>jede Straße zum Nachbarfeld</dd>
          <dt>Tram</dt>
          <dd>fährt die Straße entlang bis zum nächsten Halt (Schild mit orangem Band)</dd>
          {moves.includes('metro') && (
            <>
              <dt>Metro</dt>
              <dd>weite Sprünge zwischen wenigen Stationen</dd>
            </>
          )}
          {moves.includes('seilbahn') && (
            <>
              <dt>Seilbahn</dt>
              <dd>schwebt über Bach und Felswände – von der Talstation hinauf zu wenigen Bergstationen</dd>
            </>
          )}
          <dt>Fähre</dt>
          <dd>nur mit Schatten-Fahrschein – also nur für den Schatten (und die Hafenpolizei)</dd>
        </dl>
        <p className="small">
          Detektive haben je {detList.slice(0, -1).join(', ')} und {detList.at(-1)}.
          {r.detectiveTicketsToSchatten && ' Jeder verbrauchte Detektiv-Fahrschein wandert zum Schatten.'} Wer keinen passenden
          Fahrschein mehr hat, muss stehen bleiben.
        </p>

        <h3>Der Schatten</h3>
        <p>
          Im Fahrtenbuch sehen alle, <i>womit</i> er gefahren ist – aber nicht, wohin. In den Runden{' '}
          <b>{r.revealRounds.join(', ')}</b> muss er auftauchen: Dann wird sein Feld für alle aufgedeckt.
        </p>
        <dl className="casefile-facts">
          <dt>Schatten-Fahrschein ({sch.schatten}×)</dt>
          <dd>gilt für jedes Verkehrsmittel und die Fähre – im Fahrtenbuch steht dann nur „Schatten“</dd>
          <dt>Doppelzug ({sch.doppel}×)</dt>
          <dd>zwei Züge direkt hintereinander, jeder mit eigenem Fahrschein</dd>
        </dl>

        {smallGroup && (
          <p className="small">
            <b>{smallGroup.title}</b> {smallGroup.text}
          </p>
        )}

        {view.abilities && (
          <>
            <h3>Fähigkeiten</h3>
            <p>
              Jeder Detektiv hat eine Fähigkeit, die er einmal im Spiel einsetzen darf – sie steht bei ihm in der
              Seitenleiste. Der Schatten kann einmal <b>Falsche Zeugen</b> rufen und ein Auftauchen um 1–2 Runden verschieben.
            </p>
          </>
        )}

        <h3>Tipps</h3>
        <p className="small">
          Die blassen, gestrichelten Linien zeigen, wo die Detektive zuletzt hingezogen sind. Ein Zug lässt sich zurücknehmen,
          solange er nichts über den Schatten verraten hat.
        </p>

        <div className="overlay-buttons">
          <button className="primary" onClick={onClose}>
            Verstanden
          </button>
        </div>
      </div>
    </div>
  );
}
