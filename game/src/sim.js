// Ember Kart GP — race simulation. Pure and deterministic: no DOM, no wall clock, seeded RNG.
// The browser shell feeds inputs and paints; the screenshot script and the headless checks step
// the exact same code, so what is verified is what is played.

import { buildTrack, pointAt, nearest, mulberry32 } from './track.js';

export const LAPS = 3;
export const ITEMS = ['boost', 'shield', 'peel', 'rocket'];
export const ITEM_LABEL = { boost: 'Ember Boost', shield: 'Bubble Shield', peel: 'Slip Peel', rocket: 'Seeker Rocket' };

const RACERS = [
  { name: 'YOU', color: '#ff7847', dark: '#c24a24', helmet: '#fff3e2', skill: 1 },
  { name: 'PIP', color: '#38b6ff', dark: '#1c74ad', helmet: '#eaf7ff', skill: 0.985 },
  { name: 'MOSS', color: '#57c84e', dark: '#35852f', helmet: '#f2ffe9', skill: 0.972 },
  { name: 'VIOLET', color: '#a06bff', dark: '#6c3fd1', helmet: '#f4ecff', skill: 0.962 },
  { name: 'SUNNY', color: '#ffc53d', dark: '#c78f14', helmet: '#fff8e0', skill: 0.950 },
  { name: 'ROOK', color: '#ff5d8f', dark: '#bd3260', helmet: '#ffeef4', skill: 0.940 },
];

const TOP_SPEED = 392;      // world units / second on asphalt
const ACCEL = 300;
const BRAKE = 460;
const REVERSE = 120;
const GRIP = 7.5;           // how fast lateral velocity bleeds off (higher = grippier)
const DRIFT_GRIP = 2.1;
const STEER = 2.55;         // rad / second at full lock

export function createRace(seed = 7) {
  const track = buildTrack();
  const rng = mulberry32(seed * 7919 + 13);
  const state = {
    track, rng, seed,
    phase: 'title',        // title -> countdown -> race -> finished
    phaseT: 0, time: 0, countdown: 3.999,
    karts: [], boxes: [], peels: [], rockets: [], particles: [], skids: [],
    banner: '', bannerT: 0, shake: 0, events: [],
  };
  resetGrid(state);
  return state;
}

export function resetGrid(state) {
  const { track } = state;
  state.karts = RACERS.map((r, i) => {
    const row = Math.floor(i / 2), col = i % 2;
    const back = 46 + row * 62;
    const lat = col === 0 ? -38 : 38;
    const pose = pointAt(track, track.startS - back, lat);
    return {
      ...r, id: i, isPlayer: i === 0,
      x: pose.x, y: pose.y, angle: Math.atan2(pose.ty, pose.tx),
      vx: 0, vy: 0, idx: pose.idx, lat,
      prog: -back, sPrev: nearest(track, pose.x, pose.y, pose.idx).s,
      lap: 1, lapStart: 0, lastLap: 0, bestLap: 0, lapTimes: [],
      item: null, itemT: 0, shieldT: 0, boostT: 0, spinT: 0, spinDir: 1,
      drifting: 0, driftCharge: 0, offroad: false, finished: false, finishTime: 0,
      offset: (state.rng() - 0.5) * 56, offsetT: 0, aiItemT: 0, place: i + 1,
      wheelSpin: 0, squash: 0,
    };
  });
  state.boxes = [];
  for (const row of track.itemRows) {
    for (const lat of [-46, 0, 46]) {
      const p = pointAt(track, nearest(track, row.x, row.y, row.idx).s, lat);
      state.boxes.push({ x: p.x, y: p.y, lat, s: nearest(track, row.x, row.y, row.idx).s, active: true, respawnT: 0, spin: state.rng() * 6.28 });
    }
  }
  state.peels = []; state.rockets = []; state.particles = []; state.skids = [];
  state.time = 0; state.banner = ''; state.bannerT = 0; state.events = [];
  updatePlaces(state);
}

export function startCountdown(state) {
  resetGrid(state);
  state.phase = 'countdown';
  state.countdown = 3.999;
  state.phaseT = 0;
}

function wrapDelta(d, len) {
  if (d > len / 2) return d - len;
  if (d < -len / 2) return d + len;
  return d;
}

export function player(state) { return state.karts[0]; }

