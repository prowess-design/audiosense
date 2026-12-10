/* ==========================================================================
   Audiosense landing page: interactions and motion.
   - Motion is built inside a gsap.context so the "Reduce motion" switch can
     tear it all down and rebuild a calm, static version without a reload.
   - Three.js scenes load lazily and only render while on screen.
   ========================================================================== */
import { playCue, stopCues } from './cues.js';

const { gsap, ScrollTrigger, SplitText, Lenis } = window;
const root = document.documentElement;
const $ = (s, c = document) => c.querySelector(s);
const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (t) => t * t * (3 - 2 * t);
const DEBUG = new URLSearchParams(window.location.search).has('debug');

/* ---------- Capabilities and preferences ---------- */
const STORE = 'audiosense-motion';
const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
const readStored = () => { try { return localStorage.getItem(STORE); } catch (e) { return null; } };
let reduced = root.dataset.motion === 'reduced';
let depthFailed = false;

const webgl = (() => {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch (e) { return false; }
})();
if (!webgl) root.classList.add('no-webgl');

if (!gsap || !ScrollTrigger) {
  // Libraries failed to load: show the calm static page.
  root.dataset.motion = 'reduced';
  root.dataset.scan = 'static';
  root.classList.add('is-ready');
  throw new Error('Audiosense: GSAP not available, static mode.');
}
gsap.registerPlugin(ScrollTrigger, SplitText);
ScrollTrigger.config({ ignoreMobileResize: true });

const header = $('[data-header]');
const headerH = () => header.offsetHeight || 76;

/* ---------- Toast ---------- */
const toastEl = $('[data-toast]');
let toastTimer;
function toast(msg) {
  if (!toastEl) return;
  toastEl.textContent = msg;
  requestAnimationFrame(() => toastEl.classList.add('is-visible'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.remove('is-visible');
    setTimeout(() => { if (!toastEl.classList.contains('is-visible')) toastEl.textContent = ''; }, 450);
  }, 2800);
}

/* ==========================================================================
   Smooth scrolling (Lenis)
   ========================================================================== */
let lenis = null;
const lenisRaf = (time) => { if (lenis) lenis.raf(time * 1000); };
function startLenis() {
  if (!Lenis || lenis) return;
  lenis = new Lenis({
    duration: 1.1,
    easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    smoothWheel: true,
    touchMultiplier: 1.2,
    autoRaf: false,
  });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add(lenisRaf);
  gsap.ticker.lagSmoothing(0);
}
function stopLenis() {
  if (!lenis) return;
  gsap.ticker.remove(lenisRaf);
  lenis.destroy();
  lenis = null;
  gsap.ticker.lagSmoothing(500, 33);
}
function scrollToY(y, onComplete) {
  if (lenis) lenis.scrollTo(y, { duration: 1.3, onComplete });
  else { window.scrollTo(0, y); onComplete && onComplete(); }
}

/* ==========================================================================
   Three.js scenes (lazy)
   ========================================================================== */
const scenes = { depth: null, glasses: null };
let depthLoading = null;
let glassesLoading = null;
let pendingGlassesState = 'sense';
let glassesVisible = false;

function parseObjectPosition(value) {
  const parts = String(value || '').split(/\s+/);
  const pct = (s) => (s && s.endsWith('%') ? parseFloat(s) / 100 : 0.5);
  return [pct(parts[0]), pct(parts[1])];
}

function loadDepth() {
  if (depthLoading || !webgl) return depthLoading;
  const canvas = $('.scan__canvas');
  const photo = $('.scan__photo');
  depthLoading = import('./depth-scene.js')
    .then(({ createDepthScene }) => createDepthScene({
      canvas,
      photoSrc: 'assets/img/hero-800.webp',
      depthSrc: 'assets/img/hero-depth.png',
      getObjectPosition: () => parseObjectPosition(getComputedStyle(photo).objectPosition),
    }))
    .then((scene) => {
      scenes.depth = scene;
      scene.setReduced(reduced);
      applyScan(lastScanP);
      return scene;
    })
    .catch((err) => {
      console.warn('Audiosense: depth scene unavailable.', err);
      depthFailed = true;
      if (!reduced) applyMotion();
      return null;
    });
  return depthLoading;
}

function loadGlasses() {
  if (glassesLoading || !webgl) return glassesLoading;
  glassesLoading = import('./glasses-scene.js')
    .then(({ createGlassesScene }) => createGlassesScene({ canvas: $('.how__canvas'), labelsEl: $('.how__labels') }))
    .then((scene) => {
      scenes.glasses = scene;
      scene.setReduced(reduced);
      scene.setState(pendingGlassesState, { instant: true });
      updateGlassesLoop();
      return scene;
    })
    .catch((err) => {
      console.warn('Audiosense: glasses scene unavailable.', err);
      root.classList.add('no-webgl');
      return null;
    });
  return glassesLoading;
}

function updateGlassesLoop() {
  const s = scenes.glasses;
  if (!s) return;
  if (glassesVisible && !reduced) s.start();
  else { s.stop(); s.render(); }
}

