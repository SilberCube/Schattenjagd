import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { gunzip, isGzip } from './modelFetch';

describe('gepackte Modelle', () => {
  it('entpackt eine gzip-gepackte .glb bitgenau und three.js liest sie', async () => {
    const raw = readFileSync('public/models/hauskit.glb');
    const packed = gzipSync(raw, { level: 9 });
    expect(isGzip(new Uint8Array(packed))).toBe(true);
    expect(isGzip(new Uint8Array(raw))).toBe(false);
    expect(isGzip(new Uint8Array(packed.subarray(0, 2)))).toBe(true);
    const ab = packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.byteLength);
    const out = new Uint8Array(await gunzip(ab));
    expect(out.length).toBe(raw.length);
    expect(Buffer.from(out).equals(raw)).toBe(true);
    const gltf = await new GLTFLoader().parseAsync(out.buffer as ArrayBuffer, '');
    let meshes = 0;
    gltf.scene.traverse((o) => {
      if ((o as { isMesh?: boolean }).isMesh) meshes++;
    });
    expect(meshes).toBeGreaterThan(5);
  });
});