export function standings(state) {
  return [...state.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.prog - a.prog;
  });
}
function updatePlaces(state) {
  standings(state).forEach((k, i) => { k.place = i + 1; });
}

// AI driver: aim at a point up the centerline, brake for curvature, wander its line a little,
// and ease off / push on with mild rubber-banding around the player so races stay close.
export function aiInput(state, kart) {
  const { track } = state;
  const speed = Math.hypot(kart.vx, kart.vy);
  kart.offsetT -= 1 / 60;
  if (kart.offsetT <= 0) {
    kart.offsetT = 2.5 + state.rng() * 3.5;
    kart.offset = (state.rng() - 0.5) * 74;
  }
  const look = 90 + speed * 0.62;
  const target = pointAt(track, kart.sPrev + look, kart.offset * 0.8);
  const want = Math.atan2(target.y - kart.y, target.x - kart.x);
  let diff = want - kart.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  const ahead = pointAt(track, kart.sPrev + 150 + speed * 0.55);
  const curve = ahead.curve;
  let targetSpeed = TOP_SPEED * kart.skill;
  if (curve > 0.34) targetSpeed *= 0.60;
  else if (curve > 0.22) targetSpeed *= 0.74;
  else if (curve > 0.12) targetSpeed *= 0.87;
  const gap = kart.prog - player(state).prog;
  if (!kart.isPlayer) {
    if (gap > 700) targetSpeed *= 0.955;
    else if (gap < -700) targetSpeed *= 1.035;
  }
  const steer = Math.max(-1, Math.min(1, diff * 2.4));
  return {
    steer,
    throttle: speed < targetSpeed ? 1 : 0,
    brake: speed > targetSpeed + 46 && Math.abs(diff) > 0.35 ? 1 : 0,
    drift: Math.abs(diff) > 0.62 && speed > 250 ? 1 : 0,
    item: false,
  };
}

function rollItem(state, kart) {
  const r = state.rng();
  const behind = kart.place >= 4;
  if (behind) return r < 0.34 ? 'rocket' : r < 0.68 ? 'boost' : r < 0.86 ? 'shield' : 'peel';
  return r < 0.30 ? 'peel' : r < 0.58 ? 'shield' : r < 0.86 ? 'boost' : 'rocket';
}

function useItem(state, kart) {
  if (!kart.item || kart.spinT > 0 || kart.finished) return;
  const item = kart.item;
  kart.item = null;
  if (item === 'boost') {
    kart.boostT = Math.max(kart.boostT, 2.1);
    burst(state, kart.x, kart.y, '#ffb347', 16, 130);
  } else if (item === 'shield') {
    kart.shieldT = 9;
    burst(state, kart.x, kart.y, '#7fe7ff', 14, 90);
  } else if (item === 'peel') {
    const bx = kart.x - Math.cos(kart.angle) * 34, by = kart.y - Math.sin(kart.angle) * 34;
    state.peels.push({ x: bx, y: by, owner: kart.id, age: 0 });
  } else if (item === 'rocket') {
    const ahead = standings(state).filter((k) => k.id !== kart.id && !k.finished && k.prog > kart.prog - 40);
    const target = ahead.length ? ahead[ahead.length - 1] : null;
    state.rockets.push({
      x: kart.x + Math.cos(kart.angle) * 30, y: kart.y + Math.sin(kart.angle) * 30,
      angle: kart.angle, speed: 430, owner: kart.id, targetId: target ? target.id : -1, age: 0,
    });
  }
  state.events.push({ type: 'item', kart: kart.id, item });
}

export function burst(state, x, y, color, n, power) {
  for (let i = 0; i < n; i++) {
    const a = state.rng() * Math.PI * 2, v = power * (0.3 + state.rng() * 0.9);
    state.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: 0.45 + state.rng() * 0.55, maxLife: 1, color, size: 2.5 + state.rng() * 4,
    });
  }
}

function hitKart(state, kart, source) {
  if (kart.finished || kart.spinT > 0) return;
  if (kart.shieldT > 0) {
    kart.shieldT = 0;
    burst(state, kart.x, kart.y, '#7fe7ff', 20, 170);
    state.events.push({ type: 'shieldBlock', kart: kart.id });
    return;
  }
  kart.spinT = 1.15;
  kart.spinDir = state.rng() < 0.5 ? -1 : 1;
  kart.boostT = 0; kart.drifting = 0; kart.driftCharge = 0;
  burst(state, kart.x, kart.y, '#ffe066', 18, 160);
  state.events.push({ type: 'spin', kart: kart.id, source });
  if (kart.isPlayer) state.shake = Math.max(state.shake, 7);
}

