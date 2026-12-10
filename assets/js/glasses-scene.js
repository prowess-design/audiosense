/* ==========================================================================
   Glasses scene: a procedural Audiosense frame with five time-of-flight
   sensor fields. Four states follow the "How it works" steps:
   sense -> understand -> guide -> power.
   Units are roughly centimetres for the frame; the street is stylised.
   ========================================================================== */
import * as THREE from 'three';
import { RoomEnvironment } from '../vendor/three/addons/RoomEnvironment.js';

const COL = { cyan: 0x3fdcf5, teal: 0x34d6b8, violet: 0xb9a3ff, amber: 0xffc65c, slate: 0x6a7b92 };
const v3 = (h) => new THREE.Vector3(((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255);

/* Camera + scene settings for each step. */
const STATES = {
  sense:      { cam: [-38, 16, 50],   tgt: [-1.5, 0, 10.5], cone: 15, sensors: 1,  env: 0, hi: 0, sound: 0, fold: 0, kase: 0, spin: 1 },
  understand: { cam: [-128, 74, -6],  tgt: [0, -12, 31],  cone: 58, sensors: 0.2, env: 1, hi: 1, sound: 0, fold: 0, kase: 0, spin: 0 },
  guide:      { cam: [43, 10, 5],     tgt: [2.5, 0.2, -5.5], cone: 15, sensors: 0.1, env: 0, hi: 0, sound: 1, fold: 0, kase: 0, spin: 0 },
  power:      { cam: [-17, 21, 31],   tgt: [0, -1.2, -1], cone: 6,  sensors: 0,    env: 0, hi: 0, sound: 0, fold: 1, kase: 1, spin: 0.4 },
};

/* Five sensors: position on the frame, pointing direction, colour, field of view, zone grid. */
const SENSORS = [
  { key: 'forward', pos: [0, 0.98, 0.6],   dir: [0, -0.06, 1],   color: COL.cyan,   h: 22, v: 15, grid: [48, 32] },
  { key: 'head',    pos: [0, 2.5, 0.35],   dir: [0, 0.85, 1],    color: COL.violet, h: 20, v: 20, grid: [8, 8] },
  { key: 'ground',  pos: [0, 0.5, 0.5],    dir: [0, -1, 1],      color: COL.teal,   h: 20, v: 20, grid: [8, 8] },
  { key: 'left',    pos: [7.62, 1.35, 0.1], dir: [1, -0.05, 0.8],  color: COL.teal,   h: 20, v: 20, grid: [8, 8] },
  { key: 'right',   pos: [-7.62, 1.35, 0.1], dir: [-1, -0.05, 0.8], color: COL.teal,   h: 20, v: 20, grid: [8, 8] },
];

function rrect(path, cx, cy, w, h, rt, rb) {
  const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2;
  path.moveTo(x0 + rb, y0);
  path.lineTo(x1 - rb, y0);
  path.quadraticCurveTo(x1, y0, x1, y0 + rb);
  path.lineTo(x1, y1 - rt);
  path.quadraticCurveTo(x1, y1, x1 - rt, y1);
  path.lineTo(x0 + rt, y1);
  path.quadraticCurveTo(x0, y1, x0, y1 - rt);
  path.lineTo(x0, y0 + rb);
  path.quadraticCurveTo(x0, y0, x0 + rb, y0);
  return path;
}

/* ---------- Frame ---------- */
function buildGlasses() {
  const group = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x8a96a6, metalness: 0.85, roughness: 0.3, envMapIntensity: 1.1 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0c1119, metalness: 0.4, roughness: 0.25 });
  const lensMat = new THREE.MeshPhysicalMaterial({ color: 0xbfe9ff, metalness: 0, roughness: 0.05, transparent: true, opacity: 0.16, envMapIntensity: 1.6, side: THREE.DoubleSide, depthWrite: false });
  const edgeMat = new THREE.LineBasicMaterial({ color: COL.cyan, transparent: true, opacity: 0.22, depthWrite: false });
  const meshes = [];
  const add = (geo, mat, parent = group) => {
    const m = new THREE.Mesh(geo, mat);
    parent.add(m);
    meshes.push(m);
    return m;
  };
  const bevel = { bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.07, bevelSegments: 3, curveSegments: 28 };

  // Rims and lenses
  for (const side of [-1, 1]) {
    const cx = side * 3.55;
    const shape = rrect(new THREE.Shape(), cx, 0, 6.2, 4.4, 1.1, 2.0);
    shape.holes.push(rrect(new THREE.Path(), cx, 0.04, 5.45, 3.7, 0.8, 1.7));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.36, ...bevel });
    geo.translate(0, 0, -0.18);
    const rim = add(geo, frameMat);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 35), edgeMat);
    rim.add(edges);
    const lens = add(new THREE.ShapeGeometry(rrect(new THREE.Shape(), cx, 0.04, 5.45, 3.7, 0.8, 1.7), 24), lensMat);
    lens.position.z = 0.02;
  }
  // Brow bar (houses the forward and head-height sensors)
  const brow = new THREE.ExtrudeGeometry(rrect(new THREE.Shape(), 0, 1.92, 14.8, 0.78, 0.38, 0.38), { depth: 0.62, ...bevel, curveSegments: 16 });
  brow.translate(0, 0, -0.38);
  const browMesh = add(brow, frameMat);
  browMesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(brow, 35), edgeMat));
  // Bridge
  const bridge = add(new THREE.BoxGeometry(1.3, 0.62, 0.46), frameMat);
  bridge.position.set(0, 0.85, 0);
  // End pieces (hinges)
  for (const side of [-1, 1]) {
    const end = add(new THREE.BoxGeometry(0.62, 1.15, 1.6), frameMat);
    end.position.set(side * 7.28, 1.35, -0.6);
  }

  // Temples on hinge pivots so they can fold
  const temples = [];
  const prof = new THREE.Shape();
  prof.moveTo(0, 0.44);
  prof.lineTo(11.2, 0.3);
  prof.quadraticCurveTo(13.5, 0.26, 14.7, -2.25);
  prof.lineTo(14.15, -2.6);
  prof.quadraticCurveTo(12.9, -0.36, 11.0, -0.33);
  prof.lineTo(0, -0.44);
  prof.closePath();
  const templeGeo = new THREE.ExtrudeGeometry(prof, { depth: 0.36, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 2, curveSegments: 18 });
  templeGeo.translate(0, 0, -0.18);
  templeGeo.rotateY(Math.PI / 2); // profile runs backwards along -z
  const podGeo = new THREE.CapsuleGeometry(0.5, 1.7, 6, 16);
  podGeo.rotateX(Math.PI / 2);
  const ringGeo = new THREE.RingGeometry(0.92, 1.0, 56);
  ringGeo.rotateY(Math.PI / 2);

  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 7.32, 1.35, -1.35);
    group.add(pivot);
    const temple = add(templeGeo, frameMat, pivot);
    temple.add(new THREE.LineSegments(new THREE.EdgesGeometry(templeGeo, 35), edgeMat));
    // Bone-conduction pod sits just in front of the ear
    const pod = add(podGeo, darkMat, pivot);
    pod.position.set(-side * 0.32, -0.12, -10.7);
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.22, 20), new THREE.MeshBasicMaterial({ color: COL.cyan }));
    dot.position.set(side * 0.26, -0.12, -10.7);
    dot.rotation.y = side * Math.PI / 2;
    pivot.add(dot);
    // Sound rings for the "guide" state
    const rings = [];
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: COL.cyan, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
      const ring = new THREE.Mesh(ringGeo, mat);
      ring.position.set(side * 0.45, -0.12, -10.7);
      ring.visible = false;
      pivot.add(ring);
      rings.push(ring);
    }
    const anchor = new THREE.Object3D();
    anchor.position.set(side * 1.2, 2.4, -10.7);
    pivot.add(anchor);
    temples.push({ pivot, side, rings, anchor });
  }

  return { group, temples, meshes, materials: [frameMat, darkMat, lensMat, edgeMat] };
}

