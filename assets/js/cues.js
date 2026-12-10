/* ==========================================================================
   Example audio cues: a short earcon, panned left/right with Web Audio,
   followed by the cue spoken with the device's own speech voice.
   For illustration only, not the final product audio.
   ========================================================================== */

let ctx = null;
let current = null;
let timers = [];
let voice = null;

const TONES = {
  low: [[660, 0], [440, 0.15]],   // step down
  high: [[880, 0], [1175, 0.13]], // head height
  mid: [[740, 0], [740, 0.15]],   // obstacle at a side
  nav: [[587, 0], [880, 0.15]],   // direction / info
};

function pickVoice() {
  if (!('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  const prefer = ['Google UK English Female', 'Serena', 'Kate', 'Daniel', 'Google UK English Male', 'Microsoft Sonia', 'Microsoft Libby'];
  for (const name of prefer) {
    const v = voices.find((x) => x.name.includes(name));
    if (v) return v;
  }
  return voices.find((x) => x.lang === 'en-GB') || voices.find((x) => x.lang && x.lang.startsWith('en')) || null;
}
if ('speechSynthesis' in window) {
  voice = pickVoice();
  window.speechSynthesis.addEventListener?.('voiceschanged', () => { voice = pickVoice(); });
}

function earcon(tone, pan) {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return 0;
  ctx = ctx || new AC();
  if (ctx.state === 'suspended') ctx.resume();
  const now = ctx.currentTime + 0.03;
  const out = ctx.createGain();
  out.gain.value = 0.2;
  if (ctx.createStereoPanner) {
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    out.connect(p);
    p.connect(ctx.destination);
  } else {
    out.connect(ctx.destination);
  }
  const seq = TONES[tone] || TONES.mid;
  seq.forEach(([freq, at]) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, now + at);
    g.gain.exponentialRampToValueAtTime(1, now + at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.17);
    o.connect(g);
    g.connect(out);
    o.start(now + at);
    o.stop(now + at + 0.2);
  });
  return seq[seq.length - 1][1] + 0.26;
}

function finish(btn) {
  btn.classList.remove('is-playing');
  if (current === btn) current = null;
}

export function stopCues() {
  timers.forEach(clearTimeout);
  timers = [];
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  if (current) finish(current);
}

export function playCue(btn) {
  const wasPlaying = current === btn;
  stopCues();
  if (wasPlaying) return; // second press stops it

  const text = btn.dataset.cue || '';
  const pan = parseFloat(btn.dataset.pan || '0') || 0;
  current = btn;
  btn.classList.add('is-playing');

  let delay = 0;
  try { delay = earcon(btn.dataset.tone, pan); } catch (e) { delay = 0; }

  if ('speechSynthesis' in window && text) {
    timers.push(setTimeout(() => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-GB';
      u.rate = 1.0;
      if (voice) u.voice = voice;
      u.onend = () => finish(btn);
      u.onerror = () => finish(btn);
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
      // Safety net if a browser never fires onend
      timers.push(setTimeout(() => finish(btn), 6000));
    }, delay * 1000));
  } else {
    timers.push(setTimeout(() => finish(btn), 900));
  }
}
