// Ember Kart GP — all painting. One draw() renders every phase (title, countdown, race,
// results) from sim state, so browser play and headless screenshots share every pixel of logic.

import { LAPS, ITEM_LABEL, player, standings, fmtTime } from './sim.js';
import { pointAt } from './track.js';

const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, str, x, y, size, color, align = 'center', weight = 800) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function shadowText(ctx, str, x, y, size, color, align = 'center', weight = 900) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(20,16,40,0.45)';
  ctx.fillText(str, x + 3, y + 4);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

// ---------------------------------------------------------------- world

function drawGrass(ctx, state, cam) {
  const { track } = state;
  const b = track.bounds;
  const grad = ctx.createLinearGradient(0, b.minY, 0, b.maxY);
  grad.addColorStop(0, '#69b84f');
  grad.addColorStop(0.55, '#57a844');
  grad.addColorStop(1, '#4c9a3e');
  ctx.fillStyle = grad;
  ctx.fillRect(cam.x - cam.vw / 2 - 60, cam.y - cam.vh / 2 - 60, cam.vw + 120, cam.vh + 120);
  // Mow stripes, clipped to the viewport.
  ctx.save();
  ctx.beginPath();
  ctx.rect(cam.x - cam.vw / 2 - 60, cam.y - cam.vh / 2 - 60, cam.vw + 120, cam.vh + 120);
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.055)';
  const stripe = 150;
  const x0 = Math.floor((cam.x - cam.vw / 2) / stripe) * stripe;
  for (let x = x0; x < cam.x + cam.vw / 2 + stripe; x += stripe * 2) {
    ctx.fillRect(x, cam.y - cam.vh / 2 - 60, stripe, cam.vh + 120);
  }
  ctx.restore();
  // Flowers.
  const cols = ['#ffd166', '#ff8fab', '#ffffff', '#c39bff'];
  for (const f of track.decor.flowers) {
    if (Math.abs(f.x - cam.x) > cam.vw / 2 + 30 || Math.abs(f.y - cam.y) > cam.vh / 2 + 30) continue;
    ctx.fillStyle = cols[f.c];
    ctx.beginPath(); ctx.arc(f.x, f.y, 3.1, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.arc(f.x, f.y, 1.3, 0, 6.29); ctx.fill();
  }
  for (const rock of track.decor.rocks) {
    if (Math.abs(rock.x - cam.x) > cam.vw / 2 + 60 || Math.abs(rock.y - cam.y) > cam.vh / 2 + 60) continue;
    ctx.fillStyle = '#9aa3a8';
    ctx.beginPath();
    ctx.ellipse(rock.x, rock.y + 2, rock.r, rock.r * 0.72, rock.a, 0, 6.29);
    ctx.fill();
    ctx.fillStyle = '#b7bfc4';
    ctx.beginPath();
    ctx.ellipse(rock.x - rock.r * 0.25, rock.y - rock.r * 0.2, rock.r * 0.6, rock.r * 0.4, rock.a, 0, 6.29);
    ctx.fill();
  }
}

function tracePath(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

function drawTrack(ctx, state, cam) {
  const { track } = state;
  const pts = track.pts, w = track.width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // Dirt apron, then red/white kerbs via two dashed strokes, then asphalt.
  tracePath(ctx, pts);
  ctx.strokeStyle = '#c9a86a';
  ctx.lineWidth = w + 30;
  ctx.stroke();
  tracePath(ctx, pts);
  ctx.strokeStyle = '#e8e4da';
  ctx.lineWidth = w + 17;
  ctx.stroke();
  ctx.save();
  ctx.setLineDash([34, 34]);
  tracePath(ctx, pts);
  ctx.strokeStyle = '#d63c30';
  ctx.lineWidth = w + 17;
  ctx.stroke();
  ctx.restore();
  const grad = ctx.createLinearGradient(0, track.bounds.minY, 0, track.bounds.maxY);
  grad.addColorStop(0, '#565d68');
  grad.addColorStop(1, '#454b56');
  tracePath(ctx, pts);
  ctx.strokeStyle = grad;
  ctx.lineWidth = w;
  ctx.stroke();
  // Edge lines.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    for (let i = 0; i <= pts.length; i++) {
      const p = pts[i % pts.length];
      const x = p.x + p.nx * side * (w / 2 - 7), y = p.y + p.ny * side * (w / 2 - 7);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  // Center dashes.
  ctx.save();
  ctx.setLineDash([26, 34]);
  tracePath(ctx, pts);
  ctx.strokeStyle = 'rgba(255,214,102,0.5)';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.restore();
  // Skid marks.
  ctx.strokeStyle = 'rgba(24,24,30,0.4)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  for (const s of state.skids) {
    ctx.globalAlpha = Math.min(0.55, s.life / 7);
    ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x2, s.y2); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  drawStartLine(ctx, state);
  drawGrandstand(ctx, state);
}

