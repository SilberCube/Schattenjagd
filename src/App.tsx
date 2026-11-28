import { useState } from 'react';
import { NEBELHAFEN, buildGameMap } from './game';
import type { GameMap } from './game';
import { Editor } from './ui/Editor';
import { loadCustomMap } from './ui/editorStore';
import { Game } from './ui/Game';
import { Setup } from './ui/Setup';
import type { SetupResult } from './ui/Setup';
import { clearGame, loadGame } from './ui/savegame';
import type { SavedGame } from './ui/savegame';

type Session = { setup: SetupResult; map: GameMap; saved?: SavedGame };

/** Karte eines Spielstands: mitgespeicherte Daten, sonst (ältere Stände) Nebelhafen. */
function savedMap(save: SavedGame): GameMap | null {
  if (save.map) {
    try {
      return buildGameMap(save.map, save.mapName);
    } catch {
      return null;
    }
  }
  return save.mapName === NEBELHAFEN.name ? NEBELHAFEN : null;
}

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [editing, setEditing] = useState(false);
  const [gameKey, setGameKey] = useState(0);
  // Beim Öffnen der Setup-Seite immer frisch nachsehen, ob ein laufendes Spiel gespeichert ist.
  const savedRaw = session || editing ? null : loadGame();
  const saved = savedRaw && savedMap(savedRaw) ? savedRaw : null;
  const custom = session || editing ? null : loadCustomMap();

  const begin = (s: Session) => {
    setSession(s);
    setGameKey((k) => k + 1);
  };

  if (editing) return <Editor onExit={() => setEditing(false)} />;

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
      />
    );
  }
  return (
    <Game
      key={gameKey}
      map={session.map}
      setup={session.setup}
      saved={session.saved}
      onExit={() => {
        clearGame();
        setSession(null);
      }}
    />
  );
}
