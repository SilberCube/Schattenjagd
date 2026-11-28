import { useState } from 'react';
import { NEBELHAFEN } from './game';
import { Game } from './ui/Game';
import { Setup } from './ui/Setup';
import type { SetupResult } from './ui/Setup';

export function App() {
  const [setup, setSetup] = useState<SetupResult | null>(null);
  const [gameKey, setGameKey] = useState(0);

  if (!setup) {
    return (
      <Setup
        onStart={(r) => {
          setSetup(r);
          setGameKey((k) => k + 1);
        }}
      />
    );
  }
  return <Game key={gameKey} map={NEBELHAFEN} setup={setup} onExit={() => setSetup(null)} />;
}