function setupGlasses() {
  const stage = $('[data-glasses-stage]');
  if (!stage) return;
  // Start loading well before it scrolls into view
  new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) loadGlasses();
  }, { rootMargin: '120% 0px' }).observe(stage);
  new IntersectionObserver((entries) => {
    glassesVisible = entries[entries.length - 1].isIntersecting;
    updateGlassesLoop();
  }).observe(stage);

  stage.addEventListener('pointermove', (e) => {
    const r = stage.getBoundingClientRect();
    scenes.glasses?.setPointer(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
  });
  stage.addEventListener('pointerleave', () => scenes.glasses?.setPointer(0, 0));

  const steps = $$('.step');
  const activate = (i) => {
    steps.forEach((s, j) => s.classList.toggle('is-active', j === i));
    pendingGlassesState = steps[i].dataset.state;
    scenes.glasses?.setState(pendingGlassesState);
  };
  steps.forEach((step, i) => {
    ScrollTrigger.create({
      trigger: step,
      start: 'top 62%',
      end: 'bottom 62%',
      onToggle: (self) => { if (self.isActive) activate(i); },
    });
  });
}

/* ==========================================================================
   Hero -> depth scan (scroll-driven)
   ========================================================================== */
let scanEls = null;
let lastScanP = 0;

function applyScan(p) {
  lastScanP = p;
  const e = scanEls;
  if (!e) return;
  const r = (a, b) => clamp01((p - a) / (b - a));
  const ready = !!scenes.depth;

  const heroO = 1 - smooth(r(0.02, 0.1));
  e.heroInner.style.opacity = heroO.toFixed(3);
  e.heroInner.style.transform = `translate3d(0, ${(-70 * (1 - heroO)).toFixed(1)}px, 0)`;
  e.heroInner.style.pointerEvents = heroO < 0.5 ? 'none' : '';
  e.hint.style.opacity = (1 - r(0, 0.04)).toFixed(3);

  e.photo.style.opacity = ready ? (1 - smooth(r(0.075, 0.14))).toFixed(3) : '1';
  e.canvas.style.opacity = ready ? smooth(r(0.06, 0.12)).toFixed(3) : '0';

  const seeO = smooth(r(0.26, 0.34));
  e.see.style.opacity = seeO > 0 ? '1' : '0';
  e.seeHead.style.opacity = seeO.toFixed(3);
  e.seeHead.style.transform = `translate3d(0, ${(40 * (1 - seeO)).toFixed(1)}px, 0)`;
  e.hud.style.opacity = seeO.toFixed(3);
  const zO = smooth(r(0.33, 0.41));
  e.zones.style.opacity = zO.toFixed(3);
  e.zones.style.transform = `translate3d(0, ${(30 * (1 - zO)).toFixed(1)}px, 0)`;
  e.note.style.opacity = zO.toFixed(3);

  const seg = (a, b) => smooth(r(a, a + 0.03)) * (1 - smooth(r(b - 0.015, b + 0.015)));
  const all = smooth(r(0.84, 0.9));
  const focus = [Math.max(seg(0.42, 0.56), all), Math.max(seg(0.56, 0.7), all), Math.max(seg(0.7, 0.84), all)];
  const idx = p < 0.42 ? -1 : p < 0.56 ? 0 : p < 0.7 ? 1 : p < 0.84 ? 2 : 3;
  e.zoneItems.forEach((z, i) => z.classList.toggle('is-active', idx === 3 || idx === i));

  if (scenes.depth) {
    scenes.depth.setState({ progress: smooth(r(0.08, 0.38)), focus });
    const active = p > 0.05 && p < 0.999 && !reduced;
    if (active) scenes.depth.start(); else scenes.depth.stop();
  }
}

function setupScan() {
  scanEls = {
    heroInner: $('.hero__inner'),
    hint: $('.hero__hint'),
    photo: $('.scan__photo'),
    canvas: $('.scan__canvas'),
    see: $('.see'),
    seeHead: $('.see__head'),
    zones: $('.zones'),
    zoneItems: $$('.zone'),
    note: $('.see__note'),
    hud: $('.see__hud'),
  };
  const els = scanEls;
  ScrollTrigger.create({
    trigger: '.scan',
    start: 'top top',
    end: 'bottom bottom',
    onUpdate: (self) => applyScan(self.progress),
    onRefresh: (self) => applyScan(self.progress),
  });
  applyScan(0);
  loadDepth();

  const onPointer = (e) => scenes.depth?.setPointer((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1));
  window.addEventListener('pointermove', onPointer, { passive: true });
  // Keyboard users tabbing back into the faded hero: bring it into view.
  const onFocus = () => { if (lastScanP > 0.02) scrollToY(0); };
  els.heroInner.addEventListener('focusin', onFocus);

  return () => {
    window.removeEventListener('pointermove', onPointer);
    els.heroInner.removeEventListener('focusin', onFocus);
    [els.heroInner, els.hint, els.photo, els.canvas, els.see, els.seeHead, els.zones, els.note, els.hud].forEach((el) => {
      el.style.removeProperty('opacity');
      el.style.removeProperty('transform');
      el.style.removeProperty('pointer-events');
    });
    els.zoneItems.forEach((z) => z.classList.remove('is-active'));
    scenes.depth?.stop();
    scanEls = null;
  };
}