/* ---------- Sensor fields ---------- */
const FIELD_VERT = /* glsl */ `
  attribute float aT;
  varying float vT;
  void main() {
    vT = aT;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const FIELD_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uOpacity;
  varying float vT;
  void main() {
    float body = (1.0 - vT) * 0.12 + 0.025;
    float f = fract(vT * 3.0 - uTime * 0.85);
    float band = (1.0 - smoothstep(0.0, 0.07, f)) * (1.0 - vT * 0.5);
    float a = (body + band * 0.32) * uOpacity;
    gl_FragColor = vec4(uColor, a);
  }
`;
const GRID_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uSize;
  uniform float uOpacity;
  attribute float aSeed;
  varying float vA;
  void main() {
    vA = (0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * 2.4 + aSeed * 40.0))) * uOpacity;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = uSize;
  }
`;
const GRID_FRAG = /* glsl */ `
  uniform vec3 uColor;
  varying float vA;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    gl_FragColor = vec4(uColor, vA * (1.0 - smoothstep(0.25, 0.5, d)));
  }
`;

function buildSensor(def, dpr, shared) {
  const th = Math.tan(THREE.MathUtils.degToRad(def.h));
  const tv = Math.tan(THREE.MathUtils.degToRad(def.v));
  const corners = [[-th, -tv, 1], [th, -tv, 1], [th, tv, 1], [-th, tv, 1]];

  const pos = [];
  const t = [];
  for (let i = 0; i < 4; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % 4];
    pos.push(0, 0, 0, ...a, ...b);
    t.push(0, 1, 1);
  }
  const faceGeo = new THREE.BufferGeometry();
  faceGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  faceGeo.setAttribute('aT', new THREE.Float32BufferAttribute(t, 1));
  const faceMat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: v3(def.color) }, uTime: shared.uTime, uOpacity: { value: 1 } },
    vertexShader: FIELD_VERT,
    fragmentShader: FIELD_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const faces = new THREE.Mesh(faceGeo, faceMat);

  const lp = [];
  corners.forEach((c, i) => {
    lp.push(0, 0, 0, ...c);
    lp.push(...c, ...corners[(i + 1) % 4]);
  });
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
  const lineMat = new THREE.LineBasicMaterial({ color: def.color, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
  const lines = new THREE.LineSegments(lineGeo, lineMat);

  const [gc, gr] = def.grid;
  const gp = new Float32Array(gc * gr * 3);
  const seeds = new Float32Array(gc * gr);
  for (let y = 0, i = 0; y < gr; y++) {
    for (let x = 0; x < gc; x++, i++) {
      gp[i * 3] = (-1 + (2 * x + 1) / gc) * th * 0.94;
      gp[i * 3 + 1] = (-1 + (2 * y + 1) / gr) * tv * 0.94;
      gp[i * 3 + 2] = 1;
      seeds[i] = Math.random();
    }
  }
  const gridGeo = new THREE.BufferGeometry();
  gridGeo.setAttribute('position', new THREE.BufferAttribute(gp, 3));
  gridGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  const gridMat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: v3(def.color) }, uTime: shared.uTime, uSize: { value: (gc > 8 ? 2.2 : 3.6) * dpr }, uOpacity: { value: 1 } },
    vertexShader: GRID_VERT,
    fragmentShader: GRID_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const grid = new THREE.Points(gridGeo, gridMat);

  const field = new THREE.Group();
  field.add(faces, lines, grid);
  field.position.set(...def.pos);
  field.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...def.dir).normalize());

  // Sensor "eye" on the frame
  const eye = new THREE.Mesh(
    new THREE.CircleGeometry(0.26, 24),
    new THREE.MeshBasicMaterial({ color: def.color }),
  );
  eye.position.set(...def.pos);
  eye.quaternion.copy(field.quaternion);
  eye.translateZ(0.02);

  return {
    field,
    eye,
    setOpacity(o) {
      faceMat.uniforms.uOpacity.value = o;
      lineMat.opacity = 0.55 * o;
      gridMat.uniforms.uOpacity.value = o;
      field.visible = o > 0.005;
    },
    setLength(l) { field.scale.setScalar(l); },
    dispose() { faceGeo.dispose(); faceMat.dispose(); lineGeo.dispose(); lineMat.dispose(); gridGeo.dispose(); gridMat.dispose(); },
  };
}

/* ---------- Stylised street for the "understand" state ---------- */
const ENV_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uEnv;
  uniform float uHi;
  uniform float uSize;
  uniform vec3 uSlate;
  uniform vec3 uCyan;
  uniform vec3 uAmber;
  uniform vec3 uViolet;
  attribute float aKind;
  varying vec3 vColor;
  varying float vA;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(uSize * 70.0 / -mv.z, 1.0, uSize * 1.6);
    vec3 hiCol = uSlate;
    float hiA = 0.55;
    if (aKind > 0.5 && aKind < 1.5) { hiCol = uCyan; hiA = 0.9; }
    else if (aKind > 1.5 && aKind < 3.5) { hiCol = uAmber; hiA = 1.0; }
    else if (aKind > 3.5 && aKind < 4.5) { hiCol = uViolet; hiA = 1.0; }
    else if (aKind > 4.5) { hiCol = uSlate * 0.7; hiA = 0.4; }
    vColor = mix(uSlate, hiCol, uHi);
    // A scanning wave moving away from the wearer
    float wave = smoothstep(6.0, 0.0, abs(position.z - mod(uTime * 38.0, 130.0)));
    vColor += wave * 0.35;
    vA = mix(0.5, hiA, uHi) * uEnv;
  }
`;
const ENV_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vA;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    gl_FragColor = vec4(vColor, vA);
  }
