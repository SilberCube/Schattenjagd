import { useEffect, useRef, useState } from 'react';
import type React from 'react';
import type { GameMap, GameState } from '../game';
import { Board } from './Board';
import type { SchattenDisplay } from './Board';
import { fullscreenAvailable, setFollow, toggleFullscreen, useComfortSettings, useFullscreen } from './comfort';
import { onModelProgress, type ModelProgress } from './modelFetch';
import { Scene3D } from './scene3d';

interface Board3DProps {
  map: GameMap;
  view: GameState;
  schatten: SchattenDisplay;
  ghostRound?: number | null;
  activeIndex: number | null;
  targets: number[];
  selected: number | null;
  route?: number[];
  hour?: number;
  /** Letzter bekannter Ort des Schattens (für die Auftauch-Szene) */
  spotlight?: { node: number; key: string; show: boolean } | null;
  /** Umschlag oder Hinweis liegt über dem Spiel */
  paused: boolean;
  /** Tatortfoto aus der Schlussszene */
  onPhoto?: (dataUrl: string) => void;
  children?: React.ReactNode;
  onTap: (nodeId: number) => void;
}

const TOP_KEY = 'schattenjagd.draufsicht';
const MINI_KEY = 'schattenjagd.miniatur';

/** Auf dem Gerät gemerkter Schalter (an = '1'). */
function stored(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}
function store(key: string, on: boolean) {
  try {
    localStorage.setItem(key, on ? '1' : '0');
  } catch {
    // ohne Speicher eben nur für diese Partie
  }
}

/** Kann dieses Gerät WebGL? Sonst wird auf dem Stadtplan gespielt. */
function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') ?? c.getContext('webgl'));
  } catch {
    return false;
  }
}

/**
 * Modellstadt in 3D (Variante „Kamera folgt"): gleiche Bedienung wie der Stadtplan –
 * Feld antippen, Ticket wählen. Ziehen dreht die Kamera, zwei Finger bzw. rechte Maustaste
 * verschieben, Mausrad oder Spreizen zoomt.
 */
