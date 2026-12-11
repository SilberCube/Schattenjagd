import { useEffect, useState } from 'react';
import { ABILITY_INFO, CITY_MAPS, MAX_DETECTIVES, MIN_DETECTIVES, NEBELHAFEN, geoOf, mapDataOf } from '../game';
import type { DetectiveAbility, GameMap } from '../game';
import { ONLINE_AVAILABLE, createRoom, lastRoom } from '../online/client';
import { CODE_ALPHABET, CODE_LENGTH, isRoomCode } from '../online/protocol';
import { AbilityModeRow, completeRoles, randomRoles } from './Abilities';
import { RolesPage } from './RolesPage';
import type { AbilityMode } from './Abilities';
import { Collapse } from './Collapse';
import { SmallGroupNote } from './SmallGroupNote';
import { DeskScene } from './DeskScene';
import { LogoMark } from './Paper';
import type { SavedGame } from './savegame';
import { playerColor } from './theme';
import { loadPrefs, savePrefs, supports3d } from './setupPrefs';
import type { BoardView, MapChoice } from './setupPrefs';

export interface SetupResult {
  schattenName: string;
  detectiveNames: string[];
  /** Spezialfähigkeiten: je Detektiv gewählt oder zufällig (fehlt = aus) */
  abilities?: DetectiveAbility[] | 'random';
  /** Spielansicht (fehlt = Stadtplan) */
  view?: BoardView;
}

interface SetupProps {
  saved: SavedGame | null;
  /** Im Karten-Editor übernommene Karte (falls vorhanden). */
  customMap: GameMap | null;
  onStart: (r: SetupResult, map: GameMap) => void;
  onResume: () => void;
  onEditor: () => void;
  /** Online-Raum betreten (nach Eröffnen oder Beitreten). */
  onOnline: (code: string) => void;
}

type Mode = 'lokal' | 'online';

