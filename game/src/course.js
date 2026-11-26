// The courses of Coral Run: three seeded island chains the plane flies over.
// Units are metres: x is lateral (0 is the runway centreline), z is distance
// along the course, y is altitude. The sea is at y = 0; islands rise above it.
import { mulberry32, range, int, shuffle, clamp } from './rng.js';

/** The five selectable courses. Same seed, same course, every time. */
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
    hillMin: 90, hillMax: 130, ringYBoost: 80, climbWalk: true, climbMin: 180,
  },
  storm: {
    id: 'storm', name: 'Storm Run', tag: 'Wind + rain · 8 rings',
    rings: 8, length: 6000, ringGap: 700, weather: 'storm', windBase: 8,
    parTime: 260, islandCount: 14, cloudCount: 40, boatCount: 6,
    hillMin: 45, hillMax: 115, ringYBoost: 0,
  },
  night: {
    id: 'night', name: 'Night Run', tag: 'Night · 8 rings',
    rings: 8, length: 6000, ringGap: 700, weather: 'night', windBase: 2,
    parTime: 250, islandCount: 14, cloudCount: 18, boatCount: 6,
    hillMin: 45, hillMax: 115, ringYBoost: 0,
  },
  volcano: {
    id: 'volcano', name: 'Volcano Pass', tag: 'Volcano slalom · 10 rings',
    rings: 10, length: 8000, ringGap: 720, weather: 'ash', windBase: 4,
    parTime: 330, islandCount: 16, cloudCount: 34, boatCount: 5,
    hillMin: 110, hillMax: 160, ringYBoost: 120, climbWalk: true, climbMin: 200,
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
  night: {
    label: 'Night', sun: false, rain: false, moon: true, stars: true,
    sky: ['#04081a', '#0b1830', '#16294a', '#23405f'],
    cloud: '#4a5a75', sea: ['#0a2436', '#081a2c', '#050f1c'],
  },
  ash: {
    label: 'Ash Haze', sun: true, rain: false, cloudAlpha: 0.5,
    sky: ['#160d0b', '#4a2418', '#c25a28', '#ff9a3d'],
    cloud: '#6e4f42', sea: ['#1d6a66', '#0f4a4a', '#071e33'],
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
  if (def.climbWalk) {
    // Climbing rings walk in a smooth climb: each next ring is at most
    // 90 m above the last, so the climb between rings is always flyable.
    // The walk stops before the last four rings, which already descend
    // toward the runway, and never dips below climbMin: with hills capped
    // below it, the plane always clears the terrain by 40+ m.
    let y = 260;
    for (let i = 2; i < n - 4; i += 1) {
      y = clamp(y + range(rand, -70, 90), def.climbMin || 180, 460 + def.ringYBoost);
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
  } else if (def.id === 'volcano') {
    // Two smoking volcanoes straddling the slalom: the rings thread between them.
    const v1 = islands[6];
    v1.x = 210;
    v1.h = 210;
    v1.rx = 380;
    v1.volcano = true;
    const v2 = islands[9];
    v2.x = -260;
    v2.h = 180;
    v2.rx = 340;
    v2.volcano = true;
  } else {
    // One volcanic island with a smoke wisp, right of the course mid-way.
    const volcano = islands[6];
    volcano.x = 210;
    volcano.h = 150;
    volcano.rx = 380;
    volcano.volcano = true;
  }
  // The coastal town sits on an island mid-course, right of the path.
  const townIsland = islands[10];
  townIsland.x = 180;
  townIsland.town = true;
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

  const airportNames = {
    hopper: ['Bandara Karang', 'Bandara Lumba', 'Bandara Nusa'],
    ridge: ['Bandara Senja', 'Bandara Awan', 'Bandara Puncak'],
    storm: ['Bandara Badai', 'Bandara Hujan', 'Bandara Ombak'],
    night: ['Bandara Bulan', 'Bandara Bintang', 'Bandara Malam'],
    volcano: ['Bandara Abu', 'Bandara Kawah', 'Bandara Lava'],
  }[def.id] || ['Bandara Karang', 'Bandara Lumba', 'Bandara Nusa'];
  const midX = Math.round(range(rand, -320, 320));
  const midZ = Math.round(def.length / 2);
  const startRunway = { z0: 0, z1: 320, halfWidth: 30, number: '09' };
  const endRunway = { z0: def.length - 150, z1: def.length + 300, halfWidth: 30, number: '09' };
  const midRunway = { z0: midZ - 150, z1: midZ + 150, halfWidth: 26, number: '27' };
  const airports = [
    { name: airportNames[0], x: 0, ...startRunway },
    { name: airportNames[1], x: midX, ...midRunway },
    { name: airportNames[2], x: 0, ...endRunway },
  ];
  // The fishing fleet anchors near the course at 80% of the way out,
  // clear of the coastal town so the two landmarks stay distinct.
  const fleetZ = Math.round(def.length * 0.8);
  boats[0].x = 100;
  boats[0].z = fleetZ;
  if (boats[1]) {
    boats[1].x = 170;
    boats[1].z = fleetZ + 70;
  }
  const landmarks = [
    { id: 'lighthouse', label: 'Lighthouse', x: -260, y: 40, z: 950 },
    { id: 'bridge', label: 'Suspension Bridge', x: 0, y: 30, z: midZ },
    { id: 'town', label: 'Coastal Town', x: townIsland.x, y: 40, z: townIsland.z },
    { id: 'volcano', label: 'Volcano', x: 210, y: islands[6].h + 60, z: islands[6].z },
    { id: 'fleet', label: 'Fishing Fleet', x: 120, y: 10, z: fleetZ },
  ];

  const course = {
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
    landmarks,
    airports,
    lighthouse: { x: -260, z: 950 },
    startRunway,
    endRunway,
    startAirport: airportNames[0],
    endAirport: airportNames[2],
    windsock: { x: 48, z: 140 },
  };
  // No ring may sit inside a hill: raise any ring that a seeded island
  // grew under to 40 m above the terrain at its position.
  for (let i = 0; i < course.rings.length; i += 1) {
    const ring = course.rings[i];
    const floor = terrainHeight(course, ring.x, ring.z) + 40;
    if (ring.y < floor) ring.y = Math.round(floor);
  }
  return course;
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

/** True when the point is over a runway strip: 'start', 'mid' or 'end'. */
export function overRunway(course, x, z) {
  for (let i = 0; i < course.airports.length; i += 1) {
    const a = course.airports[i];
    if (Math.abs(x - a.x) < a.halfWidth && z >= a.z0 && z <= a.z1) {
      return i === 0 ? 'start' : i === 1 ? 'mid' : 'end';
    }
  }
  return null;
}
