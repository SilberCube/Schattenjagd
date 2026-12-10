/**
 * Lädt eine Blender-Sammeldatei (public/models/<datei>.glb), in der jedes Objekt eine Form ist
 * (Bäume, Fensterrahmen …), und gibt die Formen nach Objektnamen zurück. Die Eckfarben werden
 * dabei in den Tuschestil der Stadt umgerechnet – reines Weiß bleibt weiß (das wird später je
 * Instanz eingefärbt, z. B. mit der Dachfarbe).
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { inkHex } from './inkStyle';

const loader = new GLTFLoader();
const cache = new Map<string, Promise<Map<string, THREE.BufferGeometry>>>();

export function loadShapes(file: string, inkHint = 0.4): Promise<Map<string, THREE.BufferGeometry>> {
  const key = `${file}:${inkHint}`;
  let p = cache.get(key);
  if (!p) {
    p = loader.loadAsync(`${import.meta.env.BASE_URL}models/${file}.glb`).then((gltf) => {
      const out = new Map<string, THREE.BufferGeometry>();
      const ink = new Map<string, THREE.Color>();
      const c = new THREE.Color();
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const geo = mesh.geometry.clone();
        geo.applyMatrix4(mesh.matrixWorld);
        const col = geo.getAttribute('color') as THREE.BufferAttribute | undefined;
        if (col) {
          // Eckfarben sind linear gespeichert – erst nach sRGB, dann Tusche, dann zurück
          const rgb = new Float32Array(col.count * 3);
          for (let i = 0; i < col.count; i++) {
            c.setRGB(col.getX(i), col.getY(i), col.getZ(i), THREE.LinearSRGBColorSpace);
            const hex = '#' + c.getHexString(THREE.SRGBColorSpace);
            let t = ink.get(hex);
            if (!t) {
              t = hex === '#ffffff' ? new THREE.Color(1, 1, 1) : new THREE.Color(inkHex(hex, inkHint));
              ink.set(hex, t);
            }
            rgb[i * 3] = t.r;
            rgb[i * 3 + 1] = t.g;
            rgb[i * 3 + 2] = t.b;
          }
          geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
        }
        out.set(o.name, geo);
      });
      return out;
    });
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}
