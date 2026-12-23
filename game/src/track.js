// Ember Kart GP — track geometry. The circuit is a closed Catmull-Rom spline through a ring of
// hand-placed control points; everything else (kerbs, item rows, decorations, the minimap) is
// derived from the sampled centerline so the art and the physics can never disagree.

export const TRACK_WIDTH = 168;

// Control points for "Cinder Loop": a long main straight at the bottom, a fast sweeper up the
// right side, a tight hairpin top-left, an S-bend through the middle and a banked-feeling
// carousel before the run home. World units are roughly pixels at zoom 1.
const CONTROL = [
  [460, 1420], [1000, 1470], [1560, 1440], [1960, 1300], [2200, 1020],
  [2060, 760], [2180, 520], [1920, 330], [1560, 400], [1280, 260],
  [960, 380], [700, 240], [420, 360], [300, 640], [430, 900], [300, 1140],
];

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildTrack() {
  const pts = [];
  const n = CONTROL.length, per = 34;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n], p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n], p3 = CONTROL[(i + 2) % n];
    for (let j = 0; j < per; j++) {
      const [x, y] = catmull(p0, p1, p2, p3, j / per);
      pts.push({ x, y, tx: 0, ty: 0, nx: 0, ny: 0, s: 0, curve: 0 });
    }
  }
  const N = pts.length;
  let length = 0;
  for (let i = 0; i < N; i++) {
    const a = pts[i], b = pts[(i + 1) % N];
    a.s = length;
    length += Math.hypot(b.x - a.x, b.y - a.y);
  }
  for (let i = 0; i < N; i++) {
    const prev = pts[(i - 3 + N) % N], next = pts[(i + 3) % N], p = pts[i];
    let dx = next.x - prev.x, dy = next.y - prev.y;
    const m = Math.hypot(dx, dy) || 1;
    p.tx = dx / m; p.ty = dy / m;
    p.nx = -p.ty; p.ny = p.tx;
    const q = pts[(i + 14) % N];
    p.curve = Math.abs(Math.atan2(q.ty, q.tx) - Math.atan2(p.ty, p.tx));
    if (p.curve > Math.PI) p.curve = 2 * Math.PI - p.curve;
  }
  // Start line sits on the main straight; find the sample nearest the first control point.
  let startIdx = 0, best = 1e18;
  for (let i = 0; i < N; i++) {
    const d = (pts[i].x - 760) ** 2 + (pts[i].y - 1448) ** 2;
    if (d < best) { best = d; startIdx = i; }
  }
  const track = { pts, length, width: TRACK_WIDTH, startIdx, startS: pts[startIdx].s };
  track.itemRows = [0.10, 0.30, 0.52, 0.72, 0.90].map((f) => pointAt(track, f * length));
  track.decor = buildDecor(track);
  let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
  for (const p of pts) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  track.bounds = { minX: minX - 260, minY: minY - 260, maxX: maxX + 260, maxY: maxY + 260 };
  return track;
}

// Position + frame at arc-length s (wraps), lateral offset lat (positive = left of travel).
export function pointAt(track, s, lat = 0) {
  const { pts, length } = track;
  let w = ((s % length) + length) % length;
  let lo = 0, hi = pts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (pts[mid].s <= w) lo = mid; else hi = mid - 1;
  }
  const a = pts[lo], b = pts[(lo + 1) % pts.length];
  const segLen = ((b.s - a.s) + length) % length || 1;
  const t = Math.min(1, (w - a.s) / segLen);
  return {
    x: a.x + (b.x - a.x) * t + a.nx * lat,
    y: a.y + (b.y - a.y) * t + a.ny * lat,
    tx: a.tx, ty: a.ty, nx: a.nx, ny: a.ny, idx: lo, curve: a.curve,
  };
}

// Nearest centerline sample near a hint index (karts move continuously, so a window search is
// exact in practice and cheap). Returns index and signed lateral distance.
export function nearest(track, x, y, hint) {
  const { pts } = track, N = pts.length;
  let bi = hint, bd = 1e18;
  for (let k = -70; k <= 90; k++) {
    const i = ((hint + k) % N + N) % N;
    const dx = x - pts[i].x, dy = y - pts[i].y, d = dx * dx + dy * dy;
    if (d < bd) { bd = d; bi = i; }
  }
  const p = pts[bi];
  const lat = (x - p.x) * p.nx + (y - p.y) * p.ny;
  return { idx: bi, lat, dist: Math.sqrt(bd), s: p.s };
}

function buildDecor(track) {
  const rng = mulberry32(20261223);
  const trees = [], tires = [], flowers = [], rocks = [];
  const { pts, length } = track;
  // Trees and rocks scattered in the infield/outfield, kept clear of the asphalt.
  for (let i = 0; i < 900 && trees.length < 150; i++) {
    const x = track.bounds0 ? 0 : 60 + rng() * 2380;
    const y = 40 + rng() * 1620;
    let clear = true;
    for (let j = 0; j < pts.length; j += 6) {
      const dx = x - pts[j].x, dy = y - pts[j].y;
      if (dx * dx + dy * dy < 150 * 150) { clear = false; break; }
    }
    if (!clear) continue;
    if (rng() < 0.78) trees.push({ x, y, r: 17 + rng() * 20, hue: rng() });
    else rocks.push({ x, y, r: 8 + rng() * 13, a: rng() * 6.28 });
  }
  // Tire stacks guarding the outside of the sharper corners.
  for (let i = 0; i < pts.length; i += 13) {
    const p = pts[i];
    if (p.curve < 0.20) continue;
    const q = pts[(i + 14) % pts.length];
    const cross = p.tx * q.ty - p.ty * q.tx; // sign tells which side is the outside
    const side = cross > 0 ? 1 : -1;
    const d = TRACK_WIDTH / 2 + 26;
    tires.push({ x: p.x + p.nx * d * side, y: p.y + p.ny * d * side, c: tires.length % 2 });
  }
  for (let i = 0; i < 260; i++) {
    const p = pointAt(track, rng() * length, (TRACK_WIDTH / 2 + 18 + rng() * 90) * (rng() < 0.5 ? -1 : 1));
    flowers.push({ x: p.x, y: p.y, c: Math.floor(rng() * 4) });
  }
  return { trees, tires, flowers, rocks };
}
