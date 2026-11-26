// All canvas drawing for Coral Run: golden-hour sky, turquoise sea, the
// island chain, runway, glowing rings, the coral plane, HUD and cockpit.
// The world is a pseudo-3D chase view: things ahead are projected with a
// simple perspective divide, so islands and rings grow as you approach.
import { clamp, rad } from './rng.js';

export const VIEW_W = 1280;
export const VIEW_H = 800;

// Vignette layer, rasterised once (see drawWorld). Null until first frame.
let vignetteLayer = null;

const CREAM = '#fff3d6';
const CORAL = '#ff5a4e';
const AMBER = '#ffd27a';
const GREEN = '#7dffb0';

/** Project a world point into screen space. Null when behind the camera. */
export function project(view, wx, wy, wz) {
  const dz = wz - view.plane.z;
  if (dz < 6) return null;
  const f = view.camera === 'cockpit' ? 980 : 820;
  const s = f / dz;
  return {
    x: VIEW_W / 2 + (wx - view.plane.x) * s,
    y: view.horizonY - (wy - view.plane.y) * s,
    s,
    dz,
  };
}

/** Deterministic pseudo-random from an integer (for glitter, waves). */
function hash(n) {
  const h = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return h - Math.floor(h);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function chip(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(8, 16, 28, 0.58)';
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 210, 122, 0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawSky(ctx, view) {
  const g = ctx.createLinearGradient(0, 0, 0, view.horizonY + 40);
  g.addColorStop(0, '#2e3a6e');
  g.addColorStop(0.45, '#7a5a8c');
  g.addColorStop(0.75, '#e8825a');
  g.addColorStop(1, '#ffc978');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, view.horizonY + 40);
  // Low sun, right of centre, with a warm glow.
  const sunX = 820 + view.plane.x * 0.02;
  const sunY = view.horizonY - 46;
  const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 190);
  glow.addColorStop(0, 'rgba(255, 236, 170, 0.95)');
  glow.addColorStop(0.25, 'rgba(255, 190, 110, 0.55)');
  glow.addColorStop(1, 'rgba(255, 170, 90, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 200, sunY - 200, 400, 400);
  ctx.fillStyle = '#ffedb0';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 34, 0, Math.PI * 2);
  ctx.fill();
}