function stepKart(state, kart, input, dt) {
  const { track } = state;
  const fx = Math.cos(kart.angle), fy = Math.sin(kart.angle);
  let fSpeed = kart.vx * fx + kart.vy * fy;
  const latSpeed = -kart.vx * fy + kart.vy * fx;
  const near = nearest(track, kart.x, kart.y, kart.idx);
  kart.idx = near.idx; kart.lat = near.lat;
  kart.offroad = Math.abs(near.lat) > track.width / 2 - 6;

  if (kart.spinT > 0) {
    kart.spinT -= dt;
    kart.angle += kart.spinDir * 9.5 * dt * Math.min(1, kart.spinT + 0.25);
    kart.vx *= Math.pow(0.12, dt); kart.vy *= Math.pow(0.12, dt);
  } else {
    const steerAuthority = Math.min(1, Math.abs(fSpeed) / 130) * (fSpeed < -4 ? -1 : 1);
    const wantDrift = input.drift && Math.abs(input.steer) > 0.25 && fSpeed > 215 && !kart.offroad;
    if (wantDrift && !kart.drifting) { kart.drifting = Math.sign(input.steer); kart.driftCharge = 0; }
    if (kart.drifting) {
      if (!input.drift || fSpeed < 150) {
        if (kart.driftCharge > 0.55) {
          kart.boostT = Math.max(kart.boostT, 0.55 + Math.min(1.15, kart.driftCharge * 0.5));
          state.events.push({ type: 'driftBoost', kart: kart.id });
        }
        kart.drifting = 0; kart.driftCharge = 0;
      } else {
        kart.driftCharge += dt * (0.75 + Math.abs(input.steer) * 0.55);
        if (state.rng() < 0.85) {
          state.particles.push({
            x: kart.x - fx * 16, y: kart.y - fy * 16,
            vx: -kart.vx * 0.15 + (state.rng() - 0.5) * 60, vy: -kart.vy * 0.15 + (state.rng() - 0.5) * 60,
            life: 0.32, maxLife: 0.32, color: kart.driftCharge > 1.25 ? '#ff9f43' : '#54c8ff', size: 3.2,
          });
        }
        state.skids.push({ x: kart.x - fx * 13 - fy * 9, y: kart.y - fy * 13 + fx * 9, x2: kart.x - fx * 13 + fy * 9, y2: kart.y - fy * 13 - fx * 9, life: 7 });
        if (state.skids.length > 900) state.skids.splice(0, state.skids.length - 900);
      }
    }
    const steerRate = STEER * (kart.drifting ? 1.32 : 1) * (kart.boostT > 0 ? 0.88 : 1);
    kart.angle += input.steer * steerRate * steerAuthority * dt;

    const top = (kart.offroad ? TOP_SPEED * 0.46 : TOP_SPEED) * (kart.boostT > 0 ? 1.34 : 1) * (kart.isPlayer ? 1 : kart.skill + 0.035);
    if (input.throttle) {
      const push = ACCEL * (kart.boostT > 0 ? 1.7 : 1) * Math.max(0, 1 - fSpeed / (top * 1.12));
      kart.vx += fx * push * dt; kart.vy += fy * push * dt;
    }
    if (input.brake) {
      if (fSpeed > 26) { kart.vx -= fx * BRAKE * dt; kart.vy -= fy * BRAKE * dt; }
      else if (fSpeed > -REVERSE) { kart.vx -= fx * ACCEL * 0.62 * dt; kart.vy -= fy * ACCEL * 0.62 * dt; }
    }
    if (kart.boostT > 0) {
      kart.boostT -= dt;
      state.particles.push({
        x: kart.x - fx * 22, y: kart.y - fy * 22,
        vx: -fx * 190 + (state.rng() - 0.5) * 50, vy: -fy * 190 + (state.rng() - 0.5) * 50,
        life: 0.3, maxLife: 0.3, color: state.rng() < 0.5 ? '#ff7847' : '#ffd166', size: 5.5,
      });
    }
  }
  if (kart.shieldT > 0) kart.shieldT -= dt;
  if (kart.itemT > 0) kart.itemT -= dt;

  // Grip: kill lateral velocity, keep forward velocity; drag and rolling resistance on top.
  const nfx = Math.cos(kart.angle), nfy = Math.sin(kart.angle);
  let f2 = kart.vx * nfx + kart.vy * nfy;
  let l2 = -kart.vx * nfy + kart.vy * nfx;
  const grip = kart.drifting ? DRIFT_GRIP : GRIP;
  l2 *= Math.exp(-grip * dt);
  const drag = kart.offroad ? 0.85 : 0.16;
  f2 *= Math.exp(-drag * dt * (Math.abs(f2) > 40 ? 1 : 2.2));
  kart.vx = nfx * f2 - nfy * l2;
  kart.vy = nfy * f2 + nfx * l2;
  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;
  kart.wheelSpin += f2 * dt * 0.09;
  kart.squash = Math.max(0, kart.squash - dt * 4);
  if (kart.offroad && Math.abs(f2) > 90 && state.rng() < 0.6) {
    state.particles.push({
      x: kart.x - nfx * 14, y: kart.y - nfy * 14,
      vx: -kart.vx * 0.2 + (state.rng() - 0.5) * 70, vy: -kart.vy * 0.2 + (state.rng() - 0.5) * 70,
      life: 0.5, maxLife: 0.5, color: '#8a6b46', size: 4,
    });
  }

  // Progress along the circuit (unwrapped arc length), laps and finish.
  const after = nearest(track, kart.x, kart.y, kart.idx);
  kart.idx = after.idx; kart.lat = after.lat;
  kart.prog += wrapDelta(after.s - kart.sPrev, track.length);
  kart.sPrev = after.s;
  const lapNow = Math.max(1, Math.min(LAPS, Math.floor(kart.prog / track.length) + 1));
  if (lapNow > kart.lap && !kart.finished) {
    kart.lastLap = state.time - kart.lapStart;
    kart.lapTimes.push(kart.lastLap);
    if (!kart.bestLap || kart.lastLap < kart.bestLap) kart.bestLap = kart.lastLap;
    kart.lapStart = state.time;
    kart.lap = lapNow;
    if (kart.isPlayer) {
      state.banner = lapNow >= LAPS ? 'FINAL LAP!' : `LAP ${lapNow}`;
      state.bannerT = 2.2;
      state.events.push({ type: 'lap', lap: lapNow });
    }
  }
  if (!kart.finished && kart.prog >= LAPS * track.length) {
    kart.finished = true;
    kart.finishTime = state.time;
    kart.lastLap = state.time - kart.lapStart;
    kart.lapTimes.push(kart.lastLap);
    if (!kart.bestLap || kart.lastLap < kart.bestLap) kart.bestLap = kart.lastLap;
    burst(state, kart.x, kart.y, kart.color, 30, 220);
    state.events.push({ type: 'finish', kart: kart.id, place: kart.place });
    if (kart.isPlayer) { state.phase = 'finished'; state.phaseT = 0; }
  }
}

