// The flight model of Coral Run: a small prop plane flown like the real
// thing. Thrust fights drag, lift needs airspeed, the controls go heavy
// when slow, flaps and gear cost drag, and below stall speed the wing
// quits. Pure logic, no drawing: render.js draws what this computes, and
// shots.js steers it with an autopilot.
import { clamp, approach, rad } from './rng.js';
import { terrainHeight, overRunway } from './course.js';
import { difficultyTuning } from './settings.js';

export const MAX_ALT = 600;
export const START_FUEL = 100;

// The two aircraft. The Hopper is the original prop plane; the Seabird is
// a seaplane: slower and draggier, but it stalls later, flies steadier,
// and can put down on the water.
export const AIRCRAFT = {
  hopper: {
    id: 'hopper', name: 'Island Hopper', vs: 26, vr: 32, vfe: 45, vne: 85,
    thrust: 24, drag: 0.0038, stallDrop: 28, water: false,
  },
  seabird: {
    id: 'seabird', name: 'Seabird', vs: 21, vr: 27, vfe: 40, vne: 70,
    thrust: 20, drag: 0.0042, stallDrop: 14, water: true,
  },
};

export function aircraftDef(id) {
  return AIRCRAFT[id] || AIRCRAFT.hopper;
}

// V-speeds (m/s): Vs clean, Vr rotation, Vfe max flaps-extended, Vne never-exceed.
export const VS_CLEAN = 26;
export const VR = 32;
export const VFE = 45;
export const VNE = 85;

/** V-speeds for a flap setting and aircraft, in m/s. Flaps lower the stall speed. */
export function vSpeeds(flaps, aircraftId) {
  const a = aircraftDef(aircraftId);
  return { vs: a.vs - flaps * 2.5, vr: a.vr, vfe: a.vfe, vne: a.vne };
}

/** A fresh plane sitting on the apron, engine off. */
export function createPlane(aircraftId) {
  return {
    x: 70,
    y: 0,
    z: -260,
    speed: 0,
    throttle: 0,
    pitch: 0,
    bank: 0,
    heading: 90,
    fuel: START_FUEL,
    gear: true,
    ground: true,
    vspeed: 0,
    rpm: 0,
    flaps: 0,
    trim: 0,
    stalled: false,
    engineRunning: false,
    starting: false,
    startTimer: 0,
    aircraft: aircraftId || 'hopper',
  };
}

/**
 * A fresh flight: plane, score, timer and the course it flies.
 * `opts` is { difficulty, windEnabled, skipProcedures, aircraft, mode }:
 * difficulty scales fuel burn, ring time bonus and wind; skipProcedures
 * starts on the runway with the engine running (for the staged ?shot=
 * scenes); mode 'free' flies the course world with no rings and no
 * timer — land at any airport to refuel, visit landmarks, end when the
 * pilot says so or the chart runs out.
 */
export function createFlight(course, opts) {
  const tuning = difficultyTuning(opts && opts.difficulty ? opts.difficulty : 'normal');
  const aircraftId = (opts && opts.aircraft) || 'hopper';
  const mode = (opts && opts.mode) || 'course';
  if (mode === 'free') course.rings = [];
  const flight = {
    course,
    plane: createPlane(aircraftId),
    aircraft: aircraftId,
    mode,
    score: 0,
    ringsHit: 0,
    ringsMissed: 0,
    time: 0,
    flying: false,
    phase: 'ground',
    stage: 'preflight',
    crashReason: '',
    timeBonus: 0,
    fuelWarned: false,
    gearWarn: false,
    events: [],
    difficulty: (opts && opts.difficulty) || 'normal',
    tuning,
    windEnabled: !opts || opts.windEnabled !== false,
    wind: 0,
    ringTimes: [],
    landingRating: '',
    landings: 0,
    landmarksVisited: [],
    freeScore: 0,
    waterLanding: false,
  };
  if (opts && opts.skipProcedures) {
    flight.plane.x = 0;
    flight.plane.z = 0;
    flight.plane.throttle = 0.55;
    flight.plane.rpm = 700;
    flight.plane.engineRunning = true;
    flight.stage = 'takeoff';
  }
  return flight;
}

/** Change procedure stage and announce it through the events list. */
function setStage(flight, stage, events) {
  if (flight.stage === stage) return;
  flight.stage = stage;
  events.push(`stage:${stage}`);
}

