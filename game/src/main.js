// Ember Kart GP — browser shell: canvas sizing, keyboard/mouse/touch input, the fixed-step
// loop and a small WebAudio synth (engine hum, countdown beeps, item chirps, a finish fanfare).
// All rules live in sim.js and all painting in render.js; this file only wires them to the page.

import { createRace, startCountdown, stepRace, player, ITEM_LABEL } from './sim.js';
import { draw } from './render.js';
import { makeShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');
const params = new URLSearchParams(location.search);
const shot = params.get('shot');

let W = 1280, H = 720, dpr = 1;
function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
}
window.addEventListener('resize', resize);
resize();

if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) {
  document.body.classList.add('coarse');
}

// Screenshot mode: freeze one deterministic scene (used by shots.json tooling).
if (shot) {
  const state = makeShot(shot, Number(params.get('seed') || 7));
  const paint = () => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(ctx, W, H, state);
  };
  paint();
  window.addEventListener('resize', paint);
} else {
  boot();
}

function boot() {
  const state = createRace(7);
  const keys = new Set();
  const touch = { left: false, right: false, gas: false, brake: false, item: false };
  let paused = false;
  let itemQueued = false;
  let lastPlace = 0, lastLap = 1;

  // ---------------------------------------------------------- audio synth
  let audio = null, engineOsc = null, engineGain = null, engineFilter = null, muted = false;
  function ensureAudio() {
    if (audio) { if (audio.state === 'suspended') audio.resume(); return; }
    try {
      audio = new (window.AudioContext || window.webkitAudioContext)();
      engineOsc = audio.createOscillator();
      engineOsc.type = 'sawtooth';
      engineFilter = audio.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 420;
      engineGain = audio.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(engineFilter).connect(engineGain).connect(audio.destination);
      engineOsc.start();
    } catch { audio = null; }
  }
  function beep(freq, dur = 0.14, type = 'square', vol = 0.12, when = 0, slide = 0) {
    if (!audio || muted) return;
    const t0 = audio.currentTime + when;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(audio.destination);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }
  function fanfare(win) {
    const notes = win ? [523, 659, 784, 1047, 784, 1047] : [392, 494, 587, 784];
    notes.forEach((f, i) => beep(f, 0.24, 'triangle', 0.16, i * 0.16));
  }
  function handleEvents(events) {
    for (const ev of events) {
      if (ev.type === 'count') beep(ev.n === 0 ? 880 : 440, ev.n === 0 ? 0.4 : 0.16, 'square', 0.14);
      else if (ev.type === 'pickup' && ev.kart === 0) { beep(740, 0.1, 'sine', 0.14); beep(1180, 0.14, 'sine', 0.14, 0.08); }
      else if (ev.type === 'item' && ev.kart === 0) beep(520, 0.2, 'sawtooth', 0.08, 0, 480);
      else if (ev.type === 'driftBoost' && ev.kart === 0) beep(300, 0.32, 'sawtooth', 0.09, 0, 620);
      else if (ev.type === 'spin' && ev.kart === 0) beep(700, 0.45, 'square', 0.11, 0, -520);
      else if (ev.type === 'shieldBlock' && ev.kart === 0) beep(980, 0.18, 'sine', 0.15, 0, 300);
      else if (ev.type === 'bump') beep(140, 0.12, 'square', 0.1, 0, -60);
      else if (ev.type === 'lap') { beep(660, 0.12, 'triangle', 0.14); beep(990, 0.18, 'triangle', 0.14, 0.11); }
      else if (ev.type === 'finish' && ev.kart === 0) fanfare(player(state).place === 1);
    }
  }

  // ---------------------------------------------------------- input
  function pressAction() {
    ensureAudio();
    if (state.phase === 'title' || state.phase === 'finished') {
      startCountdown(state);
      paused = false;
      status.textContent = 'Race starting. Countdown.';
    }
  }
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    if (e.repeat) return;
    keys.add(k);
    ensureAudio();
    if (k === 'enter') pressAction();
    if (k === ' ') itemQueued = true;
    if (k === 'p' || k === 'escape') {
      if (state.phase === 'race' || state.phase === 'countdown') paused = !paused;
    }
    if (k === 'm') { muted = !muted; status.textContent = muted ? 'Sound off' : 'Sound on'; }
    if (k === 'r' && state.phase !== 'title') { startCountdown(state); paused = false; }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  canvas.addEventListener('pointerdown', () => {
    if (state.phase === 'title' || state.phase === 'finished') pressAction();
    else itemQueued = true;
  });
  const bindTouch = (id, prop) => {
    const el = document.getElementById(id);
    if (!el) return;
    const on = (e) => { e.preventDefault(); touch[prop] = true; el.classList.add('on'); ensureAudio(); if (prop === 'item') itemQueued = true; };
    const off = (e) => { e.preventDefault(); touch[prop] = false; el.classList.remove('on'); };
    el.addEventListener('pointerdown', on);
    el.addEventListener('pointerup', off);
    el.addEventListener('pointerleave', off);
    el.addEventListener('pointercancel', off);
  };
  bindTouch('t-left', 'left');
  bindTouch('t-right', 'right');
  bindTouch('t-gas', 'gas');
  bindTouch('t-brake', 'brake');
  bindTouch('t-item', 'item');

  function readInput() {
    const left = keys.has('arrowleft') || keys.has('a') || touch.left;
    const right = keys.has('arrowright') || keys.has('d') || touch.right;
    const input = {
      steer: (right ? 1 : 0) - (left ? 1 : 0),
      throttle: keys.has('arrowup') || keys.has('w') || touch.gas ? 1 : 0,
      brake: keys.has('arrowdown') || keys.has('s') || touch.brake ? 1 : 0,
      drift: keys.has('shift') ? 1 : 0,
      item: itemQueued,
    };
    itemQueued = false;
    return input;
  }

  // ---------------------------------------------------------- loop
  const DT = 1 / 60;
  let acc = 0, last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!paused) {
      acc += dt;
      let guard = 0;
      while (acc >= DT && guard++ < 6) {
        stepRace(state, readInput(), DT);
        handleEvents(state.events);
        acc -= DT;
      }
      if (guard >= 6) acc = 0;
    }
    const me = player(state);
    if (audio && engineGain) {
      const speed = Math.hypot(me.vx, me.vy);
      const racing = state.phase === 'race' || state.phase === 'countdown';
      engineOsc.frequency.value = 55 + speed * 0.42 + (me.boostT > 0 ? 46 : 0);
      engineFilter.frequency.value = 340 + speed * 2.1;
      engineGain.gain.value = muted || !racing ? 0 : 0.028 + Math.min(0.05, speed / 7000);
    }
    if (state.phase === 'race' && (me.place !== lastPlace || me.lap !== lastLap)) {
      lastPlace = me.place; lastLap = me.lap;
      status.textContent = `Position ${me.place} of 6, lap ${me.lap} of 3${me.item ? `, holding ${ITEM_LABEL[me.item]}` : ''}.`;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(ctx, W, H, state, { paused });
  }
  requestAnimationFrame(frame);
}
