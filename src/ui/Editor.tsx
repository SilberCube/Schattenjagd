import { useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent, PointerEvent } from 'react';
import {
  NEBELHAFEN,
  NEBELHAFEN_DATA,
  addLine,
  addNode,
  buildGameMap,
  cycleStart,
  deleteNode,
  draftFromData,
  draftToData,
  moveNode,
  rememberTramPaths,
  removeLine,
  renumber,
  reverseLine,
  setStart,
  startKind,
  toggleLineStop,
  toggleStreet,
  validateDraft,
} from '../game';
import type { DraftIssue, LineTransport, MapDraft, StartKind } from '../game';
import { StationSign } from './Board';
import { CityLabels, CityLayer } from './CityLayer';
import { downloadJson, loadCustomMapData, loadDraft, readMapFile, storeCustomMap, storeDraft } from './editorStore';
import { TRANSPORT_COLOR } from './theme';
import { TransitLayer } from './TransitLayer';
import { useZoomPan } from './useZoomPan';

type Tool = 'bewegen' | 'feld' | 'strasse' | 'linie' | 'start';

const TOOLS: { id: Tool; label: string; help: string }[] = [
  { id: 'bewegen', label: 'Verschieben', help: 'Feld ziehen zum Verschieben, antippen für Details.' },
  { id: 'feld', label: 'Neues Feld', help: 'Auf eine freie Stelle tippen legt ein Feld an.' },
  { id: 'strasse', label: 'Straße', help: 'Zwei Felder nacheinander antippen: Straße an/aus. Weitertippen zeichnet eine Kette.' },
  { id: 'linie', label: 'Linie', help: 'Linie wählen, dann Felder antippen: hängt einen Halt an – erneut tippen nimmt ihn heraus.' },
  { id: 'start', label: 'Startfelder', help: 'Feld antippen: kein Start → Schatten → Detektiv.' },
];

const TRANSPORT_LABEL: Record<LineTransport, string> = { tram: 'Tram', metro: 'Metro', seilbahn: 'Seilbahn', faehre: 'Fähre' };
const MAX_UNDO = 100;
const DRAG_THRESHOLD = 4;

interface EditorProps {
  onExit: () => void;
}

