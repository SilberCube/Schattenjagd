/**
 * Die Städte des Spiels: Geografie je Stadt nachschlagen.
 * Läuft auch unter Node (npm run map), daher Imports mit .ts-Endung.
 */
import { NEBELHAFEN_GEO } from './geography.ts';
import type { CityGeo } from './geography.ts';
import { FELSENBURG_GEO } from './city/felsenburg.ts';
import { NEBELINSEL_GEO } from './city/nebelinsel.ts';
import type { CityId } from './types.ts';

export const CITY_GEOS: Record<CityId, CityGeo> = {
  nebelhafen: NEBELHAFEN_GEO,
  nebelinsel: NEBELINSEL_GEO,
  felsenburg: FELSENBURG_GEO,
};

export const CITY_IDS = Object.keys(CITY_GEOS) as CityId[];

export function isCityId(v: unknown): v is CityId {
  return typeof v === 'string' && v in CITY_GEOS;
}

export function cityGeo(id: CityId | undefined): CityGeo {
  return CITY_GEOS[id ?? 'nebelhafen'] ?? NEBELHAFEN_GEO;
}

/** Geografie einer Spielkarte (ältere Karten ohne `city` sind Nebelhafen). */
export function geoOf(map: { city?: CityId }): CityGeo {
  return cityGeo(map.city);
}

/** Stadt anhand des Kartennamens (für Daten ohne `city`). */
export function cityIdFromName(name: string): CityId | undefined {
  return CITY_IDS.find((id) => CITY_GEOS[id].name === name);
}