/* ==========================================================================
   Motion (full) vs calm (reduced)
   ========================================================================== */
let motionCtx = null;
let firstBuild = true;

function heroIntro() {
  const run = () => {
    const split = SplitText.create('.hero__title', { type: 'lines', mask: 'lines', aria: 'auto' });
    const tl = gsap.timeline({ defaults: { ease: 'expo.out' } });
    tl.from('.scan__photo', { scale: 1.14, duration: 2.4, ease: 'power3.out', clearProps: 'transform' }, 0)
      .fromTo('.scan__beam', { top: '0%', opacity: 0.95 }, { top: '100%', duration: 1.7, ease: 'power2.inOut' }, 0.15)
      .to('.scan__beam', { opacity: 0, duration: 0.3 }, 1.6)
      .from(split.lines, { yPercent: 105, duration: 1.4, stagger: 0.12 }, 0.38)
      .from(['.hero__lead', ...$$('.hero__actions > *')], { y: 26, opacity: 0, duration: 1.1, stagger: 0.08, clearProps: 'transform,opacity' }, 0.72)
      .from('.hero__hint', { opacity: 0, duration: 1, clearProps: 'opacity' }, 1.3);
    root.classList.add('is-ready');
  };
  if (!document.fonts || document.fonts.status === 'loaded') run();
  else document.fonts.ready.then(() => (motionCtx ? motionCtx.add(run) : run()));
}

function wordsReveal() {
  $$('[data-words]').forEach((el) => {
    const split = SplitText.create(el, { type: 'words', aria: 'none' });
    gsap.fromTo(split.words, { opacity: 0.16 }, {
      opacity: 1,
      ease: 'none',
      stagger: 0.1,
      scrollTrigger: { trigger: el, start: 'top 82%', end: 'bottom 50%', scrub: true },
    });
  });
}

function reveals() {
  $$('[data-reveal]').forEach((el) => {
    gsap.from(el, {
      y: 44, opacity: 0, duration: 1.2, ease: 'expo.out', clearProps: 'transform,opacity',
      scrollTrigger: { trigger: el, start: 'top 88%', once: true },
    });
  });
  $$('[data-reveal-group]').forEach((group) => {
    gsap.from(group.children, {
      y: 56, opacity: 0, duration: 1.2, ease: 'expo.out', stagger: 0.1, clearProps: 'transform,opacity',
      scrollTrigger: { trigger: group, start: 'top 86%', once: true },
    });
  });
}

function counters() {
  const els = $$('[data-count]');
  els.forEach((el) => {
    const end = Number(el.dataset.count);
    const obj = { v: 0 };
    el.textContent = '0';
    gsap.to(obj, {
      v: end, duration: 1.8, ease: 'power3.out',
      scrollTrigger: { trigger: el, start: 'top 92%', once: true },
      onUpdate: () => { el.textContent = Math.round(obj.v).toLocaleString('en-GB'); },
    });
  });
  return () => els.forEach((el) => { el.textContent = Number(el.dataset.count).toLocaleString('en-GB'); });
}

function iconDraw() {
  $$('.card__icon').forEach((svg) => {
    const paths = $$('.i-draw', svg);
    paths.forEach((p) => {
      const len = p.getTotalLength ? p.getTotalLength() : 100;
      gsap.set(p, { strokeDasharray: len, strokeDashoffset: len });
    });
    const st = { trigger: svg, start: 'top 88%', once: true };
    gsap.to(paths, { strokeDashoffset: 0, duration: 1.6, ease: 'power2.inOut', stagger: 0.12, scrollTrigger: st });
    const fills = $$('.i-fill', svg);
    if (fills.length) gsap.from(fills, { scale: 0, transformOrigin: '50% 50%', duration: 0.8, ease: 'back.out(3)', delay: 0.2, scrollTrigger: { ...st } });
  });
}

function parallax() {
  if ($('.design__photo')) {
    gsap.fromTo('.design__photo', { clipPath: 'inset(14% 14% 14% 14% round 28px)' }, {
      clipPath: 'inset(0% 0% 0% 0% round 28px)', ease: 'none',
      scrollTrigger: { trigger: '.design__media', start: 'top 92%', end: 'top 35%', scrub: true },
    });
    gsap.fromTo('.design__photo img', { scale: 1.28 }, {
      scale: 1, ease: 'none',
      scrollTrigger: { trigger: '.design__media', start: 'top bottom', end: 'bottom top', scrub: true },
    });
  }
  if ($('.daily__media img')) {
    gsap.fromTo('.daily__media img', { yPercent: -5, scale: 1.12 }, {
      yPercent: 5, scale: 1.12, ease: 'none',
      scrollTrigger: { trigger: '.daily__grid', start: 'top bottom', end: 'bottom top', scrub: true },
    });
  }
}

