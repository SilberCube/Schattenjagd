import { useEffect } from 'react';

/** Hält den Bildschirm während eines laufenden Spiels wach (wo der Browser es unterstützt). */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let alive = true;
    const request = async () => {
      try {
        const l = await navigator.wakeLock.request('screen');
        if (alive) lock = l;
        else void l.release();
      } catch {
        // z. B. Energiesparmodus – dann eben nicht.
      }
    };
    // Die Sperre fällt weg, sobald die App in den Hintergrund geht – danach neu anfordern.
    const onVisible = () => document.visibilityState === 'visible' && void request();
    void request();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release();
    };
  }, [active]);
}
