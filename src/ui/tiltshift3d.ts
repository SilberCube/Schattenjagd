/**
 * Miniatur-Look („Tilt-Shift“): die Mitte des Bildes bleibt scharf, nach oben und unten wird es
 * weich – wie auf Fotos echter Modelleisenbahnen. Nur ein Schalter für die Optik.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/** Breite des scharfen Streifens um die Mitte (Anteil der Bildhöhe, je Seite) */
const BAND = 0.2;
/** Unschärfe am Bildrand in Pixeln (je Abtastschritt) */
const STRENGTH = 1.6;

function blurShader(horizontal: boolean) {
  return {
    uniforms: {
      tDiffuse: { value: null as THREE.Texture | null },
      step: { value: 1 / 1024 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform float step;
      varying vec2 vUv;
      void main() {
        // 0 im scharfen Streifen, 1 am oberen und unteren Rand
        float k = smoothstep(0.0, 0.5 - ${BAND.toFixed(2)}, abs(vUv.y - 0.5) - ${BAND.toFixed(2)});
        vec2 d = ${horizontal ? 'vec2(step, 0.0)' : 'vec2(0.0, step)'} * k;
        vec4 sum = texture2D(tDiffuse, vUv) * 0.1633;
        sum += (texture2D(tDiffuse, vUv - d) + texture2D(tDiffuse, vUv + d)) * 0.1531;
        sum += (texture2D(tDiffuse, vUv - 2.0 * d) + texture2D(tDiffuse, vUv + 2.0 * d)) * 0.12245;
        sum += (texture2D(tDiffuse, vUv - 3.0 * d) + texture2D(tDiffuse, vUv + 3.0 * d)) * 0.0918;
        sum += (texture2D(tDiffuse, vUv - 4.0 * d) + texture2D(tDiffuse, vUv + 4.0 * d)) * 0.051;
        gl_FragColor = sum;
      }`,
  };
}

export class TiltShift {
  private composer: EffectComposer;
  private h: ShaderPass;
  private v: ShaderPass;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    // eigene Kantenglättung im Zwischenbild (sonst wären die Kanten mit Effekt treppig)
    const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, target);
    this.composer.addPass(new RenderPass(scene, camera));
    this.h = new ShaderPass(blurShader(true));
    this.v = new ShaderPass(blurShader(false));
    this.composer.addPass(this.h);
    this.composer.addPass(this.v);
    this.composer.addPass(new OutputPass());
    this.setSize(renderer);
  }

  setSize(renderer: THREE.WebGLRenderer) {
    const css = renderer.getSize(new THREE.Vector2());
    const px = renderer.getPixelRatio();
    this.composer.setPixelRatio(px);
    this.composer.setSize(css.x, css.y);
    this.h.uniforms.step.value = STRENGTH / (css.x * px);
    this.v.uniforms.step.value = STRENGTH / (css.y * px);
  }

  render() {
    this.composer.render();
  }

  dispose() {
    this.composer.dispose();
  }
}