/* Section titles: letters arrive thin and swell to bold, a "signal getting
   stronger" built on the variable weight axis of Atkinson Hyperlegible.
   Each letter's box is locked to its final width so lines never reflow. */
function titleReveal() {
  $$('.section-title, .pro__title').forEach((el) => {
    const split = SplitText.create(el, { type: 'words,chars', aria: 'auto' });
    const flash = getComputedStyle(el).getPropertyValue('--cyan').trim() || '#3fdcf5';
    split.chars.forEach((c) => {
      c.style.width = `${c.getBoundingClientRect().width}px`;
      c.style.textAlign = 'center';
    });
    gsap.from(split.chars, {
      fontWeight: 200, opacity: 0, yPercent: 38, color: flash,
      duration: 1.25, ease: 'expo.out', stagger: 0.016,
      clearProps: 'fontWeight,opacity,transform,color',
      scrollTrigger: { trigger: el, start: 'top 88%', once: true },
      onComplete: () => split.chars.forEach((c) => { c.style.width = ''; c.style.textAlign = ''; }),
    });
  });
}

/* The daylight section opens out from an inset card to full width. */
function daylight() {
  $$('[data-theme="light"]').forEach((sec) => {
    const r = () => parseFloat(getComputedStyle(sec).borderTopLeftRadius) || 40;
    gsap.fromTo(sec,
      { clipPath: () => `inset(0px ${Math.round(window.innerWidth * 0.05)}px 0px ${Math.round(window.innerWidth * 0.05)}px round ${Math.round(r() * 1.5)}px)` },
      {
        clipPath: () => `inset(0px 0px 0px 0px round ${Math.round(r())}px)`,
        ease: 'none',
        scrollTrigger: { trigger: sec, start: 'top bottom', end: 'top 30%', scrub: true, invalidateOnRefresh: true },
      });
  });
}

/* Cue marquee: moves only when the page scrolls (no autonomous motion),
   leaning into the scroll direction with velocity. */
function marquee() {
  let t;
  $$('[data-marquee]').forEach((m) => {
    const rows = $$('.marquee__row', m);
    rows.forEach((row, i) => {
      gsap.fromTo(row, { xPercent: i % 2 ? -10 : 0 }, {
        xPercent: i % 2 ? 0 : -10, ease: 'none',
        scrollTrigger: { trigger: m, start: 'top bottom', end: 'bottom top', scrub: 0.6 },
      });
    });
    const skews = rows.map((row) => gsap.quickTo(row, 'skewX', { duration: 0.6, ease: 'power3' }));
    ScrollTrigger.create({
      trigger: m, start: 'top bottom', end: 'bottom top',
      onUpdate: (self) => {
        const k = gsap.utils.clamp(-9, 9, self.getVelocity() / -320);
        skews.forEach((fn) => fn(k));
        clearTimeout(t);
        t = setTimeout(() => skews.forEach((fn) => fn(0)), 140);
      },
    });
  });
  return () => clearTimeout(t);
}

/* Safety track: the line draws from Done to Now as you scroll. */
function trackDraw() {
  const track = $('.track');
  if (!track) return;
  const items = $$('.track__item', track);
  const tl = gsap.timeline({ scrollTrigger: { trigger: track, start: 'top 75%', end: 'center 58%', scrub: 0.6 } });
  items.forEach((it, i) => {
    tl.from(it, { opacity: 0, x: -24, duration: 0.5, ease: 'power2.out' }, i === 0 ? 0 : '>-0.1')
      .fromTo(it, { '--pop': 0.2 }, { '--pop': 1, duration: 0.35, ease: 'back.out(3)' }, '<');
    if (i < items.length - 1) tl.fromTo(it, { '--draw': 0 }, { '--draw': 1, duration: 0.6, ease: 'none' });
  });
}

const finePointer = window.matchMedia('(pointer: fine)');

/* Large buttons lean towards the pointer. */
function magnetic() {
  if (!finePointer.matches) return null;
  const offs = [];
  $$('.btn--lg, .site-header .btn--primary').forEach((btn) => {
    btn.classList.add('is-magnetic');
    const xTo = gsap.quickTo(btn, 'x', { duration: 0.5, ease: 'power3' });
    const yTo = gsap.quickTo(btn, 'y', { duration: 0.5, ease: 'power3' });
    const move = (e) => {
      const r = btn.getBoundingClientRect();
      const cx = r.left + r.width / 2 - gsap.getProperty(btn, 'x');
      const cy = r.top + r.height / 2 - gsap.getProperty(btn, 'y');
      xTo((e.clientX - cx) * 0.22);
      yTo((e.clientY - cy) * 0.32);
    };
    const leave = () => { xTo(0); yTo(0); };
    btn.addEventListener('pointermove', move);
    btn.addEventListener('pointerleave', leave);
    offs.push(() => {
      btn.removeEventListener('pointermove', move);
      btn.removeEventListener('pointerleave', leave);
      btn.classList.remove('is-magnetic');
    });
  });
  return () => offs.forEach((fn) => fn());
}



