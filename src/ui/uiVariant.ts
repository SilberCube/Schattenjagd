/**
 * Gestaltungsvarianten der Oberfläche (zum Vergleichen am Tablet). Die Wahl steht als data-ui am
 * <html>-Element, damit auch das Spiel (Knöpfe, Karten, Seitenleiste) die runderen Formen bekommt.
 *   klassisch – die bisherige hochkant stehende Akte
 *   a – aufgeschlagene Akte quer: links Titel und Kartenfotos, rechts das Einsatzblatt
 *   b – Schreibtisch: Titel und drei Polaroids oben, darunter ein breiter Einsatzbogen in drei Spalten
 *   c – Dossier: großes Foto der gewählten Stadt links, schlanke Spalte mit allen Einstellungen rechts
 */
export type UiVariant = 'klassisch' | 'a' | 'b' | 'c';

export const UI_VARIANTS: { id: UiVariant; label: string }[] = [
  { id: 'a', label: 'A' },
  { id: 'b', label: 'B' },
  { id: 'c', label: 'C' },
  { id: 'klassisch', label: 'Alt' },
];

const KEY = 'schattenjagd.ui';

export function loadUiVariant(): UiVariant {
  try {
    const v = localStorage.getItem(KEY);
    if (v && UI_VARIANTS.some((x) => x.id === v)) return v as UiVariant;
  } catch {
    // ohne Speicher: Standard
  }
  return 'a';
}

export function applyUiVariant(v: UiVariant) {
  document.documentElement.dataset.ui = v;
  try {
    localStorage.setItem(KEY, v);
  } catch {
    // egal
  }
}
