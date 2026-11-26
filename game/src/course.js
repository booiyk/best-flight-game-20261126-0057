// The courses of Coral Run: three seeded island chains the plane flies over.
// Units are metres: x is lateral (0 is the runway centreline), z is distance
// along the course, y is altitude. The sea is at y = 0; islands rise above it.
import { mulberry32, range, int, shuffle, clamp } from './rng.js';

/** The three selectable courses. Same seed, same course, every time. */
export const COURSES = {
  hopper: {
    id: 'hopper', name: 'Island Hopper', tag: 'Golden hour · 8 rings',
    rings: 8, length: 6000, ringGap: 700, weather: 'golden', windBase: 0,
    parTime: 240, islandCount: 14, cloudCount: 26, boatCount: 6,
    hillMin: 45, hillMax: 115, ringYBoost: 0,
  },
  ridge: {
    id: 'ridge', name: 'Sunset Ridge', tag: 'Mountains · 10 rings',
    rings: 10, length: 8000, ringGap: 720, weather: 'sunset', windBase: 3,
    parTime: 320, islandCount: 16, cloudCount: 30, boatCount: 5,
    hillMin: 90, hillMax: 130, ringYBoost: 80,
  },
  storm: {
    id: 'storm', name: 'Storm Run', tag: 'Wind + rain · 8 rings',
    rings: 8, length: 6000, ringGap: 700, weather: 'storm', windBase: 8,
    parTime: 260, islandCount: 14, cloudCount: 40, boatCount: 6,
    hillMin: 45, hillMax: 115, ringYBoost: 0,
  },
};

/** Sky, sea and cloud palettes per weather. */
export const WEATHERS = {
  golden: {
    label: 'Clear', sun: true, rain: false,
    sky: ['#2e3a6e', '#7a5a8c', '#e8825a', '#ffc978'],
    cloud: '#ffe9d2', sea: ['#2fa8a0', '#17708a', '#0b3d5c'],
  },
  sunset: {
    label: 'Sunset', sun: true, rain: false,
    sky: ['#241a4d', '#6d3a72', '#d95f4b', '#ff9e5e'],
    cloud: '#ffd9c2', sea: ['#2a8a94', '#155e78', '#0a3450'],
  },
  storm: {
    label: 'Storm', sun: false, rain: true,
    sky: ['#1c2733', '#3a4a5c', '#5d6b7a', '#7d8b98'],
    cloud: '#8b98a8', sea: ['#1d6a72', '#11485e', '#0a2a40'],
  },
};

export function courseDef(courseId) {
  return COURSES[courseId] || COURSES.hopper;
}

/** Build the whole course from a seed and a course id. */
export function buildCourse(seed, courseId) {
  const def = courseDef(courseId);
  const rand = mulberry32(seed);
  const rings = [];
  // The last rings sit lower, on the glide path down to the runway, so the
  // course descends toward the landing instead of staying high.
  const n = def.rings;
  for (let i = 0; i < n; i += 1) {
    const tail = i - (n - 4);
    const yMin = (tail < 0 ? 140 : [120, 120, 90, 80][tail]) + def.ringYBoost * 0.5;
    const yMax = (tail < 0 ? 400 : [300, 300, 160, 120][tail]) + def.ringYBoost;
    rings.push({
      x: Math.round(range(rand, -240, 240)),
      y: Math.round(range(rand, yMin, yMax)),
      z: 700 + i * def.ringGap,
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
  if (def.id === 'ridge') {
    // Ridge rings climb in a smooth walk: each next ring is at most 90 m
    // above the last, so the climb between rings is always flyable. The
    // walk stops before the last four rings, which already descend toward
    // the runway, and never dips below 180 m: with hills capped at 130 m
    // the plane always clears the terrain by 50 m.
    let y = 260;
    for (let i = 2; i < n - 4; i += 1) {
      y = clamp(y + range(rand, -70, 90), 180, 460);
      rings[i].y = Math.round(y);
    }
  }

  const islands = [];
  const names = [
    'Pulau Karang', 'Pulau Hijau', 'Pulau Api', 'Pulau Lumba', 'Pulau Sinar',
    'Pulau Ombak', 'Pulau Nusa', 'Pulau Bintang', 'Pulau Kelapa', 'Pulau Biru',
  ];
  const spacing = (def.length - 700) / def.islandCount;
  for (let i = 0; i < def.islandCount; i += 1) {
    const z = 350 + i * spacing + range(rand, -90, 90);
    islands.push({
      name: names[i % names.length],
      x: Math.round(range(rand, -520, 520)),
      z: Math.round(z),
      rx: Math.round(range(rand, 190, 430)),
      rz: Math.round(range(rand, 150, 360)),
      h: Math.round(range(rand, def.hillMin, def.hillMax)),
      palms: int(rand, 2, 7),
      volcano: false,
      mountain: false,
    });
  }
  if (def.id === 'ridge') {
    // One snow-capped mountain peak, well right of the course mid-way: the
    // flight path between the middle rings passes it at a safe distance.
    const peak = islands[8];
    peak.x = -420;
    peak.h = 260;
    peak.rx = 520;
    peak.mountain = true;
  } else {
    // One volcanic island with a smoke wisp, right of the course mid-way.
    const volcano = islands[6];
    volcano.x = 210;
    volcano.h = 150;
    volcano.rx = 380;
    volcano.volcano = true;
  }
  // The lighthouse island guards the start of the course, left of runway.
  islands[1].x = -260;
  islands[1].z = 950;
  islands[1].rx = 300;
  islands[1].h = 70;

  const clouds = [];
  for (let i = 0; i < def.cloudCount; i += 1) {
    clouds.push({
      x: range(rand, -750, 750),
      y: range(rand, 260, 540),
      z: range(rand, 300, def.length),
      s: range(rand, 60, 170),
      drift: range(rand, 2, 7),
    });
  }

  const boats = [];
  // Deal hull colours from one shuffled deck, so no two boats in a row
  // share a colour and the palette stays balanced on every seed.
  const hues = shuffle(rand, ['#f5f0e6', '#e8b04b', '#7ec8d8']);
  for (let i = 0; i < def.boatCount; i += 1) {
    boats.push({
      x: range(rand, -420, 420),
      z: range(rand, 600, def.length - 400),
      speed: range(rand, 2, 5),
      hue: hues[i % hues.length],
    });
  }

  return {
    seed,
    def,
    weather: WEATHERS[def.weather],
    windBase: def.windBase,
    parTime: def.parTime,
    length: def.length,
    rings,
    islands,
    clouds,
    boats,
    lighthouse: { x: -260, z: 950 },
    startRunway: { z0: 0, z1: 320, halfWidth: 30, number: '09' },
    endRunway: { z0: def.length - 150, z1: def.length + 300, halfWidth: 30, number: '09' },
    startAirport: def.id === 'hopper' ? 'Bandara Karang' : def.id === 'ridge' ? 'Bandara Senja' : 'Bandara Badai',
    endAirport: def.id === 'hopper' ? 'Bandara Nusa' : def.id === 'ridge' ? 'Bandara Puncak' : 'Bandara Ombak',
    windsock: { x: 48, z: 140 },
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
