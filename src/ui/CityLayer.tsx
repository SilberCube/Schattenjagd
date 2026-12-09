import { memo, useEffect, useState } from 'react';
import { geoOf, mapHash } from '../game';
import type { GameMap } from '../game';
import { COLORS, generateCitySvg } from './cityGenerator';
import { cityLabels } from './cityDecor';
import { inkHex, inkify } from './inkStyle';

/** Tusche-Töne für Vektor-Teile über dem Stadtbild */
const INK_PAPER = inkHex('#f7f2e6');
const INK_WATER = inkHex(COLORS.water);

/** Auflösungsfaktor des vorgerenderten Hintergrunds (Kartenpixel → Bildpixel). */
const RASTER_SCALE = 3;
/** Bei Änderungen am Stadtbild erhöhen, damit gespeicherte Bilder ersetzt werden. */
const CITY_VERSION = 'v4-2';
const CACHE_NAME = 'schattenjagd-stadtbild';

const memo_ = new Map<string, Promise<string>>();

/**
 * Rendert den Stadtplan einmal in ein Bild. Tausende Gebäude als Vektorgrafik würden das
 * Verschieben/Zoomen auf dem Tablet ruckeln lassen – als Bild ist es flüssig.
 * Das fertige Bild wird im Gerät gespeichert, damit spätere Starts sofort gehen.
 * Fällt auf das SVG selbst zurück, wenn das Rastern scheitert.
 */
function renderCityImage(map: GameMap): Promise<string> {
  // Inhalt der Karte im Schlüssel: bearbeitete Karten bekommen ihr eigenes Bild.
  const key = `${CITY_VERSION}-${map.city ?? 'nebelhafen'}-${map.width}x${map.height}-${mapHash({ nodes: map.nodes, edges: map.edges, lines: map.lines ?? [], anchors: {}, schattenStarts: [], detectiveStarts: [] })}`;
  const hit = memo_.get(key);
  if (hit) return hit;
  const cacheUrl = `/__stadtbild/${key}.png`;
  const job = (async () => {
    try {
      const cache = 'caches' in self ? await caches.open(CACHE_NAME) : null;
      const stored = await cache?.match(cacheUrl);
      if (stored) return URL.createObjectURL(await stored.blob());
    } catch {
      // kein Cache verfügbar – neu rendern
    }
    const svg = generateCitySvg(map);
    const svgUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    try {
      const img = new Image();
      img.decoding = 'async';
      img.src = svgUrl;
      await img.decode();
      const canvas = document.createElement('canvas');
      // iPads zeichnen keine Leinwand über ~16,7 Mio. Pixel: große eigene Karten etwas gröber
      const scale = Math.min(RASTER_SCALE, Math.sqrt(16e6 / (map.width * map.height)));
      canvas.width = Math.round(map.width * scale);
      canvas.height = Math.round(map.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) return svgUrl;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      // Stil „Tuschekarte“: Sepia auf altem Papier
      const px = ctx.getImageData(0, 0, canvas.width, canvas.height);
      inkify(px);
      ctx.putImageData(px, 0, 0);
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
      if (!blob) return svgUrl;
      URL.revokeObjectURL(svgUrl);
      try {
        const cache = await caches.open(CACHE_NAME);
        // Nur die letzten Bilder dieser Version behalten (Nebelhafen + eigene Karten)
        const keys = await cache.keys();
        const old = keys.filter((r) => !r.url.includes(`/${CITY_VERSION}-`));
        const mine = keys.filter((r) => r.url.includes(`/${CITY_VERSION}-`) && !r.url.endsWith(`${key}.png`));
        for (const req of [...old, ...mine.slice(0, Math.max(0, mine.length - 2))]) await cache.delete(req);
        await cache.put(cacheUrl, new Response(blob, { headers: { 'Content-Type': 'image/png' } }));
      } catch {
        // Speichern optional
      }
      return URL.createObjectURL(blob);
    } catch {
      return svgUrl;
    }
  })();
  memo_.set(key, job);
  return job;
}