export function stepRace(state, playerInput, dt) {
  state.phaseT += dt;
  state.events = [];
  if (state.bannerT > 0) state.bannerT -= dt;
  if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 22);

  if (state.phase === 'countdown') {
    const before = Math.ceil(state.countdown);
    state.countdown -= dt;
    const after = Math.ceil(state.countdown);
    if (after !== before && after >= 0) state.events.push({ type: 'count', n: after });
    if (state.countdown <= 0) {
      state.phase = 'race'; state.phaseT = 0; state.time = 0;
      for (const k of state.karts) k.lapStart = 0;
      state.banner = 'GO!'; state.bannerT = 1.1;
    }
    updateFx(state, dt);
    return;
  }
  if (state.phase !== 'race' && state.phase !== 'finished') { updateFx(state, dt); return; }

  state.time += dt;
  for (const kart of state.karts) {
    let input;
    if (kart.isPlayer && state.phase === 'race') input = playerInput;
    else input = aiInput(state, kart);
    if (!kart.isPlayer || state.phase === 'finished') {
      kart.aiItemT -= dt;
      if (kart.item && kart.aiItemT <= 0 && kart.spinT <= 0) { useItem(state, kart); kart.aiItemT = 2 + state.rng() * 3; }
    } else if (input.item) useItem(state, kart);
    stepKart(state, kart, input, dt);
  }
  // Kart-to-kart bumps: soft circles, heavier kart keeps its line.
  for (let i = 0; i < state.karts.length; i++) {
    for (let j = i + 1; j < state.karts.length; j++) {
      const a = state.karts[i], b = state.karts[j];
      const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
      if (d2 > 0.01 && d2 < 34 * 34) {
        const d = Math.sqrt(d2), push = (34 - d) / 2, ux = dx / d, uy = dy / d;
        a.x -= ux * push; a.y -= uy * push;
        b.x += ux * push; b.y += uy * push;
        const rel = (b.vx - a.vx) * ux + (b.vy - a.vy) * uy;
        if (rel < 0) {
          a.vx += ux * rel * 0.55; a.vy += uy * rel * 0.55;
          b.vx -= ux * rel * 0.55; b.vy -= uy * rel * 0.55;
          a.squash = b.squash = 1;
          if (a.isPlayer || b.isPlayer) { state.shake = Math.max(state.shake, 3); state.events.push({ type: 'bump' }); }
        }
      }
    }
  }
  // Item boxes.
  for (const box of state.boxes) {
    box.spin += dt * 2.4;
    if (!box.active) {
      box.respawnT -= dt;
      if (box.respawnT <= 0) box.active = true;
      continue;
    }
    for (const kart of state.karts) {
      if (kart.item || kart.finished) continue;
      const dx = kart.x - box.x, dy = kart.y - box.y;
      if (dx * dx + dy * dy < 30 * 30) {
        kart.item = rollItem(state, kart);
        kart.aiItemT = 1.2 + state.rng() * 3.2;
        box.active = false; box.respawnT = 6;
        burst(state, box.x, box.y, '#ffd166', 12, 110);
        state.events.push({ type: 'pickup', kart: kart.id, item: kart.item });
        break;
      }
    }
  }
  // Peels.
  for (const peel of state.peels) {
    peel.age += dt;
    if (peel.age < 0.8) continue;
    for (const kart of state.karts) {
      if (kart.finished || kart.spinT > 0) continue;
      const dx = kart.x - peel.x, dy = kart.y - peel.y;
      if (dx * dx + dy * dy < 24 * 24) {
        peel.dead = true;
        hitKart(state, kart, 'peel');
        break;
      }
    }
  }
  state.peels = state.peels.filter((p) => !p.dead && p.age < 45);
  // Rockets home on their target along the track.
  for (const rocket of state.rockets) {
    rocket.age += dt;
    const target = state.karts[rocket.targetId];
    if (target && !target.finished) {
      const want = Math.atan2(target.y - rocket.y, target.x - rocket.x);
      let diff = want - rocket.angle;
      while (diff > Math.PI) diff -= 2 * Math.PI;
      while (diff < -Math.PI) diff += 2 * Math.PI;
      rocket.angle += Math.max(-2.6 * dt, Math.min(2.6 * dt, diff));
    }
    rocket.speed = Math.min(640, rocket.speed + 420 * dt);
    rocket.x += Math.cos(rocket.angle) * rocket.speed * dt;
    rocket.y += Math.sin(rocket.angle) * rocket.speed * dt;
    state.particles.push({
      x: rocket.x, y: rocket.y, vx: (state.rng() - 0.5) * 40, vy: (state.rng() - 0.5) * 40,
      life: 0.35, maxLife: 0.35, color: '#ffb347', size: 4,
    });
    for (const kart of state.karts) {
      if (kart.id === rocket.owner && rocket.age < 0.5) continue;
      if (kart.finished) continue;
      const dx = kart.x - rocket.x, dy = kart.y - rocket.y;
      if (dx * dx + dy * dy < 27 * 27) {
        rocket.dead = true;
        hitKart(state, kart, 'rocket');
        break;
      }
    }
    if (rocket.age > 7) rocket.dead = true;
  }
  state.rockets = state.rockets.filter((r) => !r.dead);
  updatePlaces(state);
  updateFx(state, dt);
}

function updateFx(state, dt) {
  for (const p of state.particles) {
    p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
    p.vx *= Math.exp(-2.2 * dt); p.vy *= Math.exp(-2.2 * dt);
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  for (const s of state.skids) s.life -= dt;
  state.skids = state.skids.filter((s) => s.life > 0);
}

export function fmtTime(t) {
  if (!t || !isFinite(t)) return '--:--.-';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}