function drawSea(ctx, view) {
  const g = ctx.createLinearGradient(0, view.horizonY, 0, VIEW_H);
  g.addColorStop(0, '#2fa8a0');
  g.addColorStop(0.35, '#17708a');
  g.addColorStop(1, '#0b3d5c');
  ctx.fillStyle = g;
  ctx.fillRect(0, view.horizonY, VIEW_W, VIEW_H - view.horizonY);
  // Sun glitter: short bright dashes on the water under the sun.
  ctx.strokeStyle = 'rgba(255, 220, 150, 0.5)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 46; i += 1) {
    const hx = hash(i);
    const hy = hash(i + 100);
    const x = 640 + (hx - 0.5) * 900 * (0.4 + hy);
    const y = view.horizonY + 12 + hy * (VIEW_H - view.horizonY - 30);
    const len = 14 + hx * 42;
    const tw = 0.35 + 0.3 * Math.sin(view.time * 2.4 + i * 1.7);
    ctx.globalAlpha = Math.max(0.08, tw);
    ctx.beginPath();
    ctx.moveTo(x - len / 2, y);
    ctx.lineTo(x + len / 2, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // Slow wave lines.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 7; i += 1) {
    const y = view.horizonY + 40 + i * 62 + ((view.time * 6) % 62);
    ctx.beginPath();
    for (let x = 0; x <= VIEW_W; x += 32) {
      const yy = y + Math.sin(x * 0.02 + i * 2.1 + view.time * 0.7) * 3;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
}

function drawClouds(ctx, view) {
  for (let i = 0; i < view.flight.course.clouds.length; i += 1) {
    const c = view.flight.course.clouds[i];
    const wrapped = ((c.x + view.time * c.drift + 800) % 1600) - 800;
    const p = project(view, wrapped, c.y, c.z);
    if (!p || p.s < 0.08) continue;
    const alpha = clamp(0.85 - p.dz / 6000, 0.12, 0.85);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#ffe9d2';
    const r = c.s * p.s;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r, r * 0.36, 0, 0, Math.PI * 2);
    ctx.ellipse(p.x - r * 0.55, p.y + r * 0.08, r * 0.6, r * 0.26, 0, 0, Math.PI * 2);
    ctx.ellipse(p.x + r * 0.55, p.y + r * 0.06, r * 0.65, r * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawIslands(ctx, view) {
  const islands = view.flight.course.islands;
  const order = islands.map((island, i) => i).sort((a, b) => islands[b].z - islands[a].z);
  for (let k = 0; k < order.length; k += 1) {
    const island = islands[order[k]];
    const p = project(view, island.x, 0, island.z);
    if (!p || p.dz > 5600) continue;
    const fade = clamp(1.15 - p.dz / 5200, 0.25, 1);
    const rx = island.rx * p.s;
    const hillH = island.h * p.s;
    ctx.globalAlpha = fade;
    // Sand beach ring.
    ctx.fillStyle = '#f2d8a0';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, rx, Math.max(3, rx * 0.24), 0, 0, Math.PI * 2);
    ctx.fill();
    // Green hill.
    const g = ctx.createLinearGradient(p.x, p.y - hillH, p.x, p.y);
    g.addColorStop(0, '#57a85e');
    g.addColorStop(1, '#276b38');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y - hillH * 0.28, rx * 0.86, hillH, 0, Math.PI, 0);
    ctx.fill();
    // Volcano cone and smoke.
    if (island.volcano) {
      ctx.fillStyle = '#5d4038';
      ctx.beginPath();
      ctx.moveTo(p.x - rx * 0.5, p.y - hillH * 0.2);
      ctx.lineTo(p.x, p.y - hillH * 1.55);
      ctx.lineTo(p.x + rx * 0.5, p.y - hillH * 0.2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 240, 220, 0.75)';
      for (let s = 0; s < 3; s += 1) {
        const sy = p.y - hillH * (1.6 + s * 0.28) - ((view.time * 12 + s * 26) % 40);
        ctx.beginPath();
        ctx.arc(p.x + s * 8 - 8, sy, 7 + s * 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Palm trees on near islands.
    if (p.s > 0.45) {
      ctx.strokeStyle = '#1d4d2a';
      ctx.lineWidth = Math.max(1.5, 2.5 * p.s);
      for (let t = 0; t < island.palms; t += 1) {
        const px = p.x + (hash(island.z + t * 7) - 0.5) * rx * 1.3;
        const py = p.y - hillH * (0.35 + hash(island.z + t * 13) * 0.5);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px, py - 12 * p.s);
        ctx.moveTo(px, py - 12 * p.s);
        ctx.lineTo(px - 8 * p.s, py - 16 * p.s);
        ctx.moveTo(px, py - 12 * p.s);
        ctx.lineTo(px + 8 * p.s, py - 16 * p.s);
        ctx.stroke();
      }
    }
    // Lighthouse on its island.
    if (island.z === view.flight.course.lighthouse.z && island.x === view.flight.course.lighthouse.x) {
      const lx = p.x;
      const ly = p.y - hillH * 0.9;
      const w = Math.max(4, 10 * p.s);
      const h = Math.max(14, 46 * p.s);
      ctx.fillStyle = '#f8f4ea';
      ctx.fillRect(lx - w / 2, ly - h, w, h);
      ctx.fillStyle = '#d64541';
      ctx.fillRect(lx - w / 2, ly - h * 0.62, w, h * 0.2);
      ctx.fillRect(lx - w / 2, ly - h * 0.22, w, h * 0.2);
      ctx.fillStyle = '#ffd27a';
      ctx.beginPath();
      ctx.arc(lx, ly - h - 4, Math.max(3, 5 * p.s), 0, Math.PI * 2);
      ctx.fill();
      const beam = ctx.createLinearGradient(lx, ly - h, lx + 260 * p.s, ly - h - 30);
      beam.addColorStop(0, 'rgba(255, 220, 130, 0.5)');
      beam.addColorStop(1, 'rgba(255, 220, 130, 0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(lx, ly - h - 4);
      ctx.lineTo(lx + 260 * p.s, ly - h - 44);
      ctx.lineTo(lx + 260 * p.s, ly - h + 22);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function drawBoats(ctx, view) {
  for (let i = 0; i < view.flight.course.boats.length; i += 1) {
    const boat = view.flight.course.boats[i];
    const bob = Math.sin(view.time * 1.3 + i * 2.4) * 2;
    const p = project(view, boat.x, bob, boat.z + Math.sin(view.time * 0.1 + i) * 20);
    if (!p || p.dz > 4200 || p.s < 0.12) continue;
    const s = Math.max(0.25, p.s);
    ctx.fillStyle = boat.hue;
    ctx.beginPath();
    ctx.moveTo(p.x - 14 * s, p.y);
    ctx.lineTo(p.x + 14 * s, p.y);
    ctx.lineTo(p.x + 9 * s, p.y + 5 * s);
    ctx.lineTo(p.x - 9 * s, p.y + 5 * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff8ea';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 20 * s);
    ctx.lineTo(p.x, p.y - 2 * s);
    ctx.lineTo(p.x + 11 * s, p.y - 2 * s);
    ctx.closePath();
    ctx.fill();
  }
}

function drawRunway(ctx, view, strip, label) {
  const plane = view.plane;
  const zNear = Math.max(strip.z0, plane.z + 8);
  const zFar = strip.z1;
  if (zFar < plane.z + 8) return;
  const a = project(view, -strip.halfWidth, 0.5, zNear);
  const b = project(view, strip.halfWidth, 0.5, zNear);
  const c = project(view, strip.halfWidth, 0.5, zFar);
  const d = project(view, -strip.halfWidth, 0.5, zFar);
  if (!a || !b || !c || !d) return;
  ctx.fillStyle = '#33383f';
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineTo(c.x, c.y);
  ctx.lineTo(d.x, d.y);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(d.x, d.y);
  ctx.moveTo(b.x, b.y);
  ctx.lineTo(c.x, c.y);
  ctx.stroke();
  // Centreline dashes.
  ctx.fillStyle = '#ffe9a8';
  for (let z = strip.z0 + 25; z < strip.z1; z += 50) {
    const p1 = project(view, 0, 0.6, z);
    const p2 = project(view, 0, 0.6, z + 22);
    if (!p1 || !p2) continue;
    const w = Math.max(1.5, 3 * p1.s);
    ctx.fillRect(p1.x - w / 2, Math.min(p1.y, p2.y), w, Math.abs(p2.y - p1.y) + 2);
  }
  // Threshold bars at the far end.
  if (c && d) {
    ctx.fillStyle = '#ffffff';
    const w = Math.max(2, 4 * c.s);
    ctx.fillRect(Math.min(c.x, d.x), c.y - 3, Math.abs(d.x - c.x), w);
  }
  if (label && c) {
    ctx.fillStyle = '#ffe9a8';
    ctx.font = `bold ${Math.max(11, Math.round(16 * c.s))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(label, (c.x + d.x) / 2, c.y - 10);
  }
}

function drawRings(ctx, view) {
  const rings = view.flight.course.rings;
  let nextSeen = false;
  for (let i = rings.length - 1; i >= 0; i -= 1) {
    const ring = rings[i];
    if (ring.passed) continue;
    const p = project(view, ring.x, ring.y, ring.z);
    if (!p || p.dz > 5200) continue;
    const isNext = !nextSeen && !ring.missed;
    if (!ring.missed) nextSeen = true;
    const pulse = isNext ? 1 + 0.07 * Math.sin(view.time * 4) : 1;
    const r = Math.max(3, ring.r * p.s * pulse);
    const glow = ctx.createRadialGradient(p.x, p.y, r * 0.4, p.x, p.y, r * 2.1);
    const col = ring.missed ? '150, 150, 150' : isNext ? '255, 201, 60' : '55, 224, 200';
    glow.addColorStop(0, `rgba(${col}, 0.5)`);
    glow.addColorStop(1, `rgba(${col}, 0)`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = Math.max(2.5, 7 * p.s);
    ctx.strokeStyle = isNext ? '#ffc93c' : ring.missed ? '#9aa3ad' : '#37e0c8';
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = Math.max(1, 2.5 * p.s);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 0.72, -0.6, 1.1);
    ctx.stroke();
    if (isNext && r > 26) {
      ctx.fillStyle = '#fff3d6';
      ctx.font = `bold ${Math.max(12, Math.round(r * 0.34))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`RING ${i + 1}`, p.x, p.y);
      ctx.textBaseline = 'alphabetic';
    }
  }
}

/** The coral island hopper, seen from behind in chase view. */
function drawPlane(ctx, view) {
  const plane = view.plane;
  const cx = VIEW_W / 2;
  const cy = 668;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rad(-plane.bank * 0.85));
  // Prop blur disc.
  const spin = view.time * 34;
  ctx.fillStyle = 'rgba(230, 240, 255, 0.28)';
  ctx.beginPath();
  ctx.ellipse(0, -58, 26, 30, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, -58);
  ctx.lineTo(Math.sin(spin) * 24, -58 - Math.cos(spin) * 28);
  ctx.moveTo(0, -58);
  ctx.lineTo(-Math.sin(spin) * 24, -58 + Math.cos(spin) * 28);
  ctx.stroke();
  // Wings.
  ctx.fillStyle = CORAL;
  ctx.beginPath();
  ctx.moveTo(-118, -6);
  ctx.quadraticCurveTo(-70, -22, -16, -12);
  ctx.lineTo(16, -12);
  ctx.quadraticCurveTo(70, -22, 118, -6);
  ctx.quadraticCurveTo(70, 6, 0, 8);
  ctx.quadraticCurveTo(-70, 6, -118, -6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fff3d6';
  ctx.beginPath();
  ctx.moveTo(-118, -6);
  ctx.quadraticCurveTo(-96, -14, -78, -12);
  ctx.lineTo(-78, -2);
  ctx.quadraticCurveTo(-96, -2, -118, -6);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(118, -6);
  ctx.quadraticCurveTo(96, -14, 78, -12);
  ctx.lineTo(78, -2);
  ctx.quadraticCurveTo(96, -2, 118, -6);
  ctx.closePath();
  ctx.fill();
  // Fuselage, seen from behind.
  const body = ctx.createLinearGradient(0, -64, 0, 34);
  body.addColorStop(0, '#ff7a6e');
  body.addColorStop(0.55, CORAL);
  body.addColorStop(1, '#c93327');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-24, -62);
  ctx.quadraticCurveTo(0, -72, 24, -62);
  ctx.quadraticCurveTo(30, -10, 26, 26);
  ctx.quadraticCurveTo(0, 36, -26, 26);
  ctx.quadraticCurveTo(-30, -10, -24, -62);
  ctx.closePath();
  ctx.fill();
  // Canopy.
  ctx.fillStyle = '#12303f';
  ctx.beginPath();
  ctx.ellipse(0, -46, 15, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.beginPath();
  ctx.ellipse(-5, -50, 5, 4, -0.5, 0, Math.PI * 2);
  ctx.fill();
  // Tail fin.
  ctx.fillStyle = '#d63c32';
  ctx.beginPath();
  ctx.moveTo(-12, -58);
  ctx.lineTo(0, -84);
  ctx.lineTo(12, -58);
  ctx.closePath();
  ctx.fill();
  // Tailplane.
  ctx.fillStyle = CORAL;
  ctx.fillRect(-42, 18, 84, 8);
  // Gear.
  if (plane.gear) {
    ctx.fillStyle = '#20262e';
    ctx.beginPath();
    ctx.arc(-16, 40, 7, 0, Math.PI * 2);
    ctx.arc(16, 40, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  // Nav lights.
  const blink = Math.sin(view.time * 6) > 0 ? 1 : 0.25;
  ctx.globalAlpha = blink;
  ctx.fillStyle = '#ff4d4d';
  ctx.beginPath();
  ctx.arc(-118, -6, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#37e08a';
  ctx.beginPath();
  ctx.arc(118, -6, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawWorld(ctx, view) {
  const plane = view.plane;
  view.horizonY = view.camera === 'cockpit' ? 330 + plane.pitch * 5 : 368 + plane.pitch * 6;
  ctx.save();
  ctx.translate(VIEW_W / 2, view.horizonY);
  ctx.rotate(rad(-plane.bank * 0.14));
  ctx.translate(-VIEW_W / 2, -view.horizonY);
  drawSky(ctx, view);
  drawClouds(ctx, view);
  drawSea(ctx, view);
  drawIslands(ctx, view);
  drawBoats(ctx, view);
  drawRunway(ctx, view, view.flight.course.startRunway, '09');
  drawRunway(ctx, view, view.flight.course.endRunway, '27');
  drawRings(ctx, view);
  ctx.restore();
  // Vignette: rasterised once into an offscreen layer, so every frame
  // paints the identical pixels (a gradient re-drawn each frame can
  // dither by +/-1 LSB between frames).
  if (!vignetteLayer) {
    vignetteLayer = document.createElement('canvas');
    vignetteLayer.width = VIEW_W;
    vignetteLayer.height = VIEW_H;
    const vc = vignetteLayer.getContext('2d');
    const v = vc.createRadialGradient(640, 400, 420, 640, 400, 900);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(10, 10, 30, 0.28)');
    vc.fillStyle = v;
    vc.fillRect(0, 0, VIEW_W, VIEW_H);
  }
  ctx.drawImage(vignetteLayer, 0, 0);
}

function fmtTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

/** The lit HUD chips shown over the chase view. */
function drawHUD(ctx, view) {
  const plane = view.plane;
  const flight = view.flight;
  ctx.textBaseline = 'alphabetic';
  // Top-left: flight instruments.
  chip(ctx, 18, 16, 330, 74);
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`ALT ${Math.round(plane.y * 3.28).toLocaleString('en-US')} ft`, 34, 46);
  ctx.fillText(`SPD ${Math.round(plane.speed * 1.94)} kt`, 34, 76);
  ctx.fillStyle = GREEN;
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText(`HDG ${String(Math.round(((plane.heading % 360) + 360) % 360)).padStart(3, '0')}°`, 240, 46);
  ctx.fillText(`THR ${Math.round(plane.throttle * 100)}%`, 240, 76);
  // Top-right: mission.
  chip(ctx, VIEW_W - 318, 16, 300, 74);
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`SCORE ${flight.score}`, VIEW_W - 34, 46);
  ctx.fillStyle = CREAM;
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillText(`RINGS ${flight.ringsHit}/8    TIME ${fmtTime(flight.time)}`, VIEW_W - 34, 76);
  // Bottom-left: fuel and throttle bars.
  chip(ctx, 18, VIEW_H - 84, 300, 66);
  ctx.fillStyle = CREAM;
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'left';
  const lowFuel = plane.fuel < 25;
  ctx.fillStyle = lowFuel && Math.sin(view.time * 6) > 0 ? '#ff6b5e' : CREAM;
  ctx.fillText('FUEL', 34, VIEW_H - 56);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  roundRect(ctx, 84, VIEW_H - 66, 150, 12, 6);
  ctx.fill();
  ctx.fillStyle = lowFuel ? '#ff6b5e' : GREEN;
  roundRect(ctx, 84, VIEW_H - 66, Math.max(4, 150 * plane.fuel / 100), 12, 6);
  ctx.fill();
  ctx.fillStyle = CREAM;
  ctx.fillText('THR', 34, VIEW_H - 30);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  roundRect(ctx, 84, VIEW_H - 40, 150, 12, 6);
  ctx.fill();
  ctx.fillStyle = AMBER;
  roundRect(ctx, 84, VIEW_H - 40, Math.max(4, 150 * plane.throttle), 12, 6);
  ctx.fill();
  ctx.fillStyle = CREAM;
  ctx.fillText(`${Math.round(plane.fuel)}%`, 244, VIEW_H - 56);
  ctx.fillText(`${Math.round(plane.throttle * 100)}%`, 244, VIEW_H - 30);
  // Ring flash on a hit.
  if (view.ringFlash > 0.02) {
    ctx.globalAlpha = Math.min(0.5, view.ringFlash);
    ctx.fillStyle = '#ffd27a';
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('RING +100', VIEW_W / 2, 190);
    ctx.globalAlpha = 1;
  }
}

/** On-screen buttons (mouse play). Returns nothing; fills view.buttons. */
function drawButtons(ctx, view, buttons) {
  view.buttons = [];
  const defs = [
    { id: 'thrUp', label: 'THR +', x: VIEW_W - 348, y: VIEW_H - 84, w: 62, h: 40 },
    { id: 'thrDown', label: 'THR −', x: VIEW_W - 278, y: VIEW_H - 84, w: 62, h: 40 },
    { id: 'gear', label: view.plane.gear ? 'GEAR ▼' : 'GEAR ▲', x: VIEW_W - 208, y: VIEW_H - 84, w: 78, h: 40 },
    { id: 'camera', label: view.camera === 'cockpit' ? 'CHASE' : 'COCKPIT', x: VIEW_W - 122, y: VIEW_H - 84, w: 88, h: 40 },
  ];
  for (let i = 0; i < defs.length; i += 1) {
    const b = defs[i];
    chip(ctx, b.x, b.y, b.w, b.h);
    ctx.fillStyle = CREAM;
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(b.label, b.x + b.w / 2, b.y + 26);
    view.buttons.push(b);
  }
  if (buttons) {
    for (let i = 0; i < buttons.length; i += 1) {
      const b = buttons[i];
      chip(ctx, b.x, b.y, b.w, b.h);
      ctx.fillStyle = b.hot ? AMBER : CREAM;
      ctx.font = 'bold 17px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 6);
      view.buttons.push(b);
    }
  }
}

export { drawWorld, drawPlane, drawHUD, drawButtons, chip, roundRect, fmtTime, CREAM, AMBER, GREEN, CORAL };

// ---- Cockpit view: lit instruments over the forward view. ----

function dial(ctx, x, y, r, label, value, max, unit) {
  ctx.fillStyle = '#0d1219';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 210, 122, 0.6)';
  ctx.lineWidth = 2;
  ctx.stroke();
  for (let i = 0; i <= 10; i += 1) {
    const a = -Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    const major = i % 5 === 0;
    ctx.strokeStyle = major ? AMBER : 'rgba(255, 243, 214, 0.5)';
    ctx.lineWidth = major ? 2.5 : 1;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * (r - 4), y + Math.sin(a) * (r - 4));
    ctx.lineTo(x + Math.cos(a) * (r - (major ? 12 : 8)), y + Math.sin(a) * (r - (major ? 12 : 8)));
    ctx.stroke();
  }
  const a = -Math.PI * 0.75 + clamp(value / max, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = '#ff5a4e';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(a) * (r - 14), y + Math.sin(a) * (r - 14));
  ctx.stroke();
  ctx.fillStyle = CREAM;
  ctx.beginPath();
  ctx.arc(x, y, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, x, y + r + 16);
  ctx.fillStyle = CREAM;
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText(`${Math.round(value)}${unit}`, x, y + r * 0.45);
}

function drawCockpit(ctx, view) {
  const plane = view.plane;
  const flight = view.flight;
  // Windshield: forward view in the top part, framed dark.
  ctx.fillStyle = '#0a0e14';
  ctx.fillRect(0, 0, VIEW_W, 486);
  ctx.save();
  ctx.beginPath();
  ctx.rect(14, 14, VIEW_W - 28, 452);
  ctx.clip();
  ctx.translate(0, -14);
  drawWorld(ctx, view);
  ctx.restore();
  // Windshield posts.
  ctx.fillStyle = '#0a0e14';
  ctx.fillRect(0, 0, 14, 486);
  ctx.fillRect(VIEW_W - 14, 0, 14, 486);
  ctx.fillRect(636, 0, 8, 486);
  ctx.fillRect(0, 0, VIEW_W, 14);
  // Compass tape across the top of the panel.
  ctx.fillStyle = '#10151d';
  ctx.fillRect(0, 470, VIEW_W, 34);
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const heading = ((plane.heading % 360) + 360) % 360;
  for (let d = -60; d <= 60; d += 10) {
    const h = Math.round((heading + d) / 10) * 10;
    const off = (h - heading) * 4;
    const x = 640 + off;
    ctx.fillText(String(((h % 360) + 360) % 360).padStart(3, '0'), x, 494);
    ctx.fillRect(x - 1, 472, 2, 6);
  }
  ctx.fillStyle = '#ff5a4e';
  ctx.beginPath();
  ctx.moveTo(640, 470);
  ctx.lineTo(632, 482);
  ctx.lineTo(648, 482);
  ctx.closePath();
  ctx.fill();
  // Dashboard panel.
  const panel = ctx.createLinearGradient(0, 504, 0, VIEW_H);
  panel.addColorStop(0, '#1a2230');
  panel.addColorStop(1, '#0d1117');
  ctx.fillStyle = panel;
  ctx.fillRect(0, 504, VIEW_W, VIEW_H - 504);
  ctx.fillStyle = 'rgba(255, 210, 122, 0.25)';
  ctx.fillRect(0, 504, VIEW_W, 2);
  // Artificial horizon.
  const ax = 250;
  const ay = 660;
  const ar = 82;
  ctx.save();
  ctx.beginPath();
  ctx.arc(ax, ay, ar, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(ax, ay);
  ctx.rotate(rad(-plane.bank));
  ctx.translate(0, plane.pitch * 4);
  ctx.fillStyle = '#6fa8d8';
  ctx.fillRect(-ar - 4, -ar - 4, ar * 2 + 8, ar + 4);
  ctx.fillStyle = '#8a6b46';
  ctx.fillRect(-ar - 4, 0, ar * 2 + 8, ar + 4);
  ctx.restore();
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(ax, ay, ar, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = CREAM;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(ax - 52, ay);
  ctx.lineTo(ax - 14, ay);
  ctx.moveTo(ax + 14, ay);
  ctx.lineTo(ax + 52, ay);
  ctx.stroke();
  ctx.fillStyle = '#ff5a4e';
  ctx.beginPath();
  ctx.moveTo(ax, ay - 10);
  ctx.lineTo(ax - 7, ay + 2);
  ctx.lineTo(ax + 7, ay + 2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ATTITUDE', ax, ay + ar + 18);
  // Altimeter and airspeed.
  dial(ctx, 470, 660, 62, 'ALTITUDE', plane.y * 3.28, 2000, ' ft');
  dial(ctx, 640, 660, 62, 'AIRSPEED', plane.speed * 1.94, 180, ' kt');
  // Fuel gauge.
  ctx.fillStyle = CREAM;
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('FUEL', 800, 600);
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  roundRect(ctx, 800, 612, 34, 130, 6);
  ctx.fill();
  ctx.fillStyle = plane.fuel < 25 ? '#ff6b5e' : GREEN;
  const fh = 130 * plane.fuel / 100;
  roundRect(ctx, 800, 612 + 130 - fh, 34, fh, 6);
  ctx.fill();
  ctx.fillStyle = CREAM;
  ctx.fillText(`${Math.round(plane.fuel)}%`, 800, 762);
  // Throttle lever.
  ctx.fillStyle = CREAM;
  ctx.fillText('THROTTLE', 880, 600);
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  roundRect(ctx, 880, 612, 34, 130, 6);
  ctx.fill();
  ctx.fillStyle = AMBER;
  const th = 130 * plane.throttle;
  roundRect(ctx, 880, 612 + 130 - th, 34, th, 6);
  ctx.fill();
  ctx.fillStyle = '#fff3d6';
  ctx.fillRect(872, 612 + 130 - th - 4, 50, 8);
  ctx.fillStyle = CREAM;
  ctx.fillText(`${Math.round(plane.throttle * 100)}%`, 880, 762);
  // Gear light and readouts.
  ctx.textAlign = 'left';
  ctx.fillStyle = plane.gear ? GREEN : '#ff9d5c';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText(plane.gear ? '● GEAR DOWN' : '○ GEAR UP', 990, 612);
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText(`SCORE ${flight.score}`, 990, 652);
  ctx.fillStyle = CREAM;
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText(`RINGS ${flight.ringsHit}/8`, 990, 682);
  ctx.fillText(`TIME ${fmtTime(flight.time)}`, 990, 708);
}

// ---- Screens: title, pause, results. ----

function bigButton(ctx, view, id, label, x, y, w, h) {
  const hot = view.mouse && view.mouse.x >= x && view.mouse.x <= x + w && view.mouse.y >= y && view.mouse.y <= y + h;
  ctx.fillStyle = hot ? '#ff7a6e' : CORAL;
  roundRect(ctx, x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#fff8ea';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, x + w / 2, y + h / 2 + 8);
  view.buttons.push({ id, x, y, w, h });
}

function drawTitle(ctx, view) {
  ctx.fillStyle = 'rgba(8, 14, 26, 0.42)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = CREAM;
  ctx.font = 'bold 92px system-ui, sans-serif';
  ctx.shadowColor = 'rgba(255, 90, 78, 0.8)';
  ctx.shadowBlur = 26;
  ctx.fillText('CORAL RUN', 640, 210);
  ctx.shadowBlur = 0;
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText('—  I S L A N D   H O P P E R  —', 640, 258);
  ctx.fillStyle = CREAM;
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText('Fly the island hopper through 8 glowing rings and land her home.', 640, 306);
  ctx.fillText('Mind the fuel — every ring tops the tank up a little.', 640, 336);
  // Controls card.
  chip(ctx, 340, 380, 600, 168);
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillText('HOW TO FLY', 640, 412);
  ctx.fillStyle = CREAM;
  ctx.font = '17px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('← →  or  A / D ............ steer (bank)', 380, 448);
  ctx.fillText('↑ ↓  or  W / S ............ pitch up / down', 380, 476);
  ctx.fillText('Shift / Ctrl ................. throttle up / down', 380, 504);
  ctx.fillText('G gear  •  C camera  •  P pause  •  M mute', 380, 532);
  ctx.textAlign = 'center';
  if (view.best > 0) {
    ctx.fillStyle = AMBER;
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText(`BEST SCORE  ${view.best}`, 640, 590);
  }
  bigButton(ctx, view, 'fly', '✈  FLY', 520, 616, 240, 64);
  ctx.fillStyle = 'rgba(255, 243, 214, 0.85)';
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText('or press ENTER', 640, 716);
}

function drawPause(ctx, view) {
  ctx.fillStyle = 'rgba(8, 14, 26, 0.6)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = CREAM;
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.fillText('PAUSED', 640, 320);
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText('Take a breath. The islands will wait.', 640, 368);
  bigButton(ctx, view, 'resume', 'RESUME', 520, 420, 240, 64);
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255, 243, 214, 0.85)';
  ctx.fillText('P or click RESUME to keep flying', 640, 520);
}

function drawResults(ctx, view) {
  const flight = view.flight;
  const won = flight.phase === 'landed';
  ctx.fillStyle = 'rgba(8, 14, 26, 0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = won ? GREEN : '#ff6b5e';
  ctx.font = 'bold 58px system-ui, sans-serif';
  ctx.fillText(won ? 'MISSION COMPLETE' : flight.crashReason.toUpperCase(), 640, 200);
  ctx.fillStyle = CREAM;
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText(
    won
      ? 'Wheels down on runway 27. The island hopper is home.'
      : 'The flight is over — but the islands are still out there.',
    640,
    246,
  );
  chip(ctx, 390, 300, 500, 216);
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillText('FLIGHT LOG', 640, 334);
  ctx.fillStyle = CREAM;
  ctx.font = '19px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`Rings flown ......... ${flight.ringsHit} / 8`, 430, 372);
  ctx.fillText(`Ring points ......... ${flight.ringsHit * 100}`, 430, 402);
  if (won) {
    ctx.fillText('Landing bonus ..... 250', 430, 432);
    ctx.fillText(`Time bonus ........ ${flight.timeBonus}`, 430, 462);
  } else {
    ctx.fillText(`Rings missed ...... ${flight.ringsMissed}`, 430, 432);
    ctx.fillText(`Flight time ....... ${fmtTime(flight.time)}`, 430, 462);
  }
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText(`SCORE  ${flight.score}`, 430, 498);
  ctx.textAlign = 'center';
  if (flight.score >= view.best && flight.score > 0) {
    ctx.fillStyle = GREEN;
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText('★ NEW BEST SCORE ★', 640, 556);
  } else {
    ctx.fillStyle = CREAM;
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillText(`Best score  ${view.best}`, 640, 556);
  }
  bigButton(ctx, view, 'again', 'FLY AGAIN', 520, 596, 240, 64);
  ctx.fillStyle = 'rgba(255, 243, 214, 0.85)';
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText('or press R', 640, 696);
}

/** Draw one frame. `view` carries flight, camera, screen, time, best, muted. */
export function drawGame(ctx, view) {
  view.buttons = [];
  // Clear every frame: the world is drawn inside a bank rotation, so its
  // sky/sea fills leave the corners unpainted. Without a clear, the
  // semi-transparent antialiased edges and the vignette accumulate
  // coverage frame after frame, and a frozen scene would slowly drift.
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  if (view.screen === 'title') {
    drawWorld(ctx, view);
    drawTitle(ctx, view);
    return;
  }
  if (view.camera === 'cockpit') {
    drawCockpit(ctx, view);
    drawButtons(ctx, view, null);
  } else {
    drawWorld(ctx, view);
    drawPlane(ctx, view);
    drawHUD(ctx, view);
    drawButtons(ctx, view, null);
  }
  if (view.screen === 'pause') drawPause(ctx, view);
  if (view.screen === 'over' || view.screen === 'win') drawResults(ctx, view);
}

export { drawCockpit, drawTitle, drawPause, drawResults };
