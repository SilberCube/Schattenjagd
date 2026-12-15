import { Suspense, lazy, useEffect, useState } from 'react';
import { buildGameMap, builtinMap } from './game';
import type { GameMap } from './game';
import { isRoomCode } from './online/protocol';
import { activeRoom, rememberRoom, setActiveRoom } from './online/client';
import { loadCustomMap } from './ui/editorStore';
import { Setup } from './ui/Setup';
import type { SetupResult } from './ui/Setup';
import { rememberLineup, rotateRoles } from './ui/setupPrefs';
import { clearGame, loadGame } from './ui/savegame';
import type { SavedGame } from './ui/savegame';

// Spiel, Online-Raum und Editor erst bei Bedarf laden: die Startseite kommt so mit einem kleinen Haupt-Code aus
const loadGamePage = () => import('./ui/Game');
const loadOnlinePage = () => import('./ui/OnlineRoom');
const loadEditorPage = () => import('./ui/Editor');
const Game = lazy(() => loadGamePage().then((m) => ({ default: m.Game })));
const OnlineRoom = lazy(() => loadOnlinePage().then((m) => ({ default: m.OnlineRoom })));
const Editor = lazy(() => loadEditorPage().then((m) => ({ default: m.Editor })));

type Session = { setup: SetupResult; map: GameMap; saved?: SavedGame };

/** Karte eines Spielstands: mitgespeicherte Daten, sonst (ältere Stände) die Stadt gleichen Namens. */
function savedMap(save: SavedGame): GameMap | null {
  if (save.map) {
    try {
      return buildGameMap(save.map, save.mapName);
    } catch {
      return null;
    }
  }
  return builtinMap(save.mapName);
}

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [editing, setEditing] = useState(false);
  // Online-Raum: aus dem Beitritts-Link (?raum=CODE) oder gewählt
  const [online, setOnline] = useState<string | null>(() => {
    const code = new URLSearchParams(location.search).get('raum')?.toUpperCase() ?? '';
    return isRoomCode(code) ? code : activeRoom();
  });

  const enterRoom = (code: string) => {
    rememberRoom(code);
    setActiveRoom(code);
    setOnline(code);
    // Beitritts-Link aus der Adresszeile nehmen, damit Neuladen nicht wieder hineinführt
    if (location.search) history.replaceState(null, '', location.pathname);
  };
  // Über den Beitritts-Link gekommen: Raum merken
  useEffect(() => {
    if (online) enterRoom(online);
  }, []);
  // Spiel und Online-Raum im Hintergrund vorladen, sobald die Startseite steht (Klick auf „Start“ ohne Wartezeit)
  useEffect(() => {
    const t = setTimeout(() => {
      void loadGamePage();
      void loadOnlinePage();
    }, 1500);
    return () => clearTimeout(t);
  }, []);
  const [gameKey, setGameKey] = useState(0);
  // Beim Öffnen der Setup-Seite immer frisch nachsehen, ob ein laufendes Spiel gespeichert ist.
  const savedRaw = session || editing || online ? null : loadGame();
  const saved = savedRaw && savedMap(savedRaw) ? savedRaw : null;
  const custom = session || editing ? null : loadCustomMap();

  const begin = (s: Session) => {
    setSession(s);
    setGameKey((k) => k + 1);
  };

  if (editing)
    return (
      <Suspense fallback={null}>
        <Editor onExit={() => setEditing(false)} />
      </Suspense>
    );
  if (online)
    return (
      <Suspense fallback={null}>
        <OnlineRoom
          key={online}
          code={online}
          onLeave={(forget) => {
            // Verlassen heißt nicht vergessen: „Fortsetzen“ führt zurück auf die eigenen Plätze
            if (forget) rememberRoom(null);
            setActiveRoom(null);
            setOnline(null);
          }}
        />
      </Suspense>
    );

  if (!session) {
    return (
      <Setup
        saved={saved}
        customMap={custom}
        onStart={(setup, map) => {
          clearGame();
          begin({ setup, map });
        }}
        onResume={() => saved && begin({ setup: saved.setup, map: savedMap(saved)!, saved })}
        onEditor={() => setEditing(true)}
        onOnline={enterRoom}
      />
    );
  }
  return (
    <Suspense fallback={null}>
      <Game
        key={gameKey}
        map={session.map}
        setup={session.setup}
        saved={session.saved}
        onExit={() => {
          clearGame();
          setSession(null);
        }}
        onRematch={(swap) => {
          clearGame();
          const setup = swap ? { ...session.setup, ...rotateRoles(session.setup.schattenName, session.setup.detectiveNames) } : session.setup;
          if (swap) rememberLineup(setup.schattenName, setup.detectiveNames);
          begin({ setup, map: session.map });
        }}
      />
    </Suspense>
  );
}
