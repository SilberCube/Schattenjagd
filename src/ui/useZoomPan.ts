import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent, MouseEvent, WheelEvent } from 'react';

interface View {
  /** Mittelpunkt des sichtbaren Ausschnitts in Kartenkoordinaten */
  cx: number;
  cy: number;
  /** Zoomstufe: 1 = ganze Karte passt hinein */
  s: number;
}
interface Pt {
  x: number;
  y: number;
}

const TAP_TOLERANCE = 10; // px, ab hier ist es ein Ziehen statt Tippen
const MAX_ZOOM = 8;
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Verschieben (1 Finger / Maus), Zoomen (2 Finger / Mausrad) für ein SVG.
 * Der Ausschnitt übernimmt das Seitenverhältnis des Bildschirmbereichs – so füllt die Karte
 * beim Hineinzoomen auch hochkant am Handy die ganze Fläche statt nur einen schmalen Streifen.
 */
export function useZoomPan(width: number, mapHeight: number, padTop = 0) {
  // Sichtbarer Bereich reicht `padTop` über die Karte hinaus: dort ist Platz für Figuren am oberen Rand
  const top = -padTop;
  const height = mapHeight + padTop;
  const midY = top + height / 2;
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: width, h: height });
  const [view, setView] = useState<View>({ cx: width / 2, cy: midY, s: 1 });
  const pointers = useRef(new Map<number, Pt>());
  const startPt = useRef<Pt | null>(null);
  const dragged = useRef(false);
  /** Laufender Kameraschwenk (requestAnimationFrame) – jede Berührung bricht ihn ab */
  const anim = useRef<number | null>(null);
  const stopAnim = () => {
    if (anim.current !== null) cancelAnimationFrame(anim.current);
    anim.current = null;
  };
  useEffect(() => stopAnim, []);

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) setSize({ w: r.width, h: r.height });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /** Kartenmaß des Ausschnitts bei Zoomstufe s */
  const dims = useCallback(
    (s: number) => {
      const k = Math.max(width / size.w, height / size.h); // Karteneinheiten pro Pixel bei s = 1
      return { w: (size.w * k) / s, h: (size.h * k) / s };
    },
    [width, height, size],
  );

  /** Zoom begrenzen und den Ausschnitt auf der Karte halten (kleinere Seite mittig). */
  const clamp = useCallback(
    (v: View): View => {
      const s = Math.min(MAX_ZOOM, Math.max(1, v.s));
      const { w, h } = dims(s);
      const fit = (c: number, view: number, start: number, total: number) =>
        view >= total ? start + total / 2 : Math.min(start + total - view / 2, Math.max(start + view / 2, c));
      return { s, cx: fit(v.cx, w, 0, width), cy: fit(v.cy, h, top, height) };
    },
    [dims, width, height, top],
  );

  const toSvg = (p: Pt): Pt => {
    const ctm = svgRef.current?.getScreenCTM();
    if (!ctm) return p;
    const r = new DOMPoint(p.x, p.y).matrixTransform(ctm.inverse());
    return { x: r.x, y: r.y };
  };

  /** factor > 1 zoomt heraus (wie bisher: Ausschnitt wird größer) */
  const zoomAt = (factor: number, c: Pt) =>
    setView((v) => {
      const s = Math.min(MAX_ZOOM, Math.max(1, v.s / factor));
      const f = v.s / s;
      return clamp({ s, cx: c.x - (c.x - v.cx) * f, cy: c.y - (c.y - v.cy) * f });
    });

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    stopAnim();
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) {
      startPt.current = { x: e.clientX, y: e.clientY };
      dragged.current = false;
    }
  };

  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const cur = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, cur);

    if (pointers.current.size === 1) {
      if (startPt.current && dist(startPt.current, cur) > TAP_TOLERANCE) dragged.current = true;
      if (!dragged.current) return;
      const a = toSvg(prev);
      const b = toSvg(cur);
      setView((v) => clamp({ ...v, cx: v.cx + a.x - b.x, cy: v.cy + a.y - b.y }));
    } else if (pointers.current.size === 2) {
      dragged.current = true;
      const other = [...pointers.current.entries()].find(([id]) => id !== e.pointerId)![1];
      const before = dist(prev, other);
      const after = dist(cur, other);
      if (before > 0 && after > 0) {
        zoomAt(before / after, toSvg({ x: (cur.x + other.x) / 2, y: (cur.y + other.y) / 2 }));
      }
    }
  };

  const onPointerEnd = (e: PointerEvent<SVGSVGElement>) => {
    pointers.current.delete(e.pointerId);
  };

  const onWheel = (e: WheelEvent<SVGSVGElement>) => {
    stopAnim();
    zoomAt(e.deltaY > 0 ? 1.15 : 1 / 1.15, toSvg({ x: e.clientX, y: e.clientY }));
  };

  /** Klicks nach einem Ziehen/Zoomen nicht als Tippen auf ein Feld werten. */
  const onClickCapture = (e: MouseEvent<SVGSVGElement>) => {
    if (dragged.current) {
      e.stopPropagation();
      e.preventDefault();
      dragged.current = false;
    }
  };

  const shown = clamp(view);
  const { w, h } = dims(shown.s);
  const reset = () => {
    stopAnim();
    setView({ cx: width / 2, cy: midY, s: 1 });
  };
  const zoomBy = (factor: number) => zoomAt(factor, { x: shown.cx, y: shown.cy });

  /**
   * Sanft auf Punkte schwenken: alle Punkte (plus Rand) sollen sichtbar sein, gezoomt wird mindestens
   * auf `minZoom`, höchstens auf `maxZoom`. Passt nicht alles hinein, kommt der erste Punkt in die Mitte.
   * Danach ist alles wie vorher – man kann frei verschieben und herauszoomen.
   */
  const focusOn = (points: Pt[], opts: { margin?: number; minZoom?: number; maxZoom?: number } = {}) => {
    if (points.length === 0) return;
    const { margin = 110, minZoom = 1.4, maxZoom = 2.4 } = opts;
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const x0 = Math.min(...xs) - margin;
    const x1 = Math.max(...xs) + margin;
    const y0 = Math.min(...ys) - margin;
    const y1 = Math.max(...ys) + margin;
    const full = dims(1);
    const fitZoom = Math.min(full.w / (x1 - x0), full.h / (y1 - y0));
    const s = Math.min(maxZoom, Math.max(minZoom, fitZoom));
    const fits = fitZoom >= s;
    const goal = clamp({ s, cx: fits ? (x0 + x1) / 2 : points[0].x, cy: fits ? (y0 + y1) / 2 : points[0].y });

    stopAnim();
    const from = clamp(view);
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setView(goal);
      return;
    }
    const t0 = performance.now();
    const dur = 650;
    const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / dur);
      const k = ease(t);
      // Zoom logarithmisch mischen, dann wirkt der Schwenk gleichmäßig
      const sk = from.s * (goal.s / from.s) ** k;
      setView(clamp({ s: sk, cx: from.cx + (goal.cx - from.cx) * k, cy: from.cy + (goal.cy - from.cy) * k }));
      anim.current = t < 1 ? requestAnimationFrame(step) : null;
    };
    anim.current = requestAnimationFrame(step);
  };

  return {
    svgRef,
    viewBox: `${shown.cx - w / 2} ${shown.cy - h / 2} ${w} ${h}`,
    zoomed: shown.s > 1,
    reset,
    zoomBy,
    focusOn,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: onPointerEnd,
      onPointerCancel: onPointerEnd,
      onPointerLeave: onPointerEnd,
      onWheel,
      onClickCapture,
    },
  };
}
