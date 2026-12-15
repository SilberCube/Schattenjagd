import { memo, useEffect, useState } from 'react';
import { geoOf, mapHash } from '../game';
import type { GameMap } from '../game';
import { COLORS, generateCitySvg } from './cityGenerator';
import { cityLabels } from './cityDecor';

/** Kartenstil „Modellstadt“: klare, natürliche Farben wie in der 3D-Stadt (kein Papier, keine Tusche) */
const MAP_LIGHT = '#fbfaf7';
const MAP_WATER = '#d7ecf8';
const MAP_FRAME = '#2f3a42';
const MAP_TEXT = '#2a3238';

/** Auflösungsfaktor des vorgerenderten Hintergrunds (Kartenpixel → Bildpixel). */
const RASTER_SCALE = 3;
/** Bei Änderungen am Stadtbild erhöhen, damit gespeicherte Bilder ersetzt werden. */
const CITY_VERSION = 'v6-2';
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
            <rect width={width} height={height} fill={COLORS.ground} />
            <text x={width / 2} y={height / 2 - 80} textAnchor="middle" fontSize={22} fill="#6b737a" fontFamily="Georgia, serif">
              Stadtplan wird gezeichnet …
            </text>
          </>
        )}

        {/* Kompass */}
        <g transform={`translate(${compass.x} ${compass.y})`}>
          <circle r={26} fill={MAP_LIGHT} fillOpacity={0.92} stroke={MAP_FRAME} strokeWidth={1.5} />
          <circle r={20} fill="none" stroke="#b9c1c7" strokeWidth={0.8} />
          <path d="M0 -22 L6 0 L0 22 L-6 0 Z" fill={MAP_FRAME} />
          <path d="M-22 0 L0 -4 L22 0 L0 4 Z" fill="#9aa5ad" />
          <path d="M0 -22 L6 0 L-6 0 Z" fill="#d1453b" />
          <text y={-30} textAnchor="middle" fontSize={11} fontWeight={700} fill={MAP_FRAME} fontFamily="Georgia, serif" style={{ paintOrder: 'stroke', stroke: MAP_LIGHT, strokeWidth: 3 }}>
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
          fill={MAP_TEXT}
          fontFamily="Georgia, 'Times New Roman', serif"
          transform={title.rotate ? `rotate(${title.rotate} ${title.x} ${title.y})` : undefined}
          style={{ paintOrder: 'stroke', stroke: MAP_LIGHT, strokeWidth: 5 }}
        >
          {geo.name.toUpperCase()}
        </text>
        {/* Maßstab */}
        <g transform={`translate(18 ${height - 18})`}>
          <rect width={60} height={5} fill={MAP_LIGHT} stroke={MAP_FRAME} strokeWidth={1} />
          <rect width={30} height={5} fill={MAP_FRAME} />
          <text x={0} y={-4} fontSize={8} fill={MAP_FRAME} fontFamily="Georgia, serif">
            0
          </text>
          <text x={60} y={-4} fontSize={8} fill={MAP_FRAME} textAnchor="middle" fontFamily="Georgia, serif">
            500 m
          </text>
        </g>
      </g>
      <rect width={width} height={height} rx={14} fill="none" stroke={MAP_FRAME} strokeWidth={3} />
      <rect x={3} y={3} width={width - 6} height={height - 6} rx={11} fill="none" stroke="#ffffff" strokeWidth={1} opacity={0.55} />
    </g>
  );
});

const LABEL_STYLE = {
  district: { fill: '#34404a', weight: 700, spacing: 4, italic: false, halo: MAP_LIGHT },
  water: { fill: '#1d5477', weight: 500, spacing: 3, italic: true, halo: MAP_WATER },
  park: { fill: '#2f5d22', weight: 600, spacing: 0.5, italic: true, halo: '#e6f3d6' },
  landmark: { fill: MAP_TEXT, weight: 700, spacing: 0.5, italic: false, halo: MAP_LIGHT },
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
            opacity={l.kind === 'district' ? 0.92 : 1}
            style={{ paintOrder: 'stroke', stroke: s.halo, strokeWidth: l.size > 10 ? 4 : 3, strokeLinejoin: 'round' }}
          >
            {l.text}
          </text>
        );
      })}
    </g>
  );
});
