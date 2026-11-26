// All canvas drawing for Coral Run: golden-hour sky, turquoise sea, the
// island chain, runway, glowing rings, the coral plane, HUD and cockpit.
// The world is a pseudo-3D chase view: things ahead are projected with a
// simple perspective divide, so islands and rings grow as you approach.
import { clamp, rad } from './rng.js';
import { LIVERIES, BINDING_LABELS } from './settings.js';
import { COURSES, WEATHERS } from './course.js';
import { vSpeeds } from './flight.js';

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
  const sky = view.flight.course.weather.sky;
  const g = ctx.createLinearGradient(0, 0, 0, view.horizonY + 40);
  g.addColorStop(0, sky[0]);
  g.addColorStop(0.45, sky[1]);
  g.addColorStop(0.75, sky[2]);
  g.addColorStop(1, sky[3]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, view.horizonY + 40);
  // Night: stars prick the dark sky.
  if (view.flight.course.weather.stars) {
    ctx.fillStyle = '#e8f0ff';
    for (let i = 0; i < 110; i += 1) {
      const x = hash(i * 3.1) * VIEW_W;
      const y = hash(i * 7.7) * (view.horizonY - 30);
      const a = 0.25 + hash(i * 13.3) * 0.6;
      ctx.globalAlpha = a;
      ctx.fillRect(x, y, 2, 2);
    }
    ctx.globalAlpha = 1;
  }
  // Night: a low moon, right of centre, with a pale glow.
  if (view.flight.course.weather.moon) {
    const moonX = 900;
    const moonY = view.horizonY - 160;
    const glow = ctx.createRadialGradient(moonX, moonY, 8, moonX, moonY, 140);
    glow.addColorStop(0, 'rgba(220, 232, 255, 0.5)');
    glow.addColorStop(1, 'rgba(220, 232, 255, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(moonX - 150, moonY - 150, 300, 300);
    ctx.fillStyle = '#e8eefc';
    ctx.beginPath();
    ctx.arc(moonX, moonY, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(180, 195, 220, 0.8)';
    ctx.beginPath();
    ctx.arc(moonX - 10, moonY - 6, 6, 0, Math.PI * 2);
    ctx.arc(moonX + 8, moonY + 10, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  // Low sun, right of centre, with a warm glow (clear weather only).
  if (!view.flight.course.weather.sun) return;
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
  const sea = view.flight.course.weather.sea;
  const g = ctx.createLinearGradient(0, view.horizonY, 0, VIEW_H);
  g.addColorStop(0, sea[0]);
  g.addColorStop(0.35, sea[1]);
  g.addColorStop(1, sea[2]);
  ctx.fillStyle = g;
  ctx.fillRect(0, view.horizonY, VIEW_W, VIEW_H - view.horizonY);
  // Sun glitter: short bright dashes on the water under the sun.
  if (view.flight.course.weather.sun) {
    ctx.strokeStyle = 'rgba(255, 220, 150, 0.6)';
    ctx.lineWidth = 2;
    const dashes = view.quality === 'high' ? 100 : view.quality === 'low' ? 0 : 70;
    for (let i = 0; i < dashes; i += 1) {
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
  }
  // Slow wave lines.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1;
  const waves = view.quality === 'high' ? 12 : view.quality === 'low' ? 4 : 9;
  for (let i = 0; i < waves; i += 1) {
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
  // Graphics quality thins the sky: Low draws every third cloud.
  const stride = view.quality === 'low' ? 3 : view.quality === 'medium' ? 2 : 1;
  for (let i = 0; i < view.flight.course.clouds.length; i += stride) {
    const c = view.flight.course.clouds[i];
    const wrapped = ((c.x + view.time * c.drift + 800) % 1600) - 800;
    const p = project(view, wrapped, c.y, c.z);
    if (!p || p.s < 0.08) continue;
    // Ash weather keeps its clouds thin and dark so the ember sky shows
    // through instead of washing the whole frame pale.
    const cap = view.flight.course.weather.cloudAlpha || 0.85;
    const alpha = clamp(cap - p.dz / 6000, 0.12, cap);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = view.flight.course.weather.cloud;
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
    // Ash weather: distant islands stay more solid (higher fade floor) so
    // the chain reads as dark land against the ember sky, not a pale wash.
    const isAsh = view.flight.course.weather.label === 'Ash Haze';
    const fade = clamp(1.15 - p.dz / 5200, isAsh ? 0.4 : 0.25, 1);
    const rx = island.rx * p.s;
    const hillH = island.h * p.s;
    ctx.globalAlpha = fade;
    // Sand beach ring, with a bright rim so the shoreline reads.
    ctx.fillStyle = isAsh ? '#e0bd85' : '#f2d8a0';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, rx, Math.max(3, rx * 0.24), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 244, 214, 0.85)';
    ctx.lineWidth = Math.max(1.5, 2.5 * p.s);
    ctx.stroke();
    // Green hill: deeper, richer green under ash so land, sea and sky
    // stay three distinct bands instead of one mint wash.
    const g = ctx.createLinearGradient(p.x, p.y - hillH, p.x, p.y);
    if (isAsh) {
      g.addColorStop(0, '#3f8a4a');
      g.addColorStop(1, '#173d26');
    } else {
      g.addColorStop(0, '#57a85e');
      g.addColorStop(1, '#276b38');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y - hillH * 0.28, rx * 0.86, hillH, 0, Math.PI, 0);
    ctx.fill();
    // Shaded face: a darker crescent on the hill's left side, clipped to
    // the mound, so the island reads as a rounded hill, not a flat blob.
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(p.x, p.y - hillH * 0.28, rx * 0.86, hillH, 0, Math.PI, 0);
    ctx.clip();
    ctx.fillStyle = 'rgba(8, 40, 20, 0.30)';
    ctx.beginPath();
    ctx.ellipse(p.x - rx * 0.48, p.y - hillH * 0.12, rx * 0.55, hillH * 0.9, 0, Math.PI, 0);
    ctx.fill();
    ctx.restore();
    // Volcano cone and smoke: two shaded faces, a lit rim and a glowing
    // crater, so the cone reads as a mountain instead of a flat triangle.
    if (island.volcano) {
      const apexY = p.y - hillH * 1.55;
      const baseY = p.y - hillH * 0.2;
      const half = rx * 0.5;
      // Shadowed left face.
      ctx.fillStyle = '#33231f';
      ctx.beginPath();
      ctx.moveTo(p.x - half, baseY);
      ctx.lineTo(p.x, apexY);
      ctx.lineTo(p.x, baseY);
      ctx.closePath();
      ctx.fill();
      // Sunlit right face.
      ctx.fillStyle = '#8a3d20';
      ctx.beginPath();
      ctx.moveTo(p.x, apexY);
      ctx.lineTo(p.x + half, baseY);
      ctx.lineTo(p.x, baseY);
      ctx.closePath();
      ctx.fill();
      // Bright rim along the sunlit edge.
      ctx.strokeStyle = '#ff9a4d';
      ctx.lineWidth = Math.max(1.5, 3 * p.s);
      ctx.beginPath();
      ctx.moveTo(p.x, apexY);
      ctx.lineTo(p.x + half, baseY);
      ctx.stroke();
      // Glowing crater at the peak.
      const glow = ctx.createRadialGradient(p.x, apexY, 1, p.x, apexY, 16 * p.s + 8);
      glow.addColorStop(0, 'rgba(255, 140, 50, 0.95)');
      glow.addColorStop(1, 'rgba(255, 140, 50, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(p.x, apexY, 16 * p.s + 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff7a2e';
      ctx.beginPath();
      ctx.ellipse(p.x, apexY, Math.max(3, 7 * p.s), Math.max(2, 3.5 * p.s), 0, 0, Math.PI * 2);
      ctx.fill();
      // Smoke: a wispy plume, not stacked bubbles — each puff is a
      // cluster of soft-edged blobs that grows, thins and drifts
      // downwind as it rises off the crater.
      for (let s = 0; s < 6; s += 1) {
        const cycle = 56;
        const rise = ((view.time * 10 + s * 19) % cycle);
        const t = rise / cycle; // 0 at the crater, 1 when dispersed
        const px = p.x + (rise * 0.9 + s * 4 - 8) * p.s + Math.sin(view.time * 0.7 + s * 2.1) * 4 * p.s;
        const py = apexY - rise * p.s * 1.7;
        const r = (9 + t * 20) * Math.max(0.6, p.s);
        const alpha = 0.8 * (1 - t * 0.5) * (s % 2 ? 0.9 : 1);
        const tone = s % 2 ? '154, 138, 128' : '110, 92, 84';
        for (let b = 0; b < 3; b += 1) {
          const jx = (hash(island.z + s * 13 + b * 7) - 0.5) * r * 1.1;
          const jy = (hash(island.z + s * 29 + b * 11) - 0.5) * r * 0.7;
          const bx = px + jx;
          const by = py + jy;
          const br = r * (0.55 + hash(island.z + s * 5 + b * 3) * 0.4);
          const g2 = ctx.createRadialGradient(bx, by, 0, bx, by, br);
          g2.addColorStop(0, `rgba(${tone}, ${alpha.toFixed(3)})`);
          g2.addColorStop(1, `rgba(${tone}, 0)`);
          ctx.fillStyle = g2;
          ctx.beginPath();
          ctx.arc(bx, by, br, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    // Snow-capped mountain peak (Sunset Ridge).
    if (island.mountain) {
      ctx.fillStyle = '#6b7280';
      ctx.beginPath();
      ctx.moveTo(p.x - rx * 0.5, p.y - hillH * 0.2);
      ctx.lineTo(p.x, p.y - hillH * 1.55);
      ctx.lineTo(p.x + rx * 0.5, p.y - hillH * 0.2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(p.x - rx * 0.16, p.y - hillH * 0.86);
      ctx.lineTo(p.x, p.y - hillH * 1.55);
      ctx.lineTo(p.x + rx * 0.16, p.y - hillH * 0.86);
      ctx.lineTo(p.x + rx * 0.07, p.y - hillH * 0.95);
      ctx.lineTo(p.x, p.y - hillH * 0.88);
      ctx.lineTo(p.x - rx * 0.07, p.y - hillH * 0.95);
      ctx.closePath();
      ctx.fill();
    }
    // Palm trees on near islands, trunks of varied height, plus dark
    // bush dots so the vegetation reads as more than a few bare sticks.
    if (p.s > 0.45) {
      ctx.fillStyle = 'rgba(20, 70, 34, 0.85)';
      for (let b = 0; b < 4; b += 1) {
        const bx = p.x + (hash(island.z + b * 31) - 0.5) * rx * 1.2;
        const by = p.y - hillH * (0.25 + hash(island.z + b * 47) * 0.55);
        ctx.beginPath();
        ctx.arc(bx, by, (3 + hash(island.z + b * 17) * 3) * p.s, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#1d4d2a';
      ctx.lineWidth = Math.max(1.5, 2.5 * p.s);
      for (let t = 0; t < island.palms; t += 1) {
        const px = p.x + (hash(island.z + t * 7) - 0.5) * rx * 1.3;
        const py = p.y - hillH * (0.35 + hash(island.z + t * 13) * 0.5);
        const trunk = (10 + hash(island.z + t * 23) * 6) * p.s;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px, py - trunk);
        ctx.moveTo(px, py - trunk);
        ctx.lineTo(px - 8 * p.s, py - trunk - 4 * p.s);
        ctx.moveTo(px, py - trunk);
        ctx.lineTo(px + 8 * p.s, py - trunk - 4 * p.s);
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

/** Rain streaks for the storm course (skipped on Low quality). */
function drawRain(ctx, view) {
  if (!view.flight.course.weather.rain || view.quality === 'low') return;
  const wind = view.flight.wind || 0;
  ctx.strokeStyle = 'rgba(200, 220, 235, 0.4)';
  ctx.lineWidth = 1;
  const count = view.quality === 'high' ? 90 : 55;
  for (let i = 0; i < count; i += 1) {
    const seed = i * 37.7;
    const fall = (view.time * 620 + hash(seed) * 800) % 820;
    const x = (hash(seed + 3) * 1400 - 60 + wind * 4 + fall * 0.12) % 1280;
    ctx.beginPath();
    ctx.moveTo(x, fall - 18);
    ctx.lineTo(x + 5 + wind * 0.4, fall);
    ctx.stroke();
  }
}

/** A suspension bridge across the channel and the coastal town. */
function drawLandmarks(ctx, view) {
  const course = view.flight.course;
  const bridge = course.landmarks.find((m) => m.id === 'bridge');
  if (bridge) {
    const left = project(view, -280, 8, bridge.z);
    const right = project(view, 280, 8, bridge.z);
    if (left && right && left.dz < 5200 && left.dz > 20) {
      const s = Math.max(0.2, left.s);
      // Deck.
      ctx.strokeStyle = '#8b95a3';
      ctx.lineWidth = Math.max(2, 8 * s);
      ctx.beginPath();
      ctx.moveTo(left.x, left.y);
      ctx.lineTo(right.x, right.y);
      ctx.stroke();
      // Towers and cables.
      for (const tx of [-140, 140]) {
        const top = project(view, tx, 70, bridge.z);
        const base = project(view, tx, 8, bridge.z);
        if (!top || !base) continue;
        ctx.strokeStyle = '#5d6b7a';
        ctx.lineWidth = Math.max(2, 5 * s);
        ctx.beginPath();
        ctx.moveTo(base.x, base.y);
        ctx.lineTo(top.x, top.y);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 243, 214, 0.7)';
        ctx.lineWidth = Math.max(1, 1.5 * s);
        ctx.beginPath();
        ctx.moveTo(left.x, left.y);
        ctx.quadraticCurveTo(top.x, top.y + 30 * s, right.x, right.y);
        ctx.stroke();
      }
    }
  }
  // Coastal town: a cluster of small houses on its island.
  const town = course.landmarks.find((m) => m.id === 'town');
  if (town) {
    const p = project(view, town.x, 0, town.z);
    if (p && p.dz < 4200 && p.s > 0.3) {
      const s = Math.max(0.3, p.s);
      for (let i = 0; i < 7; i += 1) {
        const hx = p.x + (hash(town.z + i * 11) - 0.5) * 190 * s;
        const hy = p.y - hash(town.z + i * 17) * 26 * s;
        const w = 14 * s;
        const h = 12 * s;
        ctx.fillStyle = i % 2 ? '#f2e8d5' : '#e8d9b0';
        ctx.fillRect(hx - w / 2, hy - h, w, h);
        ctx.fillStyle = i % 3 ? '#c94f43' : '#8a6b46';
        ctx.beginPath();
        ctx.moveTo(hx - w / 2 - 2, hy - h);
        ctx.lineTo(hx, hy - h - 8 * s);
        ctx.lineTo(hx + w / 2 + 2, hy - h);
        ctx.closePath();
        ctx.fill();
      }
    }
  }
}

/** Every airport on the course: a tower and terminal at the home field,
 *  a small terminal at the others, each beside its runway. */
function drawAirport(ctx, view) {
  const airports = view.flight.course.airports;
  for (let i = 0; i < airports.length; i += 1) {
    drawAirportAt(ctx, view, airports[i], i === 0);
  }
}

function drawAirportAt(ctx, view, airport, main) {
  const p = project(view, airport.x - 120, 0, airport.z0 + 160);
  if (!p || p.dz > 2600 || p.s < 0.12) return;
  // Cap the draw scale: on the title screen the plane sits ~160 m from
  // the home field, so uncapped perspective made the hangar a screen-
  // filling grey blob behind the menu. 1.5 keeps the buildings in frame
  // at a believable size; in flight (dz > 550 m) the cap never binds.
  const s = clamp(Math.max(0.2, p.s), 0.2, 1.5);
  if (main) {
    // Control tower.
    ctx.fillStyle = '#8b95a3';
    ctx.fillRect(p.x - 190 * s, p.y - 130 * s, 22 * s, 130 * s);
    ctx.fillStyle = '#2e3a6e';
    ctx.fillRect(p.x - 196 * s, p.y - 152 * s, 34 * s, 24 * s);
    ctx.fillStyle = '#ffd27a';
    ctx.fillRect(p.x - 192 * s, p.y - 146 * s, 26 * s, 12 * s);
  }
  // Terminal block with a lit roofline.
  ctx.fillStyle = '#aab4c0';
  ctx.fillRect(p.x - 150 * s, p.y - 62 * s, 130 * s, 62 * s);
  ctx.fillStyle = '#ff5a4e';
  ctx.fillRect(p.x - 150 * s, p.y - 62 * s, 130 * s, 8 * s);
  ctx.fillStyle = '#2e3a6e';
  for (let w = 0; w < 5; w += 1) ctx.fillRect(p.x - 140 * s + w * 26 * s, p.y - 46 * s, 14 * s, 20 * s);
  if (main) {
    // Hangar.
    ctx.fillStyle = '#7c8794';
    ctx.beginPath();
    ctx.moveTo(p.x + 10 * s, p.y);
    ctx.lineTo(p.x + 10 * s, p.y - 52 * s);
    ctx.quadraticCurveTo(p.x + 55 * s, p.y - 84 * s, p.x + 100 * s, p.y - 52 * s);
    ctx.lineTo(p.x + 100 * s, p.y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#2e3a6e';
    ctx.fillRect(p.x + 34 * s, p.y - 34 * s, 42 * s, 34 * s);
  }
}

/**
 * PAPI lights beside the end runway: four lamps that read white above the
 * glide path and red below it — two and two when the plane is on slope.
 */
function drawPAPI(ctx, view) {
  const strip = view.flight.course.endRunway;
  const plane = view.plane;
  const z = strip.z0 - 60;
  const dz = z - plane.z;
  if (dz < 10 || dz > 4200) return;
  const angle = Math.atan2(Math.max(0, plane.y - 4), Math.max(1, dz)) * 180 / Math.PI;
  const baseX = strip.halfWidth + 14;
  for (let i = 0; i < 4; i += 1) {
    const p = project(view, baseX + i * 9, 2, z);
    if (!p) continue;
    const lampAngle = 3.4 - i * 0.35;
    const white = angle > lampAngle;
    ctx.fillStyle = '#20262e';
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(3, 6 * p.s), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = white ? '#ffffff' : '#ff3b30';
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(2, 4.5 * p.s), 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Windsock by the start runway: the cone points where the wind blows to. */
function drawWindsock(ctx, view) {
  const ws = view.flight.course.windsock;
  const p = project(view, ws.x, 0, ws.z);
  if (!p || p.dz > 3000 || p.s < 0.12) return;
  // Cap the draw scale: the sock stands ~140 m ahead of the title camera,
  // so uncapped perspective made it a giant orange sticker in the corner.
  const s = clamp(Math.max(0.25, p.s), 0.25, 1.2);
  const wind = view.flight.wind || 0;
  const droop = clamp(1 - Math.abs(wind) / 14, 0.25, 1);
  const dir = wind >= 0 ? 1 : -1;
  ctx.strokeStyle = '#d8dee6';
  ctx.lineWidth = Math.max(1.5, 3 * s);
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.lineTo(p.x, p.y - 64 * s);
  ctx.stroke();
  // Orange-and-white cone, limp in calm air, level in a blow.
  const tipX = p.x + dir * 42 * s * (1 - droop * 0.4);
  const tipY = p.y - 64 * s + 26 * s * droop;
  ctx.fillStyle = '#ff7a2e';
  ctx.beginPath();
  ctx.moveTo(p.x, p.y - 64 * s);
  ctx.lineTo(tipX, tipY - 5 * s);
  ctx.lineTo(tipX, tipY + 5 * s);
  ctx.lineTo(p.x, p.y - 54 * s);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fff3d6';
  ctx.beginPath();
  ctx.moveTo(p.x + dir * 14 * s, p.y - 62 * s + 8 * s * droop);
  ctx.lineTo(p.x + dir * 24 * s, tipY - 3 * s);
  ctx.lineTo(p.x + dir * 24 * s, tipY + 3 * s);
  ctx.lineTo(p.x + dir * 14 * s, p.y - 56 * s + 8 * s * droop);
  ctx.closePath();
  ctx.fill();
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
  // Edge lights: small white dots down both sides of the strip.
  ctx.fillStyle = 'rgba(255, 255, 220, 0.9)';
  for (let z = strip.z0 + 40; z < strip.z1; z += 80) {
    const pl = project(view, -strip.halfWidth, 0.6, z);
    const pr = project(view, strip.halfWidth, 0.6, z);
    if (pl) {
      ctx.beginPath();
      ctx.arc(pl.x, pl.y, Math.max(1.5, 2.5 * pl.s), 0, Math.PI * 2);
      ctx.fill();
    }
    if (pr) {
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, Math.max(1.5, 2.5 * pr.s), 0, Math.PI * 2);
      ctx.fill();
    }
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
  // The next ring is the nearest one not yet passed or missed. (The draw
  // loop runs far-to-near for painter's order, so "next" has to be found
  // first — it used to land on the farthest visible ring instead.)
  let nextIndex = -1;
  for (let i = 0; i < rings.length; i += 1) {
    if (!rings[i].passed && !rings[i].missed) { nextIndex = i; break; }
  }
  for (let i = rings.length - 1; i >= 0; i -= 1) {
    const ring = rings[i];
    if (ring.passed) continue;
    const p = project(view, ring.x, ring.y, ring.z);
    if (!p || p.dz > 5200) continue;
    const isNext = i === nextIndex;
    const pulse = isNext ? 1 + 0.07 * Math.sin(view.time * 4) : 1;
    const r = Math.max(3, ring.r * p.s * pulse);
    // A ring a few metres ahead projects to a circle thousands of pixels
    // wide. Its glow disc (radius 2.1r) used to flood the whole frame
    // teal or gold every time the plane crossed a ring plane — the
    // Seabird play shot came out a flat mint wash for exactly this
    // reason. Past a few hundred pixels the glow and the giant label
    // are skipped, and the stroke widths are capped, so a near ring
    // reads as a big arc instead of a screen-wide wash.
    if (r <= 320) {
      const glow = ctx.createRadialGradient(p.x, p.y, r * 0.4, p.x, p.y, r * 2.1);
      const col = ring.missed ? '150, 150, 150' : isNext ? '255, 201, 60' : '55, 224, 200';
      glow.addColorStop(0, `rgba(${col}, 0.5)`);
      glow.addColorStop(1, `rgba(${col}, 0)`);
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.lineWidth = Math.min(Math.max(2.5, 7 * p.s), 24);
    ctx.strokeStyle = isNext ? '#ffc93c' : ring.missed ? '#9aa3ad' : '#37e0c8';
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = Math.min(Math.max(1, 2.5 * p.s), 8);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 0.72, -0.6, 1.1);
    ctx.stroke();
    if (isNext && r > 26) {
      ctx.fillStyle = '#fff3d6';
      ctx.font = `bold ${Math.min(64, Math.max(12, Math.round(r * 0.34)))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`RING ${i + 1}`, p.x, p.y);
      ctx.textBaseline = 'alphabetic';
    }
  }
}

/** The island hopper (or the Seabird seaplane), seen from behind in chase view, in its livery. */
/**
 * The plane from behind (chase view). `opts` is optional: { x, y, scale,
 * bank, flying } — the live chase view uses the defaults (centred, full
 * size, the plane's own bank), while the title screen draws a smaller
 * plane flying across the sky. A flying plane has its gear up.
 */
function drawPlane(ctx, view, opts) {
  const plane = view.plane;
  const liv = view.livery || LIVERIES[0];
  const sea = plane.aircraft === 'seabird';
  const cx = (opts && opts.x !== undefined) ? opts.x : VIEW_W / 2;
  const cy = (opts && opts.y !== undefined) ? opts.y : 668;
  const scale = (opts && opts.scale) || 1;
  const bank = (opts && opts.bank !== undefined) ? opts.bank : plane.bank;
  const flying = Boolean(opts && opts.flying);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.rotate(rad(-bank * 0.85));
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
  // Wings: high-mounted on the Seabird, low on the Hopper.
  ctx.save();
  if (sea) ctx.translate(0, -34);
  ctx.fillStyle = liv.wing;
  ctx.beginPath();
  ctx.moveTo(-118, -6);
  ctx.quadraticCurveTo(-70, -22, -16, -12);
  ctx.lineTo(16, -12);
  ctx.quadraticCurveTo(70, -22, 118, -6);
  ctx.quadraticCurveTo(70, 6, 0, 8);
  ctx.quadraticCurveTo(-70, 6, -118, -6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = liv.tip;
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
  ctx.restore();
  // Fuselage, seen from behind.
  const body = ctx.createLinearGradient(0, -64, 0, 34);
  body.addColorStop(0, liv.bodyTop);
  body.addColorStop(0.55, liv.body);
  body.addColorStop(1, liv.bodyLow);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-24, -62);
  ctx.quadraticCurveTo(0, -72, 24, -62);
  ctx.quadraticCurveTo(30, -10, 26, 26);
  ctx.quadraticCurveTo(0, 36, -26, 26);
  ctx.quadraticCurveTo(-30, -10, -24, -62);
  ctx.closePath();
  ctx.fill();
  // Canopy: a wide, low windshield, not a round eye — tinted glass with
  // a sky reflection at the top, a dark base, and a livery frame with a
  // centre mullion, so it reads as two panes of glass, not one lens.
  const glass = ctx.createLinearGradient(0, -56, 0, -38);
  glass.addColorStop(0, '#bfe3ee');
  glass.addColorStop(0.45, '#3d6b7d');
  glass.addColorStop(1, '#12303f');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.ellipse(0, -47, 19, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = liv.tail;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, -47, 19, 8, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = liv.tail;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, -55);
  ctx.lineTo(0, -39);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.beginPath();
  ctx.ellipse(-7, -52, 7, 2.5, -0.25, 0, Math.PI * 2);
  ctx.fill();
  // Tail fin.
  ctx.fillStyle = liv.tail;
  ctx.beginPath();
  ctx.moveTo(-12, -58);
  ctx.lineTo(0, -84);
  ctx.lineTo(12, -58);
  ctx.closePath();
  ctx.fill();
  // Tailplane.
  ctx.fillStyle = liv.wing;
  ctx.fillRect(-42, 18, 84, 8);
  // Flaps: the trailing edge drops with each stage.
  if (plane.flaps > 0) {
    ctx.fillStyle = liv.tail;
    const drop = plane.flaps * 3;
    ctx.fillRect(-52, 6 + drop, 26, 5);
    ctx.fillRect(26, 6 + drop, 26, 5);
  }
  // Gear: wheels on the Hopper, twin floats on the Seabird (always down).
  if (sea) {
    // Struts from the fuselage down to the floats.
    ctx.strokeStyle = liv.tail;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-14, 28);
    ctx.lineTo(-22, 36);
    ctx.moveTo(14, 28);
    ctx.lineTo(22, 36);
    ctx.stroke();
    // Twin floats: tapered with a pointed bow at the bottom, coloured in
    // the livery (not plain white pills), with a dark keel line.
    for (const fx of [-22, 22]) {
      const fg = ctx.createLinearGradient(fx - 7, 34, fx + 7, 34);
      fg.addColorStop(0, liv.bodyLow);
      fg.addColorStop(0.5, liv.body);
      fg.addColorStop(1, liv.bodyLow);
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(fx - 7, 34);
      ctx.lineTo(fx + 7, 34);
      ctx.quadraticCurveTo(fx + 8, 48, fx + 3, 56);
      ctx.quadraticCurveTo(fx, 61, fx - 3, 56);
      ctx.quadraticCurveTo(fx - 8, 48, fx - 7, 34);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.3)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(fx, 38);
      ctx.lineTo(fx, 57);
      ctx.stroke();
    }
  } else if (plane.gear && !flying) {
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
  // Screen shake: a decaying jolt (stall buffet, ring hit, touchdown).
  if (view.shake > 0.02) {
    ctx.translate(Math.sin(view.time * 47) * view.shake * 4, Math.cos(view.time * 39) * view.shake * 3);
  }
  ctx.translate(VIEW_W / 2, view.horizonY);
  ctx.rotate(rad(-plane.bank * 0.14));
  ctx.translate(-VIEW_W / 2, -view.horizonY);
  drawSky(ctx, view);
  drawClouds(ctx, view);
  drawSea(ctx, view);
  drawIslands(ctx, view);
  drawBoats(ctx, view);
  drawLandmarks(ctx, view);
  drawAirport(ctx, view);
  for (let i = 0; i < view.flight.course.airports.length; i += 1) {
    const a = view.flight.course.airports[i];
    drawRunway(ctx, view, a, a.number);
  }
  drawPAPI(ctx, view);
  drawWindsock(ctx, view);
  // No rings on the title screen: the gold "next" ring and its RING label
  // sat right behind the CORAL RUN logo and read as a smudge on the
  // title. The world behind the menu still shows islands, sea and sky.
  if (view.screen !== 'title') drawRings(ctx, view);
  drawRain(ctx, view);
  ctx.restore();
  // Vignette: rasterised once into an offscreen layer, so every frame
  // paints the identical pixels (a gradient re-drawn each frame can
  // dither by +/-1 LSB between frames). Off when the setting says so.
  if (!view.vignette) return;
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
  const metric = view.settings && view.settings.units === 'metric';
  const altText = metric ? `${Math.round(plane.y)} m` : `${Math.round(plane.y * 3.28).toLocaleString('en-US')} ft`;
  const spdText = metric ? `${Math.round(plane.speed * 3.6)} km/h` : `${Math.round(plane.speed * 1.94)} kt`;
  const speeds = vSpeeds(plane.flaps, plane.aircraft);
  const vsKt = Math.round(speeds.vs * (metric ? 3.6 : 1.94));
  const vrKt = Math.round(speeds.vr * (metric ? 3.6 : 1.94));
  const vfeKt = Math.round(speeds.vfe * (metric ? 3.6 : 1.94));
  const unit = metric ? 'km/h' : 'kt';
  ctx.textBaseline = 'alphabetic';
  // Top-left: flight instruments.
  chip(ctx, 18, 16, 330, 74);
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`ALT ${altText}`, 34, 46);
  ctx.fillText(`SPD ${spdText}`, 34, 76);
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
  if (flight.mode === 'free') {
    ctx.fillText(`LANDINGS ${flight.landings}   ·   TIME ${fmtTime(flight.time)}`, VIEW_W - 34, 76);
  } else {
    ctx.fillText(`RINGS ${flight.ringsHit}/${flight.course.rings.length}    TIME ${fmtTime(flight.time)}`, VIEW_W - 34, 76);
  }
  // V-speeds strip under the instruments.
  ctx.fillStyle = 'rgba(8, 16, 28, 0.58)';
  roundRect(ctx, 18, 98, 330, 26, 8);
  ctx.fill();
  ctx.fillStyle = CREAM;
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`Vs ${vsKt} · Vr ${vrKt} · Vfe ${vfeKt} ${unit}   ·   FLAPS ${plane.flaps}   ·   TRIM ${plane.trim > 0 ? '+' : ''}${plane.trim}`, 30, 116);
  // Wind indicator (only when wind is actually blowing).
  if (flight.windEnabled && Math.abs(flight.wind) > 0.5) {
    const dir = flight.wind > 0 ? '→' : '←';
    const wSpeed = Math.round(Math.abs(flight.wind) * (metric ? 3.6 : 1.94));
    chip(ctx, VIEW_W - 318, 98, 300, 26);
    ctx.fillStyle = '#9fd8ff';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`WIND ${dir} ${wSpeed} ${unit}  X-WIND`, VIEW_W - 34, 116);
  }
  // Procedure stage, under the mission chip.
  const stageLabel = {
    taxi: 'TAXI', takeoff: 'TAKEOFF', climb: 'CLIMB', cruise: 'CRUISE',
    descent: 'DESCENT', approach: 'APPROACH', landed: 'LANDED', crashed: '—',
  }[flight.stage] || '';
  if (stageLabel) {
    ctx.fillStyle = 'rgba(8, 16, 28, 0.58)';
    roundRect(ctx, VIEW_W - 318, 132, 300, 26, 8);
    ctx.fill();
    ctx.fillStyle = AMBER;
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.textAlign = 'right';
    const modeLabel = flight.mode === 'free' ? 'FREE FLIGHT' : flight.course.def.name.toUpperCase();
    ctx.fillText(`${stageLabel}  ·  ${modeLabel}`, VIEW_W - 34, 150);
  }
  // Landmarks visited, under the stage chip (Free Flight and courses alike).
  if (flight.landmarksVisited.length > 0) {
    ctx.fillStyle = 'rgba(8, 16, 28, 0.58)';
    roundRect(ctx, VIEW_W - 318, 166, 300, 26, 8);
    ctx.fill();
    ctx.fillStyle = GREEN;
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`LANDMARKS  ${flight.landmarksVisited.length}/5`, VIEW_W - 34, 184);
  }
  // ROTATE cue on the takeoff roll.
  if (flight.stage === 'takeoff' && plane.ground && plane.speed >= 30) {
    ctx.fillStyle = plane.speed >= 32 ? GREEN : AMBER;
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(plane.speed >= 32 ? 'ROTATE — PULL UP' : 'SPEED BUILDING…', VIEW_W / 2, 250);
  }
  // Stall warning banner.
  if (plane.stalled) {
    ctx.globalAlpha = 0.55 + 0.45 * Math.sin(view.time * 12);
    ctx.fillStyle = '#ff3b30';
    ctx.font = 'bold 40px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('⚠ STALL — NOSE DOWN, FULL POWER', VIEW_W / 2, 300);
    ctx.globalAlpha = 1;
  }
  // Gear warning banner.
  if (flight.gearWarn) {
    ctx.globalAlpha = 0.55 + 0.45 * Math.sin(view.time * 8);
    ctx.fillStyle = '#ffb020';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('⚠ GEAR — LOWER THE GEAR FOR LANDING', VIEW_W / 2, 340);
    ctx.globalAlpha = 1;
  }
  // ATC radio log: the last two messages, fading.
  if (view.atc && view.atc.length > 0) {
    ctx.textAlign = 'left';
    for (let i = 0; i < Math.min(2, view.atc.length); i += 1) {
      const msg = view.atc[view.atc.length - 1 - i];
      ctx.globalAlpha = i === 0 ? 0.95 : 0.55;
      ctx.fillStyle = 'rgba(8, 16, 28, 0.6)';
      const w = ctx.measureText(msg).width + 24;
      roundRect(ctx, 18, 132 + i * 30, w, 24, 8);
      ctx.fill();
      ctx.fillStyle = '#bfe3ff';
      ctx.font = '14px system-ui, sans-serif';
      ctx.fillText(msg, 30, 149 + i * 30);
    }
    ctx.globalAlpha = 1;
  }
  // Bottom-left: fuel and throttle bars (toggleable).
  if (!view.settings || view.settings.hudFuel) {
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
  }
  // RPM readout, bottom centre.
  ctx.fillStyle = 'rgba(8, 16, 28, 0.58)';
  roundRect(ctx, VIEW_W / 2 - 90, VIEW_H - 52, 180, 34, 8);
  ctx.fill();
  ctx.fillStyle = CREAM;
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`RPM ${Math.round(plane.rpm)}`, VIEW_W / 2, VIEW_H - 30);
  // Ring flash on a hit.
  if (view.ringFlash > 0.02) {
    ctx.globalAlpha = Math.min(0.5, view.ringFlash);
    ctx.fillStyle = '#ffd27a';
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('RING +100', VIEW_W / 2, 190);
    ctx.globalAlpha = 1;
  }
  // Landmark flash on a fly-by.
  if (view.landmarkFlash > 0.02) {
    ctx.globalAlpha = Math.min(0.85, view.landmarkFlash);
    ctx.fillStyle = '#7dffb0';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`✓ ${view.landmarkLabel || 'LANDMARK'}  +100`, VIEW_W / 2, 240);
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

function dial(ctx, x, y, r, label, value, max, unit, display) {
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
  ctx.fillText(display !== undefined ? display : `${Math.round(value)}${unit}`, x, y + r * 0.45);
}

function drawCockpit(ctx, view) {
  const plane = view.plane;
  const flight = view.flight;
  const metric = view.settings && view.settings.units === 'metric';
  const showCompass = !view.settings || view.settings.hudCompass;
  const showFuel = !view.settings || view.settings.hudFuel;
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
  // Windshield posts: thin side and top frame only. The centre post used
  // to split the view into two panels and read as a split screen, so the
  // windshield is one continuous pane now.
  ctx.fillStyle = '#0a0e14';
  ctx.fillRect(0, 0, 14, 486);
  ctx.fillRect(VIEW_W - 14, 0, 14, 486);
  ctx.fillRect(0, 0, VIEW_W, 14);
  // Compass tape across the top of the panel (toggleable).
  if (showCompass) {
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
  }
  // Dashboard panel.
  const panel = ctx.createLinearGradient(0, 504, 0, VIEW_H);
  panel.addColorStop(0, '#1a2230');
  panel.addColorStop(1, '#0d1117');
  ctx.fillStyle = panel;
  ctx.fillRect(0, 504, VIEW_W, VIEW_H - 504);
  ctx.fillStyle = 'rgba(255, 210, 122, 0.25)';
  ctx.fillRect(0, 504, VIEW_W, 2);
  // --- Six-pack, left to right: attitude, airspeed, altimeter, turn
  // coordinator, HSI, VSI, RPM. ---
  // Attitude with pitch ladder.
  const ax = 180;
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
  // Pitch ladder: lines every 10 degrees, labelled.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (const deg of [-20, -10, 10, 20]) {
    const y = -deg * 4;
    const w = deg % 20 === 0 ? 56 : 36;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-w / 2, y);
    ctx.lineTo(w / 2, y);
    ctx.stroke();
    ctx.fillText(String(Math.abs(deg)), -w / 2 - 12, y + 3);
    ctx.fillText(String(Math.abs(deg)), w / 2 + 12, y + 3);
  }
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
  // Airspeed and altimeter dials.
  const altVal = metric ? plane.y : plane.y * 3.28;
  const altMax = metric ? 600 : 2000;
  const altUnit = metric ? ' m' : ' ft';
  const spdVal = metric ? plane.speed * 3.6 : plane.speed * 1.94;
  const spdMax = metric ? 320 : 180;
  const spdUnit = metric ? ' km/h' : ' kt';
  dial(ctx, 360, 660, 58, 'AIRSPEED', spdVal, spdMax, spdUnit);
  dial(ctx, 500, 660, 58, 'ALTITUDE', altVal, altMax, altUnit);
  // Turn coordinator: the wings bank with the turn, the ball slides out.
  const tx = 620;
  const ty = 660;
  const tr = 42;
  ctx.fillStyle = '#0d1219';
  ctx.beginPath();
  ctx.arc(tx, ty, tr, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 210, 122, 0.6)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.save();
  ctx.translate(tx, ty - 6);
  ctx.rotate(rad(-plane.bank * 0.7));
  ctx.strokeStyle = CREAM;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-26, 0);
  ctx.lineTo(26, 0);
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -10);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#0d1219';
  ctx.beginPath();
  ctx.arc(tx, ty + 24, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 210, 122, 0.6)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  const ballX = tx + clamp(plane.bank * 0.45, -9, 9);
  ctx.fillStyle = '#fff3d6';
  ctx.beginPath();
  ctx.arc(ballX, ty + 24, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('TURN', tx, ty + tr + 18);
  // HSI: rotating compass rose with a fixed lubber line.
  const hx = 750;
  const hy = 660;
  const hr = 58;
  const heading = ((plane.heading % 360) + 360) % 360;
  ctx.fillStyle = '#0d1219';
  ctx.beginPath();
  ctx.arc(hx, hy, hr, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(rad(-heading));
  ctx.fillStyle = CREAM;
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (let d = 0; d < 360; d += 10) {
    const a = rad(d);
    const major = d % 30 === 0;
    ctx.strokeStyle = major ? AMBER : 'rgba(255, 243, 214, 0.5)';
    ctx.lineWidth = major ? 2.5 : 1;
    ctx.beginPath();
    ctx.moveTo(Math.sin(a) * (hr - 4), -Math.cos(a) * (hr - 4));
    ctx.lineTo(Math.sin(a) * (hr - (major ? 12 : 8)), -Math.cos(a) * (hr - (major ? 12 : 8)));
    ctx.stroke();
    if (major) {
      const label = d === 0 ? 'N' : d === 90 ? 'E' : d === 180 ? 'S' : d === 270 ? 'W' : String(d / 10);
      ctx.fillText(label, Math.sin(a) * (hr - 22), -Math.cos(a) * (hr - 22) + 4);
    }
  }
  ctx.restore();
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(hx, hy, hr, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ff5a4e';
  ctx.beginPath();
  ctx.moveTo(hx, hy - hr - 2);
  ctx.lineTo(hx - 6, hy - hr - 12);
  ctx.lineTo(hx + 6, hy - hr - 12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = CREAM;
  ctx.beginPath();
  ctx.moveTo(hx, hy - 14);
  ctx.lineTo(hx - 4, hy + 10);
  ctx.lineTo(hx + 4, hy + 10);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('HEADING', hx, hy + hr + 18);
  // Digital readout above the rose: the dial centre already holds the
  // lubber triangle, and a number there collides with the rose labels.
  ctx.fillStyle = CREAM;
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText(`${String(Math.round(heading)).padStart(3, '0')}°`, hx, hy - hr - 24);
  // VSI: vertical speed, feet (or metres) per minute.
  const fpm = plane.vspeed * (metric ? 60 : 196.85);
  const fpmText = `${fpm >= 0 ? '+' : ''}${Math.round(fpm)}`;
  dial(ctx, 880, 660, 58, 'VSI', clamp(fpm, -2000, 2000) + 2000, 4000, metric ? ' m/m' : ' fpm', fpmText);
  // RPM with a redline.
  const rx = 1010;
  const ry = 660;
  const rr = 58;
  ctx.fillStyle = '#0d1219';
  ctx.beginPath();
  ctx.arc(rx, ry, rr, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ff3b30';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(rx, ry, rr - 2, -Math.PI * 0.75 + (2500 / 2700) * Math.PI * 1.5, -Math.PI * 0.75 + Math.PI * 1.5);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 210, 122, 0.6)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(rx, ry, rr, 0, Math.PI * 2);
  ctx.stroke();
  const ra = -Math.PI * 0.75 + clamp(plane.rpm / 2700, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = '#ff5a4e';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(rx, ry);
  ctx.lineTo(rx + Math.cos(ra) * (rr - 14), ry + Math.sin(ra) * (rr - 14));
  ctx.stroke();
  ctx.fillStyle = CREAM;
  ctx.beginPath();
  ctx.arc(rx, ry, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  // Label above the dial: below it sits the on-screen button row.
  ctx.fillText('RPM', rx, ry - rr - 12);
  ctx.fillStyle = CREAM;
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText(`${Math.round(plane.rpm)}`, rx, ry + rr * 0.45);
  // Right column: fuel, throttle, flaps, gear, wind, warnings, score.
  const colX = 1110;
  if (showFuel) {
    ctx.fillStyle = CREAM;
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('FUEL', colX, 560);
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    roundRect(ctx, colX, 570, 26, 120, 6);
    ctx.fill();
    ctx.fillStyle = plane.fuel < 25 ? '#ff6b5e' : GREEN;
    const fh = 120 * plane.fuel / 100;
    roundRect(ctx, colX, 570 + 120 - fh, 26, fh, 6);
    ctx.fill();
    ctx.fillStyle = CREAM;
    ctx.fillText(`${Math.round(plane.fuel)}%`, colX, 706);
  }
  ctx.fillStyle = CREAM;
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillText('THR', colX + 40, 560);
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  roundRect(ctx, colX + 40, 570, 26, 120, 6);
  ctx.fill();
  ctx.fillStyle = AMBER;
  const th = 120 * plane.throttle;
  roundRect(ctx, colX + 40, 570 + 120 - th, 26, th, 6);
  ctx.fill();
  ctx.fillStyle = '#fff3d6';
  ctx.fillRect(colX + 32, 570 + 120 - th - 4, 42, 8);
  ctx.fillStyle = CREAM;
  ctx.fillText(`${Math.round(plane.throttle * 100)}%`, colX + 40, 706);
  // Flaps indicator: four stages, filled as they come out.
  ctx.fillStyle = CREAM;
  ctx.fillText('FLAPS', colX + 90, 560);
  for (let s = 0; s < 4; s += 1) {
    ctx.fillStyle = s === 0 ? 'rgba(255,255,255,0.15)' : (plane.flaps >= s ? AMBER : 'rgba(255,255,255,0.15)');
    roundRect(ctx, colX + 90, 570 + s * 30, 52, 22, 4);
    ctx.fill();
  }
  ctx.fillStyle = CREAM;
  ctx.fillText(`${plane.flaps} / 3`, colX + 90, 706);
  // Gear lights: three green when down, amber when up. Drawn below the
  // on-screen button row (buttons end at y 756), not through it.
  ctx.fillStyle = plane.gear ? GREEN : '#ff9d5c';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillText(plane.gear ? '● ● ●  GEAR DOWN' : '○ ○ ○  GEAR UP', colX, 776);
  // Warning lights: drawn ABOVE the fuel column (y 544), never at y 762 —
  // the on-screen button row spans y 716–756 and the WIND text used to
  // touch the CHASE button's lower edge.
  if (flight.gearWarn) {
    ctx.globalAlpha = 0.55 + 0.45 * Math.sin(view.time * 8);
    ctx.fillStyle = '#ffb020';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillText('⚠ GEAR', colX, 544);
    ctx.globalAlpha = 1;
  } else if (flight.windEnabled && Math.abs(flight.wind) > 0.5) {
    ctx.fillStyle = '#9fd8ff';
    ctx.font = 'bold 14px system-ui, sans-serif';
    const dir = flight.wind > 0 ? '→' : '←';
    const wSpeed = Math.round(Math.abs(flight.wind) * (metric ? 3.6 : 1.94));
    ctx.fillText(`WIND ${dir} ${wSpeed} ${metric ? 'km/h' : 'kt'}`, colX, 544);
  }
  // Score readouts, one line above the dials.
  ctx.textAlign = 'center';
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 18px system-ui, sans-serif';
  if (flight.mode === 'free') {
    ctx.fillText(`SCORE ${flight.score}   ·   LANDINGS ${flight.landings}   ·   LANDMARKS ${flight.landmarksVisited.length}/5   ·   TIME ${fmtTime(flight.time)}`, 640, 534);
  } else {
    ctx.fillText(`SCORE ${flight.score}   ·   RINGS ${flight.ringsHit}/${flight.course.rings.length}   ·   TIME ${fmtTime(flight.time)}`, 640, 534);
  }
  // Stall warning across the windshield, too.
  if (plane.stalled) {
    ctx.globalAlpha = 0.55 + 0.45 * Math.sin(view.time * 12);
    ctx.fillStyle = '#ff3b30';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('⚠ STALL — NOSE DOWN, FULL POWER', VIEW_W / 2, 240);
    ctx.globalAlpha = 1;
  }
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
  // Light scrim only: the world behind the menu is the postcard now, and
  // the old 0.42 dimming turned the sea and sky almost black.
  ctx.fillStyle = 'rgba(8, 14, 26, 0.08)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = CREAM;
  ctx.font = 'bold 84px system-ui, sans-serif';
  ctx.shadowColor = 'rgba(255, 90, 78, 0.8)';
  ctx.shadowBlur = 26;
  ctx.fillText('CORAL RUN', 640, 150);
  ctx.shadowBlur = 0;
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.shadowColor = 'rgba(8, 14, 26, 0.8)';
  ctx.shadowBlur = 6;
  ctx.fillText('—  I S L A N D   H O P P E R  —', 640, 192);
  ctx.shadowBlur = 0;
  // Mode toggle: fly a course, or explore in Free Flight.
  const mode = view.settings ? view.settings.mode : 'course';
  const modeBtns = [
    { id: 'mode:course', label: 'FLY A COURSE', x: 430, on: mode === 'course' },
    { id: 'mode:free', label: 'FREE FLIGHT', x: 650, on: mode === 'free' },
  ];
  for (let i = 0; i < modeBtns.length; i += 1) {
    const b = modeBtns[i];
    ctx.fillStyle = b.on ? AMBER : 'rgba(8, 16, 28, 0.72)';
    roundRect(ctx, b.x, 210, 200, 40, 10);
    ctx.fill();
    ctx.strokeStyle = b.on ? '#fff' : 'rgba(255, 210, 122, 0.35)';
    ctx.lineWidth = b.on ? 3 : 1.5;
    ctx.stroke();
    ctx.fillStyle = b.on ? '#0d1117' : CREAM;
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.fillText(b.label, b.x + 100, 236);
    view.buttons.push({ id: b.id, x: b.x, y: 210, w: 200, h: 40 });
  }
  // Course cards: pick one of five, each with its own best score.
  const courses = ['hopper', 'ridge', 'storm', 'night', 'volcano'];
  const selected = view.settings ? view.settings.course : 'hopper';
  for (let i = 0; i < courses.length; i += 1) {
    const def = COURSES[courses[i]];
    const x = 68 + i * 232;
    const y = 266;
    const hot = selected === courses[i];
    ctx.fillStyle = hot ? 'rgba(40, 52, 74, 0.92)' : 'rgba(8, 16, 28, 0.72)';
    roundRect(ctx, x, y, 216, 118, 12);
    ctx.fill();
    ctx.strokeStyle = hot ? AMBER : 'rgba(255, 210, 122, 0.35)';
    ctx.lineWidth = hot ? 3 : 1.5;
    ctx.stroke();
    ctx.fillStyle = hot ? AMBER : CREAM;
    ctx.font = 'bold 19px system-ui, sans-serif';
    ctx.fillText(def.name, x + 108, y + 32);
    ctx.fillStyle = CREAM;
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText(def.tag, x + 108, y + 58);
    ctx.fillText(`${def.rings} rings  ·  ${WEATHERS[def.weather].label}`, x + 108, y + 82);
    const best = view.bests ? view.bests[courses[i]] : 0;
    ctx.fillStyle = best > 0 ? GREEN : 'rgba(255, 243, 214, 0.6)';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText(best > 0 ? `BEST  ${best}` : 'NOT FLOWN YET', x + 108, y + 106);
    view.buttons.push({ id: `course:${courses[i]}`, x, y, w: 216, h: 118 });
  }
  // Aircraft picker: the Hopper prop plane or the Seabird seaplane.
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.shadowColor = 'rgba(8, 14, 26, 0.8)';
  ctx.shadowBlur = 5;
  ctx.fillText('AIRCRAFT', 640, 420);
  ctx.shadowBlur = 0;
  const acSelected = view.settings ? view.settings.aircraft : 'hopper';
  const aircrafts = [
    { id: 'hopper', label: '✈  HOPPER', sub: 'Prop plane · fast' },
    { id: 'seabird', label: '🛩  SEABIRD', sub: 'Seaplane · lands on water' },
  ];
  for (let i = 0; i < aircrafts.length; i += 1) {
    const a = aircrafts[i];
    const x = 430 + i * 220;
    const y = 432;
    const hot = acSelected === a.id;
    ctx.fillStyle = hot ? 'rgba(40, 52, 74, 0.92)' : 'rgba(8, 16, 28, 0.72)';
    roundRect(ctx, x, y, 200, 52, 10);
    ctx.fill();
    ctx.strokeStyle = hot ? AMBER : 'rgba(255, 210, 122, 0.35)';
    ctx.lineWidth = hot ? 3 : 1.5;
    ctx.stroke();
    ctx.fillStyle = hot ? AMBER : CREAM;
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.fillText(a.label, x + 100, y + 22);
    ctx.fillStyle = 'rgba(255, 243, 214, 0.75)';
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText(a.sub, x + 100, y + 42);
    view.buttons.push({ id: `aircraft:${a.id}`, x, y, w: 200, h: 52 });
  }
  // Livery picker: four paint jobs for either aircraft.
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.shadowColor = 'rgba(8, 14, 26, 0.8)';
  ctx.shadowBlur = 5;
  ctx.fillText('LIVERY', 640, 516);
  ctx.shadowBlur = 0;
  const livSelected = view.settings ? view.settings.livery : 'coral';
  for (let i = 0; i < LIVERIES.length; i += 1) {
    const liv = LIVERIES[i];
    const x = 370 + i * 140;
    const y = 528;
    const hot = livSelected === liv.id;
    ctx.fillStyle = liv.body;
    roundRect(ctx, x, y, 120, 44, 8);
    ctx.fill();
    ctx.strokeStyle = hot ? '#fff' : 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = hot ? 3 : 1.5;
    ctx.stroke();
    ctx.fillStyle = liv.id === 'pearl' || liv.id === 'sun' ? '#20262e' : '#fff8ea';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillText(liv.name, x + 60, y + 28);
    view.buttons.push({ id: `livery:${liv.id}`, x, y, w: 120, h: 44 });
  }
  bigButton(ctx, view, 'fly', '✈  FLY', 430, 600, 200, 60);
  bigButton(ctx, view, 'settings', '⚙ SETTINGS', 650, 600, 200, 60);
  ctx.fillStyle = 'rgba(255, 243, 214, 0.9)';
  ctx.font = '15px system-ui, sans-serif';
  ctx.shadowColor = 'rgba(8, 14, 26, 0.85)';
  ctx.shadowBlur = 5;
  ctx.fillText('← → steer  ·  ↑ ↓ pitch  ·  Shift throttle  ·  G gear  ·  F flaps  ·  T/Y trim  ·  C camera  ·  P pause', 640, 700);
  ctx.fillText(
    mode === 'free'
      ? 'Free flight: no rings, no timer — explore, land at any airport to refuel'
      : 'Fly the checklist, taxi out, and land her home — or press ENTER',
    640,
    728,
  );
  ctx.shadowBlur = 0;
}

/** Pre-flight checklist: five items the pilot ticks off before engine start. */
const CHECK_ITEMS = [
  { id: 'fuel', label: 'Fuel — quantity checked', detail: 'Full tanks · enough for the course + reserve' },
  { id: 'flaps', label: 'Flaps — set for takeoff', detail: 'Flaps 0 · clean for the takeoff roll' },
  { id: 'trim', label: 'Trim — set for takeoff', detail: 'Trim 0 · neutral' },
  { id: 'lights', label: 'Lights — on', detail: 'Nav + beacon on for the flight' },
  { id: 'radio', label: 'Radio — set', detail: 'Tower 118.1 · callsign Coral 27' },
];

function drawChecklist(ctx, view) {
  ctx.fillStyle = 'rgba(8, 14, 26, 0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  chip(ctx, 290, 100, 700, 590);
  ctx.textAlign = 'center';
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.fillText('PRE-FLIGHT CHECKLIST', 640, 160);
  ctx.fillStyle = CREAM;
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText('Walk around her, then tick every item. No shortcuts — pilots do this for real.', 640, 192);
  const checks = view.checklist || {};
  for (let i = 0; i < CHECK_ITEMS.length; i += 1) {
    const item = CHECK_ITEMS[i];
    const y = 226 + i * 64;
    const on = checks[item.id] === true;
    ctx.fillStyle = on ? GREEN : 'rgba(255,255,255,0.15)';
    roundRect(ctx, 330, y, 30, 30, 6);
    ctx.fill();
    if (on) {
      ctx.strokeStyle = '#0d1117';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(336, y + 15);
      ctx.lineTo(343, y + 22);
      ctx.lineTo(354, y + 8);
      ctx.stroke();
    }
    ctx.fillStyle = on ? CREAM : 'rgba(255, 243, 214, 0.75)';
    ctx.font = 'bold 19px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(item.label, 380, y + 14);
    ctx.fillStyle = 'rgba(255, 243, 214, 0.65)';
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText(item.detail, 380, y + 34);
    view.buttons.push({ id: `check:${item.id}`, x: 320, y: y - 6, w: 640, h: 44 });
  }
  if (view.allChecked) {
    bigButton(ctx, view, 'engineStart', '▶  START ENGINE', 490, 566, 300, 56);
  } else {
    ctx.fillStyle = 'rgba(255, 243, 214, 0.5)';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Tick every item to start the engine', 640, 600);
  }
  ctx.fillStyle = 'rgba(255, 243, 214, 0.85)';
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText('← back to title', 640, 664);
  view.buttons.push({ id: 'checklistBack', x: 580, y: 644, w: 120, h: 30 });
}

/** Human-readable key name for a binding. */
export function prettyKey(code) {
  if (!code) return '—';
  const map = {
    ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓',
    ShiftLeft: 'Shift', ShiftRight: 'Shift', ControlLeft: 'Ctrl', ControlRight: 'Ctrl',
    AltLeft: 'Alt', AltRight: 'Alt', Space: 'Space', Equal: '=', Minus: '-',
    Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'",
  };
  if (map[code]) return map[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return code;
}

const SETTING_TABS = [
  { id: 'audio', label: 'Audio' },
  { id: 'graphics', label: 'Graphics' },
  { id: 'controls', label: 'Controls' },
  { id: 'gameplay', label: 'Gameplay' },
  { id: 'keys', label: 'Keys' },
];

function settingsRowLabel(ctx, label, y) {
  ctx.fillStyle = CREAM;
  ctx.font = '17px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, 250, y + 6);
}

function sliderRow(ctx, view, y, id, label, value, min, max, step, fmt) {
  settingsRowLabel(ctx, label, y);
  const x = 700;
  const w = 300;
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  roundRect(ctx, x, y - 6, w, 12, 6);
  ctx.fill();
  const frac = (value - min) / (max - min);
  ctx.fillStyle = AMBER;
  roundRect(ctx, x, y - 6, Math.max(8, w * frac), 12, 6);
  ctx.fill();
  ctx.fillStyle = CREAM;
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(fmt(value), x + w + 14, y + 6);
  view.buttons.push({ kind: 'slider', id, x, y: y - 14, w, h: 28, min, max, step, value });
}

function toggleRow(ctx, view, y, id, label, on) {
  settingsRowLabel(ctx, label, y);
  const x = 950;
  ctx.fillStyle = on ? GREEN : 'rgba(255,255,255,0.18)';
  roundRect(ctx, x, y - 12, 60, 26, 13);
  ctx.fill();
  ctx.fillStyle = '#0d1117';
  ctx.beginPath();
  ctx.arc(x + (on ? 44 : 16), y + 1, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = CREAM;
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(on ? 'ON' : 'OFF', x + 70, y + 6);
  view.buttons.push({ kind: 'toggle', id, x, y: y - 14, w: 60, h: 30 });
}

function choiceRow(ctx, view, y, id, label, options, value) {
  settingsRowLabel(ctx, label, y);
  let x = 700;
  for (let i = 0; i < options.length; i += 1) {
    const opt = options[i];
    const w = 34 + opt.label.length * 9;
    const hot = value === opt.v;
    ctx.fillStyle = hot ? AMBER : 'rgba(255,255,255,0.12)';
    roundRect(ctx, x, y - 14, w, 28, 8);
    ctx.fill();
    ctx.fillStyle = hot ? '#0d1117' : CREAM;
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(opt.label, x + w / 2, y + 5);
    view.buttons.push({ kind: 'choice', id: `${id}:${opt.v}`, x, y: y - 14, w, h: 28 });
    x += w + 10;
  }
}

function bindingRow(ctx, view, y, action, capturing) {
  settingsRowLabel(ctx, BINDING_LABELS[action] || action, y);
  const code = view.settings.bindings[action];
  const hot = capturing === action;
  ctx.fillStyle = hot ? '#ff5a4e' : 'rgba(255,255,255,0.12)';
  roundRect(ctx, 900, y - 14, 110, 28, 8);
  ctx.fill();
  ctx.fillStyle = hot ? '#fff' : CREAM;
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(hot ? 'PRESS A KEY…' : prettyKey(code), 955, y + 5);
  view.buttons.push({ kind: 'binding', id: `bind:${action}`, x: 900, y: y - 14, w: 110, h: 28 });
}

/** The full settings screen: tabs of sliders, toggles, choices and remaps. */
function drawSettings(ctx, view) {
  const s = view.settings;
  ctx.fillStyle = 'rgba(8, 14, 26, 0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  chip(ctx, 210, 80, 860, 650);
  ctx.textAlign = 'center';
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 32px system-ui, sans-serif';
  ctx.fillText('SETTINGS', 640, 132);
  // Tabs.
  const tab = view.settingsTab || 'audio';
  for (let i = 0; i < SETTING_TABS.length; i += 1) {
    const t = SETTING_TABS[i];
    const x = 250 + i * 164;
    const hot = tab === t.id;
    ctx.fillStyle = hot ? AMBER : 'rgba(255,255,255,0.12)';
    roundRect(ctx, x, 152, 150, 34, 8);
    ctx.fill();
    ctx.fillStyle = hot ? '#0d1117' : CREAM;
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText(t.label, x + 75, 175);
    view.buttons.push({ kind: 'tab', id: `tab:${t.id}`, x, y: 152, w: 150, h: 34 });
  }
  const rowH = tab === 'keys' ? 38 : 46;
  let y = 226;
  if (tab === 'audio') {
    sliderRow(ctx, view, y, 'volume', 'Master volume', s.volume, 0, 100, 5, (v) => `${Math.round(v)}%`);
    y += rowH;
    toggleRow(ctx, view, y, 'engineSound', 'Engine sound', s.engineSound);
    y += rowH;
    toggleRow(ctx, view, y, 'sfx', 'Sound effects (chimes, warnings)', s.sfx);
    y += rowH;
    toggleRow(ctx, view, y, 'muted', 'Mute everything', s.muted);
    y += rowH;
    ctx.fillStyle = 'rgba(255, 243, 214, 0.65)';
    ctx.font = '15px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('M also toggles mute in flight. Engine pitch follows RPM.', 250, y + 10);
  } else if (tab === 'graphics') {
    choiceRow(ctx, view, y, 'quality', 'Graphics quality', [
      { v: 'low', label: 'Low' }, { v: 'medium', label: 'Medium' }, { v: 'high', label: 'High' },
    ], s.quality);
    y += rowH;
    toggleRow(ctx, view, y, 'vignette', 'Vignette (darkened corners)', s.vignette);
    y += rowH;
    toggleRow(ctx, view, y, 'shake', 'Screen shake (stall, touchdown)', s.shake);
    y += rowH;
    ctx.fillStyle = 'rgba(255, 243, 214, 0.65)';
    ctx.font = '15px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Low thins the clouds and rain; High adds glitter and smoke.', 250, y + 10);
  } else if (tab === 'controls') {
    sliderRow(ctx, view, y, 'steerSens', 'Steer sensitivity', s.steerSens, 0.5, 2, 0.1, (v) => v.toFixed(1));
    y += rowH;
    sliderRow(ctx, view, y, 'pitchSens', 'Pitch sensitivity', s.pitchSens, 0.5, 2, 0.1, (v) => v.toFixed(1));
    y += rowH;
    toggleRow(ctx, view, y, 'invertPitch', 'Invert pitch (pull = descend)', s.invertPitch);
    y += rowH;
    toggleRow(ctx, view, y, 'showButtons', 'On-screen buttons (mouse play)', s.showButtons);
    y += rowH;
    ctx.fillStyle = 'rgba(255, 243, 214, 0.65)';
    ctx.font = '15px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('A / D and W / S always work as alternates. Remap keys under the Keys tab.', 250, y + 10);
  } else if (tab === 'gameplay') {
    choiceRow(ctx, view, y, 'difficulty', 'Difficulty', [
      { v: 'easy', label: 'Easy' }, { v: 'normal', label: 'Normal' }, { v: 'hard', label: 'Hard' },
    ], s.difficulty);
    y += rowH;
    toggleRow(ctx, view, y, 'wind', 'Wind (gusts + crosswind landings)', s.wind);
    y += rowH;
    choiceRow(ctx, view, y, 'defaultCamera', 'Default camera', [
      { v: 'chase', label: 'Chase' }, { v: 'cockpit', label: 'Cockpit' },
    ], s.defaultCamera);
    y += rowH;
    toggleRow(ctx, view, y, 'hudFuel', 'HUD fuel + throttle bars', s.hudFuel);
    y += rowH;
    toggleRow(ctx, view, y, 'hudCompass', 'Cockpit compass tape', s.hudCompass);
    y += rowH;
    choiceRow(ctx, view, y, 'units', 'Units', [
      { v: 'imperial', label: 'ft · kt' }, { v: 'metric', label: 'm · km/h' },
    ], s.units);
  } else if (tab === 'keys') {
    const actions = ['steerLeft', 'steerRight', 'pitchUp', 'pitchDown', 'thrUp', 'thrDown', 'gear', 'camera', 'pause', 'flaps', 'trimUp', 'trimDown'];
    for (let i = 0; i < actions.length; i += 1) {
      bindingRow(ctx, view, y, actions[i], view.capturing);
      y += rowH;
    }
    ctx.fillStyle = 'rgba(255, 243, 214, 0.65)';
    ctx.font = '15px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Click a key, then press the new one. A key already in use swaps with it. Esc cancels.', 250, y + 8);
  }
  bigButton(ctx, view, 'settingsReset', 'RESET TO DEFAULTS', 330, 664, 260, 44);
  bigButton(ctx, view, 'settingsBack', 'DONE', 690, 664, 180, 44);
}

function drawPause(ctx, view) {
  ctx.fillStyle = 'rgba(8, 14, 26, 0.6)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = CREAM;
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.fillText('PAUSED', 640, 280);
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText('Take a breath. The islands will wait.', 640, 322);
  bigButton(ctx, view, 'resume', 'RESUME', 520, 360, 240, 56);
  bigButton(ctx, view, 'restart', 'RESTART FLIGHT', 520, 432, 240, 56);
  bigButton(ctx, view, 'pauseSettings', 'SETTINGS', 520, 504, 240, 56);
  if (view.flight.mode === 'free') {
    bigButton(ctx, view, 'endFlight', 'END FLIGHT', 520, 576, 240, 56);
    bigButton(ctx, view, 'quit', 'QUIT TO TITLE', 520, 648, 240, 56);
  } else {
    bigButton(ctx, view, 'quit', 'QUIT TO TITLE', 520, 576, 240, 56);
  }
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255, 243, 214, 0.85)';
  ctx.fillText('P or Esc to resume', 640, 724);
}

function drawResults(ctx, view) {
  const flight = view.flight;
  const free = flight.mode === 'free';
  const won = flight.phase === 'landed' || flight.phase === 'finished';
  ctx.fillStyle = 'rgba(8, 14, 26, 0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = won ? GREEN : '#ff6b5e';
  ctx.font = 'bold 54px system-ui, sans-serif';
  ctx.fillText(
    won ? (free ? 'FLIGHT LOGGED' : 'MISSION COMPLETE') : flight.crashReason.toUpperCase(),
    640,
    178,
  );
  ctx.fillStyle = CREAM;
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText(
    won
      ? free
        ? 'End of the chart — the islands are logged, the tanks are full, the logbook is warm.'
        : flight.waterLanding
          ? 'Set down on the water off the islands. The Seabird floats.'
          : `Wheels down on runway ${flight.course.endRunway.number} at ${flight.course.endAirport}. The island hopper is home.`
      : 'The flight is over — but the islands are still out there.',
    640,
    216,
  );
  chip(ctx, 300, 248, 680, 352);
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(free ? 'FLIGHT LOG' : 'FLIGHT LOG', 490, 282);
  ctx.fillText(free ? 'LANDMARKS' : 'RING SPLITS', 820, 282);
  ctx.fillStyle = CREAM;
  ctx.font = '19px system-ui, sans-serif';
  ctx.textAlign = 'left';
  if (free) {
    ctx.fillText(`Flight time ....... ${fmtTime(flight.time)}`, 340, 320);
    ctx.fillText(`Landings .......... ${flight.landings}`, 340, 350);
    ctx.fillText(`Landmarks ......... ${flight.landmarksVisited.length} / 5`, 340, 380);
    ctx.fillText(`Landing points .... ${flight.landings * 150}`, 340, 410);
  } else {
    ctx.fillText(`Rings flown ......... ${flight.ringsHit} / ${flight.course.rings.length}`, 340, 320);
    ctx.fillText(`Ring points ......... ${flight.ringsHit * 100}`, 340, 350);
    if (won) {
      ctx.fillText(`${flight.waterLanding ? 'Water landing ....' : 'Landing bonus .....'} ${flight.waterLanding ? 150 : 250}`, 340, 380);
      ctx.fillText(`Time bonus ........ ${flight.timeBonus}`, 340, 410);
      ctx.fillStyle = flight.landingRating === 'PERFECT' ? GREEN : flight.landingRating === 'SMOOTH' ? AMBER : '#ff9d5c';
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.fillText(`LANDING: ${flight.landingRating}`, 340, 448);
    } else {
      ctx.fillText(`Rings missed ...... ${flight.ringsMissed}`, 340, 380);
      ctx.fillText(`Flight time ....... ${fmtTime(flight.time)}`, 340, 410);
    }
  }
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText(`SCORE  ${flight.score}`, 340, 490);
  ctx.fillStyle = CREAM;
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText(free ? `Free flight best  ${view.best}` : `Course best  ${view.best}`, 340, 524);
  // Right column: ring splits, or the landmark log in Free Flight.
  if (free) {
    const marks = flight.course.landmarks;
    for (let i = 0; i < marks.length; i += 1) {
      const seen = flight.landmarksVisited.indexOf(marks[i].id) >= 0;
      ctx.fillStyle = seen ? GREEN : 'rgba(255, 243, 214, 0.5)';
      ctx.font = '16px system-ui, sans-serif';
      ctx.fillText(`${seen ? '✓' : '·'}  ${marks[i].label}`, 660, 320 + i * 30);
    }
  } else {
    const splits = flight.ringTimes;
    for (let i = 0; i < splits.length; i += 1) {
      const split = splits[i];
      const col = i < 5 ? 0 : 1;
      const row = i % 5;
      const x = 660 + col * 170;
      const y = 320 + row * 30;
      ctx.fillStyle = split.hit ? GREEN : '#ff6b5e';
      ctx.font = '16px system-ui, sans-serif';
      ctx.fillText(`R${split.n}  ${fmtTime(split.t)}  ${split.hit ? '✓' : '✗'}`, x, y);
    }
    if (splits.length === 0) {
      ctx.fillStyle = 'rgba(255, 243, 214, 0.6)';
      ctx.font = '16px system-ui, sans-serif';
      ctx.fillText('No rings reached.', 660, 320);
    }
  }
  ctx.textAlign = 'center';
  if (flight.score >= view.best && flight.score > 0) {
    ctx.fillStyle = GREEN;
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText('★ NEW BEST SCORE ★', 640, 632);
  } else {
    ctx.fillStyle = CREAM;
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillText(`Best score on this course  ${view.best}`, 640, 632);
  }
  bigButton(ctx, view, 'again', 'FLY AGAIN', 430, 656, 200, 56);
  if (won && !view.engineOff) {
    bigButton(ctx, view, 'shutdown', 'SHUTDOWN', 650, 656, 200, 56);
  } else if (won) {
    ctx.fillStyle = GREEN;
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillText('ENGINE OFF — FLIGHT COMPLETE', 750, 690);
  }
  ctx.fillStyle = 'rgba(255, 243, 214, 0.85)';
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText('or press R', 640, 748);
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
    // No vignette on the title: it darkened the corners of the postcard.
    const vg = view.vignette;
    view.vignette = false;
    drawWorld(ctx, view);
    view.vignette = vg;
    // A plane flying across the bright sky, upper left, clear of the title
    // text: the title scene used to show no aircraft at all.
    drawPlane(ctx, view, { x: 190, y: 110, scale: 0.62, bank: 14, flying: true });
    drawTitle(ctx, view);
    return;
  }
  if (view.screen === 'checklist') {
    drawWorld(ctx, view);
    drawChecklist(ctx, view);
    return;
  }
  if (view.screen === 'settings') {
    drawWorld(ctx, view);
    drawSettings(ctx, view);
    return;
  }
  if (view.camera === 'cockpit') {
    drawCockpit(ctx, view);
  } else {
    drawWorld(ctx, view);
    drawPlane(ctx, view);
    drawHUD(ctx, view);
  }
  if (view.settings && view.settings.showButtons) drawButtons(ctx, view, null);
  if (view.screen === 'pause') drawPause(ctx, view);
  if (view.screen === 'over' || view.screen === 'win') drawResults(ctx, view);
}

export { drawCockpit, drawTitle, drawPause, drawResults, drawChecklist, drawSettings };