/* Footer wordmark: each letter "senses" the pointer. Near letters get
   bolder and brighter, far ones thin out, the way the glasses report the
   nearest obstacle loudest. The dot of the i becomes the Audiosense mark.
   Touch: tap the word to send a sweep across it. */
function footerWord() {
  const word = $('.site-footer__word');
  const footer = $('.site-footer');
  if (!word || !footer) return null;
  const text = word.textContent;
  word.textContent = '';
  word.classList.add('is-split');

  const L = [...text].map((ch) => {
    const el = document.createElement('span');
    el.className = 'fw__l';
    const l = { el, w: 800, a: 0.85, wh: 0, intro: 0, last: '' };
    if (ch === 'i') {
      el.classList.add('fw__l--i');
      el.append('ı');
      l.base = document.createElement('span');
      l.base.className = 'fw__base';
      l.dot = document.createElement('span');
      l.dot.className = 'fw__dot';
      l.dot.innerHTML = '<span class="fw__dot-core"></span><i></i><i></i>';
      el.append(l.base, l.dot);
    } else {
      el.textContent = ch;
    }
    word.append(el);
    return l;
  });
  const iL = L.find((l) => l.dot);

  const s = { px: 0, inside: false, e: 0, sweep: { x: 0, e: 0 } };
  const radius = () => word.getBoundingClientRect().width * 0.26;

  const measure = () => {
    if (!iL) return;
    const r = iL.el.getBoundingClientRect();
    const b = iL.base.getBoundingClientRect();
    iL.el.style.setProperty('--base', `${(r.bottom - b.top).toFixed(1)}px`);
  };

  const tick = () => {
    const rects = L.map((l) => l.el.getBoundingClientRect());
    const tx = s.inside ? s.px : s.sweep.x;
    s.e += ((s.inside ? 1 : s.sweep.e) - s.e) * 0.12;
    const R = radius();
    L.forEach((l, i) => {
      const r = rects[i];
      const prox = smooth(clamp01(1 - Math.abs(tx - (r.left + r.width / 2)) / R));
      l.w += (800 + (260 + 540 * prox - 800) * s.e - l.w) * 0.16;
      l.a += (0.85 + (0.3 + 0.7 * prox - 0.85) * s.e - l.a) * 0.16;
      l.wh += (prox * s.e - l.wh) * 0.16;
      const w = 200 + (l.w - 200) * l.intro;
      const k = l.wh * 0.6;
      const top = `rgba(${Math.round(63 + 192 * k)},${Math.round(220 + 35 * k)},${Math.round(245 + 10 * k)},${l.a.toFixed(3)})`;
      const bottom = `rgba(63,220,245,${(0.05 + 0.25 * l.wh).toFixed(3)})`;
      const key = `${w.toFixed(0)}|${l.intro.toFixed(3)}|${top}|${bottom}`;
      if (key === l.last) return;
      l.last = key;
      l.el.style.setProperty('--w', w.toFixed(0));
      l.el.style.opacity = l.intro.toFixed(3);
      l.el.style.transform = `translate3d(0, ${((1 - l.intro) * 45).toFixed(2)}%, 0)`;
      l.el.style.backgroundImage = `linear-gradient(180deg, ${top} 0%, ${bottom} 100%)`;
    });
  };

  const sweep = () => {
    const r = word.getBoundingClientRect();
    const R = radius();
    gsap.killTweensOf(s.sweep);
    gsap.timeline()
      .set(s.sweep, { x: r.left - R })
      .to(s.sweep, { e: 1, duration: 0.35, ease: 'power2.out' }, 0)
      .to(s.sweep, { x: r.right + R, duration: 1.9, ease: 'power1.inOut' }, 0)
      .to(s.sweep, { e: 0, duration: 0.5, ease: 'power2.in' }, 1.45);
  };

  const onMove = (e) => {
    if (e.pointerType === 'touch') return;
    s.inside = true;
    s.px = e.clientX;
  };
  const onLeave = () => { s.inside = false; };
  footer.addEventListener('pointermove', onMove);
  footer.addEventListener('pointerleave', onLeave);
  word.addEventListener('click', sweep);

  let running = false;
  const io = new IntersectionObserver(([en]) => {
    if (en.isIntersecting && !running) { gsap.ticker.add(tick); running = true; }
    else if (!en.isIntersecting && running) { gsap.ticker.remove(tick); running = false; }
  });
  io.observe(footer);

  measure();
  tick();
  ScrollTrigger.addEventListener('refresh', measure);

  ScrollTrigger.create({
    trigger: word, start: 'top 92%', once: true,
    onEnter: () => {
      const tl = gsap.timeline();
      tl.to(L, { intro: 1, duration: 1.4, ease: 'expo.out', stagger: 0.06 }, 0);
      if (iL) {
        tl.fromTo(iL.dot.firstElementChild, { scale: 0, y: '-1.6em' }, { scale: 1, y: 0, duration: 1, ease: 'bounce.out' }, 0.55)
          .add(() => word.classList.add('is-live'), 1.3);
      }
      tl.add(sweep, 1.1);
    },
  });

  return () => {
    io.disconnect();
    if (running) gsap.ticker.remove(tick);
    ScrollTrigger.removeEventListener('refresh', measure);
    footer.removeEventListener('pointermove', onMove);
    footer.removeEventListener('pointerleave', onLeave);
    word.removeEventListener('click', sweep);
    gsap.killTweensOf(s.sweep);
    word.classList.remove('is-split', 'is-live');
    word.textContent = text;
  };
}