export function Setup({ saved, customMap, onStart, onResume, onEditor, onOnline }: SetupProps) {
  const [mode, setMode] = useState<Mode>('lokal');
  // Rollenwahl als eigene Seite über der Akte: welcher Detektiv gerade wählt
  const [rolesOpen, setRolesOpen] = useState(false);
  const [roleFor, setRoleFor] = useState(0);
  // Die Runde vom letzten Mal steht schon da: Namen, Anzahl, Fähigkeiten, Karte
  const [prefs] = useState(loadPrefs);
  const [mapChoice, setMapChoice] = useState<MapChoice>(prefs.map);
  const map = mapChoice === 'eigene' ? (customMap ?? NEBELHAFEN) : (CITY_MAPS.find((c) => c.id === mapChoice)?.map ?? NEBELHAFEN);
  const blurb =
    mapChoice === 'eigene' && customMap
      ? `Im Karten-Editor gebaut · ${customMap.nodes.length} Felder`
      : (CITY_MAPS.find((c) => c.map === map)?.blurb ?? '');
  const [schattenName, setSchattenName] = useState(prefs.schattenName);
  // Alle fünf Namen bleiben erhalten, auch wenn gerade weniger Detektive mitspielen
  const [names, setNames] = useState(prefs.names);
  const [count, setCount] = useState(prefs.count);
  const [abilityMode, setAbilityMode] = useState<AbilityMode>(prefs.abilityMode);
  const [roles, setRoles] = useState<(DetectiveAbility | null)[]>(prefs.roles);
  const [view, setView] = useState<BoardView>(prefs.view);
  // Gleich merken: der Online-Warteraum liest die Ansicht von hier
  useEffect(() => savePrefs({ ...loadPrefs(), view }), [view]);
  const can3d = supports3d(map.city);
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const previousRoom = lastRoom();
  // Farben richten sich nach den Namen (Vincent spielt immer Indigo)
  const colorNames = [schattenName, ...names.slice(0, count)];

  const start = () => {
    savePrefs({ schattenName, names, count, abilityMode, roles, map: mapChoice, view });
    onStart(
      {
        view: can3d ? view : '2d',
        schattenName: schattenName.trim() || 'Schatten',
        detectiveNames: names.slice(0, count).map((n, i) => n.trim() || `Detektiv ${i + 1}`),
        ...(abilityMode === 'zufall' && { abilities: 'random' as const }),
        ...(abilityMode === 'wahl' && { abilities: completeRoles(roles.slice(0, count)) }),
      },
      map,
    );
  };

  const create = async () => {
    setBusy(true);
    setOnlineError(null);
    try {
      onOnline(await createRoom(mapDataOf(map), map.name));
    } catch (e) {
      setOnlineError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const cleanCode = (s: string) =>
    s
      .toUpperCase()
      .split('')
      .filter((c) => CODE_ALPHABET.includes(c))
      .join('')
      .slice(0, CODE_LENGTH);

  const choices: { id: MapChoice; map: GameMap; name: string; blurb: string }[] = [
    ...CITY_MAPS.map((c) => ({ id: c.id as MapChoice, map: c.map, name: c.map.name, blurb: c.blurb })),
    ...(customMap ? [{ id: 'eigene' as MapChoice, map: customMap, name: 'Eigene', blurb: `Im Karten-Editor gebaut · ${customMap.nodes.length} Felder` }] : []),
  ];
  const detName = (i: number) => names[i]?.trim() || `Detektiv ${i + 1}`;
  const chooseMode = (m: AbilityMode) => {
    setAbilityMode(m);
    if (m === 'wahl') setRolesOpen(true);
  };

  const lokalPanel = (
    <div className={mode === 'lokal' ? 'mode-panel lokal' : 'mode-panel lokal hidden'} aria-hidden={mode !== 'lokal'}>
      {saved && (
        <div className="resume-card">
          <div>
            <strong>Laufendes Spiel</strong>
            <div className="muted small">
              {saved.mapName !== NEBELHAFEN.name && `${saved.mapName} · `}Runde {saved.state.round} · {saved.setup.schattenName} gegen{' '}
              {saved.setup.detectiveNames.length} {saved.setup.detectiveNames.length === 1 ? 'Detektiv' : 'Detektive'} ·{' '}
              {new Date(saved.savedAt).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}
            </div>
          </div>
          <button className="primary" onClick={onResume}>
            Fortsetzen
          </button>
        </div>
      )}

      <label className="field">
        <span className="dot" style={{ background: playerColor(0, colorNames), borderColor: 'var(--blut)' }} />
        <span className="field-label">Schatten</span>
        <input value={schattenName} onChange={(e) => setSchattenName(e.target.value)} maxLength={16} />
      </label>

      <div className="count-row">
        <span>Detektive</span>
        {Array.from({ length: MAX_DETECTIVES - MIN_DETECTIVES + 1 }, (_, i) => i + MIN_DETECTIVES).map((n) => (
          <button key={n} className={n === count ? 'chip active' : 'chip'} onClick={() => setCount(n)}>
            {n}
          </button>
        ))}
      </div>
      <SmallGroupNote detectives={count} city={map.city} />

      <div className="det-grid">
        {names.map((name, i) => (
          <div key={i} className={i < count ? 'det-row' : 'det-row off'} onClick={i < count ? undefined : () => setCount(i + 1)}>
            <label className="field">
              <span className="dot" style={{ background: playerColor(i + 1, colorNames) }} />
              <span className="field-label">{i + 1}</span>
              <input
                value={name}
                maxLength={16}
                disabled={i >= count}
                aria-label={`Name Detektiv ${i + 1}`}
                onChange={(e) => setNames((prev) => prev.map((p, j) => (j === i ? e.target.value : p)))}
              />
            </label>
            {/* Rolle als kleine Zeile unter dem Namen – Platz ist immer reserviert, damit nichts springt */}
            <button
              className={abilityMode === 'wahl' && i < count ? 'det-role' : 'det-role hidden'}
              tabIndex={abilityMode === 'wahl' && i < count ? 0 : -1}
              onClick={() => {
                setRoleFor(i);
                setRolesOpen(true);
              }}
            >
              {roles[i] ? ABILITY_INFO[roles[i]!].role : 'Rolle wird ausgelost'}
            </button>
          </div>
        ))}
      </div>

      <AbilityModeRow mode={abilityMode} onChange={chooseMode} />
      <div className="ability-actions">
        {abilityMode === 'wahl' ? (
          <button className="ghost-btn small-btn" onClick={() => setRolesOpen(true)}>
            Rollen verteilen
          </button>
        ) : (
          <span className="muted small">
            {abilityMode === 'zufall' ? 'Jeder Detektiv bekommt beim Start eine zufällige Rolle.' : 'Ohne Spezialfähigkeiten – das klassische Spiel.'}
          </span>
        )}
      </div>

      <div className="grp-start">
        <button className={saved ? 'ghost-btn big' : 'primary big'} onClick={start}>
          {saved ? 'Neues Spiel starten' : 'Spiel starten'}
        </button>
        <p className="hint">
          {saved ? 'Ein neues Spiel überschreibt den gespeicherten Spielstand.' : 'Alle spielen am selben Tablet. Ein Spieler kann auch mehrere Detektive steuern.'}
        </p>
      </div>
    </div>
  );

  const onlinePanel = (
    <div className={mode === 'online' ? 'mode-panel online' : 'mode-panel online hidden'} aria-hidden={mode !== 'online'}>
      {!ONLINE_AVAILABLE ? (
        <p className="hint left">Für den Online-Modus ist hier noch kein Server eingerichtet (siehe README, Abschnitt „Online-Modus").</p>
      ) : (
        <>
          {previousRoom && (
            <div className="resume-card">
              <div>
                <strong>Online-Raum {previousRoom}</strong>
                <div className="muted small">Zurück auf deine Plätze</div>
              </div>
              <button className="primary" onClick={() => onOnline(previousRoom)}>
                Fortsetzen
              </button>
            </div>
          )}
          <button className="primary big" disabled={busy} onClick={create}>
            {busy ? 'Eröffne Raum …' : 'Online-Spiel eröffnen'}
          </button>
          <div className="join-row">
            <input
              value={joinCode}
              placeholder="Code"
              aria-label="Raum-Code"
              autoCapitalize="characters"
              autoComplete="off"
              onChange={(e) => setJoinCode(cleanCode(e.target.value))}
              onKeyDown={(e) => e.key === 'Enter' && isRoomCode(joinCode) && onOnline(joinCode)}
            />
            <button className="ghost-btn" disabled={!isRoomCode(joinCode)} onClick={() => onOnline(joinCode)}>
              Beitreten
            </button>
          </div>
          <Collapse open={!!onlineError}>
            <p className="hint warn">{onlineError}</p>
          </Collapse>
          <p className="hint left">
            <strong>Online:</strong> Jeder spielt am eigenen Handy, Tablet oder PC.
            <br />
            <strong>Hybrid:</strong> Die Detektive spielen gemeinsam am Tablet, der Schatten geheim am eigenen Handy – kein Weiterreichen mehr.
          </p>
        </>
      )}
    </div>
  );

  const rolesPage = (
    <RolesPage
      open={rolesOpen}
      members={Array.from({ length: count }, (_, i) => ({ name: detName(i), color: playerColor(i + 1, colorNames), role: roles[i], editable: true }))}
      active={roleFor}
      onActive={setRoleFor}
      onAssign={(i, r) => setRoles((prev) => prev.map((x, j) => (j === i ? r : x)))}
      onDice={() => setRoles([...randomRoles(count), ...Array.from({ length: MAX_DETECTIVES - count }, () => null)])}
      onClose={() => setRolesOpen(false)}
    />
  );

  return (
    <div className="setup dossier">
      <DeskScene />
      <div className="setup-card">
        <div className="sheet-left">
          <div className="map-choice">
            <div className="map-hero-frame">
              {/* alle Fotos übereinander, das gewählte blendet ein (kein Springen beim Wechsel) */}
              {choices.map((c) => (
                <MapPhoto key={c.id} choice={c} className={map === c.map ? 'shown' : ''} />
              ))}
              <div className="map-hero-caption">
                <strong>{map === customMap ? 'Eigene Karte' : map.name}</strong>
                <span>{blurb}</span>
              </div>
            </div>
            <div className="map-tiles" role="radiogroup" aria-label="Karte">
              {choices.map((c) => (
                <button key={c.id} role="radio" className={map === c.map ? 'map-tile active' : 'map-tile'} onClick={() => setMapChoice(c.id)} aria-checked={map === c.map}>
                  <MapPhoto choice={c} />
                  <span className="map-tile-name">{c.name}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="view-choice">
            <span className="map-choice-label">Ansicht</span>
            <div className="map-chips">
              <button className={view === '2d' || !can3d ? 'chip wide active' : 'chip wide'} onClick={() => setView('2d')}>
                Stadtplan
              </button>
              <button className={view === '3d' && can3d ? 'chip wide active' : 'chip wide'} disabled={!can3d} onClick={() => setView('3d')}>
                Modellstadt 3D
              </button>
            </div>
            <p className="map-blurb">
              {!can3d
                ? `3D gibt es für diese Karte noch nicht.`
                : view === '3d'
                  ? mode === 'online'
                    ? 'Gilt nur für dieses Gerät · im Warteraum änderbar'
                    : 'Die Kamera folgt der Figur am Zug · am besten am PC'
                  : 'Der klassische Stadtplan von oben'}
            </p>
          </div>
        </div>
        <div className="sheet-right">
          <div className="setup-head">
            <div className="stamp cover">Streng geheim</div>
            <div className="file-no">Akte Nr. 0417 · Polizei {geoOf(map).name}</div>
            <div className="title-row">
              <LogoMark />
              <h1>Schattenjagd</h1>
            </div>
          </div>
          <div className="mode-tabs">
            <button className={mode === 'lokal' ? 'tool-chip active' : 'tool-chip'} onClick={() => setMode('lokal')}>
              An einem Gerät
            </button>
            <button className={mode === 'online' ? 'tool-chip active' : 'tool-chip'} onClick={() => setMode('online')}>
              Online &amp; Hybrid
            </button>
          </div>
          {/* Beide Reiter liegen übereinander: die Karte behält ihre Größe, der Wechsel blendet weich über */}
          <div className="mode-panels">
            {lokalPanel}
            {onlinePanel}
          </div>
          <button className="link-btn editor-link" onClick={onEditor}>
            Karten-Editor
          </button>
        </div>
        {rolesPage}
      </div>
    </div>
  );
}

/** Foto der Modellstadt (eingebaute Karten) bzw. gezeichneter Plan (eigene Karte). */
function MapPhoto({ choice, className }: { choice: { id: MapChoice; map: GameMap; name: string }; className?: string }) {
  if (choice.id !== 'eigene')
    return <img className={`map-photo ${className ?? ''}`} src={`${import.meta.env.BASE_URL}previews/${choice.id}.jpg`} alt={`Modellstadt ${choice.name}`} draggable={false} />;
  const { nodes, edges } = choice.map;
  const xs = nodes.map((n) => n.x);
  const ys = nodes.map((n) => n.y);
  const x0 = Math.min(...xs) - 30;
  const y0 = Math.min(...ys) - 30;
  const w = Math.max(...xs) - x0 + 30;
  const h = Math.max(...ys) - y0 + 30;
  const pos = new Map(nodes.map((n) => [n.id, n]));
  const order: Record<string, number> = { rad: 0, tram: 1, faehre: 2, seilbahn: 3, metro: 4 };
  return (
    <svg className={`map-photo sketch ${className ?? ''}`} viewBox={`${x0} ${y0} ${w} ${h}`} preserveAspectRatio="xMidYMid slice" aria-label="Plan der eigenen Karte">
      <rect x={x0} y={y0} width={w} height={h} fill="#efe3c6" />
      {[...edges]
        .sort((a, b) => order[a.transport] - order[b.transport])
        .map((e, i) => {
          const a = pos.get(e.a)!;
          const b = pos.get(e.b)!;
          const col = e.transport === 'rad' ? '#8b7a5e' : `var(--${e.transport})`;
          return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={col} strokeWidth={e.transport === 'rad' ? 5 : 8} strokeLinecap="round" />;
        })}
      {nodes.map((n) => (
        <circle key={n.id} cx={n.x} cy={n.y} r={9} fill="#fffaf0" stroke="#2a2018" strokeWidth={3} />
      ))}
    </svg>
  );
}
