import { useState } from 'react';
import { NEBELHAFEN } from './game';
import { Game } from './ui/Game';
import { Setup } from './ui/Setup';
import type { SetupResult } from './ui/Setup';
import { clearGame, loadGame } from './ui/savegame';
import type { SavedGame } from './ui/savegame';

type Session = { setup: SetupResult; saved?: SavedGame };

export function App() {
  const [session, setSession] = useState<Session | null>(() => null);
  const [gameKey, setGameKey] = useState(0);
  // Beim Öffnen der Setup-Seite immer frisch nachsehen, ob ein laufendes Spiel gespeichert ist.
  const saved = session ? null : loadGame(NEBELHAFEN.name);

  const begin = (s: Session) => {
    setSession(s);
    setGameKey((k) => k + 1);
  };

  if (!session) {
    return (
      <Setup
        saved={saved}
        onStart={(setup) => {
          clearGame();
          begin({ setup });
        }}
        onResume={() => saved && begin({ setup: saved.setup, saved })}
      />
    );
  }
  return (
    <Game
      key={gameKey}
      map={NEBELHAFEN}
      setup={session.setup}
      saved={session.saved}
      onExit={() => {
        clearGame();
        setSession(null);
      }}
    />
  );
}