function buildMotion() {
  const intro = firstBuild;
  motionCtx = gsap.context((self) => {
    const cleanups = [];
    const afterFonts = (fn) => {
      if (!document.fonts || document.fonts.status === 'loaded') fn();
      else document.fonts.ready.then(() => { if (motionCtx === self) self.add(fn); });
    };
    if (intro) heroIntro();
    if (root.dataset.scan === 'scrolly') cleanups.push(setupScan());
    wordsReveal();
    reveals();
    cleanups.push(counters());
    iconDraw();
    parallax();
    daylight();
    cleanups.push(marquee());
    trackDraw();
    cleanups.push(magnetic(), footerWord());
    afterFonts(titleReveal);
    return () => cleanups.forEach((fn) => fn && fn());
  });
}

function captureAnchor() {
  const h = headerH();
  const candidates = $$('main > section, main > .scan, .site-footer');
  for (const el of candidates) {
    const r = el.getBoundingClientRect();
    if (r.bottom > h + 1) return { el, top: r.top };
  }
  return null;
}
function restoreAnchor(anchor) {
  if (!anchor) return;
  const isScan = anchor.el.matches('.scan');
  const y = isScan ? 0 : anchor.el.getBoundingClientRect().top + window.scrollY - anchor.top;
  window.scrollTo(0, Math.max(0, y));
  if (lenis) lenis.scrollTo(Math.max(0, y), { immediate: true, force: true });
}

let tofRestart = () => {};

function applyMotion({ initial = false } = {}) {
  const anchor = initial ? null : captureAnchor();
  root.dataset.motion = reduced ? 'reduced' : 'full';
  $('[data-motion-toggle]')?.setAttribute('aria-pressed', String(reduced));

  if (motionCtx) { motionCtx.revert(); motionCtx = null; }
  stopLenis();
  root.dataset.scan = !reduced && webgl && !depthFailed ? 'scrolly' : 'static';

  if (!reduced) {
    startLenis();
    buildMotion();
  } else {
    root.classList.add('is-ready');
    stopCues();
  }
  firstBuild = false;

  scenes.depth?.setReduced(reduced);
  scenes.glasses?.setReduced(reduced);
  updateGlassesLoop();
  ScrollTrigger.refresh();
  restoreAnchor(anchor);
  tofRestart();
}

function setupMotionToggle() {
  const btn = $('[data-motion-toggle]');
  btn?.addEventListener('click', () => {
    reduced = !reduced;
    try { localStorage.setItem(STORE, reduced ? 'reduced' : 'full'); } catch (e) { /* private mode */ }
    applyMotion();
    toast(reduced ? 'Animations reduced.' : 'Animations on.');
  });
  mqReduce.addEventListener?.('change', (e) => {
    if (readStored()) return;
    reduced = e.matches;
    applyMotion();
  });
}

/* ==========================================================================
   Header, navigation, anchors
   ========================================================================== */
function setupHeader() {
  const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 24);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // Switch the header to light colours while it sits over a daylight section.
  $$('section[data-theme="light"]').forEach((sec) => {
    ScrollTrigger.create({
      trigger: sec,
      start: () => `top ${Math.round(headerH() / 2)}`,
      end: () => `bottom ${Math.round(headerH() / 2)}`,
      onToggle: (self) => header.classList.toggle('is-light', self.isActive),
    });
  });

  const links = $$('.site-nav__list a');
  const byId = new Map(links.map((a) => [a.getAttribute('href').slice(1), a]));
  const sections = $$('main > section, main > .scan');
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      links.forEach((a) => a.removeAttribute('aria-current'));
      byId.get(en.target.id)?.setAttribute('aria-current', 'true');
    });
  }, { rootMargin: '-45% 0px -54% 0px' });
  sections.forEach((s) => io.observe(s));
}

let menuOpen = false;
function setMenu(open) {
  const btn = $('[data-menu-toggle]');
  const nav = $('#site-nav');
  menuOpen = open;
  btn.setAttribute('aria-expanded', String(open));
  nav.classList.toggle('is-open', open);
  header.classList.toggle('menu-open', open);
  $('main').inert = open;
  $('.site-footer').inert = open;
  document.body.style.overflow = open ? 'hidden' : '';
  if (lenis) (open ? lenis.stop() : lenis.start());
}
function setupMenu() {
  const btn = $('[data-menu-toggle]');
  btn?.addEventListener('click', () => setMenu(!menuOpen));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && menuOpen) { setMenu(false); btn.focus(); }
  });
  window.matchMedia('(min-width: 1100px)').addEventListener?.('change', (e) => { if (e.matches && menuOpen) setMenu(false); });
}