export function Editor({ onExit }: EditorProps) {
  const [draft, setDraft] = useState<MapDraft>(() => loadDraft() ?? draftFromData(NEBELHAFEN_DATA));
  const [past, setPast] = useState<MapDraft[]>([]);
  const [future, setFuture] = useState<MapDraft[]>([]);
  const [tool, setTool] = useState<Tool>('bewegen');
  const [selected, setSelected] = useState<number | null>(null);
  const [pending, setPending] = useState<number | null>(null);
  const [activeLine, setActiveLine] = useState<number | null>(null);
  const [focusIssue, setFocusIssue] = useState<DraftIssue | null>(null);
  const [cityFaded, setCityFaded] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [armed, setArmed] = useState<string | null>(null);
  const [customActive, setCustomActive] = useState(() => loadCustomMapData() !== null);
  const fileRef = useRef<HTMLInputElement>(null);

  const data = useMemo(() => draftToData(draft), [draft]);
  const map = useMemo(() => buildGameMap(data, 'Entwurf'), [data]);
  const issues = useMemo(() => validateDraft(draft, data), [draft, data]);
  const errors = issues.filter((i) => i.level === 'fehler');

  // Entwurf merken (nicht während des Ziehens – siehe drag)
  const drag = useRef<{ id: number; start: { x: number; y: number }; before: MapDraft; moved: boolean } | null>(null);
  /** Nach dem Ziehen kommt ein Klick auf der Karte an – der soll nichts auslösen. */
  const justDragged = useRef(false);
  useEffect(() => {
    if (!drag.current) storeDraft(draft);
  }, [draft]);

  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 4000);
    return () => clearTimeout(t);
  }, [message]);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(null), 3000);
    return () => clearTimeout(t);
  }, [armed]);

  /** Bearbeitungsschritt mit Rückgängig-Eintrag. */
  const apply = (next: MapDraft, before: MapDraft = draft) => {
    if (next === before) return;
    setPast((p) => [...p.slice(-MAX_UNDO + 1), before]);
    setFuture([]);
    setDraft(next);
  };
  const undo = () => {
    if (!past.length) return;
    setFuture((f) => [draft, ...f]);
    setDraft(past[past.length - 1]);
    setPast((p) => p.slice(0, -1));
  };
  const redo = () => {
    if (!future.length) return;
    setPast((p) => [...p, draft]);
    setDraft(future[0]);
    setFuture((f) => f.slice(1));
  };

  /** Gefährliche Knöpfe brauchen zwei Tipper. */
  const confirm = (id: string, action: () => void) => {
    if (armed === id) {
      setArmed(null);
      action();
    } else setArmed(id);
  };

  const zp = useZoomPan(map.width, map.height);
  const toSvg = (clientX: number, clientY: number) => {
    const ctm = zp.svgRef.current?.getScreenCTM();
    if (!ctm) return { x: clientX, y: clientY };
    const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  };
  const clampToMap = (p: { x: number; y: number }) => ({
    x: Math.min(map.width - 20, Math.max(20, p.x)),
    y: Math.min(map.height - 20, Math.max(20, p.y)),
  });

  // ---------- Eingaben auf der Karte ----------

  const onNodePointerDown = (e: PointerEvent<SVGGElement>, id: number) => {
    if (tool !== 'bewegen' || e.button > 0) return;
    // Nicht an die Karte weiterreichen: sonst würde die Karte statt des Felds verschoben
    e.stopPropagation();
    try {
      zp.svgRef.current?.setPointerCapture(e.pointerId);
    } catch {
      // ohne Capture geht es auch, solange der Finger über der Karte bleibt
    }
    drag.current = { id, start: { x: e.clientX, y: e.clientY }, before: draft, moved: false };
  };

  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d) return zp.handlers.onPointerMove(e);
    if (!d.moved && Math.hypot(e.clientX - d.start.x, e.clientY - d.start.y) < DRAG_THRESHOLD) return;
    d.moved = true;
    const p = clampToMap(toSvg(e.clientX, e.clientY));
    setDraft((cur) => moveNode(cur, d.id, p.x, p.y));
  };

  const onPointerUp = (e: PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d) return zp.handlers.onPointerUp(e);
    drag.current = null;
    justDragged.current = true;
    if (d.moved) {
      setPast((p) => [...p.slice(-MAX_UNDO + 1), d.before]);
      setFuture([]);
      setDraft((cur) => ({ ...cur })); // speichert den Entwurf
    }
    setSelected(d.id);
  };

  const onNodeClick = (e: MouseEvent, id: number) => {
    e.stopPropagation();
    switch (tool) {
      case 'bewegen':
        break; // Auswahl passiert in onPointerUp
      case 'feld':
        setSelected(id);
        break;
      case 'strasse':
        if (pending === null) setPending(id);
        else if (pending === id) setPending(null);
        else {
          apply(toggleStreet(draft, pending, id));
          setPending(id);
        }
        break;
      case 'linie':
        if (activeLine === null) setMessage({ text: 'Erst rechts eine Linie wählen oder anlegen.', ok: false });
        else apply(toggleLineStop(draft, activeLine, id));
        break;
      case 'start':
        apply(cycleStart(draft, id));
        break;
    }
  };

  const onBackgroundClick = (e: MouseEvent<SVGSVGElement>) => {
    if (justDragged.current) {
      justDragged.current = false;
      return;
    }
    if (tool === 'feld') {
      const p = clampToMap(toSvg(e.clientX, e.clientY));
      const { draft: next, id } = addNode(draft, p.x, p.y);
      apply(next);
      setSelected(id);
    } else {
      setSelected(null);
      setPending(null);
    }
  };

  const chooseTool = (t: Tool) => {
    setTool(t);
    setPending(null);
    if (t === 'linie' && activeLine === null && draft.lines.length) setActiveLine(0);
  };

  // ---------- Datei / Übernehmen ----------

  const usable = errors.length === 0;
  const finalData = () => draftToData(rememberTramPaths(draft, data));

  const playWithIt = () => {
    if (!usable) return;
    if (storeCustomMap(finalData())) {
      setCustomActive(true);
      setMessage({ text: 'Übernommen – beim nächsten Spiel „Eigene Karte" wählen.', ok: true });
    } else setMessage({ text: 'Speichern fehlgeschlagen (Speicher voll?).', ok: false });
  };

  const saveToProject = async () => {
    if (!usable) return;
    try {
      const res = await fetch('/__editor/karte-speichern', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(finalData()),
      });
      const text = await res.text();
      setMessage({ text: res.ok ? 'In src/game/nebelhafen.data.ts gespeichert.' : `Fehler: ${text}`, ok: res.ok });
    } catch {
      setMessage({ text: 'Dev-Server nicht erreichbar.', ok: false });
    }
  };

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      apply(await readMapFile(file));
      setSelected(null);
      setActiveLine(null);
      setMessage({ text: `„${file.name}" geladen.`, ok: true });
    } catch (err) {
      setMessage({ text: (err as Error).message, ok: false });
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  // ---------- Darstellung ----------

  const pos = new Map(draft.nodes.map((n) => [n.id, n]));
  const focusSet = new Set(focusIssue?.nodes ?? []);
  const line = activeLine !== null ? draft.lines[activeLine] : null;
  const lineStops = tool === 'linie' && line ? line.stops : [];
  const sel = selected !== null ? pos.get(selected) : undefined;
  const selConnections = sel ? map.adjacency[sel.id] : [];
  const selLines = sel ? draft.lines.filter((l) => l.stops.includes(sel.id)) : [];

  // Hinweis neu bewerten, wenn er sich durch die Bearbeitung erledigt hat
  const focusStillThere = focusIssue && issues.some((i) => i.text === focusIssue.text);

  return (
    <div className="game editor">
      <div className="board">
        <svg
          ref={zp.svgRef}
          viewBox={zp.viewBox}
          role="img"
          aria-label="Karten-Editor"
          {...zp.handlers}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onClick={onBackgroundClick}
          className={`tool-${tool}`}
        >
          <g opacity={cityFaded ? 0.35 : 1}>
            <CityLayer map={NEBELHAFEN} />
          </g>
          <TransitLayer map={map} />
          <CityLabels map={map} />

          {line && tool === 'linie' && line.stops.length > 1 && (
            <polyline
              points={line.stops.map((s) => `${pos.get(s)!.x},${pos.get(s)!.y}`).join(' ')}
              fill="none"
              stroke={TRANSPORT_COLOR[line.transport]}
              strokeWidth={14}
              strokeOpacity={0.45}
              strokeLinecap="round"
              strokeLinejoin="round"
              pointerEvents="none"
            />
          )}

          {draft.nodes.map((n) => {
            const kind = startKind(draft, n.id);
            const stopNo = lineStops.indexOf(n.id);
            const mark = focusStillThere && focusSet.has(n.id);
            return (
              <g key={n.id} onPointerDown={(e) => onNodePointerDown(e, n.id)} onClick={(e) => onNodeClick(e, n.id)}>
                {(mark || pending === n.id || selected === n.id) && (
                  <circle
                    cx={n.x}
                    cy={n.y}
                    r={24}
                    fill="none"
                    stroke={mark ? '#ff2e4d' : '#14161c'}
                    strokeWidth={mark ? 5 : 4}
                    strokeDasharray={pending === n.id ? '6 4' : undefined}
                    pointerEvents="none"
                  />
                )}
                <StationSign
                  id={n.id}
                  x={n.x}
                  y={n.y}
                  types={new Set(map.adjacency[n.id].map((c) => c.transport))}
                  target={false}
                  selected={selected === n.id || pending === n.id}
                  activeColor="#4f8cff"
                  darkText={false}
                  onTap={() => undefined}
                />
                {kind !== 'keins' && (
                  <g transform={`translate(${n.x - 14} ${n.y + 15})`} pointerEvents="none">
                    <circle r={7} fill={kind === 'schatten' ? '#0b0c10' : '#4f8cff'} stroke={kind === 'schatten' ? '#ff2e4d' : '#fff'} strokeWidth={1.8} />
                    <text y={3.2} textAnchor="middle" fontSize={8.5} fontWeight={800} fill="#fff">
                      {kind === 'schatten' ? 'S' : 'D'}
                    </text>
                  </g>
                )}
                {stopNo >= 0 && (
                  <g transform={`translate(${n.x + 15} ${n.y - 15})`} pointerEvents="none">
                    <circle r={8} fill={TRANSPORT_COLOR[line!.transport]} stroke="#fff" strokeWidth={1.5} />
                    <text y={3.2} textAnchor="middle" fontSize={8.5} fontWeight={800} fill="#fff">
                      {stopNo + 1}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>
        <div className="zoom-controls">
          <button onClick={() => zp.zoomBy(1 / 1.4)} aria-label="Hineinzoomen">＋</button>
          <button onClick={() => zp.zoomBy(1.4)} aria-label="Herauszoomen">－</button>
          {zp.zoomed && <button onClick={zp.reset} aria-label="Ganze Karte">⤢</button>}
        </div>
        {message && <div className={message.ok ? 'toast' : 'toast bad'}>{message.text}</div>}
      </div>

      <aside className="sidebar">
        <div className="editor-head">
          <strong>Karten-Editor</strong>
          <button className="ghost-btn small-btn" onClick={onExit}>Fertig</button>
        </div>

        <div className="editor-row">
          <button className="ghost-btn small-btn" onClick={undo} disabled={!past.length}>↶ Rückgängig</button>
          <button className="ghost-btn small-btn" onClick={redo} disabled={!future.length}>↷ Wieder</button>
        </div>

        <section>
          <div className="tool-chips">
            {TOOLS.map((t) => (
              <button key={t.id} className={tool === t.id ? 'tool-chip active' : 'tool-chip'} onClick={() => chooseTool(t.id)}>
                {t.label}
              </button>
            ))}
          </div>
          <p className="muted small editor-help">{TOOLS.find((t) => t.id === tool)!.help}</p>
        </section>

        {tool === 'linie' && (
          <section className="editor-card">
            <div className="line-list">
              {draft.lines.map((l, i) => (
                <button
                  key={`${l.name}-${i}`}
                  className={activeLine === i ? 'line-chip active' : 'line-chip'}
                  style={{ borderColor: TRANSPORT_COLOR[l.transport] }}
                  onClick={() => setActiveLine(i)}
                >
                  <span className="swatch" style={{ background: TRANSPORT_COLOR[l.transport] }} />
                  {l.name} <span className="muted">({l.stops.length})</span>
                </button>
              ))}
            </div>
            <div className="editor-row">
              {(['tram', 'metro', 'faehre'] as LineTransport[]).map((t) => (
                <button
                  key={t}
                  className="ghost-btn small-btn"
                  onClick={() => {
                    const r = addLine(draft, t);
                    apply(r.draft);
                    setActiveLine(r.index);
                  }}
                >
                  + {TRANSPORT_LABEL[t]}
                </button>
              ))}
            </div>
            {line && (
              <>
                <div className="small">
                  <strong>{line.name}</strong> ({TRANSPORT_LABEL[line.transport]}): {line.stops.join(' → ') || 'noch keine Halte'}
                </div>
                <div className="editor-row">
                  <button className="ghost-btn small-btn" onClick={() => apply(reverseLine(draft, activeLine!))}>Richtung umdrehen</button>
                  <button
                    className={armed === 'linie' ? 'primary danger small-btn' : 'ghost-btn small-btn'}
                    onClick={() =>
                      confirm('linie', () => {
                        apply(removeLine(draft, activeLine!));
                        setActiveLine(null);
                      })
                    }
                  >
                    {armed === 'linie' ? 'Wirklich löschen?' : 'Linie löschen'}
                  </button>
                </div>
                <p className="muted small editor-help">Neue Halte kommen ans Ende – zum Verlängern am Anfang erst umdrehen.</p>
              </>
            )}
          </section>
        )}

        {sel && (tool === 'bewegen' || tool === 'feld') && (
          <section className="editor-card">
            <div>
              <strong>Feld {sel.id}</strong> <span className="muted small">({sel.x}, {sel.y})</span>
            </div>
            <div className="small muted">
              {selConnections.filter((c) => c.transport === 'rad').length} Straßen
              {selLines.length > 0 && ` · Linien ${selLines.map((l) => l.name).join(', ')}`}
            </div>
            <div className="editor-row">
              {(['keins', 'schatten', 'detektiv'] as StartKind[]).map((k) => (
                <button
                  key={k}
                  className={startKind(draft, sel.id) === k ? 'tool-chip active' : 'tool-chip'}
                  onClick={() => apply(setStart(draft, sel.id, k))}
                >
                  {k === 'keins' ? 'Kein Start' : k === 'schatten' ? 'Schatten-Start' : 'Detektiv-Start'}
                </button>
              ))}
            </div>
            <button
              className={armed === 'feld' ? 'primary danger small-btn' : 'ghost-btn small-btn'}
              onClick={() =>
                confirm('feld', () => {
                  apply(deleteNode(draft, sel.id));
                  setSelected(null);
                })
              }
            >
              {armed === 'feld' ? 'Wirklich löschen?' : 'Feld löschen'}
            </button>
          </section>
        )}

        <section className="editor-card">
          <div className="small">
            {draft.nodes.length} Felder · {draft.streets.length} Straßen · {draft.lines.length} Linien · Starts: {draft.schattenStarts.length} Schatten /{' '}
            {draft.detectiveStarts.length} Detektive
          </div>
          {issues.length === 0 ? (
            <div className="issue ok">✓ Keine Probleme gefunden</div>
          ) : (
            <ul className="issues">
              {issues.map((i) => (
                <li key={i.text}>
                  <button
                    className={`issue ${i.level === 'fehler' ? 'bad' : 'hint'}${focusIssue?.text === i.text ? ' active' : ''}`}
                    onClick={() => setFocusIssue(focusIssue?.text === i.text ? null : i)}
                  >
                    {i.level === 'fehler' ? '✕ ' : '! '}
                    {i.text}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="editor-card">
          <button className="primary small-btn" disabled={!usable} onClick={playWithIt}>
            Zum Spielen übernehmen
          </button>
          {!usable && <p className="muted small editor-help">Erst die Fehler (✕) beheben.</p>}
          {customActive && (
            <button
              className="link-btn"
              onClick={() => {
                storeCustomMap(null);
                setCustomActive(false);
                setMessage({ text: 'Eigene Karte entfernt – es wird wieder Nebelhafen gespielt.', ok: true });
              }}
            >
              Eigene Karte nicht mehr anbieten
            </button>
          )}
          <div className="editor-row">
            <button className="ghost-btn small-btn" onClick={() => downloadJson('schattenjagd-karte.json', finalData())}>
              Exportieren
            </button>
            <button className="ghost-btn small-btn" onClick={() => fileRef.current?.click()}>
              Importieren
            </button>
            <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => importFile(e.target.files?.[0])} />
          </div>
          {import.meta.env.DEV && (
            <button className="ghost-btn small-btn" disabled={!usable} onClick={saveToProject}>
              Ins Projekt speichern (Dev)
            </button>
          )}
          <div className="editor-row">
            <button
              className={armed === 'nummern' ? 'primary danger small-btn' : 'ghost-btn small-btn'}
              onClick={() => confirm('nummern', () => apply(renumber(draft)))}
            >
              {armed === 'nummern' ? 'Nummern ändern sich!' : 'Neu nummerieren'}
            </button>
            <button
              className={armed === 'reset' ? 'primary danger small-btn' : 'ghost-btn small-btn'}
              onClick={() =>
                confirm('reset', () => {
                  apply(draftFromData(NEBELHAFEN_DATA));
                  setSelected(null);
                  setActiveLine(null);
                })
              }
            >
              {armed === 'reset' ? 'Wirklich zurücksetzen?' : 'Original laden'}
            </button>
          </div>
          <label className="small muted check">
            <input type="checkbox" checked={cityFaded} onChange={(e) => setCityFaded(e.target.checked)} /> Stadtbild abdunkeln
          </label>
        </section>
      </aside>
    </div>
  );
}
