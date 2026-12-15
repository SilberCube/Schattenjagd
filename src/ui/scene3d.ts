/**
 * Die lebendige 3D-Szene: Modellstadt, Haltestellenschilder, Spielfiguren, Ziele, Kamera.
 * Rein imperativ (Three.js); Board3D reicht nach jedem Rendern den Spielstand per update() herein.
 *
 * Kamera („Variante B"): Zu Beginn jedes Zuges fliegt sie hinter die Figur am Zug, mit Blick auf
 * die möglichen Ziele; fährt eine Figur, folgt sie ihr. Ziehen, Drehen und Zoomen geht jederzeit.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { sunAt } from './sunPath3d';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { UNKNOWN, activeBlocks, geoOf } from '../game';
import type { GameMap, GameState, MapNode } from '../game';
import type { SchattenDisplay } from './Board';
import { buildCity3D } from './city3d';
import { setGroundDetail } from './ground3d';
import type { City3D } from './city3d';
import { skyAt } from './daytime';
import { TRANSPORT_HEX, playerColor } from './theme';
import { Mist } from './mist3d';
import { METRO_HALF, Routes, Traffic, VehicleKit, dampAngle, headingAlong, pointAt, poseTrain, poseTram } from './vehicles3d';
import type { RideKind } from './vehicles3d';
import { heightOf } from './terrain3d';
import { CityLife } from './life3d';
import { accentColor, figureFor, figureGeometries, hatColor } from './figures3d';
import { marketLights, snowifyCity } from './snow3d';
import { cloudifyCity, setCloudDetail, tickClouds } from './clouds3d';
import { Birds } from './birds3d';
import { windAt } from './life3d';
import { cardSeason } from './treeCards';
import { TiltShift } from './tiltshift3d';
import { cityBell, setCityMix } from './sound';
import { QualityGovernor } from './quality3d';
import type { Quality } from './quality3d';
import { Weather, rainPlan } from './weather3d';
import type { HeightFn } from './terrain3d';

export interface SceneProps {
  view: GameState;
  schatten: SchattenDisplay;
  ghostRound?: number | null;
  activeIndex: number | null;
  targets: number[];
  selected: number | null;
  route?: number[];
  hour?: number;
  /** Ein Umschlag/Hinweis liegt über dem Spiel – keine Kamerafahrten */
  paused: boolean;
  /** Kamera folgt der Figur am Zug (Einstellung „Karte folgt") */
  follow: boolean;
  /**
   * Letzter bekannter Ort des Schattens. Ändert sich `key`, ist er neu aufgetaucht: Die Kamera
   * fährt hin, ein Scheinwerfer erfasst ihn – sobald `show` gilt (also nicht in seiner eigenen Sicht).
   */
  spotlight?: { node: number; key: string; show: boolean } | null;
}

/** Höhe des kurzen Haltestellenmasts (Figur ≈ 33): das Schild sitzt obendrauf. */
const POLE_H = 14;
/** Mast steht etwas neben der Feldmitte, damit die Figur frei steht. */
const POLE_DX = -10;
const POLE_DZ = -6;
/** Schildhöhe auf dem Bildschirm (CSS-Pixel) – von weit weg wächst das Schild bis dahin mit. */
const SIGN_PX = 21;
/** Grenzen für den Maßstab (Welteinheiten je Texturpunkt): nah klein, weit weg nicht riesig. */
const SIGN_MIN = 0.3;
const SIGN_MAX = 3;
const SCHATTEN_RED = '#ff2e4d';

interface Flight {
  fromT: THREE.Vector3;
  toT: THREE.Vector3;
  fromP: THREE.Vector3;
  toP: THREE.Vector3;
  fromF: number;
  toF: number;
  start: number;
  dur: number;
}

/** Abstand der Sonne vom Blickpunkt (Richtung wandert mit der Uhrzeit, siehe sunPath3d.ts) */
const SUN_DIST = 1160;
/** Sonnenfarbe mittags und bei tiefer Sonne; Himmels- und Bodenlicht (kühl von oben, warm-erdig von unten) */
const SUN_NOON = new THREE.Color('#fff3dc');
const SUN_LOW = new THREE.Color('#ffb066');
/** Himmelslicht bei tiefer Sonne: warmer Abendhimmel statt kühlem Mittagsblau */
const SKY_LOW = new THREE.Color('#f2d9c0');
const SKY_LIGHT = '#e9eef8';
const GROUND_LIGHT = '#665640';
/** Stufen, in denen der Schattenausschnitt wächst oder schrumpft. */
const SHADOW_STEP = 1.25;

/** Bildwinkel schräg von oben bzw. in der Draufsicht (eng → kaum Perspektive, wirkt wie der Stadtplan). */
const FOV_3D = 42;
const FOV_TOP = 10;
const TAN_TOP = Math.tan(((FOV_TOP / 2) * Math.PI) / 180);

interface Walk {
  pts: THREE.Vector3[];
  cum: number[];
  start: number;
  dur: number;
  kind: RideKind;
  /** Fähre: Wegstrecke (von, bis), auf der das Boot fährt – davor und danach geht die Figur zu Fuß */
  board?: [number, number];
  /** Blickrichtung des Fahrzeugs (gedämpft) und Zeit des letzten Bildes */
  yaw: number;
  last: number;
}

/** Auftauchen des Schattens: Scheinwerfer auf das Feld, die Gestalt wächst aus dem Boden. */
interface Spot {
  node: number;
  start: number;
}
/** Dauer der Auftauch-Szene (ms) nach der Kamerafahrt */
const SPOT_MS = 3600;

interface Piece {
  group: THREE.Group;
  body: THREE.Group;
  solid: THREE.Material[];
  ghost: THREE.Material;
  ring: THREE.Mesh;
  label: THREE.Sprite;
  labelText: string;
  key: string | null;
  walk: Walk | null;
  isGhost: boolean;
  /** Fahrzeuge, in denen die Figur mitfährt (bei Bedarf gebaut) */
  rides: Partial<Record<RideKind, THREE.Group>>;
  /** Nebelschleier unter dem Schemen des Schattens */
  mist: THREE.Sprite | null;
  /** Lichthof in Spielerfarbe – nachts sieht man die Figur so von Weitem */
  halo: THREE.Sprite;
  /** Grundfarbe für das Leuchten bei Nacht */
  glowColor: THREE.Color;
}

interface NodeObj {
  node: MapNode;
  sign: THREE.Sprite;
  /** Schildgröße in Texturpunkten (wird je Bild auf die Entfernung umgerechnet) */
  signW: number;
  signH: number;
  /** Vergrößerung als Ziel bzw. Auswahl */
  signK: number;
  /** Steht eine sichtbare Figur auf dem Feld? (Draufsicht: Schild rückt nach Norden) */
  occupied: boolean;
  target: THREE.Mesh;
  glow: THREE.Sprite;
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Leinwand → Textur (sRGB, mit Mipmaps) */
function canvasTexture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * Textur für Schrift (Schilder, Plaketten): hoch aufgelöst, damit sie nah dran scharf bleibt.
 * Verkleinert nimmt die Grafikkarte die jeweils passende Mipmap-Stufe statt zwei Stufen zu
 * mischen – das Mischen macht kleine Schrift weich.
 */
function textTexture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = canvasTexture(c);
  t.minFilter = THREE.LinearMipmapNearestFilter;
  return t;
}

/** Haltestellenschild wie im Stadtplan: emailliertes Nummernschild mit Linienbändern. */
function signTexture(id: number, types: Set<string>): { tex: THREE.CanvasTexture; w: number; h: number } {
  const digits = String(id).length;
  const w = digits === 1 ? 22 : digits === 2 ? 27 : 33;
  const tram = types.has('tram');
  const metro = types.has('metro');
  const band = tram || metro ? 6 : 0;
  const h = 19 + band;
  const k = 8;
  const pad = 2;
  const c = document.createElement('canvas');
  c.width = (w + pad * 2) * k;
  c.height = (h + pad * 2) * k;
  const g = c.getContext('2d')!;
  g.scale(k, k);
  g.translate(pad, pad);
  const r = 4.5;
  const plate = () => {
    g.beginPath();
    g.roundRect(0, 0, w, h, r);
  };
  plate();
  g.fillStyle = '#fbf2dc';
  g.fill();
  g.save();
  plate();
  g.clip();
  if (tram) {
    g.fillStyle = TRANSPORT_HEX.tram;
    g.fillRect(0, h - band, metro ? w / 2 : w, band);
  }
  if (metro) {
    g.fillStyle = TRANSPORT_HEX.metro;
    g.fillRect(tram ? w / 2 : 0, h - band, tram ? w / 2 : w, band);
  }
  g.restore();
  plate();
  g.strokeStyle = '#2d2a26';
  g.lineWidth = 1.6;
  g.stroke();
  g.fillStyle = '#1d1b18';
  g.font = "800 13.5px 'Trebuchet MS', 'Segoe UI', sans-serif";
  g.textAlign = 'center';
  // feiner Rand in Schriftfarbe: Ziffern etwas kräftiger als der fette Schnitt allein
  g.strokeStyle = '#1d1b18';
  g.lineWidth = 0.7;
  g.lineJoin = 'round';
  g.strokeText(String(id), w / 2, 14);
  g.fillText(String(id), w / 2, 14);
  if (types.has('faehre')) {
    g.beginPath();
    g.arc(1, 1, 4.8, 0, Math.PI * 2);
    g.fillStyle = TRANSPORT_HEX.faehre;
    g.fill();
    g.strokeStyle = '#fff';
    g.lineWidth = 1.2;
    g.stroke();
  }
  return { tex: textTexture(c), w: w + pad * 2, h: h + pad * 2 };
}

/** Runde Plakette mit Nummer (über dem Kopf der Figur). */
function labelTexture(text: string, fill: string, ink: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  // 256 statt 64 Pixel: nah an der Figur ist die Plakette groß auf dem Bildschirm
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.scale(4, 4);
  g.beginPath();
  g.arc(32, 32, 27, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = 5;
  g.strokeStyle = '#14161c';
  g.stroke();
  g.fillStyle = ink;
  g.font = "900 34px 'Trebuchet MS', 'Segoe UI', sans-serif";
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 32, 34);
  return textTexture(c);
}

