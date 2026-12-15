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
          <Icon d="M10 18.5 C6 13.5 4 10.6 4 7.8 a6 6 0 0 1 12 0 c0 2.8 -2 5.7 -6 10.7 Z M10 5.6 a2.2 2.2 0 1 0 0.01 0 M6.5 18.5 h7" />
        </button>
        <button
          className={top ? 'on' : undefined}
          onClick={toggleTop}
          aria-pressed={top}
          aria-label="Draufsicht"
          title={top ? 'Zurück zur 3D-Ansicht' : 'Draufsicht (von oben wie der Stadtplan)'}
        >
          <Icon d={top ? 'M10 2 L17.5 6 V14 L10 18 L2.5 14 V6 Z M2.5 6 L10 10 L17.5 6 M10 10 V18 M6.2 8 V12.4 M13.8 8 V12.4' : 'M3 3 H17 V17 H3 Z M3 7.7 H17 M3 12.3 H17 M7.7 3 V17 M12.3 3 V17 M5 5 h0.6 M14.4 14.4 h0.6'} />
        </button>
        <button
          className={mini ? 'on' : undefined}
          onClick={toggleMini}
          aria-pressed={mini}
          aria-label="Miniatur-Look"
          title={mini ? 'Miniatur-Look (an) – Ränder weich wie bei einer Modellbahn' : 'Miniatur-Look (aus)'}
        >
          <Icon d="M8.5 2.5 a6 6 0 1 0 0.01 0 M12.8 12.8 L18 18 M5.8 10.2 V7.6 L8.5 5.6 L11.2 7.6 V10.2 Z" />
        </button>
        <button onClick={() => scene.current?.overview()} aria-label="Ganze Stadt" title="Ganze Stadt">
          <Icon fill d="M10 1.5 L11.7 8.3 L18.5 10 L11.7 11.7 L10 18.5 L8.3 11.7 L1.5 10 L8.3 8.3 Z" extra="M10 4.2 a5.8 5.8 0 1 0 0.01 0 M4.7 4.7 L6.3 6.3 M15.3 4.7 L13.7 6.3 M4.7 15.3 L6.3 13.7 M15.3 15.3 L13.7 13.7" />
        </button>
        <button
          className={comfort.follow ? 'on' : undefined}
          onClick={() => setFollow(!comfort.follow)}
          aria-pressed={comfort.follow}
          aria-label="Kamera folgt der Figur"
          title={comfort.follow ? 'Kamera folgt der Figur (an)' : 'Kamera folgt der Figur (aus)'}
        >
          <Icon d="M2 10 C5.5 4.5 14.5 4.5 18 10 C14.5 15.5 5.5 15.5 2 10 Z M10 7 a3 3 0 1 0 0.01 0 M10 3 V4.6 M5.2 4.4 L6 5.8 M14.8 4.4 L14 5.8" />
        </button>
        {canFullscreen && (
          <button
            onClick={() => void toggleFullscreen()}
            aria-label={fullscreen ? 'Vollbild verlassen' : 'Vollbild'}
            title={fullscreen ? 'Vollbild verlassen' : 'Vollbild'}
          >
            <Icon d={fullscreen ? 'M2 2 L7.5 7.5 M7.5 3.5 V7.5 H3.5 M18 2 L12.5 7.5 M12.5 3.5 V7.5 H16.5 M2 18 L7.5 12.5 M7.5 16.5 V12.5 H3.5 M18 18 L12.5 12.5 M12.5 16.5 V12.5 H16.5' : 'M7.5 7.5 L2 2 M2 6 V2 H6 M12.5 7.5 L18 2 M18 6 V2 H14 M7.5 12.5 L2 18 M2 14 V18 H6 M12.5 12.5 L18 18 M18 14 V18 H14'} />
          </button>
        )}
      </div>
      {children}
    </div>
  );
}

/** Gestochene Strichsymbole (Stadtplan-Stil); fill: Fläche halb getönt, extra: zusätzliche feine Linien */
function Icon({ d, fill, extra }: { d: string; fill?: boolean; extra?: string }) {
  return (
    <svg viewBox="0 0 20 20" width="24" height="24" aria-hidden="true" style={{ display: 'block', margin: 'auto' }}>
      {extra && <path d={extra} fill="none" stroke="currentColor" strokeWidth={1.1} strokeLinecap="round" opacity={0.75} />}
      <path d={d} fill={fill ? 'currentColor' : 'none'} fillOpacity={fill ? 0.28 : undefined} stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