/** Landing quality from the touchdown itself: sink rate, speed, centreline. */
function rateLanding(plane) {
  const sink = -plane.vspeed;
  const off = Math.abs(plane.x);
  if (sink < 3.5 && plane.speed < 42 && off < 10) return 'PERFECT';
  if (sink < 5.5 && plane.speed < 48 && off < 18) return 'SMOOTH';
  return 'FIRM';
}

/**
 * Advance the flight one step. `ctl` is { steer (-1..1), pitch (-1..1),
 * throttle (-1..1 per second, applied as a delta) }. Returns the events
 * that happened this step: 'takeoff', 'ring', 'miss', 'landed', 'crashed',
 * 'splash', 'fuelout', 'engine', 'stage:<name>'. `dt` is seconds.
 */
export function stepFlight(flight, ctl, dt) {
  const plane = flight.plane;
  const events = [];
  flight.events = events;
  const craft = aircraftDef(flight.aircraft);
  const speeds = vSpeeds(plane.flaps, flight.aircraft);

  // Engine start: the starter spools the prop up over a few seconds.
  if (plane.starting) {
    plane.startTimer += dt;
    plane.rpm = approach(plane.rpm, 700, 200 * dt);
    if (plane.startTimer > 3.5 || plane.rpm >= 690) {
      plane.starting = false;
      plane.engineRunning = true;
      setStage(flight, 'taxi', events);
      events.push('engine');
    }
  }

  // RPM chases the throttle (with spool lag); no throttle, no thrust.
  // While the starter runs, the start block above owns the RPM.
  if (!plane.starting) {
    const rpmTarget = plane.engineRunning ? 700 + plane.throttle * 2000 : 0;
    plane.rpm = approach(plane.rpm, rpmTarget, (plane.engineRunning ? 500 : 300) * dt);
  }

  // Throttle and fuel: burn follows the throttle, harder on Hard.
  plane.throttle = clamp(plane.throttle + ctl.throttle * dt, 0, 1);
  if (plane.fuel <= 0) {
    plane.throttle = 0;
    if (!flight.fuelWarned) {
      flight.fuelWarned = true;
      events.push('fuelout');
    }
  }
  const burn = (0.1 + plane.throttle * 0.45) * flight.tuning.burn * dt * (plane.ground ? 0.4 : 1);
  plane.fuel = Math.max(0, plane.fuel - burn);

  // Thrust versus drag: parasite drag grows with speed squared, gear and
  // flaps add drag, climbing costs thrust. This is what sets the speed.
  const thrust = plane.engineRunning ? plane.throttle * craft.thrust : 0;
  const drag = craft.drag * plane.speed * plane.speed
    + (plane.gear ? 0.8 : 0)
    + plane.flaps * 0.9;
  let accel = thrust - drag;
  if (!plane.ground && plane.pitch > 0) accel -= Math.sin(rad(plane.pitch)) * 2;
  plane.speed = Math.max(0, plane.speed + accel * dt);

  // Stall: below Vs the wing quits — buffet, a wing drops, the nose sinks.
  plane.stalled = !plane.ground && plane.speed < speeds.vs;
  const authority = clamp(0.35 + 0.65 * (plane.speed / 60), 0.35, 1) * (plane.stalled ? 0.6 : 1);

  // Bank steers; pitch climbs and descends; trim holds a hands-off pitch.
  // Controls go heavy when slow, crisp when fast.
  let bankTarget = ctl.steer * 35 * authority;
  if (plane.stalled) bankTarget += craft.stallDrop * Math.sin(flight.time * 1.9);
  plane.bank = approach(plane.bank, bankTarget, 95 * dt);
  const pitchTarget = ctl.pitch * 12 * authority + plane.trim * 0.8;
  plane.pitch = approach(plane.pitch, pitchTarget, 42 * dt);
  plane.heading += plane.bank * 0.42 * dt;

  // Wind: a lateral push that gusts along the course, stronger on the
  // storm course and on Hard. The pilot steers against it.
  const windNow = flight.windEnabled
    ? flight.course.windBase * flight.tuning.wind * (0.6 + 0.4 * Math.sin(flight.time * 0.35 + plane.z / 700))
    : 0;
  flight.wind = windNow;

  // Move.
  const prevZ = plane.z;
  const targetSpeed = plane.ground
    ? (flight.stage === 'taxi' ? Math.min(plane.throttle * 72, 12) : plane.throttle * 72)
    : 0;
  if (plane.ground && plane.speed > targetSpeed) {
    // Rolling resistance on the ground keeps the taxi honest.
    plane.speed = Math.max(targetSpeed, plane.speed - 14 * dt);
  }
  plane.z += plane.speed * Math.cos(rad(plane.pitch)) * dt;
  plane.x += plane.speed * Math.sin(rad(plane.bank)) * 0.85 * dt;
  plane.x += windNow * 0.9 * dt;
  plane.x = clamp(plane.x, -650, 650);
  let sink = 0;
  if (!plane.ground && plane.speed < 28) sink = (28 - plane.speed) * 0.55;
  plane.vspeed = plane.ground ? 0 : plane.speed * Math.sin(rad(plane.pitch)) - sink;
  if (plane.stalled) plane.vspeed -= (speeds.vs - plane.speed) * 0.9;
  // Ground effect: close to the runway the wing floats, sink softens.
  if (!plane.ground && plane.y < 12 && plane.vspeed < 0) plane.vspeed *= 0.7;
  plane.y = clamp(plane.y + plane.vspeed * dt, 0, MAX_ALT);

  // Gear warning: low, slow and close in with the gear still up.
  flight.gearWarn = !plane.ground && !plane.gear && plane.y < 150 && plane.speed < 48
    && plane.z > flight.course.endRunway.z0 - 1500;

  // The clock runs once the wheels leave the runway.
  if (flight.flying) flight.time += dt;

  // Hold short: at the threshold the plane waits until it is lined up.
  if (flight.stage === 'taxi' && plane.z >= 0) {
    plane.z = 0;
    if (Math.abs(plane.x) >= 15) plane.speed = 0;
  }

  // Taxi: lined up on the centreline at the threshold, cleared to go.
  if (flight.stage === 'taxi' && plane.z >= -10 && Math.abs(plane.x) < 15) {
    plane.z = 0;
    setStage(flight, 'takeoff', events);
  }

  // Take off: rotate at Vr, not before — below Vr the nose stays down.
  if (plane.ground && flight.stage !== 'taxi' && plane.speed >= speeds.vr && plane.pitch > 3) {
    plane.ground = false;
    // vspeed was forced to 0 on the ground; give it the climb rate now, or
    // the ground-contact check below would read a take-off as a crash.
    plane.vspeed = plane.speed * Math.sin(rad(plane.pitch));
    flight.flying = true;
    flight.phase = 'fly';
    setStage(flight, 'climb', events);
    events.push('takeoff');
  }

  // Procedure stages in the air.
  if (!plane.ground) {
    if (flight.stage === 'climb' && (plane.y > 120 || plane.z > 1500)) setStage(flight, 'cruise', events);
    else if (flight.stage === 'cruise' && plane.z > flight.course.length - 1500) setStage(flight, 'descent', events);
    else if (flight.stage === 'descent' && plane.gear && plane.z > flight.course.endRunway.z0 - 1200) {
      setStage(flight, 'approach', events);
    }
  }

  // Rings: crossing a ring's plane scores, or marks it missed. Each ring
  // records its split time for the results screen.
  const fuelBonus = flight.difficulty === 'easy' ? 6 : flight.difficulty === 'hard' ? 2 : 4;
  for (let i = 0; i < flight.course.rings.length; i += 1) {
    const ring = flight.course.rings[i];
    if (ring.passed || ring.missed) continue;
    if (prevZ < ring.z && plane.z >= ring.z) {
      const dx = plane.x - ring.x;
      const dy = plane.y - ring.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < ring.r + 12) {
        ring.passed = true;
        flight.ringsHit += 1;
        flight.score += 100;
        plane.fuel = Math.min(100, plane.fuel + fuelBonus);
        flight.ringTimes.push({ n: i + 1, t: flight.time, hit: true });
        events.push('ring');
      } else {
        ring.missed = true;
        flight.ringsMissed += 1;
        flight.ringTimes.push({ n: i + 1, t: flight.time, hit: false });
        events.push('miss');
      }
    }
  }

  // Ground contact: landing, crashing, or ditching in the sea. Only when
  // the plane is actually coming down: a fresh take-off climbs away from
  // the runway with a positive vertical speed and must not count as a crash.
  if (!plane.ground && plane.vspeed < 0.5 && plane.y <= terrainHeight(flight.course, plane.x, plane.z) + 1.5) {
    const strip = overRunway(flight.course, plane.x, plane.z);
    const gentle = plane.vspeed > -7 && plane.speed < 50;
    if (strip && plane.gear && gentle) {
      plane.ground = true;
      plane.y = terrainHeight(flight.course, plane.x, plane.z);
      plane.vspeed = 0;
      // Any airport landing refuels: the truck is waiting at every strip.
      plane.fuel = START_FUEL;
      if (strip === 'end' && flight.mode === 'course') {
        flight.phase = 'landed';
        flight.landingRating = rateLanding(plane);
        flight.timeBonus = Math.max(0, Math.round((flight.course.parTime - flight.time) * 2 * flight.tuning.bonus));
        flight.score += 250 + flight.timeBonus;
        setStage(flight, 'landed', events);
        events.push('landed');
        events.push('refuel');
      } else {
        // Start/mid strip in a course, or any strip in Free Flight: a
        // safe landing, logged and refuelled, and the flight goes on.
        flight.landings += 1;
        flight.score += 150;
        events.push('touchdown');
        events.push('refuel');
      }
    } else if (strip && !plane.gear) {
      flight.phase = 'crashed';
      flight.crashReason = 'Landed with the gear up';
      setStage(flight, 'crashed', events);
      events.push('crashed');
    } else if (strip && !gentle) {
      flight.phase = 'crashed';
      flight.crashReason = plane.speed >= 50 ? 'Too fast to land' : 'Came down too hard';
      setStage(flight, 'crashed', events);
      events.push('crashed');
    } else if (terrainHeight(flight.course, plane.x, plane.z) > 2) {
      flight.phase = 'crashed';
      flight.crashReason = 'Flew into an island';
      setStage(flight, 'crashed', events);
      events.push('crashed');
    } else if (craft.water && gentle && plane.speed < 50) {
      // The Seabird puts down on the water: floats, not wheels.
      plane.ground = true;
      plane.y = 0;
      plane.vspeed = 0;
      flight.waterLanding = true;
      if (flight.mode === 'free') {
        flight.landings += 1;
        flight.score += 150;
        events.push('waterland');
      } else {
        flight.phase = 'landed';
        flight.landingRating = rateLanding(plane);
        flight.timeBonus = Math.max(0, Math.round((flight.course.parTime - flight.time) * 2 * flight.tuning.bonus));
        flight.score += 150 + flight.timeBonus;
        setStage(flight, 'landed', events);
        events.push('landed');
      }
    } else {
      flight.phase = 'crashed';
      flight.crashReason = 'Ditched in the sea';
      setStage(flight, 'crashed', events);
      events.push('splash');
    }
  }

  // Landmarks: flying close by ticks them off the exploration log.
  for (let i = 0; i < flight.course.landmarks.length; i += 1) {
    const lm = flight.course.landmarks[i];
    if (flight.landmarksVisited.indexOf(lm.id) >= 0) continue;
    if (Math.abs(plane.x - lm.x) < 130 && Math.abs(plane.y - lm.y) < 90 && Math.abs(plane.z - lm.z) < 130) {
      flight.landmarksVisited.push(lm.id);
      flight.score += 100;
      flight.freeScore += 100;
      events.push(`landmark:${lm.id}`);
    }
  }

  // Flying past the end runway without landing is a missed approach — in
  // Free Flight it is simply the end of the chart, and the flight is
  // logged as finished instead of crashed.
  if (!plane.ground && plane.z > flight.course.length + 420) {
    if (flight.mode === 'free') {
      flight.phase = 'finished';
      setStage(flight, 'finished', events);
      events.push('finished');
    } else {
      flight.phase = 'crashed';
      flight.crashReason = 'Flew past the runway';
      setStage(flight, 'crashed', events);
      events.push('crashed');
    }
  }

  return events;
}