/** Hintergrund des Stadtplans (Bild) plus Rahmen, Kompass und Titel. */
export const CityLayer = memo(function CityLayer({ map }: { map: GameMap }) {
  const { width, height } = map;
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    renderCityImage(map).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [map]);

  const geo = geoOf(map);
  const { compass, title } = geo;
  return (
    <g className="city" pointerEvents="none">
      <defs>
        <clipPath id="map-clip">
          <rect width={width} height={height} rx={14} />
        </clipPath>
      </defs>
      <g clipPath="url(#map-clip)">
        {url ? (
          <image href={url} x={0} y={0} width={width} height={height} preserveAspectRatio="none" />
        ) : (
          <>
            <rect width={width} height={height} fill={INK_PAPER} />
            <text x={width / 2} y={height / 2 - 80} textAnchor="middle" fontSize={22} fill="#8a7d63" fontFamily="Georgia, serif">
              Stadtplan wird gezeichnet …
            </text>
          </>
        )}

        {/* Kompass */}
        <g transform={`translate(${compass.x} ${compass.y})`}>
          <circle r={26} fill="#f3ecda" stroke="#7a6a4e" strokeWidth={1.5} />
          <circle r={20} fill="none" stroke="#b8a886" strokeWidth={0.8} />
          <path d="M0 -22 L6 0 L0 22 L-6 0 Z" fill="#7a6a4e" />
          <path d="M-22 0 L0 -4 L22 0 L0 4 Z" fill="#b8a886" />
          <path d="M0 -22 L6 0 L-6 0 Z" fill="#c0392b" />
          <text y={-30} textAnchor="middle" fontSize={11} fontWeight={700} fill="#7a6a4e" fontFamily="Georgia, serif">
            N
          </text>
        </g>
        <text
          x={title.x}
          y={title.y}
          fontSize={title.size}
          fontWeight={700}
          letterSpacing={7}
          textAnchor="middle"
          fill="#3e4a44"
          fontFamily="Georgia, 'Times New Roman', serif"
          transform={title.rotate ? `rotate(${title.rotate} ${title.x} ${title.y})` : undefined}
          style={{ paintOrder: 'stroke', stroke: INK_WATER, strokeWidth: 4 }}
        >
          {geo.name.toUpperCase()}
        </text>
        {/* Maßstab */}
        <g transform={`translate(18 ${height - 18})`}>
          <rect width={60} height={5} fill="#fffdf4" stroke="#5c4f38" strokeWidth={1} />
          <rect width={30} height={5} fill="#5c4f38" />
          <text x={0} y={-4} fontSize={8} fill="#5c4f38" fontFamily="Georgia, serif">
            0
          </text>
          <text x={60} y={-4} fontSize={8} fill="#5c4f38" textAnchor="middle" fontFamily="Georgia, serif">
            500 m
          </text>
        </g>
      </g>
      <rect width={width} height={height} rx={14} fill="none" stroke="#5c4f38" strokeWidth={3} />
      <rect x={5} y={5} width={width - 10} height={height - 10} rx={10} fill="none" stroke="#5c4f38" strokeWidth={0.8} opacity={0.6} />
    </g>
  );
});

const LABEL_STYLE = {
  district: { fill: '#5c4428', weight: 700, spacing: 4, italic: false, halo: INK_PAPER },
  water: { fill: '#34423d', weight: 500, spacing: 3, italic: true, halo: INK_WATER },
  park: { fill: '#4a4426', weight: 600, spacing: 0.5, italic: true, halo: inkHex('#c4dda6') },
  landmark: { fill: '#3f2e1c', weight: 700, spacing: 0.5, italic: false, halo: INK_PAPER },
} as const;

/** Beschriftungen (Viertel, Wasser, Parks, Wahrzeichen) – über den Straßen, unter den Haltestellen. */
export const CityLabels = memo(function CityLabels({ map }: { map: GameMap }) {
  return (
    <g className="city-labels" pointerEvents="none" fontFamily="Georgia, 'Times New Roman', serif">
      {cityLabels(geoOf(map)).map((l, i) => {
        const s = LABEL_STYLE[l.kind];
        return (
          <text
            key={i}
            x={l.x}
            y={l.y}
            fontSize={l.size}
            textAnchor="middle"
            dominantBaseline="middle"
            transform={l.rotate ? `rotate(${l.rotate.toFixed(1)} ${l.x} ${l.y})` : undefined}
            fill={s.fill}
            fontStyle={s.italic ? 'italic' : undefined}
            fontWeight={s.weight}
            letterSpacing={s.spacing}
            opacity={l.kind === 'district' ? 0.85 : 1}
            style={{ paintOrder: 'stroke', stroke: s.halo, strokeWidth: l.size > 10 ? 4 : 3, strokeLinejoin: 'round' }}
          >
            {l.text}
          </text>
        );
      })}
    </g>
  );
});