function drawStartLine(ctx, state) {
  const { track } = state;
  const p = pointAt(track, track.startS);
  const ang = Math.atan2(p.ty, p.tx);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(ang);
  const half = track.width / 2, cell = 14;
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < Math.floor(track.width / cell); c++) {
      ctx.fillStyle = (r + c) % 2 ? '#f5f2ea' : '#22242c';
      ctx.fillRect(-cell + r * cell, -half + c * cell, cell, cell);
    }
  }
  ctx.restore();
  // Gantry over the line.
  const left = pointAt(track, track.startS, half + 26);
  const right = pointAt(track, track.startS, -half - 26);
  ctx.strokeStyle = '#333a4d';
  ctx.lineWidth = 10;
  ctx.beginPath(); ctx.moveTo(left.x, left.y); ctx.lineTo(right.x, right.y); ctx.stroke();
  for (const post of [left, right]) {
    ctx.fillStyle = '#333a4d';
    ctx.beginPath(); ctx.arc(post.x, post.y, 11, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath(); ctx.arc(post.x, post.y, 5, 0, 6.29); ctx.fill();
  }
  const midX = (left.x + right.x) / 2, midY = (left.y + right.y) / 2;
  ctx.save();
  ctx.translate(midX, midY);
  ctx.rotate(ang + Math.PI / 2);
  rr(ctx, -104, -17, 208, 34, 9);
  ctx.fillStyle = '#22242c'; ctx.fill();
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3; ctx.stroke();
  text(ctx, 'EMBER KART GP', 0, 1, 21, '#ffd166');
  ctx.restore();
}

function drawGrandstand(ctx, state) {
  const { track } = state;
  const base = pointAt(track, track.startS + 130, -(track.width / 2 + 105));
  const ang = Math.atan2(base.ty, base.tx);
  ctx.save();
  ctx.translate(base.x, base.y);
  ctx.rotate(ang);
  // Stand block with crowd dots and a striped roof.
  rr(ctx, -150, -52, 300, 104, 10);
  ctx.fillStyle = '#8d99ae'; ctx.fill();
  const crowd = ['#ff7847', '#38b6ff', '#ffd166', '#ff5d8f', '#57c84e', '#f5f2ea'];
  let seed = 42;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 210; i++) {
    ctx.fillStyle = crowd[Math.floor(rnd() * crowd.length)];
    ctx.beginPath();
    ctx.arc(-140 + rnd() * 280, -30 + rnd() * 66, 3.0, 0, 6.29);
    ctx.fill();
  }
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i % 2 ? '#e8e4da' : '#d63c30';
    ctx.fillRect(-156 + i * 31.2, -66, 31.2, 22);
  }
  ctx.restore();
}

