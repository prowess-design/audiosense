/* ==========================================================================
   Depth scene: the hero photo becomes a measured point cloud.
   Each pixel of a downsampled photo is a point; a monocular depth map pushes
   it forward or back. Progress 0 = flat photo, 1 = coloured depth cloud.
   ========================================================================== */
import * as THREE from 'three';

const hex = (h) => new THREE.Vector3(((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255);

const VERT = /* glsl */ `
  uniform float uProgress;
  uniform float uTime;
  uniform float uPointScale;
  uniform float uDepth;
  uniform float uDist;
  uniform vec3 uFocus;
  uniform vec3 uFar;
  uniform vec3 uNear;
  uniform vec3 uTeal;
  uniform vec3 uCyan;
  uniform vec3 uViolet;
  attribute vec3 aColor;
  attribute float aNear;
  attribute float aRand;
  attribute float aZone;
  varying vec3 vColor;
  varying float vRound;

  void main() {
    float p = uProgress;
    float cp = smoothstep(0.05, 0.75, p);
    vec3 pos = position;

    // Push points along depth: near things forward, far things back.
    pos.z += (aNear - 0.42) * uDepth * p;
    // Break the photo grid apart slightly.
    pos.x += (aRand - 0.5) * 0.0035 * p;
    pos.y += (fract(aRand * 7.31) - 0.5) * 0.0035 * p;
    pos.z += sin(uTime * 1.3 + aRand * 6.2831) * 0.003 * p;

    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mv;
    float k = mix(1.14, 0.6 + 0.42 * aNear, smoothstep(0.0, 0.55, p));
    gl_PointSize = uPointScale * k * (uDist / -mv.z);

    // Colour: photo -> depth ramp -> zone highlight
    vec3 depthCol = mix(uFar, uNear, pow(aNear, 1.35));
    float zG = step(aZone, 0.5);
    float zB = step(0.5, aZone) * step(aZone, 1.5);
    float zH = step(1.5, aZone);
    float w = zG * uFocus.x + zB * uFocus.y + zH * uFocus.z;
    float anyF = max(uFocus.x, max(uFocus.y, uFocus.z));
    vec3 zoneCol = zG * uTeal + zB * uCyan + zH * uViolet;
    vec3 cloud = mix(depthCol, zoneCol * (0.5 + 0.8 * aNear), w);
    cloud *= mix(1.0, 0.38, anyF * (1.0 - w));

    // Time-of-flight pulse: a bright shell travelling from near to far.
    float front = fract(uTime * 0.26);
    float shell = smoothstep(0.06, 0.0, abs((1.0 - aNear) - front));
    cloud += shell * 0.5 * vec3(0.6, 0.95, 1.0) * smoothstep(0.35, 1.0, p);

    vColor = mix(aColor, cloud, cp);
    vRound = smoothstep(0.0, 0.45, p);
  }
`;

const FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vRound;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float shape = mix(1.0, step(d, 0.5), vRound);
    if (shape < 0.5) discard;
    gl_FragColor = vec4(vColor, 1.0);
  }
`;

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function sample(img, cols, rows) {
  const c = document.createElement('canvas');
  c.width = cols;
  c.height = rows;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, cols, rows);
  return ctx.getImageData(0, 0, cols, rows).data;
}

export async function createDepthScene({ canvas, photoSrc, depthSrc, getObjectPosition }) {
  const small = Math.min(window.innerWidth, window.innerHeight * 1.4) < 820;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  const dpr = Math.min(window.devicePixelRatio || 1, small ? 1.75 : 2);
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const FOV = 35;
  const D = 10;
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
  camera.position.set(0, 0, D);

  const [photo, depth] = await Promise.all([loadImage(photoSrc), loadImage(depthSrc)]);
  const cols = small ? 230 : 380;
  const rows = Math.round(cols * (photo.naturalHeight / photo.naturalWidth));
  const pix = sample(photo, cols, rows);
  const dep = sample(depth, cols, rows);

  const count = cols * rows;
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const near = new Float32Array(count);
  const rand = new Float32Array(count);
  const zone = new Float32Array(count);
  const ih = rows / cols; // image height in image-width units

  for (let y = 0, i = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++, i++) {
      const o = i * 4;
      pos[i * 3] = (x + 0.5) / cols - 0.5;
      pos[i * 3 + 1] = (0.5 - (y + 0.5) / rows) * ih;
      pos[i * 3 + 2] = 0;
      col[i * 3] = pix[o] / 255;
      col[i * 3 + 1] = pix[o + 1] / 255;
      col[i * 3 + 2] = pix[o + 2] / 255;
      const n = dep[o] / 255;
      near[i] = n;
      rand[i] = Math.random();
      const v = y / rows;
      // Bands of awareness: ground (0), body height (1), head height (2).
      // The walker herself counts as a body-height obstacle.
      zone[i] = n > 0.56 ? 1 : v > 0.68 ? 0 : v < 0.36 ? 2 : 1;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aNear', new THREE.BufferAttribute(near, 1));
  geo.setAttribute('aRand', new THREE.BufferAttribute(rand, 1));
  geo.setAttribute('aZone', new THREE.BufferAttribute(zone, 1));

  const uniforms = {
    uProgress: { value: 0 },
    uTime: { value: 0 },
    uPointScale: { value: 4 },
    uDepth: { value: 0.55 },
    uDist: { value: D },
    uFocus: { value: new THREE.Vector3(0, 0, 0) },
    uFar: { value: hex(0x16427a) },
    uNear: { value: hex(0xa8f6ff) },
    uTeal: { value: hex(0x34d6b8) },
    uCyan: { value: hex(0x3fdcf5) },
    uViolet: { value: hex(0xb9a3ff) },
  };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, depthTest: true, depthWrite: true });
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;

  const group = new THREE.Group();
  group.add(points);
  scene.add(group);

  const state = { progress: 0, pointerX: 0, pointerY: 0, px: 0, py: 0, base: { x: 0, y: 0, scale: 1, shift: 0 } };

  function layout() {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const Hv = 2 * D * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const Wv = Hv * camera.aspect;
    const ia = cols / rows;
    let pw;
    let ph;
    if (camera.aspect > ia) { pw = Wv; ph = Wv / ia; } else { ph = Hv; pw = Hv * ia; }
    const [ox, oy] = getObjectPosition ? getObjectPosition() : [0.5, 0.5];
    state.base.scale = pw;
    state.base.x = (Wv - pw) * (ox - 0.5);
    state.base.y = -(Hv - ph) * (oy - 0.5);
    state.base.shift = camera.aspect > 1.35 ? Wv * 0.13 : 0;
    group.scale.setScalar(pw);
    uniforms.uPointScale.value = (pw / cols) * (h / Hv) * dpr;
    render();
  }

  const timer = new THREE.Timer();
  let running = false;
  let reduced = false;

  function update() {
    const p = state.progress;
    const e = p * p * (3 - 2 * p);
    if (!reduced) {
      timer.update(); uniforms.uTime.value = timer.getElapsed();
      state.px += (state.pointerX - state.px) * 0.05;
      state.py += (state.pointerY - state.py) * 0.05;
    }
    uniforms.uProgress.value = p;
    const t = uniforms.uTime.value;
    group.position.set(state.base.x * (1 - e) + state.base.shift * e, state.base.y, 0);
    group.rotation.y = -0.42 * e + state.px * 0.08 * e + (reduced ? 0 : Math.sin(t * 0.22) * 0.035 * e);
    group.rotation.x = 0.16 * e + state.py * 0.05 * e;
    camera.position.z = D * (1 + 0.22 * e);
  }

  function render() {
    update();
    renderer.render(scene, camera);
  }

  function loop() {
    if (!running) return;
    render();
  }

  const ro = new ResizeObserver(() => layout());
  ro.observe(canvas);
  layout();

  return {
    setState({ progress, focus }) {
      if (progress !== undefined) state.progress = progress;
      if (focus) uniforms.uFocus.value.set(focus[0], focus[1], focus[2]);
      if (!running) render();
    },
    setPointer(x, y) { state.pointerX = x; state.pointerY = y; },
    setReduced(v) { reduced = v; if (v) { uniforms.uTime.value = 1.9; } render(); },
    start() { if (running) return; running = true; renderer.setAnimationLoop(loop); },
    stop() { running = false; renderer.setAnimationLoop(null); },
    render,
    layout,
    snapshot(type = 'image/png') { render(); return canvas.toDataURL(type); },
    dispose() { this.stop(); ro.disconnect(); geo.dispose(); material.dispose(); renderer.dispose(); },
  };
}
