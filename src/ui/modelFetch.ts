/**
 * Lädt Blender-Modelle (public/models/*.glb) für die Modellstadt und zählt mit, wie viele noch
 * unterwegs sind (Ladebalken in Board3D). Beim Build werden die Dateien gzip-gepackt
 * (vite.config.ts, modelGzip) – Cloudflare liefert .glb sonst unkomprimiert aus, so sind es
 * statt 3,5 MB nur noch gut 0,6 MB. Hier wird gepackter Inhalt am Kopf (1f 8b) erkannt und im
 * Browser entpackt; ungepackte Dateien (Entwicklungsserver) gehen unverändert durch.
 */
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

const loader = new GLTFLoader();

export interface ModelProgress {
  /** angefangene Ladevorgänge seit dem letzten vollständigen Abschluss */
  total: number;
  /** davon fertig (auch fehlgeschlagene zählen als fertig) */
  done: number;
}

let progress: ModelProgress = { total: 0, done: 0 };
const listeners = new Set<(p: ModelProgress) => void>();

function emit() {
  for (const l of listeners) l(progress);
}

/** Meldet Fortschritt (sofort einmal mit dem aktuellen Stand); gibt die Abmeldung zurück. */
export function onModelProgress(fn: (p: ModelProgress) => void): () => void {
  listeners.add(fn);
  fn(progress);
  return () => listeners.delete(fn);
}

export function isGzip(b: Uint8Array): boolean {
  return b.length >= 2 && b[0] === 0x1f && b[1] === 0x8b;
}

export async function gunzip(data: ArrayBuffer): Promise<ArrayBuffer> {
  if (typeof DecompressionStream !== 'undefined') {
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).arrayBuffer();
  }
  // ältere Browser: kleiner Entpacker aus three.js
  const { gunzipSync } = await import('three/examples/jsm/libs/fflate.module.js');
  const out = gunzipSync(new Uint8Array(data));
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer;
}

/** Lädt public/models/<name>.glb (gepackt oder nicht) */
export function loadGlb(name: string): Promise<GLTF> {
  if (progress.done >= progress.total) progress = { total: 0, done: 0 };
  progress = { ...progress, total: progress.total + 1 };
  emit();
  const url = `${import.meta.env.BASE_URL}models/${name}.glb`;
  return fetch(url)
    .then((res) => {
      if (!res.ok) throw new Error(`Modell fehlt: ${name} (${res.status})`);
      return res.arrayBuffer();
    })
    .then((buf) => (isGzip(new Uint8Array(buf, 0, Math.min(2, buf.byteLength))) ? gunzip(buf) : buf))
    .then((buf) => loader.parseAsync(buf, `${import.meta.env.BASE_URL}models/`))
    .finally(() => {
      progress = { ...progress, done: progress.done + 1 };
      emit();
    });
}