/**
 * Lichtfleck eines erreichbaren Feldes: weiß (wird mit der Spielerfarbe getönt), innen zart, zum Rand
 * hin ein heller Saum, der weich ausläuft – liest sich wie ein Lichtkegel auf dem Pflaster.
 */
function spotTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,0.62)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.7)');
  grad.addColorStop(0.72, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.86, 'rgba(255,255,255,0.75)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return canvasTexture(c);
}

function glowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,214,122,1)');
  grad.addColorStop(0.35, 'rgba(255,179,71,0.45)');
  grad.addColorStop(1, 'rgba(255,154,46,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return canvasTexture(c);
}

/** Weicher Nebelfleck (Schemen des Schattens). */
function mistTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(70,60,72,0.55)');
  grad.addColorStop(0.5, 'rgba(90,80,92,0.25)');
  grad.addColorStop(1, 'rgba(110,100,110,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return canvasTexture(c);
}

/** Weißer Lichthof (wird in Spielerfarbe eingefärbt). */
function haloTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return canvasTexture(c);
}

/** Rot-weißes Absperrband (Straßensperre). */
function stripeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 16;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 8; i++) {
    g.fillStyle = i % 2 ? '#ffffff' : '#c0262f';
    g.fillRect(i * 16, 0, 16, 16);
  }
  const t = canvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.set(4, 1);
  return t;
}

/** Spielfigur: gedrechselter Pöppel (Fuß bei y = 0, gut 30 Einheiten hoch). */
export class Scene3D {
  readonly ready: Promise<void>;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private city: City3D | null = null;
  private nodes = new Map<number, NodeObj>();
  private hits: THREE.Object3D[] = [];
  private pieces = new Map<string, Piece>();
  private figures = figureGeometries();
  private blocks = new THREE.Group();
  private blockKey = '';
  private route: THREE.Mesh | null = null;
  private routeKey = '';
  private glowTex = glowTexture();
  private stripeTex = stripeTexture();
  private mistTex = mistTexture();
  private haloTex = haloTexture();
  /** Wie dunkel es gerade ist (Laternenstärke 0–1) */
  private dark = 0;
  private routes: Routes;
  /** Geländehöhe (Nebelhafen flach, Nebelinsel und Felsenburg mit Hügeln bzw. Berg) */
  private h: HeightFn;
  private kit = new VehicleKit();
  private traffic: Traffic | null = null;
  private life: CityLife | null = null;
  /** Bodennebel morgens über Wasser und Ufer */
  private mist: Mist | null = null;
  private weather: Weather | null = null;
  /** Winterpartie: liegender Schnee (0–1, wächst während es schneit) und Lichterketten */
  private snowCover = { value: 0 };
  /** Regen gerade (0–1), für die Wolkenschatten */
  private rainNow = 0;
  /** Möwen und Tauben */
  private birds: Birds | null = null;
  /** Herbstfärbung der Laubkarten (0 = Sommer, 1 = Herbst) – auch für Bildschirmfotos per --eval erreichbar */
  readonly autumn = cardSeason.uAutumn;
  /** Frühlingsblüte der Laubkarten (0 = aus, 1 = voll) */
  readonly spring = cardSeason.uSpring;
  private winterLights: ReturnType<typeof marketLights> = null;
  /** Zeitpunkt des letzten Bildes (für Zeitschritte) */
  private lastNow = 0;
  /** Miniatur-Look (Tilt-Shift) gewünscht; gebaut erst beim ersten Einschalten */
  private miniature = false;
  /** Automatische Grafikstufe gegen Ruckeln */
  private quality = new QualityGovernor();
  private fullShadow = 2048;
  /** Tatortfoto der Schlussszene (einmal je Partie) */
  onPhoto: ((dataUrl: string) => void) | null = null;
  private photoTaken = false;
  /** Beginn der Schlussszene (bleibt, auch wenn jemand die Kamera selbst dreht) */
  private finaleBegan = 0;
  /** Wann die Stadtgeräusche zuletzt nachgemischt wurden */
  private lastMix = 0;
  private tiltShift: TiltShift | null = null;
  /** Grundhelligkeit des Himmelslichts (ohne Blitz) */
  private hemiBase = 1.25;
  /** Richtung zur Sonne und die Achsen der Schattenkarte (wandern mit der Uhrzeit) */
  private sunOffset = new THREE.Vector3(-520, 900, 380).setLength(SUN_DIST);
  private lightRight = new THREE.Vector3();
  private lightUp = new THREE.Vector3();
  /** Scheinwerfer für das Auftauchen des Schattens (immer da, sonst aus – spart Neuübersetzen der Shader) */
  private spotLight = new THREE.SpotLight('#fff1c8', 0, 420, 0.32, 0.45, 1.2);
  private spotCone: THREE.Mesh;
  private showing: Spot | null = null;
  private pendingSpot: { node: number } | null = null;
  private spotKey: string | null | undefined = undefined;
  private props: SceneProps | null = null;
  private flight: Flight | null = null;
  private pendingFocus: string | null = null;
  private lastFocus: string | null = null;
  /** Figur, der die Kamera gerade folgt (Spieler-ID) */
  private following: string | null = null;
  private userMoving = false;
  /** Draufsicht (senkrecht von oben, fast ohne Perspektive) */
  private top = false;
  /** Haltestellenmasten (in der Draufsicht ausgeblendet) */
  private poles: THREE.InstancedMesh | null = null;
  private lastSchatten: SchattenDisplay | null = null;
  /** Spielstand beim letzten update (für das Finale: Wechsel von „läuft" zu „vorbei") */
  private lastStatus: GameState['status'] | null = null;
  /** Schlussszene: Kamera kreist um die Festnahme bzw. folgt dem Schatten auf der Flucht */
  private finale: { node: number; won: boolean; start: number } | null = null;
  /** Blaulichter bei der Festnahme und an Straßensperren */
  private sirens: THREE.Sprite[] = [];
  /** Kurze Einlagen der Fähigkeiten (Spürhund, Ortung) – laufen ab und verschwinden */
  private effects: { obj: THREE.Object3D; start: number; dur: number; tick: (k: number) => void }[] = [];
  /** Wie viele Fähigkeits-Meldungen schon gezeigt wurden (null = noch nicht hingeschaut) */
  private notesSeen: number | null = null;
  /** Spieler, denen die Hafenpolizei gerade ein Boot stellt */
  private police = new Set<string>();
  private resize: ResizeObserver;
  private raycaster = new THREE.Raycaster();
  private down: { x: number; y: number; t: number } | null = null;
  private disposed = false;

  constructor(
    private container: HTMLElement,
    private map: GameMap,
    private onTap: (id: number) => void,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    const canvas = this.renderer.domElement;
    canvas.className = 'board3d-canvas';
    container.appendChild(canvas);

    this.camera = new THREE.PerspectiveCamera(FOV_3D, 1, 5, 8000);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.14;
    this.controls.screenSpacePanning = false;
    this.controls.minDistance = 45;
    this.controls.maxDistance = 2600;
    this.controls.maxPolarAngle = 1.38;
    this.controls.addEventListener('start', () => {
      // Wer selbst dreht oder schiebt, übernimmt die Kamera
      this.userMoving = true;
      this.flight = null;
      this.following = null;
      // Finale: wer selbst dreht, beendet nur die Kreisfahrt der Kamera
      if (this.finale) this.finale.start = -1;
    });
    this.controls.addEventListener('end', () => (this.userMoving = false));
    this.overview(true);

    this.hemi = new THREE.HemisphereLight(SKY_LIGHT, GROUND_LIGHT, 1.25);
    this.sun = new THREE.DirectionalLight('#fff3dc', 2.4);
    this.sun.castShadow = true;
    // Am PC schärfere Schatten (4096), auf schwächeren Geräten 2048
    const shadowSize = this.renderer.capabilities.maxTextureSize >= 8192 ? 4096 : 2048;
    this.sun.shadow.mapSize.set(shadowSize, shadowSize);
    this.fullShadow = shadowSize;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.5;
    // weichere Schattenkanten (gleich viele Proben, nur weiter gestreut)
    this.sun.shadow.radius = 2;
    this.setSunDir(new THREE.Vector3(-520, 900, 380).normalize());
    this.scene.add(this.hemi, this.sun, this.sun.target, this.blocks);
    this.h = heightOf(map);
    this.routes = new Routes(map, this.h);
    this.scene.add(this.spotLight, this.spotLight.target);
    const coneGeo = new THREE.CylinderGeometry(4, 34, 170, 32, 1, true);
    coneGeo.translate(0, 85, 0);
    this.spotCone = new THREE.Mesh(
      coneGeo,
      new THREE.MeshBasicMaterial({ color: '#fff0c4', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
    );
    this.spotCone.visible = false;
    this.scene.add(this.spotCone);

    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointermove', this.onMove);
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(container);
    this.fit();
    this.renderer.setAnimationLoop(this.frame);
    // Nur im Entwicklungsserver: Szene für die Fehlersuche im Browser erreichbar
    if (import.meta.env.DEV) (window as unknown as { __szene?: Scene3D }).__szene = this;

    const gl = this.renderer.capabilities;
    this.ready = buildCity3D(map, gl.maxTextureSize, gl.getMaxAnisotropy()).then((city) => {
      if (this.disposed) {
        city.dispose();
        return;
      }
      this.city = city;
      this.scene.add(city.group);
      // Wolkenschatten auf allem, was die Sonne trifft
      cloudifyCity(city.group);
      this.traffic = new Traffic(map, this.routes, this.kit);
      this.scene.add(this.traffic.group);
      this.life = new CityLife(map, this.h, city.chimneys);
      this.scene.add(this.life.group);
      this.birds = new Birds(map, this.h);
      this.scene.add(this.birds.group);
      this.mist = new Mist(map, this.h);
      this.scene.add(this.mist.group);
      this.applyQuality(this.quality.level);
      // Ob und wann es regnet, würfelt jede Partie selbst aus; etwa jede fünfte schneit es
      // statt zu regnen; auf der Felsenburg gibt es Gewitter
      const seed = this.props?.view.startedAt ?? Date.now();
      // Jahreszeit je Partie per Zufall (Nutzerentscheidung 2026-12-14): je ein Fünftel Winter, Herbst, Frühling, Rest Sommer.
      // Entwicklungsserver: ?winter / ?herbst / ?fruehling / ?sommer erzwingt die Jahreszeit (zum Ausprobieren, Bildvergleich)
      const dev = (k: string) => import.meta.env.DEV && location.search.includes(k);
      const season = dev('sommer') ? 4 : Math.floor(seed / 1000) % 5;
      const winter = dev('winter') || (season === 0 && !dev('herbst') && !dev('fruehling'));
      this.weather = new Weather(winter, geoOf(map).id === 'felsenburg', rainPlan(seed));
      this.autumn.value = !winter && (dev('herbst') || (season === 1 && !dev('fruehling'))) ? 1 : 0;
      this.spring.value = !winter && !this.autumn.value && (dev('fruehling') || season === 2) ? 1 : 0;
      this.scene.add(this.weather.group);
      if (this.weather.winter) {
        snowifyCity(city.group, this.snowCover);
        this.life?.addSteam();
        this.winterLights = marketLights(map, this.h);
        if (this.winterLights) this.scene.add(this.winterLights.group);
      }
      this.buildStations();
      if (this.props) this.update(this.props);
    });
  }

  // ---------- Aufbau ----------

  /** Neigung des Geländes an einer Stelle (Normale), für Scheiben und Ringe am Hang. */
  private normalAt(x: number, z: number): THREE.Vector3 {
    const e = 4;
    const dx = this.h(x + e, z) - this.h(x - e, z);
    const dz = this.h(x, z + e) - this.h(x, z - e);
    return new THREE.Vector3(-dx, 2 * e, -dz).normalize();
  }

  /** Drehung, die „oben" auf die Geländenormale legt. */
  private tilt(x: number, z: number): THREE.Quaternion {
    return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), this.normalAt(x, z));
  }