export default function Board3D(props: Board3DProps) {
  const { map, children } = props;
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<Scene3D | null>(null);
  const tap = useRef(props.onTap);
  tap.current = props.onTap;
  const photo = useRef(props.onPhoto);
  photo.current = props.onPhoto;
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(() => !webglAvailable());
  /** Fortschritt der Blender-Modelle (kommen nach und nach, auch wenn die Stadt schon steht) */
  const [models, setModels] = useState<ModelProgress>({ total: 0, done: 0 });
  useEffect(() => onModelProgress(setModels), []);
  const loading = models.total > 0 && models.done < models.total;
  const comfort = useComfortSettings();
  const fullscreen = useFullscreen();
  const [canFullscreen] = useState(fullscreenAvailable);
  /** Draufsicht (senkrecht von oben, wirkt wie der Stadtplan) – wird auf dem Gerät gemerkt */
  const [top, setTop] = useState(() => stored(TOP_KEY));
  const toggleTop = () => {
    setTop(!top);
    store(TOP_KEY, !top);
  };
  /** Miniatur-Look: Ränder weich wie auf einem Modellbahn-Foto – wird auf dem Gerät gemerkt */
  const [mini, setMini] = useState(() => stored(MINI_KEY));
  const toggleMini = () => {
    setMini(!mini);
    store(MINI_KEY, !mini);
  };

  useEffect(() => {
    if (failed || !host.current) return;
    let s: Scene3D;
    try {
      s = new Scene3D(host.current, map, (id) => tap.current(id));
    } catch {
      setFailed(true);
      return;
    }
    scene.current = s;
    s.onPhoto = (url) => photo.current?.(url);
    setReady(false);
    s.ready.then(
      () => setReady(true),
      () => setFailed(true),
    );
    return () => {
      scene.current = null;
      s.dispose();
    };
  }, [map, failed]);

  // Nach jedem Rendern den Spielstand in die Szene geben
  useEffect(() => {
    scene.current?.update({
      view: props.view,
      schatten: props.schatten,
      ghostRound: props.ghostRound,
      activeIndex: props.activeIndex,
      targets: props.targets,
      selected: props.selected,
      route: props.route,
      hour: props.hour,
      paused: props.paused,
      follow: comfort.follow,
      spotlight: props.spotlight,
    });
  });

  useEffect(() => {
    if (ready) scene.current?.setTopView(top);
  }, [top, ready]);

  useEffect(() => {
    if (ready) scene.current?.setMiniature(mini);
  }, [mini, ready]);

  if (failed) {
    return (
      <Board
        map={map}
        view={props.view}
        hour={props.hour}
        schatten={props.schatten}
        ghostRound={props.ghostRound}
        activeIndex={props.activeIndex}
        targets={props.targets}
        selected={props.selected}
        route={props.route}
        recent
        follow
        onTap={props.onTap}
      >
        {children}
      </Board>
    );
  }

  return (
    <div className="board board3d">
      {/* Eigene Ebene für die Leinwand: alles Weitere (Knöpfe, Meldungen, Tathergang) liegt darüber */}
      <div className="board3d-host" ref={host} />
      {!ready && <div className="board-loading">Modellstadt wird aufgebaut …</div>}
      {/* Ladebalken der Modelle: feste dünne Leiste am unteren Rand, nichts verschiebt sich */}
      <div className={`model-progress${loading ? ' on' : ''}`} aria-hidden={!loading} role="progressbar"
        aria-valuemin={0} aria-valuemax={models.total} aria-valuenow={models.done} aria-label="Modelle werden geladen">
        <div style={{ width: `${models.total ? (100 * models.done) / models.total : 0}%` }} />
      </div>
      <div className="zoom-controls compact">
        <button onClick={() => scene.current?.focusActive()} aria-label="Zur Figur am Zug" title="Zur Figur am Zug">
          <Icon d="M10 2v3 M10 15v3 M2 10h3 M15 10h3 M10 6.5a3.5 3.5 0 1 0 0.01 0" />
        </button>
        <button
          className={top ? 'on' : undefined}
          onClick={toggleTop}
          aria-pressed={top}
          aria-label="Draufsicht"
          title={top ? 'Zurück zur 3D-Ansicht' : 'Draufsicht (von oben wie der Stadtplan)'}
        >
          <Icon d={top ? 'M3 15 L10 11 L17 15 L10 19 Z M3 9 L10 5 L17 9 L10 13 Z' : 'M3 3 H17 V17 H3 Z M3 10 H17 M10 3 V17'} />
        </button>
        <button
          className={mini ? 'on' : undefined}
          onClick={toggleMini}
          aria-pressed={mini}
          aria-label="Miniatur-Look"
          title={mini ? 'Miniatur-Look (an) – Ränder weich wie bei einer Modellbahn' : 'Miniatur-Look (aus)'}
        >
          <Icon d="M2 5 H18 M2 15 H18 M10 7 a3 3 0 1 0 0.01 0" />
        </button>
        <button onClick={() => scene.current?.overview()} aria-label="Ganze Stadt" title="Ganze Stadt">
          <Icon d="M2 15 L7 11 L11 13 L18 6 M2 18 H18" />
        </button>
        <button
          className={comfort.follow ? 'on' : undefined}
          onClick={() => setFollow(!comfort.follow)}
          aria-pressed={comfort.follow}
          aria-label="Kamera folgt der Figur"
          title={comfort.follow ? 'Kamera folgt der Figur (an)' : 'Kamera folgt der Figur (aus)'}
        >
          <Icon d="M3 10 C6 4 14 4 17 10 C14 16 6 16 3 10 Z M10 8 a2 2 0 1 0 0.01 0" />
        </button>
        {canFullscreen && (
          <button
            onClick={() => void toggleFullscreen()}
            aria-label={fullscreen ? 'Vollbild verlassen' : 'Vollbild'}
            title={fullscreen ? 'Vollbild verlassen' : 'Vollbild'}
          >
            <Icon d={fullscreen ? 'M7 2v5H2 M13 2v5h5 M7 18v-5H2 M13 18v-5h5' : 'M2 7V2h5 M18 7V2h-5 M2 13v5h5 M18 13v5h-5'} />
          </button>
        )}
      </div>
      {children}
    </div>
  );
}

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" style={{ display: 'block', margin: 'auto' }}>
      <path d={d} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