function focusTarget(el) {
  if (!el) return;
  if (!el.hasAttribute('tabindex') && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) el.setAttribute('tabindex', '-1');
  el.focus({ preventScroll: true });
}

function setupAnchors() {
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    if (a.hasAttribute('data-soon')) {
      e.preventDefault();
      toast('This page is coming soon.');
      return;
    }
    const id = a.getAttribute('href').slice(1);
    if (!id) return;
    const target = id === 'top' ? $('#top') : document.getElementById(id);
    if (!target) return;
    e.preventDefault();
    if (a.dataset.intent) setIntent(a.dataset.intent);
    if (a.dataset.role) setRole(a.dataset.role);
    if (menuOpen) setMenu(false);

    const y = id === 'top' ? 0 : target.getBoundingClientRect().top + window.scrollY - headerH() - 8;
    const focusEl = id === 'top' ? $('#main') : target;
    scrollToY(Math.max(0, y), () => focusTarget(focusEl));
    if (!lenis) focusTarget(focusEl);
    history.replaceState(null, '', id === 'top' ? window.location.pathname + window.location.search : `#${id}`);
  });
}

/* ==========================================================================
   Time-of-flight lab
   ========================================================================== */
function setupTof() {
  const lab = $('[data-tof]');
  if (!lab) return;
  const input = $('#tof-distance', lab);
  const outD = $('[data-tof-d]', lab);
  const outT = $('[data-tof-t]', lab);
  const wall = $('.tof__wall', lab);
  const beam = $('.tof__beam', lab);
  const pOut = $('.tof__pulse--out', lab);
  const pBack = $('.tof__pulse--back', lab);
  const ruler = $('.tof__ruler', lab);
  const X0 = 70;
  const X1 = 604;
  const MAX = 4;
  const C = 299792458;
  const xFor = (d) => X0 + (d / MAX) * (X1 - X0);

  let marks = '';
  for (let m = 0; m <= MAX; m += 0.5) {
    const x = xFor(m).toFixed(1);
    const major = m % 1 === 0;
    marks += `<line x1="${x}" x2="${x}" y1="${major ? 166 : 172}" y2="180"/>`;
    if (major) marks += `<text x="${x}" y="194" text-anchor="middle">${m} m</text>`;
  }
  ruler.innerHTML = marks;

  let tl = null;
  let visible = false;
  function run(xw, d) {
    if (tl) { tl.kill(); tl = null; }
    if (reduced) {
      gsap.set(pOut, { attr: { cx: X0 + (xw - X0) * 0.45 }, opacity: 1 });
      gsap.set(pBack, { opacity: 0 });
      return;
    }
    const dur = 0.35 + d * 0.22;
    const end = xw - 8;
    tl = gsap.timeline({ repeat: -1, repeatDelay: 0.3, paused: !visible })
      .fromTo(pOut, { attr: { cx: X0 }, opacity: 1 }, { attr: { cx: end }, duration: dur, ease: 'none' })
      .set(pOut, { opacity: 0 })
      .fromTo(pBack, { attr: { cx: end }, opacity: 1 }, { attr: { cx: X0 }, duration: dur, ease: 'none' })
      .set(pBack, { opacity: 0 });
  }
  function update() {
    const d = parseFloat(input.value);
    const ns = ((2 * d) / C) * 1e9;
    outD.textContent = `${d.toFixed(2)} m`;
    outT.textContent = `${ns.toFixed(1)} ns`;
    input.setAttribute('aria-valuetext', `${d} metres. Round trip ${ns.toFixed(1)} nanoseconds.`);
    input.style.setProperty('--fill', `${((d - Number(input.min)) / (Number(input.max) - Number(input.min))) * 100}%`);
    const xw = xFor(d);
    wall.setAttribute('transform', `translate(${xw.toFixed(1)} 0)`);
    beam.setAttribute('width', String(Math.max(0, xw - X0 - 6)));
    run(xw, d);
  }
  input.addEventListener('input', update);
  new IntersectionObserver(([en]) => {
    visible = en.isIntersecting;
    if (tl) (visible ? tl.play() : tl.pause());
  }).observe(lab);
  tofRestart = update;
  update();
}

/* ==========================================================================
   Small interactions
   ========================================================================== */
function setupHotspots() {
  const spots = $$('[data-hotspot]');
  const closeAll = () => spots.forEach((b) => b.classList.remove('is-open'));
  spots.forEach((btn) => {
    btn.addEventListener('click', () => {
      const open = !btn.classList.contains('is-open');
      closeAll();
      btn.classList.remove('is-dismissed');
      btn.classList.toggle('is-open', open);
    });
    btn.addEventListener('blur', () => btn.classList.remove('is-dismissed'));
    btn.addEventListener('mouseleave', () => btn.classList.remove('is-dismissed'));
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    spots.forEach((b) => { b.classList.remove('is-open'); b.classList.add('is-dismissed'); });
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('[data-hotspot]')) closeAll(); });
}