`;

function buildEnvironment(dpr, shared) {
  const p = [];
  const k = [];
  const push = (x, y, z, kind) => { p.push(x, y, z); k.push(kind); };
  const jitter = () => (Math.random() - 0.5) * 0.9;
  // Ground with a step down at z = 70 (wearer faces +z, so +x is the wearer's left)
  for (let x = -46; x <= 46; x += 2.6) {
    for (let z = 6; z <= 120; z += 2.6) {
      const y = z > 70 ? -46 : -40;
      const kind = z > 64 && z < 76 ? 2 : Math.abs(x) < 9 && z < 64 ? 1 : 0;
      push(x + jitter(), y, z + jitter(), kind);
    }
  }
  for (let x = -46; x <= 46; x += 2.2) {
    for (let y = -45; y <= -40.5; y += 1.4) push(x, y, 70, 2);
  }
  // Pole on the wearer's left
  for (let y = -40; y <= 4; y += 1.3) {
    for (let a = 0; a < 10; a++) {
      const ang = (a / 10) * Math.PI * 2;
      push(27 + Math.cos(ang) * 1.3, y, 40 + Math.sin(ang) * 1.3, 3);
    }
  }
  // Tree trunk on the right, with a branch overhanging at head height
  for (let y = -40; y <= 26; y += 1.4) {
    for (let a = 0; a < 12; a++) {
      const ang = (a / 12) * Math.PI * 2;
      push(-34 + Math.cos(ang) * 2.2, y, 46 + Math.sin(ang) * 2.2, 5);
    }
  }
  for (let i = 0; i < 360; i++) {
    const t = Math.random();
    const bx = -34 + t * 30;
    const by = 24 - t * 7 + Math.sin(t * 9) * 1.2;
    const bz = 46 - t * 4;
    const spread = 0.6 + t * 3.2;
    push(bx + (Math.random() - 0.5) * spread, by + (Math.random() - 0.5) * spread, bz + (Math.random() - 0.5) * spread, 4);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  geo.setAttribute('aKind', new THREE.Float32BufferAttribute(k, 1));
  const uniforms = {
    uTime: shared.uTime,
    uEnv: { value: 0 },
    uHi: { value: 0 },
    uSize: { value: 2.6 * dpr },
    uSlate: { value: v3(COL.slate) },
    uCyan: { value: v3(COL.cyan) },
    uAmber: { value: v3(COL.amber) },
    uViolet: { value: v3(COL.violet) },
  };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: ENV_VERT, fragmentShader: ENV_FRAG, transparent: true, depthWrite: false });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return { points: pts, uniforms, dispose() { geo.dispose(); mat.dispose(); } };
}

/* ---------- Charging case ---------- */
function buildCase() {
  const group = new THREE.Group();
  const shape = rrect(new THREE.Shape(), 0, 0, 17.4, 7.6, 3.3, 3.3);
  const pts = shape.getPoints(18).map((pt) => new THREE.Vector3(pt.x, 0, pt.y));
  const lineMat = new THREE.LineBasicMaterial({ color: COL.teal, transparent: true, opacity: 0, depthWrite: false });
  const bottom = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), lineMat);
  bottom.position.y = -3.3;
  const top = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), lineMat);
  top.position.y = 2.9;
  const verts = [];
  pts.forEach((pt, i) => { if (i % 6 === 0) verts.push(pt.x, -3.3, pt.z, pt.x, 2.9, pt.z); });
  const vGeo = new THREE.BufferGeometry();
  vGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  const vLines = new THREE.LineSegments(vGeo, lineMat);
  const plateMat = new THREE.MeshStandardMaterial({ color: 0x0d1522, metalness: 0.3, roughness: 0.6, transparent: true, opacity: 0 });
  const plate = new THREE.Mesh(new THREE.ShapeGeometry(shape, 18), plateMat);
  plate.rotation.x = -Math.PI / 2;
  plate.position.y = -3.32;
  const padMat = new THREE.MeshBasicMaterial({ color: COL.teal, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  const pads = [];
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(1, 1.06, 72), padMat.clone());
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -3.6;
    group.add(ring);
    pads.push(ring);
  }
  group.add(bottom, top, vLines, plate);
  group.visible = false;
  return {
    group,
    pads,
    setOpacity(o) {
      lineMat.opacity = 0.75 * o;
      plateMat.opacity = 0.85 * o;
      group.visible = o > 0.005;
    },
  };
}

/* ========================================================================== */
export async function createGlassesScene({ canvas, labelsEl }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 1000);
  scene.add(new THREE.HemisphereLight(0xcfe9ff, 0x0a1020, 0.6));
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(-10, 20, 16);
  scene.add(key);
  const rim = new THREE.PointLight(COL.cyan, 60, 60, 1.6);
  rim.position.set(8, 6, -12);
  scene.add(rim);

  const shared = { uTime: { value: 0 } };
  const glasses = buildGlasses();
  scene.add(glasses.group);

  const sensors = SENSORS.map((def) => buildSensor(def, dpr, shared));
  sensors.forEach((s) => { glasses.group.add(s.field); glasses.group.add(s.eye); });

  const env = buildEnvironment(dpr, shared);
  scene.add(env.points);

  const kase = buildCase();
  kase.group.position.z = -1.3;
  scene.add(kase.group);

  // HTML labels anchored to 3D points
  const labels = labelsEl ? {
    step: { el: labelsEl.querySelector('[data-label="step"]'), at: new THREE.Vector3(0, -37, 72), key: 'hi' },
    pole: { el: labelsEl.querySelector('[data-label="pole"]'), at: new THREE.Vector3(27, 8, 40), key: 'hi' },
    branch: { el: labelsEl.querySelector('[data-label="branch"]'), at: new THREE.Vector3(-14, 25, 44), key: 'hi' },
    path: { el: labelsEl.querySelector('[data-label="path"]'), at: new THREE.Vector3(0, -40, 30), key: 'hi' },
    speech: { el: labelsEl.querySelector('[data-label="speech"]'), at: null, key: 'sound' },
    charge: { el: labelsEl.querySelector('[data-label="charge"]'), at: new THREE.Vector3(0, -5.6, 3.4), key: 'kase' },
  } : {};

  const cur = {
    cam: new THREE.Vector3(...STATES.sense.cam),
    tgt: new THREE.Vector3(...STATES.sense.tgt),
    cone: STATES.sense.cone,
    sensors: 1, env: 0, hi: 0, sound: 0, fold: 0, kase: 0, spin: 1,
  };
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  const timer = new THREE.Timer();
  let reduced = false;
  let running = false;
  let width = 1;
  let height = 1;
  let stateName = 'sense';
  const tmp = new THREE.Vector3();
  const look = new THREE.Vector3();

  function layout() {
    width = canvas.clientWidth || 1;
    height = canvas.clientHeight || 1;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Pull back a little on tall or narrow stages so the frame fits
    camera.fov = camera.aspect < 1 ? 40 : 30;
    camera.updateProjectionMatrix();
    render();
  }

  function apply(t) {
    const spin = reduced ? 0 : cur.spin;
    glasses.group.rotation.y = Math.sin(t * 0.35) * 0.16 * spin + pointer.sx * 0.12;
    glasses.group.rotation.x = pointer.sy * 0.05;
    glasses.group.position.y = cur.kase * -0.25;

    sensors.forEach((s) => { s.setOpacity(cur.sensors); s.setLength(cur.cone); });
    env.uniforms.uEnv.value = cur.env;
    env.uniforms.uHi.value = cur.hi;
    env.points.visible = cur.env > 0.005;

    // Fold temples for the charging case
    glasses.temples.forEach(({ pivot, side, rings }) => {
      pivot.rotation.y = side * (Math.PI / 2) * 0.96 * cur.fold * (side > 0 ? 1 : 0.98);
      pivot.position.z = -1.35 - (side > 0 ? 0.55 : 0) * cur.fold;
      rings.forEach((ring, i) => {
        const ph = reduced ? (i + 1) / 4 : (t * 0.7 + i / 3) % 1;
        ring.scale.setScalar(0.8 + ph * 3.6);
        ring.material.opacity = (1 - ph) * (1 - ph) * 0.7 * cur.sound;
        ring.visible = cur.sound > 0.005;
      });
    });
    kase.setOpacity(cur.kase);
    kase.pads.forEach((ring, i) => {
      const ph = reduced ? (i + 1) / 4 : (t * 0.45 + i / 3) % 1;
      ring.scale.setScalar(4 + ph * 9);
      ring.material.opacity = (1 - ph) * 0.6 * cur.kase;
    });

    camera.position.copy(cur.cam);
    camera.position.x += pointer.sx * 2.2;
    camera.position.y += pointer.sy * 1.4;
    look.copy(cur.tgt);
    camera.lookAt(look);
  }

  function placeLabels() {
    for (const name in labels) {
      const L = labels[name];
      if (!L.el) continue;
      const vis = cur[L.key];
      if (vis < 0.01) { L.el.style.opacity = '0'; continue; }
      if (L.at) tmp.copy(L.at);
      else glasses.temples.find((tp) => tp.side > 0).anchor.getWorldPosition(tmp);
      tmp.project(camera);
      if (tmp.z > 1) { L.el.style.opacity = '0'; continue; }
      const ew = L.el.offsetWidth;
      const eh = L.el.offsetHeight;
      const left = name === 'speech';
      let x = (tmp.x * 0.5 + 0.5) * width - (left ? 0 : ew / 2);
      let y = (-tmp.y * 0.5 + 0.5) * height - eh / 2;
      x = Math.min(Math.max(x, 12), width - ew - 12);
      y = Math.min(Math.max(y, 12), height - eh - 52);
      L.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      L.el.style.opacity = String(Math.min(1, vis * 1.2));
    }
  }

  function render() {
    if (!reduced) timer.update();
    const t = reduced ? 2.2 : timer.getElapsed();
    shared.uTime.value = t;
    if (!reduced) {
      pointer.sx += (pointer.x - pointer.sx) * 0.05;
      pointer.sy += (pointer.y - pointer.sy) * 0.05;
    }
    apply(t);
    glasses.group.updateMatrixWorld(true);
    renderer.render(scene, camera);
    placeLabels();
  }

  function loop() { if (running) render(); }

  function setState(name, { instant = false } = {}) {
    const s = STATES[name];
    if (!s) return;
    stateName = name;
    const gsap = window.gsap;
    const dur = instant || reduced || !gsap ? 0 : 1.5;
    const ease = 'power3.inOut';
    const scalars = { cone: s.cone, sensors: s.sensors, env: s.env, hi: s.hi, sound: s.sound, fold: s.fold, kase: s.kase, spin: s.spin };
    if (dur === 0) {
      cur.cam.set(...s.cam);
      cur.tgt.set(...s.tgt);
      Object.assign(cur, scalars);
      render();
      return;
    }
    gsap.to(cur.cam, { x: s.cam[0], y: s.cam[1], z: s.cam[2], duration: dur, ease, overwrite: true });
    gsap.to(cur.tgt, { x: s.tgt[0], y: s.tgt[1], z: s.tgt[2], duration: dur, ease, overwrite: true });
    gsap.to(cur, { ...scalars, duration: dur, ease, overwrite: true });
  }

  const ro = new ResizeObserver(layout);
  ro.observe(canvas);
  layout();

  return {
    setState,
    get state() { return stateName; },
    setPointer(x, y) { pointer.x = x; pointer.y = y; },
    setReduced(v) {
      reduced = v;
      if (v) { pointer.x = pointer.y = pointer.sx = pointer.sy = 0; setState(stateName, { instant: true }); }
      render();
    },
    start() { if (running) return; running = true; renderer.setAnimationLoop(loop); },
    stop() { running = false; renderer.setAnimationLoop(null); },
    render,
    snapshot(type = 'image/png') { render(); return canvas.toDataURL(type); },
    dispose() {
      this.stop();
      ro.disconnect();
      sensors.forEach((s) => s.dispose());
      env.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}