function drawDecor(ctx, state, cam) {
  const { track } = state;
  for (const t of track.decor.tires) {
    if (Math.abs(t.x - cam.x) > cam.vw / 2 + 50 || Math.abs(t.y - cam.y) > cam.vh / 2 + 50) continue;
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath(); ctx.ellipse(t.x + 3, t.y + 5, 15, 11, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = t.c ? '#f0ead8' : '#d63c30';
    ctx.beginPath(); ctx.arc(t.x, t.y, 14, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#2b2e38';
    ctx.beginPath(); ctx.arc(t.x, t.y, 7.5, 0, 6.29); ctx.fill();
  }
  const trees = [...track.decor.trees].sort((a, b) => a.y - b.y);
  for (const tree of trees) {
    if (Math.abs(tree.x - cam.x) > cam.vw / 2 + 80 || Math.abs(tree.y - cam.y) > cam.vh / 2 + 80) continue;
    ctx.fillStyle = 'rgba(0,0,0,0.20)';
    ctx.beginPath(); ctx.ellipse(tree.x + tree.r * 0.35, tree.y + tree.r * 0.5, tree.r * 0.95, tree.r * 0.6, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#7a5230';
    ctx.fillRect(tree.x - 3.5, tree.y - 2, 7, tree.r * 0.75);
    const greens = ['#2f7d33', '#37913c', '#43a047'];
    for (let i = 0; i < 3; i++) {
      const ox = (i - 1) * tree.r * 0.42, oy = -tree.r * 0.28 - (i === 1 ? tree.r * 0.34 : 0);
      ctx.fillStyle = greens[i];
      ctx.beginPath(); ctx.arc(tree.x + ox, tree.y + oy, tree.r * (i === 1 ? 0.78 : 0.62), 0, 6.29); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath(); ctx.arc(tree.x - tree.r * 0.3, tree.y - tree.r * 0.75, tree.r * 0.34, 0, 6.29); ctx.fill();
  }
}

function drawItems(ctx, state, tNow) {
  for (const box of state.boxes) {
    if (!box.active) continue;
    const bob = Math.sin(tNow * 3.2 + box.spin) * 3;
    ctx.save();
    ctx.translate(box.x, box.y + bob);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(0, 16 - bob, 17, 7, 0, 0, 6.29); ctx.fill();
    ctx.rotate(Math.sin(box.spin) * 0.28);
    const grad = ctx.createLinearGradient(-16, -16, 16, 16);
    grad.addColorStop(0, '#ffe9a8');
    grad.addColorStop(0.5, '#ffb347');
    grad.addColorStop(1, '#ff7847');
    rr(ctx, -16, -16, 32, 32, 7);
    ctx.fillStyle = grad; ctx.fill();
    ctx.strokeStyle = '#fff7e0'; ctx.lineWidth = 3; ctx.stroke();
    text(ctx, '?', 0, 1, 24, '#7a2d12');
    ctx.restore();
  }
  for (const peel of state.peels) {
    ctx.save();
    ctx.translate(peel.x, peel.y);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath(); ctx.ellipse(2, 5, 13, 6, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#ffd93d';
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.rotate((i / 4) * Math.PI * 2 + 0.4);
      ctx.beginPath();
      ctx.ellipse(8, 0, 9, 4.2, 0.5, 0, 6.29);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#e8b90f';
    ctx.beginPath(); ctx.arc(0, 0, 4.6, 0, 6.29); ctx.fill();
    ctx.restore();
  }
  for (const rocket of state.rockets) {
    ctx.save();
    ctx.translate(rocket.x, rocket.y);
    ctx.rotate(rocket.angle);
    ctx.fillStyle = '#f5f2ea';
    ctx.beginPath();
    ctx.moveTo(17, 0); ctx.lineTo(4, -6); ctx.lineTo(-13, -6); ctx.lineTo(-13, 6); ctx.lineTo(4, 6);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#d63c30';
    ctx.beginPath(); ctx.moveTo(17, 0); ctx.lineTo(6, -6); ctx.lineTo(6, 6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#38b6ff';
    ctx.beginPath(); ctx.arc(0, 0, 3.4, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#d63c30';
    ctx.beginPath(); ctx.moveTo(-13, -6); ctx.lineTo(-20, -11); ctx.lineTo(-18, 0); ctx.lineTo(-20, 11); ctx.lineTo(-13, 6); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}

export function drawKart(ctx, kart, scale = 1) {
  ctx.save();
  ctx.translate(kart.x, kart.y);
  ctx.scale(scale, scale * (1 - kart.squash * 0.08));
  ctx.rotate(kart.angle);
  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath(); ctx.ellipse(3, 6, 24, 15, 0, 0, 6.29); ctx.fill();
  // Wheels
  ctx.fillStyle = '#1d1f27';
  for (const [wx, wy] of [[13, -14], [13, 14], [-13, -15], [-13, 15]]) {
    rr(ctx, wx - 6.5, wy - 4.6, 13, 9.2, 3.4);
    ctx.fill();
  }
  ctx.fillStyle = '#c9ced6';
  for (const [wx, wy] of [[13, -14], [13, 14], [-13, -15], [-13, 15]]) {
    ctx.beginPath(); ctx.arc(wx, wy, 2.6, 0, 6.29); ctx.fill();
  }
  // Body: nose, side pods, seat, spoiler.
  const grad = ctx.createLinearGradient(-20, 0, 24, 0);
  grad.addColorStop(0, kart.dark);
  grad.addColorStop(0.55, kart.color);
  grad.addColorStop(1, kart.color);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(25, 0);
  ctx.quadraticCurveTo(22, -9, 10, -10.5);
  ctx.lineTo(-8, -12.5);
  ctx.quadraticCurveTo(-19, -12, -19, -5);
  ctx.lineTo(-19, 5);
  ctx.quadraticCurveTo(-19, 12, -8, 12.5);
  ctx.lineTo(10, 10.5);
  ctx.quadraticCurveTo(22, 9, 25, 0);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.32)';
  ctx.beginPath();
  ctx.ellipse(9, -4.5, 11, 3.6, -0.12, 0, 6.29);
  ctx.fill();
  // Front wing + rear spoiler
  ctx.fillStyle = kart.dark;
  rr(ctx, 18, -15, 7, 30, 3); ctx.fill();
  rr(ctx, -25, -16, 7, 32, 3); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(-24, -16, 5, 7);
  ctx.fillRect(-24, 9, 5, 7);
  // Seat + driver
  ctx.fillStyle = '#262a36';
  ctx.beginPath(); ctx.ellipse(-6, 0, 10.5, 9, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = kart.dark;
  ctx.beginPath(); ctx.ellipse(-7, 0, 7.6, 7.4, 0, 0, 6.29); ctx.fill();
  // Arms to the wheel
  ctx.strokeStyle = kart.dark;
  ctx.lineWidth = 4.6;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-5, -6); ctx.lineTo(4, -5); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-5, 6); ctx.lineTo(4, 5); ctx.stroke();
  ctx.strokeStyle = '#1d1f27';
  ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.arc(5.5, 0, 5.2, 0, 6.29); ctx.stroke();
  // Helmet with visor stripe
  ctx.fillStyle = kart.helmet;
  ctx.beginPath(); ctx.arc(-6.5, 0, 7.8, 0, 6.29); ctx.fill();
  ctx.fillStyle = kart.color;
  ctx.beginPath(); ctx.arc(-6.5, 0, 7.8, -0.85, 0.85); ctx.lineTo(-6.5, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#22304a';
  ctx.beginPath(); ctx.ellipse(-1.6, 0, 3.1, 5.4, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath(); ctx.ellipse(-9.5, -3.4, 3.4, 2, -0.6, 0, 6.29); ctx.fill();
  // Number roundel
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(13.5, 0, 5.6, 0, 6.29); ctx.fill();
  text(ctx, String(kart.id + 1), 13.5, 0.5, 9.5, '#22242c');
  ctx.restore();
  if (kart.shieldT > 0) {
    ctx.save();
    ctx.translate(kart.x, kart.y);
    const pulse = 1 + Math.sin(performance.now() / 160) * 0.045;
    ctx.scale(scale * pulse, scale * pulse);
    ctx.fillStyle = 'rgba(110,220,255,0.20)';
    ctx.beginPath(); ctx.arc(0, 0, 31, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(160,235,255,0.85)';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.beginPath(); ctx.arc(0, 0, 31, -2.4, -1.5); ctx.stroke();
    ctx.restore();
  }
  if (kart.isPlayer && kart.spinT <= 0) {
    // Player marker chevron
    const bob = Math.sin(performance.now() / 220) * 3;
    ctx.save();
    ctx.translate(kart.x, kart.y - 40 + bob);
    ctx.fillStyle = '#ffd166';
    ctx.strokeStyle = '#7a4a12';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 9); ctx.lineTo(-9, -5); ctx.lineTo(9, -5);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
}

function drawParticles(ctx, state) {
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life / p.maxLife));
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- HUD

function panel(ctx, x, y, w, h, alpha = 0.62) {
  rr(ctx, x, y, w, h, 14);
  ctx.fillStyle = `rgba(22,24,38,${alpha})`;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

function drawMinimap(ctx, state, x, y, w, h) {
  const { track } = state;
  panel(ctx, x, y, w, h, 0.55);
  const b = track.bounds;
  const sx = (w - 26) / (b.maxX - b.minX), sy = (h - 26) / (b.maxY - b.minY);
  const s = Math.min(sx, sy);
  const ox = x + w / 2 - ((b.minX + b.maxX) / 2) * s;
  const oy = y + h / 2 - ((b.minY + b.maxY) / 2) * s;
  ctx.beginPath();
  track.pts.forEach((p, i) => {
    const px = ox + p.x * s, py = oy + p.y * s;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.strokeStyle = '#454b56';
  ctx.lineWidth = 2.6;
  ctx.stroke();
  for (const kart of state.karts) {
    ctx.fillStyle = kart.color;
    ctx.strokeStyle = kart.isPlayer ? '#ffffff' : 'rgba(0,0,0,0.4)';
    ctx.lineWidth = kart.isPlayer ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.arc(ox + kart.x * s, oy + kart.y * s, kart.isPlayer ? 6 : 4.6, 0, 6.29);
    ctx.fill(); ctx.stroke();
  }
}

const ITEM_ICON = {
  boost: (ctx) => {
    ctx.fillStyle = '#ff7847';
    ctx.beginPath();
    ctx.moveTo(2, -17); ctx.lineTo(-11, 3); ctx.lineTo(-2, 3); ctx.lineTo(-5, 17); ctx.lineTo(12, -4); ctx.lineTo(3, -4);
    ctx.closePath(); ctx.fill();
  },
  shield: (ctx) => {
    ctx.fillStyle = 'rgba(110,220,255,0.35)';
    ctx.beginPath(); ctx.arc(0, 0, 16, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#a0ebff'; ctx.lineWidth = 3; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.arc(0, 0, 16, -2.5, -1.6); ctx.stroke();
  },
  peel: (ctx) => {
    ctx.fillStyle = '#ffd93d';
    for (let i = 0; i < 4; i++) {
      ctx.save(); ctx.rotate((i / 4) * Math.PI * 2 + 0.4);
      ctx.beginPath(); ctx.ellipse(8, 0, 10, 4.6, 0.5, 0, 6.29); ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#e8b90f';
    ctx.beginPath(); ctx.arc(0, 0, 5, 0, 6.29); ctx.fill();
  },
  rocket: (ctx) => {
    ctx.rotate(-0.6);
    ctx.fillStyle = '#f5f2ea';
    ctx.beginPath();
    ctx.moveTo(19, 0); ctx.lineTo(5, -7); ctx.lineTo(-14, -7); ctx.lineTo(-14, 7); ctx.lineTo(5, 7);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#d63c30';
    ctx.beginPath(); ctx.moveTo(19, 0); ctx.lineTo(7, -7); ctx.lineTo(7, 7); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-14, -7); ctx.lineTo(-21, -12); ctx.lineTo(-19, 0); ctx.lineTo(-21, 12); ctx.lineTo(-14, 7); ctx.closePath(); ctx.fill();
  },
};

function drawHUD(ctx, state, w, h) {
  const me = player(state);
  // Position + lap, top-left.
  panel(ctx, 18, 16, 196, 96);
  const suffix = ['st', 'nd', 'rd', 'th', 'th', 'th'][me.place - 1];
  shadowText(ctx, `${me.place}${suffix}`, 66, 52, 46, '#ffd166', 'center');
  text(ctx, 'POSITION', 66, 90, 13, 'rgba(255,255,255,0.75)');
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.beginPath(); ctx.moveTo(118, 28); ctx.lineTo(118, 100); ctx.stroke();
  text(ctx, `LAP ${me.lap}/${LAPS}`, 166, 44, 25, '#ffffff');
  text(ctx, fmtTime(state.time), 166, 76, 20, '#a0ebff');
  text(ctx, me.bestLap ? `BEST ${fmtTime(me.bestLap)}` : 'BEST --:--.-', 166, 98, 13, 'rgba(255,255,255,0.7)');
  // Standings, top-right.
  const rows = standings(state);
  panel(ctx, w - 196, 16, 178, 34 + rows.length * 27);
  text(ctx, 'STANDINGS', w - 107, 34, 14, 'rgba(255,255,255,0.75)');
  rows.forEach((kart, i) => {
    const y = 62 + i * 27;
    if (kart.isPlayer) {
      rr(ctx, w - 188, y - 12, 162, 24, 7);
      ctx.fillStyle = 'rgba(255,209,102,0.28)';
      ctx.fill();
    }
    text(ctx, String(i + 1), w - 172, y, 16, '#ffffff');
    ctx.fillStyle = kart.color;
    ctx.beginPath(); ctx.arc(w - 150, y, 7, 0, 6.29); ctx.fill();
    text(ctx, kart.name, w - 136, y, 16, kart.isPlayer ? '#ffd166' : '#ffffff', 'left');
    const gap = kart.finished ? fmtTime(kart.finishTime)
      : i === 0 ? 'LEADER' : `+${Math.max(0, (rows[0].prog - kart.prog) / 330).toFixed(1)}s`;
    text(ctx, gap, w - 30, y, 13.5, 'rgba(255,255,255,0.72)', 'right', 700);
  });
  // Item slot, bottom-left.
  panel(ctx, 18, h - 118, 104, 100, 0.68);
  text(ctx, 'ITEM', 70, h - 102, 13, 'rgba(255,255,255,0.75)');
  if (me.item) {
    const pulse = 1 + Math.sin(performance.now() / 200) * 0.06;
    ctx.save();
    ctx.translate(70, h - 62);
    ctx.scale(pulse, pulse);
    ITEM_ICON[me.item](ctx);
    ctx.restore();
    text(ctx, ITEM_LABEL[me.item].split(' ')[1] || ITEM_LABEL[me.item], 70, h - 28, 14, '#ffd166');
  } else {
    text(ctx, '—', 70, h - 60, 30, 'rgba(255,255,255,0.35)');
    text(ctx, 'SPACE', 70, h - 28, 12, 'rgba(255,255,255,0.5)');
  }
  if (me.shieldT > 0) text(ctx, `SHIELD ${me.shieldT.toFixed(0)}s`, 70, h - 132, 14, '#a0ebff');
  if (me.drifting && me.driftCharge > 0.2) {
    const frac = Math.min(1, me.driftCharge / 1.6);
    panel(ctx, 140, h - 62, 170, 30, 0.6);
    rr(ctx, 148, h - 54, 154 * frac, 14, 7);
    ctx.fillStyle = me.driftCharge > 0.55 ? '#ff9f43' : '#54c8ff';
    ctx.fill();
    text(ctx, 'DRIFT', 225, h - 70, 12, 'rgba(255,255,255,0.8)');
  }
  // Speedometer, bottom-center-right.
  const speed = Math.hypot(me.vx, me.vy);
  const kmh = Math.round(speed * 0.36);
  panel(ctx, w - 392, h - 92, 158, 74, 0.6);
  shadowText(ctx, String(kmh), w - 330, h - 58, 40, me.boostT > 0 ? '#ff9f43' : '#ffffff');
  text(ctx, 'km/h', w - 262, h - 44, 15, 'rgba(255,255,255,0.75)', 'left');
  // Minimap bottom-right.
  drawMinimap(ctx, state, w - 218, h - 168, 200, 150);
  // Banner (lap / GO).
  if (state.bannerT > 0 && state.banner) {
    const a = Math.min(1, state.bannerT / 0.4);
    ctx.globalAlpha = a;
    shadowText(ctx, state.banner, w / 2, h * 0.24, 64, state.banner === 'GO!' ? '#7be382' : '#ffd166');
    ctx.globalAlpha = 1;
  }
  if (me.offroad && state.phase === 'race') {
    text(ctx, 'OFF TRACK — GRASS IS SLOW!', w / 2, h - 34, 17, 'rgba(255,240,200,0.92)');
  }
}

// ---------------------------------------------------------------- overlays

function drawTitle(ctx, state, w, h) {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(24,20,54,0.30)');
  grad.addColorStop(0.55, 'rgba(24,20,54,0.08)');
  grad.addColorStop(1, 'rgba(24,20,54,0.55)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  // Logo
  ctx.save();
  ctx.translate(w / 2, h * 0.20);
  ctx.rotate(-0.022);
  shadowText(ctx, 'EMBER KART', 0, 0, Math.min(96, w * 0.085), '#ffd166');
  shadowText(ctx, 'G R A N D   P R I X', 0, 62, 34, '#ffffff');
  ctx.restore();
  text(ctx, '3 laps · 6 karts · one very smug trophy', w / 2, h * 0.20 + 112, 20, 'rgba(255,255,255,0.92)', 'center', 700);
  // Kart line-up
  state.karts.forEach((kart, i) => {
    const x = w / 2 + (i - 2.5) * Math.min(150, w * 0.125);
    const y = h * 0.55 + Math.sin(performance.now() / 380 + i * 1.3) * 4;
    drawKart(ctx, { ...kart, x, y, angle: -Math.PI / 2 + (i - 2.5) * 0.06, isPlayer: false, shieldT: 0, spinT: 0 }, 1.55);
    text(ctx, kart.name, x, y + 52, 16, kart.isPlayer ? '#ffd166' : '#ffffff');
  });
  // Controls card
  const cw = Math.min(760, w - 60);
  panel(ctx, w / 2 - cw / 2, h * 0.68, cw, 128, 0.72);
  const lines = [
    ['↑ / W', 'accelerate      ↓ / S  brake & reverse      ← → / A D  steer'],
    ['SHIFT', 'hold while steering to drift — release for a boost'],
    ['SPACE', 'use item: boost · shield · slip peel · seeker rocket'],
    ['P · M · R', 'pause · mute · restart — grab the glowing ? boxes, mind the grass'],
  ];
  lines.forEach(([key, desc], i) => {
    const y = h * 0.68 + 26 + i * 27;
    text(ctx, key, w / 2 - cw / 2 + 26, y, 17, '#ffd166', 'left');
    text(ctx, desc, w / 2 - cw / 2 + 250, y, 17, 'rgba(255,255,255,0.92)', 'left', 600);
  });
  const pulse = 0.75 + Math.sin(performance.now() / 300) * 0.25;
  ctx.globalAlpha = pulse;
  shadowText(ctx, 'PRESS ENTER OR CLICK TO RACE', w / 2, h * 0.68 + 162, 27, '#7be382');
  ctx.globalAlpha = 1;
}

function drawCountdown(ctx, state, w, h) {
  const n = Math.ceil(state.countdown);
  const frac = state.countdown - Math.floor(state.countdown);
  // Start lights
  const cx = w / 2, cy = h * 0.20;
  panel(ctx, cx - 118, cy - 36, 236, 72, 0.8);
  for (let i = 0; i < 3; i++) {
    const lit = n <= 3 - i && n >= 1;
    ctx.fillStyle = lit ? '#ff4d4d' : '#3a3f52';
    ctx.beginPath(); ctx.arc(cx - 64 + i * 64, cy, 24, 0, 6.29); ctx.fill();
    if (lit) {
      ctx.fillStyle = 'rgba(255,120,120,0.5)';
      ctx.beginPath(); ctx.arc(cx - 64 + i * 64, cy, 32, 0, 6.29); ctx.fill();
    }
  }
  if (n >= 1 && n <= 3) {
    const scale = 1 + frac * 0.35;
    ctx.save();
    ctx.translate(w / 2, h * 0.38);
    ctx.scale(scale, scale);
    ctx.globalAlpha = Math.min(1, frac * 2.4);
    shadowText(ctx, String(n), 0, 0, 96, '#ffffff');
    ctx.restore();
    ctx.globalAlpha = 1;
  }
  text(ctx, 'Hold ↑ to launch — drift the hairpin, grab a ? box', w / 2, h - 42, 18, 'rgba(255,255,255,0.9)', 'center', 700);
}

function drawResults(ctx, state, w, h) {
  ctx.fillStyle = 'rgba(18,16,40,0.55)';
  ctx.fillRect(0, 0, w, h);
  const rows = standings(state);
  const me = player(state);
  shadowText(ctx, me.place === 1 ? '🏆 YOU WIN THE EMBER CUP!' : `FINISHED ${me.place}${['st', 'nd', 'rd', 'th', 'th', 'th'][me.place - 1]}`,
    w / 2, 64, 46, me.place === 1 ? '#ffd166' : '#ffffff');
  text(ctx, `Your time ${fmtTime(me.finishTime)} · best lap ${fmtTime(me.bestLap)}`, w / 2, 104, 20, 'rgba(255,255,255,0.9)', 'center', 700);
  // Podium
  const podium = [
    { kart: rows[1], x: w / 2 - 190, top: h * 0.52, label: '2' },
    { kart: rows[0], x: w / 2, top: h * 0.42, label: '1' },
    { kart: rows[2], x: w / 2 + 190, top: h * 0.58, label: '3' },
  ];
  for (const step of podium) {
    if (!step.kart) continue;
    const baseY = h * 0.78;
    const grad = ctx.createLinearGradient(0, step.top, 0, baseY);
    grad.addColorStop(0, step.label === '1' ? '#ffd166' : '#aeb8c6');
    grad.addColorStop(1, step.label === '1' ? '#c78f14' : '#77839a');
    rr(ctx, step.x - 78, step.top, 156, baseY - step.top, 8);
    ctx.fillStyle = grad; ctx.fill();
    shadowText(ctx, step.label, step.x, step.top + 44, 52, '#ffffff');
    drawKart(ctx, { ...step.kart, x: step.x, y: step.top - 34, angle: -Math.PI / 2, isPlayer: false, shieldT: 0, spinT: 0 }, 1.5);
    text(ctx, step.kart.name, step.x, step.top - 88, 19, step.kart.isPlayer ? '#ffd166' : '#ffffff');
  }
  // Full table right side on wide screens, below podium otherwise.
  const tx = w > 1050 ? w - 330 : w / 2 - 170;
  const ty = w > 1050 ? 150 : h * 0.80;
  panel(ctx, tx, ty, 320, 44 + rows.length * 30, 0.78);
  text(ctx, 'RESULTS', tx + 160, ty + 24, 16, 'rgba(255,255,255,0.8)');
  rows.forEach((kart, i) => {
    const y = ty + 56 + i * 30;
    if (kart.isPlayer) {
      rr(ctx, tx + 8, y - 13, 304, 26, 7);
      ctx.fillStyle = 'rgba(255,209,102,0.28)'; ctx.fill();
    }
    text(ctx, String(i + 1), tx + 30, y, 17, '#ffffff');
    ctx.fillStyle = kart.color;
    ctx.beginPath(); ctx.arc(tx + 58, y, 8, 0, 6.29); ctx.fill();
    text(ctx, kart.name, tx + 76, y, 17, kart.isPlayer ? '#ffd166' : '#ffffff', 'left');
    text(ctx, kart.finished ? fmtTime(kart.finishTime) : `+${Math.max(0, (LAPS * state.track.length - kart.prog) / 330).toFixed(1)}s`,
      tx + 300, y, 16, 'rgba(255,255,255,0.85)', 'right', 700);
  });
  const pulse = 0.75 + Math.sin(performance.now() / 300) * 0.25;
  ctx.globalAlpha = pulse;
  shadowText(ctx, 'PRESS ENTER TO RACE AGAIN', w / 2, h - 36, 24, '#7be382');
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- entry

export function draw(ctx, w, h, state, opts = {}) {
  const me = player(state);
  const tNow = performance.now() / 1000;
  let camX, camY, zoom;
  if (state.phase === 'title') {
    // Slow orbit over the whole circuit behind the title.
    const b = state.track.bounds;
    camX = (b.minX + b.maxX) / 2 + Math.sin(tNow * 0.07) * 130;
    camY = (b.minY + b.maxY) / 2 + Math.cos(tNow * 0.055) * 80;
    zoom = Math.min(w / (b.maxX - b.minX), h / (b.maxY - b.minY)) * 1.12;
  } else {
    const look = 0.42;
    camX = me.x + me.vx * look;
    camY = me.y + me.vy * look;
    zoom = Math.max(0.72, Math.min(1.3, h / 700));
    if (opts.zoom) zoom = opts.zoom;
  }
  const shakeX = state.shake ? (Math.random() - 0.5) * state.shake : 0;
  const shakeY = state.shake ? (Math.random() - 0.5) * state.shake : 0;
  const cam = { x: camX, y: camY, vw: w / zoom, vh: h / zoom };

  ctx.fillStyle = '#4c9a3e';
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.translate(w / 2 + shakeX, h / 2 + shakeY);
  ctx.scale(zoom, zoom);
  ctx.translate(-camX, -camY);
  drawGrass(ctx, state, cam);
  drawTrack(ctx, state, cam);
  drawItems(ctx, state, tNow);
  drawDecor(ctx, state, cam);
  const sorted = [...state.karts].sort((a, b) => a.y - b.y);
  for (const kart of sorted) drawKart(ctx, kart);
  drawParticles(ctx, state);
  ctx.restore();

  // Vignette + speed lines feel via edge darkening.
  const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.42, w / 2, h / 2, Math.max(w, h) * 0.72);
  vig.addColorStop(0, 'rgba(10,10,26,0)');
  vig.addColorStop(1, 'rgba(10,10,26,0.30)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  if (state.phase === 'title') drawTitle(ctx, state, w, h);
  else if (state.phase === 'countdown') { drawHUD(ctx, state, w, h); drawCountdown(ctx, state, w, h); }
  else if (state.phase === 'race') drawHUD(ctx, state, w, h);
  else if (state.phase === 'finished') drawResults(ctx, state, w, h);
  if (opts.paused) {
    ctx.fillStyle = 'rgba(18,16,40,0.55)';
    ctx.fillRect(0, 0, w, h);
    shadowText(ctx, 'PAUSED', w / 2, h / 2 - 20, 58, '#ffffff');
    text(ctx, 'P to resume · R to restart · M mute', w / 2, h / 2 + 34, 19, 'rgba(255,255,255,0.9)', 'center', 700);
  }
}