  private buildStations() {
    // Feld: flache Steinplatte mit einem Kreis aus dunkleren Randsteinen (statt eines hohen Zylinders)
    const discGeo = mergeGeometries([
      new THREE.CylinderGeometry(8, 8.3, 0.9, 32).translate(0, -0.25, 0),
      new THREE.CylinderGeometry(7.4, 7.4, 0.1, 32).translate(0, 0.25, 0),
    ]);
    const rimGeo = new THREE.RingGeometry(6.6, 7.7, 32).rotateX(-Math.PI / 2).translate(0, 0.31, 0);
    // Haltestellenmast: Fuß, schlanker Mast, Kappe unter dem Schild
    const poleGeo = mergeGeometries([
      new THREE.CylinderGeometry(0.9, 1.1, 0.8, 8).translate(0, -POLE_H / 2 + 0.4, 0),
      new THREE.CylinderGeometry(0.4, 0.45, POLE_H, 8),
      new THREE.CylinderGeometry(0.6, 0.6, 0.5, 8).translate(0, POLE_H / 2 - 0.6, 0),
    ]);
    const discMat = new THREE.MeshLambertMaterial({ color: '#ebe1c9' });
    const rimMat = new THREE.MeshLambertMaterial({ color: '#8f8575' });
    const poleMat = new THREE.MeshLambertMaterial({ color: '#3f4542' });
    const discs = new THREE.InstancedMesh(discGeo, discMat, this.map.nodes.length);
    const rims = new THREE.InstancedMesh(rimGeo, rimMat, this.map.nodes.length);
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, this.map.nodes.length);
    discs.receiveShadow = rims.receiveShadow = poles.castShadow = true;
    const m = new THREE.Matrix4();
    const ringGeo = new THREE.CircleGeometry(19, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const spotTex = spotTexture();
    const hitGeo = new THREE.CylinderGeometry(15, 15, POLE_H + 22, 10);
    hitGeo.translate(0, (POLE_H + 22) / 2, 0);
    const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });

    this.map.nodes.forEach((n, i) => {
      const gy = this.h(n.x, n.y);
      // Scheibe liegt am Hang schräg auf (sonst steckt sie halb im Berg)
      discs.setMatrixAt(i, m.compose(new THREE.Vector3(n.x, gy + 0.9, n.y), this.tilt(n.x, n.y), new THREE.Vector3(1, 1, 1)));
      rims.setMatrixAt(i, m);
      // Mast etwas neben der Feldmitte, damit die Figur frei steht
      poles.setMatrixAt(i, m.makeTranslation(n.x + POLE_DX, this.h(n.x + POLE_DX, n.y + POLE_DZ) + POLE_H / 2, n.y + POLE_DZ));
      const types = new Set(this.map.adjacency[n.id].map((c) => c.transport));
      const { tex, w, h } = signTexture(n.id, types);
      const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex }));
      const signW = w;
      const signH = h;
      sign.scale.set(signW * SIGN_MIN, signH * SIGN_MIN, 1);
      sign.position.set(n.x + POLE_DX, gy + POLE_H, n.y + POLE_DZ);
      sign.userData.node = n.id;
      const target = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#fff', map: spotTex, transparent: true, depthWrite: false }));
      target.position.set(n.x, gy + 1.6, n.y);
      target.quaternion.copy(this.tilt(n.x, n.y));
      target.visible = false;
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      glow.scale.set(80, 80, 1);
      glow.position.set(n.x, gy + 8, n.y);
      glow.visible = false;
      const hit = new THREE.Mesh(hitGeo, hitMat);
      hit.position.set(n.x, gy, n.y);
      hit.userData.node = n.id;
      // Nur zum Antippen da: unsichtbar spart je Feld einen Zeichenaufruf, der Raycaster trifft sie trotzdem
      hit.visible = false;
      this.scene.add(sign, target, glow, hit);
      this.hits.push(hit, sign);
      this.nodes.set(n.id, { node: n, sign, signW, signH, signK: 1, occupied: false, target, glow });
    });
    this.poles = poles;
    this.scene.add(discs, rims, poles);
  }

  /** Weiches Studiolicht für die Spiegelungen im Lack der Figuren (einmal gebaut, geteilt) */
  private envTex: THREE.Texture | null = null;
  private figureEnv(): THREE.Texture {
    if (!this.envTex) {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    }
    return this.envTex;
  }

  private makePiece(index: number, color: string): Piece {
    const schatten = index === 0;
    const base = schatten ? '#2a2d36' : color;
    // Holzfigur: matt lackiert; Hut (und Gürtel) in dunklerem Ton
    // Lackschicht: klare Glanzlichter über der Farbe, gespiegelt wird ein weiches Studiolicht
    const env = this.figureEnv();
    const mat = new THREE.MeshPhysicalMaterial({
      color: base, roughness: 0.5, metalness: 0.04, clearcoat: 0.7, clearcoatRoughness: 0.18, envMap: env, envMapIntensity: 0.09, side: THREE.DoubleSide,
    });
    if (schatten) mat.emissive.set('#3a0710');
    // Hut wie Filz: matt, mit weichem Schimmer an den Rändern
    const hatMat = new THREE.MeshPhysicalMaterial({
      color: hatColor(color, schatten), roughness: 0.78, metalness: 0, sheen: 1, sheenRoughness: 0.45, sheenColor: hatColor(color, schatten).clone().lerp(new THREE.Color('#ffffff'), 0.25), envMap: env, envMapIntensity: 0.05, side: THREE.DoubleSide,
    });
    const accentMat = new THREE.MeshPhysicalMaterial({
      color: accentColor(color, schatten), roughness: 0.45, metalness: 0.02, clearcoat: 0.4, clearcoatRoughness: 0.3, envMap: env, envMapIntensity: 0.08, side: THREE.DoubleSide,
    });
    const ghost = new THREE.MeshStandardMaterial({ color: SCHATTEN_RED, transparent: true, opacity: 0.35, roughness: 0.6, depthWrite: false });
    const body = new THREE.Group();
    for (const part of figureFor(this.figures, index)) {
      const m = new THREE.Mesh(part.geo, part.part === 'hat' ? hatMat : part.part === 'accent' ? accentMat : mat);
      m.userData.solid = m.material;
      m.castShadow = true;
      body.add(m);
    }
    body.scale.setScalar(1.08);
    const ringGeo = new THREE.RingGeometry(12, 15.5, 40);
    ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: schatten ? SCHATTEN_RED : color, transparent: true, depthWrite: false }));
    ring.position.y = 1.8;
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false }));
    label.scale.set(11, 11, 1);
    label.position.y = 44;
    label.renderOrder = 10;
    const group = new THREE.Group();
    group.add(body, ring, label);
    let mist: THREE.Sprite | null = null;
    if (schatten) {
      mist = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.mistTex, transparent: true, depthWrite: false }));
      mist.scale.set(54, 30, 1);
      mist.position.y = 9;
      mist.visible = false;
      group.add(mist);
    }
    const glowColor = new THREE.Color(schatten ? SCHATTEN_RED : color);
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.haloTex, color: glowColor, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    halo.scale.set(70, 70, 1);
    halo.position.y = 16;
    halo.visible = false;
    group.add(halo);
    group.visible = false;
    this.scene.add(group);
    const piece: Piece = { group, body, solid: [mat], ghost, ring, label, labelText: '', key: null, walk: null, isGhost: false, rides: {}, mist, halo, glowColor };
    this.nightPiece(piece);
    return piece;
  }

  // ---------- Spielstand übernehmen ----------

  update(p: SceneProps) {
    this.props = p;
    if (!this.city) return;
    const { view } = p;
    const names = view.players.map((x) => x.name);

    // Der Schatten verschwindet von der Karte (Umschlag zu): sofort zur Übersicht,
    // sonst verriete die nächste Kamerafahrt, wo er hingezogen ist.
    if (this.lastSchatten === 'visible' && p.schatten !== 'visible') {
      this.flight = null;
      this.following = null;
      this.overview(true);
      const sp = this.pieces.get(view.players[0].id);
      if (sp) this.endWalk(sp);
    }
    this.lastSchatten = p.schatten;

    // Spielende: Schlussszene (nur wenn das Ende gerade eben passiert ist)
    if (this.lastStatus === 'running' && view.status !== 'running' && !this.finale) {
      this.startFinale(view, view.status === 'detectives_won');
    }
    this.lastStatus = view.status;
    if (this.finale) {
      // Figuren gehören jetzt der Schlussszene
      this.applyDaytime(this.finale.won ? p.hour : 20.4);
      return;
    }

    // Figuren
    view.players.forEach((pl, i) => {
      let piece = this.pieces.get(pl.id);
      if (!piece) {
        piece = this.makePiece(i, playerColor(i, names));
        this.pieces.set(pl.id, piece);
      }
      const shown = pl.position !== UNKNOWN && !(i === 0 && p.schatten === 'hidden');
      const ghost = i === 0 && p.schatten === 'ghost';
      const key = shown ? `${pl.position}|${ghost ? 'g' : 's'}` : null;
      if (ghost !== piece.isGhost) {
        piece.isGhost = ghost;
        piece.body.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = ghost ? piece!.ghost : (o.userData.solid ?? piece!.solid[0]);
        });
        if (piece.mist) piece.mist.visible = ghost;
      }
      const text = i === 0 ? (ghost ? '?' : 'S') : String(i);
      const labelKey = `${text}${ghost && p.ghostRound != null ? p.ghostRound : ''}`;
      if (labelKey !== piece.labelText) {
        piece.labelText = labelKey;
        const mat = piece.label.material as THREE.SpriteMaterial;
        mat.map?.dispose();
        mat.map = i === 0 ? labelTexture(text, ghost ? '#fff' : '#14161c', ghost ? SCHATTEN_RED : '#fff') : labelTexture(text, playerColor(i, names), '#14161c');
        mat.needsUpdate = true;
      }
      if (!key) {
        piece.group.visible = false;
        piece.key = null;
        this.endWalk(piece);
        return;
      }
      const dest = this.spot(view, p, i);
      const prev = piece.key;
      piece.key = key;
      piece.group.visible = true;
      if (prev && prev !== key && prev.split('|')[1] === key.split('|')[1]) {
        // gezogen: zu Fuß die Straße entlang oder mit dem Fahrzeug, je nach Ticket
        const from = Number(prev.split('|')[0]);
        const kind = this.routes.kindFor(this.lastTicket(view, i), from, pl.position);
        const { pts, board } = this.routes.ride(from, pl.position, kind);
        if (kind === 'walk' || kind === 'tram') {
          pts[0] = piece.group.position.clone();
          pts[0].y = this.h(pts[0].x, pts[0].z);
          pts[pts.length - 1] = dest;
        }
        this.endWalk(piece);
        piece.walk = this.walk(pts, kind, board);
        this.board(piece, kind, playerColor(i, names), i === 0, pl.id);
        if (p.follow && !this.userMoving) this.followWalk(pl.id, pts);
      } else if (prev !== key || !piece.walk) {
        piece.group.position.copy(dest);
      }
    });

    // Ziele und Auswahl
    const activeColor = p.activeIndex === null ? '#fff' : p.activeIndex === 0 ? SCHATTEN_RED : playerColor(p.activeIndex, names);
    const targets = new Set(p.targets);
    for (const [id, n] of this.nodes) {
      const isTarget = targets.has(id);
      n.target.visible = isTarget;
      (n.target.material as THREE.MeshBasicMaterial).color.set(activeColor);
      n.signK = p.selected === id ? 1.5 : isTarget ? 1.25 : 1;
      n.occupied = view.players.some((pl, i) => pl.position === id && (i !== 0 || p.schatten !== 'hidden'));
    }

    this.syncBlocks(view);
    this.syncAbilities(view);
    this.syncRoute(p.route);
    this.applyDaytime(p.hour);

    // Auftauchen des Schattens: neuer Ort → Szene vormerken (beim ersten Blick auf das Spiel nicht)
    const sk = p.spotlight?.key ?? null;
    if (sk !== this.spotKey) {
      if (this.spotKey !== undefined && sk !== null && p.spotlight) this.pendingSpot = { node: p.spotlight.node };
      this.spotKey = sk;
    }
    if (!p.spotlight) this.pendingSpot = null;

    // Zu Beginn eines Zuges: Kamera hinter die Figur am Zug
    const focusKey = `${view.round}:${view.turn}:${view.double}:${p.targets.length > 0}`;
    if (p.follow && !p.paused && p.targets.length > 0 && p.activeIndex !== null && this.lastFocus !== focusKey) {
      this.pendingFocus = focusKey;
    }
  }

  /** Standort einer Figur; teilen sich Schatten und Detektiv ein Feld, stehen sie nebeneinander. */
  private spot(view: GameState, p: SceneProps, i: number): THREE.Vector3 {
    const pos = view.players[i].position;
    const n = this.nodes.get(pos)!.node;
    const shared =
      p.schatten !== 'hidden' && view.players.some((o, j) => j !== i && (i === 0 || j === 0) && o.position === pos);
    const x = n.x + (shared ? (i === 0 ? -11 : 11) : 0);
    return new THREE.Vector3(x, this.h(x, n.y), n.y);
  }

