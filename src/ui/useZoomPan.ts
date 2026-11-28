import { useCallback, useRef, useState } from 'react';
import type { PointerEvent, MouseEvent, WheelEvent } from 'react';

interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Pt {
  x: number;
  y: number;
}

const TAP_TOLERANCE = 10; // px, ab hier ist es ein Ziehen statt Tippen
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** Verschieben (1 Finger / Maus), Zoomen (2 Finger / Mausrad) für ein SVG. */
export function useZoomPan(width: number, height: number) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [vb, setVb] = useState<ViewBox>({ x: 0, y: 0, w: width, h: height });
  const pointers = useRef(new Map<number, Pt>());
  const startPt = useRef<Pt | null>(null);
  const dragged = useRef(false);

  const clamp = useCallback(
    (v: ViewBox): ViewBox => {
      const w = Math.min(width, Math.max(width / 5, v.w));
      const h = (w * height) / width;
      return {
        w,
        h,
        x: Math.min(width - w / 2, Math.max(-w / 2, v.x)),
        y: Math.min(height - h / 2, Math.max(-h / 2, v.y)),
      };
    },
    [width, height],
  );

  const toSvg = (p: Pt): Pt => {
    const ctm = svgRef.current?.getScreenCTM();
    if (!ctm) return p;
    const r = new DOMPoint(p.x, p.y).matrixTransform(ctm.inverse());
    return { x: r.x, y: r.y };
  };

  const zoomAt = (factor: number, c: Pt) =>
    setVb((v) => {
      const next = clamp({ ...v, w: v.w * factor });
      const f = next.w / v.w;
      return clamp({ w: next.w, h: next.h, x: c.x - (c.x - v.x) * f, y: c.y - (c.y - v.y) * f });
    });

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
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
      setVb((v) => clamp({ ...v, x: v.x + a.x - b.x, y: v.y + a.y - b.y }));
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

  const reset = () => setVb({ x: 0, y: 0, w: width, h: height });
  const zoomBy = (factor: number) => zoomAt(factor, { x: vb.x + vb.w / 2, y: vb.y + vb.h / 2 });

  return {
    svgRef,
    viewBox: `${vb.x} ${vb.y} ${vb.w} ${vb.h}`,
    zoomed: vb.w < width,
    reset,
    zoomBy,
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