function setupSpotlight() {
  if (!window.matchMedia('(pointer: fine)').matches) return;
  $$('[data-spotlight]').forEach((card) => {
    card.addEventListener('pointermove', (e) => {
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${e.clientX - r.left}px`);
      card.style.setProperty('--my', `${e.clientY - r.top}px`);
    });
  });
}

function setupCues() {
  $$('.cue').forEach((btn) => btn.addEventListener('click', () => playCue(btn)));
}

/* ==========================================================================
   Join form
   ========================================================================== */
const form = $('#join-form');
function updateSubmitLabel() {
  const intent = form?.querySelector('input[name="intent"]:checked')?.value;
  const label = $('[data-submit-label]');
  if (label) label.textContent = intent === 'waitlist' ? 'Join the waiting list' : 'Join the pilot';
}
function setIntent(value) {
  const radio = form?.querySelector(`input[name="intent"][value="${value}"]`);
  if (radio) { radio.checked = true; updateSubmitLabel(); }
}
function setRole(value) {
  const radio = form?.querySelector(`input[name="role"][value="${value}"]`);
  if (radio) { radio.checked = true; showError('role', ''); }
}
function showError(field, message) {
  const err = $(`#f-${field}-error`);
  const target = field === 'role' ? form.querySelector('fieldset[aria-describedby="f-role-error"]') : $(`#f-${field}`);
  if (!err || !target) return;
  err.textContent = message;
  err.hidden = !message;
  if (message) target.setAttribute('aria-invalid', 'true');
  else target.removeAttribute('aria-invalid');
}

function setupForm() {
  if (!form) return;
  const success = $('[data-form-success]');
  const status = $('[data-form-status]');
  const submit = form.querySelector('[type="submit"]');
  const name = $('#f-name');
  const email = $('#f-email');
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  form.addEventListener('change', (e) => {
    if (e.target.name === 'intent') updateSubmitLabel();
    if (e.target.name === 'role') showError('role', '');
  });
  name.addEventListener('input', () => { if (name.value.trim()) showError('name', ''); });
  email.addEventListener('input', () => { if (EMAIL_RE.test(email.value.trim())) showError('email', ''); });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const problems = [];
    if (!name.value.trim()) { showError('name', 'Enter your name.'); problems.push(name); } else showError('name', '');
    const ev = email.value.trim();
    if (!ev) { showError('email', 'Enter your email address.'); problems.push(email); }
    else if (!EMAIL_RE.test(ev)) { showError('email', 'Enter an email address like name@example.com.'); problems.push(email); }
    else showError('email', '');
    const role = form.querySelector('input[name="role"]:checked');
    if (!role) { showError('role', 'Choose whether you are a wearer, a family member or carer, or a professional.'); problems.push(form.querySelector('input[name="role"]')); } else showError('role', '');

    if (problems.length) {
      status.textContent = problems.length === 1 ? 'There is 1 problem with the form.' : `There are ${problems.length} problems with the form.`;
      problems[0].focus();
      return;
    }
    status.textContent = '';
    submit.setAttribute('aria-busy', 'true');
    const data = Object.fromEntries(new FormData(form).entries());
    const endpoint = form.dataset.endpoint;
    try {
      if (endpoint) {
        const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(data) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
      } else {
        // Demo mode: no endpoint configured yet. Nothing is sent anywhere.
        console.info('[Audiosense] Demo mode: set data-endpoint on #join-form to send sign-ups.', { intent: data.intent, role: data.role });
        await new Promise((r) => setTimeout(r, 600));
      }
      const title = success.querySelector('h3');
      title.textContent = data.intent === 'waitlist' ? "Thank you. You're on the waiting list." : "Thank you. We'll be in touch about the pilot.";
      form.hidden = true;
      success.hidden = false;
      success.focus();
      if (!reduced) gsap.from(success.children, { y: 24, opacity: 0, duration: 0.9, stagger: 0.08, ease: 'expo.out', clearProps: 'transform,opacity' });
    } catch (err) {
      status.textContent = 'Something went wrong and your details were not sent. Please try again in a moment.';
    } finally {
      submit.removeAttribute('aria-busy');
    }
  });
}

/* ==========================================================================
   Init
   ========================================================================== */
setupHeader();
setupMenu();
setupAnchors();
setupMotionToggle();
setupGlasses();
setupTof();
setupHotspots();
setupSpotlight();
setupCues();
setupForm();
updateSubmitLabel();
applyMotion({ initial: true });

document.fonts?.ready.then(() => ScrollTrigger.refresh());
window.addEventListener('load', () => ScrollTrigger.refresh());

if (DEBUG) window.__audiosense = { scenes, applyScan, loadDepth, loadGlasses, gsap, ScrollTrigger };