/** Mit welchem Ticket ist Spieler i zuletzt gefahren? */
  private lastTicket(view: GameState, i: number) {
    const own = view.trail?.filter((t) => t.player === i).at(-1);
    if (own) return own.ticket;
    return i === 0 ? view.log.at(-1)?.ticket : undefined;
  }

  private walk(pts: THREE.Vector3[], kind: RideKind, board?: [number, number]): Walk {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
    const len = cum[cum.length - 1];
    const range: [number, number] | undefined = board ? [cum[board[0]], cum[board[1]]] : undefined;
    // Fahrzeuge fahren gemächlich an und bremsen (gut zwei bis knapp fünf Sekunden)
    const dur = kind === 'walk' ? Math.min(2600, Math.max(700, len * 4.2)) : Math.min(4800, Math.max(2200, len * 8 + 900));
    const start = performance.now();
    return { pts, cum, start, dur, kind, board: range, yaw: NaN, last: start };
  }

  /** Figur steigt ins Fahrzeug: Pöppel ausblenden, Fahrzeug zeigen (mit Dachstreifen in Spielerfarbe). */
  private board(piece: Piece, kind: RideKind, color: string, schatten: boolean, playerId?: string) {
    if (kind === 'walk') return;
    if (kind === 'faehre' && playerId && this.police.delete(playerId)) {
      // Boot der Hafenpolizei: eigenes Fahrzeug in Blau mit Blaulicht
      const boat = this.kit.make('faehre', '#1d3f9e');
      const siren = this.siren('#3b6bff', 0);
      siren.position.set(-3, 13, 0);
      boat.add(siren);
      piece.rides.faehre?.removeFromParent();
      piece.rides.faehre = boat;
      piece.group.add(boat);
    }
    let v = piece.rides[kind];
    if (!v) {
      v = this.kit.make(kind, schatten ? SCHATTEN_RED : color);
      piece.rides[kind] = v;
      piece.group.add(v);
    }
    v.visible = true;
    piece.body.visible = false;
    piece.ring.visible = false;
  }

  /** Fahrt vorbei (oder abgebrochen): wieder als Pöppel auf dem Feld. */
  private endWalk(piece: Piece) {
    piece.walk = null;
    piece.body.visible = true;
    piece.ring.visible = true;
    piece.body.rotation.y = 0;
    for (const v of Object.values(piece.rides)) if (v) v.visible = false;
  }

  /**
   * Kamera begleitet eine Fahrt. Liegt der Weg größtenteils außerhalb des Bildes (z. B. im
   * Rückblick), fährt sie stattdessen über die Mitte des Weges, ohne mitzulaufen.
   */
  private followWalk(id: string, pts: THREE.Vector3[]) {
    const dist = this.camera.position.distanceTo(this.controls.target);
    const seen = dist * Math.tan(((this.camera.fov / 2) * Math.PI) / 180) * Math.min(1, this.camera.aspect);
    const tgt = this.controls.target;
    const far = (v: THREE.Vector3) => Math.hypot(v.x - tgt.x, v.z - tgt.z) > seen * 0.8;
    if (!far(pts[0]) && !far(pts[pts.length - 1])) {
      this.following = id;
      return;
    }
    const box = new THREE.Box3();
    for (const v of pts) box.expandByPoint(v.clone().setY(0));
    const mid = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const need = Math.max(size.x, size.z) * 0.8 + 160;
    const d = Math.min(900, Math.max(dist, need / Math.tan(((this.camera.fov / 2) * Math.PI) / 180) / 1.6));
    const off = this.camera.position.clone().sub(tgt).setLength(d);
    this.following = null;
    this.fly(mid, mid.clone().add(off), 800);
  }

  private syncBlocks(view: GameState) {
    const ids = activeBlocks(view);
    const key = ids.join(',');
    if (key === this.blockKey) return;
    this.blockKey = key;
    const old = new Set<THREE.Object3D>();
    this.blocks.traverse((c) => {
      old.add(c);
      (c as THREE.Mesh).geometry?.dispose();
      // Materialien auch freigeben (die Texturen gehören der Szene und bleiben)
      ((c as THREE.Mesh).material as THREE.Material | undefined)?.dispose();
    });
    this.sirens = this.sirens.filter((sp) => !old.has(sp));
    this.blocks.clear();
    const mat = new THREE.MeshLambertMaterial({ map: this.stripeTex, side: THREE.DoubleSide });
    for (const id of ids) {
      const n = this.nodes.get(id)?.node;
      if (!n) continue;
      const gy = this.h(n.x, n.y);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(22, 22, 7, 32, 1, true), mat);
      band.position.set(n.x, gy + 6, n.y);
      band.quaternion.copy(this.tilt(n.x, n.y));
      band.castShadow = true;
      this.blocks.add(band);
      // Streifenwagen mit Blaulicht neben der Sperre
      const car = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(15, 4.5, 7.5), new THREE.MeshLambertMaterial({ color: '#f2f2ee' }));
      body.position.y = 3.2;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(15.2, 1.4, 7.7), new THREE.MeshLambertMaterial({ color: '#1d3f9e' }));
      stripe.position.y = 3.4;
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(8, 3.4, 6.8), new THREE.MeshLambertMaterial({ color: '#3d4450' }));
      cabin.position.set(-1, 7, 0);
      body.castShadow = cabin.castShadow = true;
      car.add(body, stripe, cabin);
      for (const k of [0, 1]) {
        const light = this.siren(k ? '#3b6bff' : '#ff2b3b', k * Math.PI + id);
        light.position.set(-1 + (k ? 1.6 : -1.6), 10.4, 0);
        light.scale.set(16, 16, 1);
        car.add(light);
      }
      car.position.set(n.x + 30, this.h(n.x + 30, n.y + 6) , n.y + 6);
      car.rotation.y = 0.5;
      this.blocks.add(car);
    }
  }

  /** Blinkendes Licht (rot oder blau); blinkt im Takt, solange es in der Szene hängt. */
  private siren(color: string, phase: number): THREE.Sprite {
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.haloTex, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    sp.scale.set(22, 22, 1);
    sp.userData.phase = phase;
    this.sirens.push(sp);
    return sp;
  }

  /** Neue Meldungen der Fähigkeiten in Szene setzen (nicht beim ersten Blick auf das Spiel). */
  private syncAbilities(view: GameState) {
    const notes = view.abilities?.notes ?? [];
    const seen = this.notesSeen;
    this.notesSeen = notes.length;
    if (seen === null || notes.length <= seen) return;
    for (const note of notes.slice(seen)) {
      const pl = view.players[note.player];
      if (!pl) continue;
      if (note.ability === 'hafen') this.police.add(pl.id);
      if (note.ability === 'witterung') this.sniff(pl.id);
      if (note.ability === 'ortung') {
        const d = geoOf(this.map).districts.find((x) => !!x.at && note.text.includes(x.at));
        if (d) this.beacon(d.cx, d.cy);
      }
    }
  }

  /** Spürhund dreht eine Runde um den Detektiv und schnüffelt. */
  private sniff(id: string) {
    const piece = this.pieces.get(id);
    if (!piece) return;
    const dog = new THREE.Group();
    const fur = new THREE.MeshLambertMaterial({ color: '#7a5233' });
    const body = new THREE.Mesh(new THREE.BoxGeometry(7, 3.4, 3), fur);
    body.position.y = 4;
    const head = new THREE.Mesh(new THREE.BoxGeometry(3, 3, 2.6), fur);
    head.position.set(4.6, 6, 0);
    const legs = new THREE.Mesh(new THREE.BoxGeometry(6, 2.6, 2.4), new THREE.MeshLambertMaterial({ color: '#4a3220' }));
    legs.position.y = 1.3;
    const tail = new THREE.Mesh(new THREE.BoxGeometry(3, 0.8, 0.8), fur);
    tail.position.set(-4.6, 6, 0);
    tail.rotation.z = 0.6;
    body.castShadow = head.castShadow = true;
    dog.add(body, head, legs, tail);
    this.scene.add(dog);
    this.effects.push({
      obj: dog,
      start: performance.now(),
      dur: 5200,
      tick: (k) => {
        const c = piece.group.position;
        const a = k * Math.PI * 4;
        const x = c.x + Math.cos(a) * 24;
        const z = c.z + Math.sin(a) * 24;
        dog.position.set(x, this.h(x, z) + Math.abs(Math.sin(k * 60)) * 1.2, z);
        dog.rotation.y = -a - Math.PI;
        tail.rotation.y = Math.sin(k * 90) * 0.6;
      },
    });
  }

  /** Ortung: Lichtsäule über dem Viertel, in dem der Schatten steckt. */
  private beacon(x: number, z: number) {
    const geo = new THREE.CylinderGeometry(150, 150, 140, 48, 1, true);
    geo.translate(0, 70, 0);
    const mat = new THREE.MeshBasicMaterial({ color: '#ffc861', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const col = new THREE.Mesh(geo, mat);
    col.position.set(x, this.h(x, z) - 10, z);
    this.scene.add(col);
    this.effects.push({
      obj: col,
      start: performance.now(),
      dur: 6000,
      tick: (k) => {
        mat.opacity = 0.16 * Math.sin(Math.PI * k) * (0.75 + 0.25 * Math.sin(k * 40));
      },
    });
  }

  /** Geheimer Weg des Schattens (nur in seiner Sicht): rote Röhre knapp über dem Boden. */
  private syncRoute(route?: number[]) {
    const key = route && route.length > 1 ? route.join(',') : '';
    if (key === this.routeKey) return;
    this.routeKey = key;
    if (this.route) {
      this.scene.remove(this.route);
      this.route.geometry.dispose();
      (this.route.material as THREE.Material).dispose();
      this.route = null;
    }
    if (!key) return;
    const pts: THREE.Vector3[] = [];
    route!.forEach((id, i) => {
      if (i === 0) return;
      const seg = this.routes.path(route![i - 1], id, 'walk');
      pts.push(...(i === 1 ? seg : seg.slice(1)));
    });
    pts.forEach((v) => (v.y += 3));
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    this.route = new THREE.Mesh(
      new THREE.TubeGeometry(curve, pts.length * 3, 2.2, 6, false),
      new THREE.MeshBasicMaterial({ color: SCHATTEN_RED, transparent: true, opacity: 0.75 }),
    );
    this.scene.add(this.route);
  }

  /** Sonnenrichtung setzen (Länge 1) und die Achsen der Schattenkarte nachführen. */
  private setSunDir(dir: THREE.Vector3) {
    this.sunOffset.copy(dir).multiplyScalar(SUN_DIST);
    this.lightRight.crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize();
    this.lightUp.crossVectors(dir, this.lightRight).normalize();
  }

  private applyDaytime(hour?: number) {
    const sky = skyAt(hour ?? 12);
    const night = sky.tintOpacity / 0.6;
    const tint = new THREE.Color(sky.tint);
    // Sonnenlauf: Richtung, Höhe und Farbe nach der Uhrzeit
    const sun = sunAt(hour ?? 12, night);
    this.setSunDir(new THREE.Vector3(...sun.dir));
    this.sun.intensity = 2.4 * sun.strength * (1 - 0.8 * night);
    this.sun.color.copy(SUN_NOON).lerp(SUN_LOW, sun.warm).lerp(tint, sky.tintOpacity);
    // Bei Regen etwas trüber
    const rain = this.weather?.rainAt(hour ?? 12) ?? 0;
    this.weather?.set(rain);
    this.rainNow = rain;
    // tiefe Sonne: weniger Himmelslicht (mehr Kontrast, längere sichtbare Schatten)
    this.hemiBase = 1.25 * (1 - 0.55 * night) * (1 - 0.18 * rain) * (1 - 0.22 * sun.warm);
    this.hemi.intensity = this.hemiBase;
    this.sun.intensity *= 1 - 0.55 * rain;
    const ground = this.city?.group.getObjectByName('ground') as THREE.Mesh | undefined;
    // nasse Straßen: Boden etwas dunkler und kühler
    if (ground) (ground.material as THREE.MeshLambertMaterial).color.setRGB(1 - 0.16 * (this.weather?.wet ?? 0), 1 - 0.13 * (this.weather?.wet ?? 0), 1 - 0.06 * (this.weather?.wet ?? 0));
    this.hemi.color.set(SKY_LIGHT).lerp(SKY_LOW, sun.warm * 0.7).lerp(tint, Math.min(1, sky.tintOpacity * 1.4));
    for (const n of this.nodes.values()) {
      n.glow.visible = sky.lamps > 0.05;
      (n.glow.material as THREE.SpriteMaterial).opacity = sky.lamps * 0.85;
    }
    this.city?.setLight(sky.lamps, this.weather?.wet ?? 0, hour ?? 12);
    this.winterLights?.setLight(sky.lamps);
    this.kit.setNight(sky.lamps);
    this.mist?.setHour(hour ?? 12, night);
    // nasse Straßen und Pfützen bei Regen
    const roads = this.city?.group.getObjectByName('ground-roads') as THREE.Mesh | undefined;
    const wetU = (roads?.material as THREE.Material | undefined)?.userData.wet as { uWet: { value: number }; uDayLight: { value: number } } | undefined;
    if (wetU) {
      wetU.uWet.value = this.weather?.wet ?? 0;
      wetU.uDayLight.value = 1 - 0.85 * night;
    }
    this.dark = sky.lamps;
    this.life?.setDark(sky.lamps);
    for (const piece of this.pieces.values()) this.nightPiece(piece);
  }

  /** Nachts leuchtet die Figur von innen in ihrer Farbe und hat einen Lichthof. */
  private nightPiece(piece: Piece) {
    const k = this.dark;
    const mat = piece.solid[0] as THREE.MeshStandardMaterial;
    const schatten = piece.mist !== null;
    // Schatten: tagsüber dunkelrotes Glimmen, nachts dunkler – eine dunkle Gestalt vor rotem Lichthof;
    // Detektive leuchten nachts in ihrer eigenen Farbe
    if (schatten) mat.emissive.set('#3a0710').lerp(new THREE.Color('#0c0204'), k);
    else mat.emissive.set('#000000').lerp(piece.glowColor, k * 0.55);
    (piece.ghost as THREE.MeshStandardMaterial).emissive.copy(piece.glowColor).multiplyScalar(0.25 + 0.4 * k);
    piece.halo.visible = k > 0.05;
    (piece.halo.material as THREE.SpriteMaterial).opacity = Math.min(1, k) * (schatten ? 0.55 : 0.75);
  }

  // ---------- Finale ----------

  private startFinale(view: GameState, won: boolean) {
    const node = view.players[0].position;
    const n = this.nodes.get(node)?.node;
    if (!n) return;
    this.finale = { node, won, start: performance.now() };
    this.finaleBegan = performance.now();
    this.flight = null;
    this.following = null;
    this.pendingFocus = null;
    this.pendingSpot = null;
    const here = new THREE.Vector3(n.x, this.h(n.x, n.y), n.y);
    if (won) {
      // Detektive kreisen den Schatten ein, Blaulichter blinken
      const dets = view.players.slice(1);
      dets.forEach((pl, j) => {
        const piece = this.pieces.get(pl.id);
        if (!piece) return;
        const a = (j / dets.length) * Math.PI * 2 + 0.4;
        const x = n.x + Math.cos(a) * 30;
        const z = n.y + Math.sin(a) * 30;
        const to = new THREE.Vector3(x, this.h(x, z), z);
        const from = piece.group.position.clone();
        piece.group.visible = true;
        this.endWalk(piece);
        piece.walk = this.walk([from, from.clone().lerp(to, 0.5).setY(Math.max(from.y, to.y)), to], 'walk');
        piece.walk.dur = 2200;
        for (const k of [0, 1]) {
          const siren = new THREE.Sprite(
            new THREE.SpriteMaterial({ map: this.haloTex, color: k ? '#3b6bff' : '#ff2b3b', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
          );
          siren.scale.set(34, 34, 1);
          siren.position.set(x + (k ? 5 : -5), to.y + 24, z);
          siren.userData.phase = j * 0.7 + k * Math.PI;
          this.sirens.push(siren);
          this.scene.add(siren);
        }
      });
      const sp = this.pieces.get(view.players[0].id);
      if (sp) {
        this.endWalk(sp);
        sp.group.position.copy(here);
        sp.group.visible = true;
      }
      this.startSpot(node);
      this.showing!.start = performance.now() + 400;
    } else {
      // Der Schatten entkommt: mit Fähre, Gondel, Metro oder Tram davon – sonst zu Fuß
      const sp = this.pieces.get(view.players[0].id);
      const conns = this.map.adjacency[node] ?? [];
      const order = ['faehre', 'seilbahn', 'tram', 'metro', 'rad'];
      const pick = [...conns].sort((a, b) => order.indexOf(a.transport) - order.indexOf(b.transport))[0];
      if (sp && pick) {
        const kind: RideKind = pick.transport === 'rad' ? 'walk' : pick.transport;
        const { pts, board } = this.routes.ride(node, pick.to, kind);
        this.endWalk(sp);
        sp.group.visible = true;
        sp.walk = this.walk(pts, kind, board);
        sp.walk.dur = 6500;
        this.board(sp, kind, SCHATTEN_RED, true);
        sp.label.visible = false;
        this.following = view.players[0].id;
      }
      const dir = this.camera.position.clone().sub(this.controls.target).setY(0).setLength(230);
      this.fly(here.clone().setY(here.y + 8), here.clone().add(dir).setY(here.y + 170), 900);
    }
  }

  private animateFinale(now: number) {
    const f = this.finale!;
    if (!f.won || f.start < 0 || this.flight || this.top) return;
    // Kamera kreist langsam um die Festnahme
    const n = this.nodes.get(f.node)!.node;
    const y = this.h(n.x, n.y);
    const a = (now - f.start) / 4200;
    this.controls.target.set(n.x, y + 10, n.y);
    this.camera.position.set(n.x + Math.cos(a) * 210, y + 150, n.y + Math.sin(a) * 210);
  }

  // ---------- Auftauchen ----------

  private startSpot(node: number) {
    const n = this.nodes.get(node)?.node;
    if (!n) return;
    const gy = this.h(n.x, n.y);
    const here = new THREE.Vector3(n.x, gy, n.y);
    this.following = null;
    if (this.top) {
      this.fly(here, this.above(here, 420), 1100);
    } else {
      // aus der aktuellen Blickrichtung, etwas näher und flacher
      const dir = this.camera.position.clone().sub(this.controls.target).setY(0);
      if (dir.lengthSq() < 1) dir.set(0, 0, 1);
      dir.setLength(250);
      this.fly(here.clone().setY(gy + 10), here.clone().add(dir).setY(gy + 190), 1100);
    }
    this.showing = { node, start: performance.now() + 1100 };
    this.spotCone.position.set(n.x, gy, n.y);
    this.spotLight.position.set(n.x + 30, gy + 230, n.y + 20);
    this.spotLight.target.position.set(n.x, gy, n.y);
  }

  /** Lichtkegel blendet auf, die Gestalt wächst aus dem Nebel, dann verblasst das Licht. */
  private animateSpot(now: number) {
    const s = this.showing!;
    const t = (now - s.start) / SPOT_MS;
    const piece = this.props ? this.pieces.get(this.props.view.players[0].id) : undefined;
    const cone = this.spotCone.material as THREE.MeshBasicMaterial;
    if (t >= 1) {
      this.showing = null;
      this.spotCone.visible = false;
      this.spotLight.intensity = 0;
      if (piece) piece.body.scale.setScalar(1.1);
      return;
    }
    const k = Math.max(0, t);
    // an: 0–15 %, halten, aus: 70–100 %
    const light = k < 0.15 ? k / 0.15 : k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
    this.spotCone.visible = t > 0;
    cone.opacity = 0.2 * light;
    this.spotLight.intensity = 1100 * light;
    if (piece) {
      // wächst zwischen 10 % und 45 % aus dem Boden
      const grow = Math.min(1, Math.max(0.02, (k - 0.1) / 0.35));
      piece.body.scale.set(1.1, 1.1 * ease(grow), 1.1);
    }
  }

  // ---------- Kamera ----------

  /** Ganze Stadt schräg von Süden. */
  overview(instant = false) {
    const { width, height } = this.map;
    this.following = null;
    if (this.top) {
      const t = new THREE.Vector3(width / 2, 0, height / 2);
      const visible = Math.max(height, width / this.camera.aspect) * 1.06;
      this.fly(t, this.above(t, visible), instant ? 0 : 1100);
      return;
    }
    const t = new THREE.Vector3(width / 2, 0, height / 2 - 40);
    const d = Math.max(width, height) * 0.95;
    const pos = new THREE.Vector3(width / 2, d * 0.82, height / 2 + d * 0.62);
    this.following = null;
    this.fly(t, pos, instant ? 0 : 1100);
  }

  /** Hinter die Figur am Zug, Blick auf ihre möglichen Ziele. */
  focusActive(instant = false) {
    const p = this.props;
    if (!p || p.activeIndex === null) return;
    const pl = p.view.players[p.activeIndex];
    if (!pl || pl.position === UNKNOWN) return;
    const piece = this.pieces.get(pl.id);
    const here = piece?.group.visible ? piece.group.position.clone() : this.spot(p.view, p, p.activeIndex);
    const targets = p.targets.map((id) => this.nodes.get(id)?.node).filter((n): n is MapNode => !!n);
    const dir = new THREE.Vector3();
    let spread = 120;
    if (targets.length) {
      const c = new THREE.Vector3();
      for (const n of targets) {
        c.add(new THREE.Vector3(n.x, 0, n.y));
        spread = Math.max(spread, Math.hypot(n.x - here.x, n.y - here.z));
      }
      c.divideScalar(targets.length);
      dir.subVectors(c, here).setY(0);
    }
    if (this.top) {
      // Draufsicht: Figur und Ziele mittig ins Bild, nicht drehen
      const box = new THREE.Box3().expandByPoint(here.clone().setY(0));
      for (const n of targets) box.expandByPoint(new THREE.Vector3(n.x, 0, n.y));
      const size = box.getSize(new THREE.Vector3());
      const visible = Math.max(320, size.z * 1.5 + 140, (size.x * 1.5 + 140) / this.camera.aspect);
      const center = box.getCenter(new THREE.Vector3());
      this.following = null;
      this.fly(center, this.above(center, visible), instant ? 0 : 1100);
      return;
    }
    if (dir.length() < 20) dir.subVectors(this.controls.target, this.camera.position).setY(0);
    if (dir.length() < 1) dir.set(0, 0, -1);
    dir.normalize();
    const look = here.clone().addScaledVector(dir, Math.min(spread * 0.3, 140));
    look.y = this.h(look.x, look.z) + 8;
    const dist = Math.min(800, Math.max(240, spread * 1.5 + 90));
    const pos = look.clone().addScaledVector(dir, -dist * 0.78);
    // am Berg nie in den Hang fliegen
    pos.y = Math.max(look.y + dist * 0.62, this.h(pos.x, pos.z) + 60);
    this.following = null;
    this.fly(look, pos, instant ? 0 : 1300);
  }

  /** Kameraposition senkrecht über `t`, so dass `visible` Karteneinheiten (Höhe) ins Bild passen. */
  private above(t: THREE.Vector3, visible: number): THREE.Vector3 {
    const d = visible / 2 / TAN_TOP;
    // winziger Versatz nach Süden: Norden bleibt oben wie auf dem Stadtplan
    return new THREE.Vector3(t.x, d, t.z + d * 0.002);
  }

  /**
   * Haltestellenschilder: nah dran klein auf dem kurzen Mast, von weit weg wachsen sie bis zu
   * einer festen Bildschirmgröße mit. In der Draufsicht liegen sie mittig auf der Station
   * (ohne Mast); steht dort eine Figur, rücken sie nach Norden über sie hinaus.
   */
  private placeSigns() {
    const px = this.renderer.domElement.clientHeight || 1;
    const tanHalf = Math.tan(((this.camera.fov / 2) * Math.PI) / 180);
    const cam = this.camera.position;
    if (this.poles) this.poles.visible = !this.top;
    // Draufsicht: Solange ein Feld gewählt werden soll, treten die übrigen Schilder zurück
    let choosing = false;
    for (const n of this.nodes.values()) if (n.target.visible) choosing = true;
    for (const n of this.nodes.values()) {
      const { x, y } = n.node;
      const sx = this.top ? x : x + POLE_DX;
      const sz = this.top ? y : y + POLE_DZ;
      const gy = this.h(sx, sz);
      const dist = Math.hypot(cam.x - sx, cam.y - gy - POLE_H, cam.z - sz);
      // Welteinheiten je Bildschirmpixel in dieser Entfernung
      const perPx = (2 * dist * tanHalf) / px;
      const s = Math.min(SIGN_MAX, Math.max(SIGN_MIN, (SIGN_PX * perPx) / n.signH)) * n.signK;
      const w = n.signW * s;
      const h = n.signH * s;
      n.sign.scale.set(w, h, 1);
      if (this.top) {
        // flach über der Station; mit Figur darauf ein Stück nach Norden (oben)
        n.sign.position.set(x, gy + 36, n.occupied ? y - 9 - h / 2 : y);
      } else {
        n.sign.position.set(sx, gy + POLE_H + h / 2 - 0.5, sz);
      }
      (n.sign.material as THREE.SpriteMaterial).opacity = this.top && choosing && !n.target.visible ? 0.45 : 1;
      // Zielring: von oben läge er unter dem Schild – dann wächst er, bis er gut sichtbar
      // darum herum leuchtet, und Dächer verdecken ihn nicht
      const ring = n.target.material as THREE.MeshBasicMaterial;
      ring.depthTest = !this.top;
      n.target.renderOrder = this.top ? 5 : 0;
      let f = 1;
      if (this.top && n.target.visible) {
        const reach = n.occupied ? Math.hypot(w / 2, 9 + h) : Math.hypot(w, h) / 2;
        f = Math.max(1, (reach + 5 * perPx) / 13);
      }
      n.target.scale.set(f, 1, f);
      // Lichtfleck atmet sanft (alle im Gleichtakt), damit er auch auf hellem Pflaster auffällt
      ring.opacity = n.target.visible ? 0.86 + 0.14 * Math.sin(performance.now() / 380) : 1;
    }
  }

  /** Draufsicht an/aus: Kamera fährt senkrecht nach oben bzw. zurück hinter die Figur. */
  setTopView(on: boolean) {
    if (on === this.top) return;
    const c = this.controls;
    const visibleNow = 2 * this.camera.position.distanceTo(c.target) * Math.tan(((this.camera.fov / 2) * Math.PI) / 180);
    this.top = on;
    c.enableRotate = !on;
    c.mouseButtons.LEFT = on ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
    c.touches.ONE = on ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
    c.minDistance = on ? 180 / TAN_TOP : 45;
    c.maxDistance = on ? 1400 / TAN_TOP : 2600;
    c.maxPolarAngle = on ? 0.01 : 1.38;
    this.following = null;
    if (!this.props) return;
    if (on) {
      const t = c.target.clone().setY(0);
      this.fly(t, this.above(t, Math.min(2000, Math.max(360, visibleNow))), 1000);
    } else if (this.props.activeIndex !== null && this.props.targets.length) {
      this.focusActive();
    } else {
      this.overview();
    }
  }

  private fly(target: THREE.Vector3, pos: THREE.Vector3, dur: number) {
    const fov = this.top ? FOV_TOP : FOV_3D;
    if (dur <= 0) {
      this.flight = null;
      this.controls.target.copy(target);
      this.camera.position.copy(pos);
      this.setFov(fov);
      this.controls.update();
      return;
    }
    this.flight = {
      fromT: this.controls.target.clone(),
      toT: target,
      fromP: this.camera.position.clone(),
      toP: pos,
      fromF: this.camera.fov,
      toF: fov,
      start: performance.now(),
      dur,
    };
  }

  private setFov(fov: number) {
    if (this.camera.fov === fov) return;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

  // ---------- Bild für Bild ----------

  private frame = () => {
    const now = performance.now();
    const t = now / 1000;
    const p = this.props;
    const raw = this.lastNow ? now - this.lastNow : 0;
    const dt = Math.min(250, raw);
    this.lastNow = now;
    const q = this.quality.frame(now, raw, document.hidden);
    if (q !== null) this.applyQuality(q);
    // Schnee bleibt liegen: bei vollem Schneefall nach etwa 45 Sekunden alles weiß
    if (this.weather?.winter) this.snowCover.value = Math.min(1, this.snowCover.value + (this.weather.snowing * dt) / 45000);
    this.winterLights?.tick(now);

    // Laufende Figuren
    let walking = false;
    for (const [id, piece] of this.pieces) {
      const w = piece.walk;
      if (!w) continue;
      const k = Math.min(1, (now - w.start) / w.dur);
      // Fahrzeuge: sanftes Anfahren und Bremsen, ohne Spurt in der Mitte
      const s = (w.kind === 'walk' ? ease(k) : k * k * (3 - 2 * k)) * w.cum[w.cum.length - 1];
      const at = pointAt(w.pts, w.cum, s);
      const prev = piece.group.position.clone();
      piece.group.position.copy(at.pos);
      // Fähre: zu Fuß zum Anleger, dann ins Boot, am anderen Ufer wieder aus
      const afoot = w.kind === 'walk' || (!!w.board && (s < w.board[0] || s > w.board[1]));
      if (w.board) {
        const v = piece.rides[w.kind];
        if (v) v.visible = !afoot;
        piece.body.visible = afoot;
        piece.ring.visible = afoot;
      }
      if (afoot) piece.group.position.y += Math.abs(Math.sin((s / 14) * Math.PI)) * 3 * (1 - k * k);
      else {
        const v = piece.rides[w.kind];
        if (v && w.kind === 'tram' && poseTram(v, w.pts, w.cum, s, now, piece.group.position)) {
          // Tram: Lage aus den Drehgestellen (siehe poseTram)
        } else if (v && w.kind === 'metro') {
          // Metro: wie ein Zug auf der Strecke, ohne Nachziehen und ohne Wenden
          poseTrain(v, w.pts, w.cum, s, METRO_HALF, piece.group.position);
        } else if (v) {
          // Richtung voraus geglättet und gedämpft nachgezogen: kein Ruck an Knicken
          const look = w.kind === 'metro' ? 12 : w.kind === 'seilbahn' ? 4 : 9;
          const target = headingAlong(w.pts, w.cum, s, look);
          w.yaw = Number.isFinite(w.yaw) ? dampAngle(w.yaw, target, Math.min(120, now - w.last), 220) : target;
          w.last = now;
          v.rotation.y = w.yaw;
        }
      }
      if (this.following === id && !this.flight) {
        // Kamera fährt mit (gleicher Abstand)
        const now3 = piece.group.position;
        const d = new THREE.Vector3(now3.x - prev.x, this.h(now3.x, now3.z) - this.h(prev.x, prev.z), now3.z - prev.z);
        this.controls.target.add(d);
        this.camera.position.add(d);
      }
      if (k >= 1) {
        this.endWalk(piece);
        piece.group.position.copy(w.pts[w.pts.length - 1]);
        piece.group.position.y = this.h(piece.group.position.x, piece.group.position.z);
        if (this.following === id) this.following = null;
      } else walking = true;
    }

    this.traffic?.tick(now);
    this.mixCitySound(now);
    this.life?.tick(now);
    this.mist?.tick(now);
    if (this.birds) {
      const figs: THREE.Vector3[] = [];
      this.pieces.forEach((p) => p.group.visible && figs.push(p.group.position));
      this.birds.tick(now, figs);
    }
    if (this.weather) {
      // Weit weg gezoomt wäre der Regen nur ein Fleck: dann ausblenden (Blitze bleiben)
      const dist = this.camera.position.distanceTo(this.controls.target);
      this.weather.group.visible = dist < 900;
      const flash = this.weather.tick(now, this.controls.target);
      this.hemi.intensity = this.hemiBase + flash * 3.5;
    }
    this.city?.tick(now, this.camera.position);
    tickClouds(now, windAt(now).a, this.rainNow);

    // Auftauchen des Schattens: erst wenn alle stehen und niemand gerade die Kamera hält
    if (this.pendingSpot && !walking && p && !p.paused && p.spotlight?.show && !this.userMoving && !this.showing) {
      this.startSpot(this.pendingSpot.node);
      this.pendingSpot = null;
    }
    if (this.showing) this.animateSpot(now);
    if (this.finale) this.animateFinale(now);
    for (const sp of this.sirens) {
      (sp.material as THREE.SpriteMaterial).opacity = 0.35 + 0.65 * Math.max(0, Math.sin(now / 110 + sp.userData.phase));
    }
    this.effects = this.effects.filter((e) => {
      const k = (now - e.start) / e.dur;
      if (k >= 1) {
        this.scene.remove(e.obj);
        e.obj.traverse((o) => {
          (o as THREE.Mesh).geometry?.dispose();
          ((o as THREE.Mesh).material as THREE.Material | undefined)?.dispose();
        });
        return false;
      }
      e.tick(Math.max(0, k));
      return true;
    });

    // Neuer Zug: erst wenn alle Figuren stehen
    if (this.pendingFocus && !walking && !this.showing && !(this.pendingSpot && p?.spotlight?.show) && p && !p.paused && !this.userMoving) {
      this.lastFocus = this.pendingFocus;
      this.pendingFocus = null;
      this.focusActive();
    }

    if (this.flight) {
      const f = this.flight;
      const k = Math.min(1, (now - f.start) / f.dur);
      const e = ease(k);
      this.controls.target.lerpVectors(f.fromT, f.toT, e);
      this.camera.position.lerpVectors(f.fromP, f.toP, e);
      // Bildwinkel gleitend ändern (Wechsel zur Draufsicht wie ein langsames Heranzoomen)
      this.setFov(f.fromF + (f.toF - f.fromF) * e);
      // in der Mitte der Fahrt etwas anheben – wirkt wie ein Schwenk über die Dächer
      if (f.fromF === f.toF) this.camera.position.y += Math.sin(k * Math.PI) * f.fromP.distanceTo(f.toP) * 0.12;
      if (k >= 1) this.flight = null;
    }
    this.controls.update();
    // Kamera nie unter das Gelände (Berg der Felsenburg, Hügel der Nebelinsel)
    const ground = this.h(this.camera.position.x, this.camera.position.z) + 14;
    if (this.camera.position.y < ground) this.camera.position.y = ground;

    this.placeSigns();

    // Figur am Zug wippt, Ziele pulsieren
    if (p) {
      for (const [id, piece] of this.pieces) {
        const active = p.activeIndex !== null && p.view.players[p.activeIndex]?.id === id;
        piece.body.position.y = active && !piece.walk ? 1.5 + Math.sin(t * 3) * 1.5 : 0;
        (piece.ring.material as THREE.MeshBasicMaterial).opacity = piece.isGhost ? 0.45 : active ? 1 : 0.8;
        // Ring folgt der Neigung des Hangs (gegen die Drehung der Gruppe gerechnet)
        const gp = piece.group.position;
        piece.ring.quaternion.copy(piece.group.quaternion).invert().multiply(this.tilt(gp.x, gp.z));
      }
      const pulse = 0.55 + 0.45 * Math.sin(t * 4.8);
      for (const n of this.nodes.values()) {
        // von oben ist der Ring das einzige Zeichen fürs Ziel: dort nie fast unsichtbar
        const ringPulse = this.top ? 0.55 + 0.45 * pulse : pulse;
        if (n.target.visible) (n.target.material as THREE.MeshBasicMaterial).opacity = n.node.id === p.selected ? 1 : ringPulse;
      }
    }

    // Schatten werfen nur in der Nähe des Blickpunkts (scharf), Ausschnitt wächst mit dem Abstand
    const dist = this.camera.position.distanceTo(this.controls.target);
    // Nah- und Fernebene mitziehen (Draufsicht ist sehr weit weg) – hält die Tiefe genau
    const near = Math.max(4, dist * 0.04);
    if (Math.abs(this.camera.near - near) > near * 0.2) {
      this.camera.near = near;
      this.camera.far = dist * 4 + 4000;
      this.camera.updateProjectionMatrix();
    }
    // sichtbarer Ausschnitt am Blickpunkt (halbe Breite)
    const seen = dist * Math.tan(((this.camera.fov / 2) * Math.PI) / 180) * this.camera.aspect;
    // Schattenausschnitt nur in festen Stufen ändern (je ×1,25): ändert er sich in jedem Bild ein
    // wenig (beim Ausrollen der Kamera), „schwimmen" die Schattenkanten und bilden Streifen.
    const want = Math.min(1100, Math.max(160, seen * 1.3));
    const half = Math.min(1100, 160 * SHADOW_STEP ** Math.ceil(Math.log(want / 160) / Math.log(SHADOW_STEP)));
    const cam = this.sun.shadow.camera;
    if (cam.right !== half) {
      cam.left = -half;
      cam.right = half;
      cam.top = half;
      cam.bottom = -half;
      cam.near = 10;
      cam.far = 3000;
      cam.updateProjectionMatrix();
    }
    // Mittelpunkt auf das Raster der Schattenkarte einrasten (im Lichtraum): so liegen die
    // Schatten-Pixel immer an derselben Stelle der Stadt, egal wie die Kamera gleitet.
    const texel = (2 * half) / this.sun.shadow.mapSize.x;
    const c = this.controls.target.clone().setY(0);
    const r = c.dot(this.lightRight);
    const u = c.dot(this.lightUp);
    c.addScaledVector(this.lightRight, Math.round(r / texel) * texel - r);
    c.addScaledVector(this.lightUp, Math.round(u / texel) * texel - u);
    this.sun.target.position.copy(c);
    this.sun.position.copy(c).add(this.sunOffset);
    this.sun.shadow.normalBias = texel * 0.9;

    this.draw();
    this.takePhoto(now);
  };

  /**
   * Tatortfoto: gut vier Sekunden nach Beginn der Schlussszene ein Bild aus der Mitte schneiden
   * (direkt nach dem Zeichnen, solange das Bild noch im Puffer liegt).
   */
  private takePhoto(now: number) {
    const f = this.finale;
    if (!f || this.photoTaken || !this.onPhoto) return;
    if (now - this.finaleBegan < 4500) return;
    this.photoTaken = true;
    try {
      const src = this.renderer.domElement;
      const side = Math.min(src.width, src.height * 1.15);
      const out = Math.min(900, Math.round(side));
      const c = document.createElement('canvas');
      c.width = out;
      c.height = Math.round(out / 1.15);
      const sh = side / 1.15;
      c.getContext('2d')!.drawImage(src, (src.width - side) / 2, (src.height - sh) / 2, side, sh, 0, 0, c.width, c.height);
      this.onPhoto(c.toDataURL('image/jpeg', 0.9));
    } catch {
      // ohne Foto geht es auch
    }
  }

  /**
   * Stadtgeräusche nach dem, was die Kamera zeigt: Wellen und Möwen am Wasser, Wind am Berg,
   * leises Bimmeln einfahrender Straßenbahnen in der Nähe. Weit herausgezoomt alles leiser.
   */
  private mixCitySound(now: number) {
    const bells = this.traffic?.takeBells() ?? [];
    if (now - this.lastMix < 300 && !bells.length) return;
    const c = this.controls.target;
    const dist = this.camera.position.distanceTo(c);
    const near = Math.min(1, Math.max(0.2, (1500 - dist) / 1100));
    if (bells.length) {
      for (const b of bells) {
        const d = Math.hypot(b.x - c.x, b.z - c.z);
        if (d < 260 && dist < 1000) cityBell((1 - d / 260) * near * 0.6);
      }
    }
    if (now - this.lastMix < 300) return;
    this.lastMix = now;
    // Wasser im Umkreis: Anteil der Stichproben auf See oder Fluss
    const geo = geoOf(this.map);
    let water = 0;
    const R = 200;
    const samples = 16;
    for (let i = 0; i < samples; i++) {
      const a = (i / samples) * Math.PI * 2;
      const r = i % 2 ? R : R * 0.5;
      const pt: [number, number] = [c.x + Math.cos(a) * r, c.z + Math.sin(a) * r];
      if (geo.inSea(pt) || geo.inRiver(pt)) water++;
    }
    const wet = Math.min(1, (water / samples) * 2.2);
    // Höhe über dem Ufer (Felsenburg: Berg bis gut 200)
    const high = Math.min(1, Math.max(0, this.h(c.x, c.z) / 160));
    setCityMix({
      waves: Math.max(0.08, wet) * near,
      wind: Math.max(high, 0.1 * (1 - near)) * (0.4 + 0.6 * near),
      gulls: wet * near * (1 - this.dark),
    });
  }

  /** Grafikstufe umsetzen: Auflösung, Sonnenschatten, Passanten (siehe quality3d.ts). */
  private applyQuality(q: Quality) {
    const dpr = window.devicePixelRatio || 1;
    this.renderer.setPixelRatio(Math.min(dpr, q === 2 ? 2 : q === 1 ? 1.5 : 1));
    this.fit();
    const size = q === 2 ? this.fullShadow : 1024;
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.sun.castShadow = q > 0;
    this.city?.setDetail(q);
    this.kit.setDetail(q);
    if (this.life) this.life.density = q === 2 ? 1 : q === 1 ? 0.5 : 0.25;
    if (this.traffic) this.traffic.smokeFull = q > 0;
    // neuere Stimmungseffekte: auf Stufe 0 aus bzw. ausgedünnt
    setGroundDetail(q);
    setCloudDetail(q);
    this.mist?.setDetail(q);
    if (this.birds) this.birds.group.visible = q > 0;
  }

  /** Ein Bild zeichnen – mit Miniatur-Look nur in der Schrägansicht (von oben soll alles lesbar sein). */
  private draw() {
    if (this.miniature && !this.top && this.quality.level > 0) {
      this.tiltShift ??= new TiltShift(this.renderer, this.scene, this.camera);
      this.tiltShift.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  /** Miniatur-Look an/aus (Ränder oben und unten weich wie bei einem Modellbahn-Foto). */
  setMiniature(on: boolean) {
    this.miniature = on;
  }

  // ---------- Bedienung ----------

  private pick(ev: PointerEvent): number | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(v, this.camera);
    const hit = this.raycaster.intersectObjects(this.hits, false)[0];
    return hit ? (hit.object.userData.node as number) : null;
  }

  private onDown = (ev: PointerEvent) => {
    this.down = { x: ev.clientX, y: ev.clientY, t: performance.now() };
  };

  private onUp = (ev: PointerEvent) => {
    const d = this.down;
    this.down = null;
    if (!d || Math.hypot(ev.clientX - d.x, ev.clientY - d.y) > 8 || performance.now() - d.t > 600) return;
    const id = this.pick(ev);
    if (id !== null) this.onTap(id);
  };

  private onMove = (ev: PointerEvent) => {
    if (ev.pointerType !== 'mouse' || ev.buttons) return;
    const id = this.pick(ev);
    this.renderer.domElement.style.cursor = id !== null && this.props?.targets.includes(id) ? 'pointer' : '';
  };

  private fit() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.tiltShift?.setSize(this.renderer);
  }

  dispose() {
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.resize.disconnect();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.onDown);
    canvas.removeEventListener('pointerup', this.onUp);
    canvas.removeEventListener('pointermove', this.onMove);
    this.controls.dispose();
    this.tiltShift?.dispose();
    this.envTex?.dispose();
    setCityMix(null);
    this.city?.dispose();
    this.kit.dispose();
    this.mist?.dispose();
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      mesh.geometry?.dispose();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((m) => {
        (m as THREE.SpriteMaterial).map?.dispose();
        m.dispose();
      });
    });
    this.renderer.dispose();
    canvas.remove();
  }
}
