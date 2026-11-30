import { useRef } from 'react';
import type { ReactNode } from 'react';

/**
 * Klappt Inhalt weich auf und zu (Höhe animiert), statt dass das Layout springt.
 * Beim Zuklappen bleibt der zuletzt gezeigte Inhalt stehen, bis er weggeklappt ist –
 * sonst wäre er sofort leer und die Höhe spränge doch.
 */
export function Collapse({ open, children, className }: { open: boolean; children: ReactNode; className?: string }) {
  const last = useRef(children);
  if (open) last.current = children;
  return (
    <div className={`collapse${open ? ' open' : ''}${className ? ` ${className}` : ''}`} aria-hidden={!open} inert={!open}>
      <div>{open ? children : last.current}</div>
    </div>
  );
}
