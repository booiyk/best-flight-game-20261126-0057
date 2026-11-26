// The course of Coral Run: a seeded island chain the plane flies over.
// Units are metres: x is lateral (0 is the runway centreline), z is distance
// along the course, y is altitude. The sea is at y = 0; islands rise above it.
import { mulberry32, range, int, shuffle } from './rng.js';

export const COURSE_LENGTH = 6000;
export const RING_COUNT = 8;

/** Build the whole course from a seed. Same seed, same course, every time. */
export function buildCourse(seed) {
  const rand = mulberry32(seed);
  const rings = [];
  // The last rings sit lower, on the glide path down to runway 27, so the
  // course descends toward the landing instead of staying high.
  const yMin = [140, 140, 140, 140, 120, 120, 90, 80];
  const yMax = [400, 400, 400, 400, 300, 300, 160, 120];
  for (let i = 0; i < RING_COUNT; i += 1) {
    rings.push({
      x: Math.round(range(rand, -240, 240)),
      y: Math.round(range(rand, yMin[i], yMax[i])),
      z: 700 + i * 700,
      r: 55,
      passed: false,
      missed: false,
    });
  }
  // The opening ring sits near the centreline so the first minute feels fair.
  rings[0].x = 40;
  rings[0].y = 200;
  rings[1].x = -120;
  rings[1].y = 260;

  const islands = [];
  const names = [
    'Pulau Karang', 'Pulau Hijau', 'Pulau Api', 'Pulau Lumba', 'Pulau Sinar',
    'Pulau Ombak', 'Pulau Nusa', 'Pulau Bintang', 'Pulau Kelapa', 'Pulau Biru',
  ];
  for (let i = 0; i < 14; i += 1) {
    const z = 350 + i * 410 + range(rand, -90, 90);
    islands.push({
      name: names[i % names.length],
      x: Math.round(range(rand, -520, 520)),
      z: Math.round(z),
      rx: Math.round(range(rand, 190, 430)),
      rz: Math.round(range(rand, 150, 360)),
      h: Math.round(range(rand, 45, 115)),
      palms: int(rand, 2, 7),
      volcano: false,
    });
  }
  // One volcanic island with a smoke wisp, right of the course mid-way.
  const volcano = islands[6];
  volcano.x = 210;
  volcano.h = 150;
  volcano.rx = 380;
  volcano.volcano = true;
  // The lighthouse island guards the start of the course, left of runway.
  islands[1].x = -260;
  islands[1].z = 950;
  islands[1].rx = 300;
  islands[1].h = 70;

  const clouds = [];
  for (let i = 0; i < 26; i += 1) {
    clouds.push({
      x: range(rand, -750, 750),
      y: range(rand, 260, 540),
      z: range(rand, 300, COURSE_LENGTH),
      s: range(rand, 60, 170),
      drift: range(rand, 2, 7),
    });
  }

  const boats = [];
  // Deal hull colours from one shuffled deck, so no two boats in a row
  // share a colour and the palette stays balanced on every seed.
  const hues = shuffle(rand, ['#f5f0e6', '#e8b04b', '#7ec8d8']);
  for (let i = 0; i < 6; i += 1) {
    boats.push({
      x: range(rand, -420, 420),
      z: range(rand, 600, 5600),
      speed: range(rand, 2, 5),
      hue: hues[i % hues.length],
    });
  }

  return {
    seed,
    length: COURSE_LENGTH,
    rings,
    islands,
    clouds,
    boats,
    lighthouse: { x: -260, z: 950 },
    startRunway: { z0: 0, z1: 320, halfWidth: 30 },
    endRunway: { z0: 5850, z1: 6300, halfWidth: 30 },
  };
}

/** Terrain height (metres above the sea) at a point. 0 means open sea. */
export function terrainHeight(course, x, z) {
  let height = 0;
  for (let i = 0; i < course.islands.length; i += 1) {
    const island = course.islands[i];
    const dx = (x - island.x) / island.rx;
    const dz = (z - island.z) / island.rz;
    const d2 = dx * dx + dz * dz;
    if (d2 < 1) {
      const h = island.h * (1 - d2);
      if (h > height) height = h;
    }
  }
  return height;
}

/** True when the point is over a runway strip (start or end). */
export function overRunway(course, x, z) {
  const s = course.startRunway;
  const e = course.endRunway;
  if (Math.abs(x) < s.halfWidth && z >= s.z0 && z <= s.z1) return 'start';
  if (Math.abs(x) < e.halfWidth && z >= e.z0 && z <= e.z1) return 'end';
  return null;
}