/** Best score per course, kept in the browser between runs. */
export function bestKey(courseId) {
  return `coral-run-best-${courseId || 'hopper'}`;
}

export function loadBest(courseId) {
  try {
    const id = courseId || 'hopper';
    const stored = Number(window.localStorage.getItem(bestKey(id)) || 0) || 0;
    if (id === 'hopper' && stored === 0) {
      // Migrate the v1 single best score into the hopper course.
      const legacy = Number(window.localStorage.getItem('coral-run-best') || 0) || 0;
      if (legacy > 0) {
        window.localStorage.setItem(bestKey('hopper'), String(legacy));
        return legacy;
      }
    }
    return stored;
  } catch (err) {
    return 0;
  }
}

/** Best scores for every course and Free Flight, as { hopper, ... }. */
export function loadBests() {
  return {
    hopper: loadBest('hopper'),
    ridge: loadBest('ridge'),
    storm: loadBest('storm'),
    night: loadBest('night'),
    volcano: loadBest('volcano'),
    free: loadBest('free'),
  };
}

export function saveBest(courseId, score) {
  try {
    const best = loadBest(courseId);
    if (score > best) window.localStorage.setItem(bestKey(courseId), String(score));
    return Math.max(best, score);
  } catch (err) {
    return score;
  }
}
