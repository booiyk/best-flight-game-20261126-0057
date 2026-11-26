// The flight model of Coral Run: a small prop plane with throttle, pitch,
// bank, fuel and gear. Pure logic, no drawing: render.js draws what this
// computes, and shots.js steers it with an autopilot.
import { clamp, approach, rad } from './rng.js';
import { terrainHeight, overRunway } from './course.js';

export const MAX_ALT = 600;
export const START_FUEL = 100;

/** A fresh plane sitting on the start runway, engine idling. */
export function createPlane() {
  return {
    x: 0,
    y: 0,
    z: 0,
    speed: 0,
    throttle: 0.55,
    pitch: 0,
    bank: 0,
    heading: 90,
    fuel: START_FUEL,
    gear: false,
    ground: true,
    vspeed: 0,
  };
}

/** A fresh flight: plane, score, timer and the course it flies. */
export function createFlight(course) {
  return {
    course,
    plane: createPlane(),
    score: 0,
    ringsHit: 0,
    ringsMissed: 0,
    time: 0,
    flying: false,
    phase: 'ground',
    crashReason: '',
    timeBonus: 0,
    fuelWarned: false,
    events: [],
  };
}

/**
 * Advance the flight one step. `ctl` is { steer (-1..1), pitch (-1..1),
 * throttle (-1..1 per second, applied as a delta) }. Returns the events
 * that happened this step: 'takeoff', 'ring', 'miss', 'landed', 'crashed',
 * 'splash', 'fuelout'. `dt` is seconds.
 */
export function stepFlight(flight, ctl, dt) {
  const plane = flight.plane;
  const events = [];
  flight.events = events;

  // Throttle and fuel.
  plane.throttle = clamp(plane.throttle + ctl.throttle * dt, 0, 1);
  if (plane.fuel <= 0) {
    plane.throttle = 0;
    if (!flight.fuelWarned) {
      flight.fuelWarned = true;
      events.push('fuelout');
    }
  }
  const burn = (0.16 + plane.throttle * 0.52) * dt * (plane.ground ? 0.4 : 1);
  plane.fuel = Math.max(0, plane.fuel - burn);

  // Airspeed chases the throttle; the plane sinks when it gets too slow.
  const targetSpeed = plane.ground ? plane.throttle * 72 : 25 + plane.throttle * 55;
  const accel = plane.speed < targetSpeed ? 18 : 26;
  plane.speed = approach(plane.speed, targetSpeed, accel * dt);

  // Bank steers; pitch climbs and descends. Controls ease back to level.
  const bankTarget = ctl.steer * 35;
  plane.bank = approach(plane.bank, bankTarget, 95 * dt);
  const pitchTarget = ctl.pitch * 12;
  plane.pitch = approach(plane.pitch, pitchTarget, 42 * dt);
  plane.heading += plane.bank * 0.42 * dt;

  // Move.
  const prevZ = plane.z;
  plane.z += plane.speed * Math.cos(rad(plane.pitch)) * dt;
  plane.x += plane.speed * Math.sin(rad(plane.bank)) * 0.85 * dt;
  plane.x = clamp(plane.x, -650, 650);
  let sink = 0;
  if (!plane.ground && plane.speed < 28) sink = (28 - plane.speed) * 0.55;
  plane.vspeed = plane.ground ? 0 : plane.speed * Math.sin(rad(plane.pitch)) - sink;
  plane.y = clamp(plane.y + plane.vspeed * dt, 0, MAX_ALT);

  // The clock runs once the wheels leave the runway.
  if (flight.flying) flight.time += dt;

  // Take off.
  if (plane.ground && plane.speed > 30 && plane.pitch > 3) {
    plane.ground = false;
    // vspeed was forced to 0 on the ground; give it the climb rate now, or
    // the ground-contact check below would read a take-off as a crash.
    plane.vspeed = plane.speed * Math.sin(rad(plane.pitch));
    flight.flying = true;
    flight.phase = 'fly';
    events.push('takeoff');
  }

  // Rings: crossing a ring's plane scores, or marks it missed.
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
        plane.fuel = Math.min(100, plane.fuel + 4);
        events.push('ring');
      } else {
        ring.missed = true;
        flight.ringsMissed += 1;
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
      if (strip === 'end') {
        flight.phase = 'landed';
        flight.timeBonus = Math.max(0, Math.round((240 - flight.time) * 2));
        flight.score += 250 + flight.timeBonus;
        events.push('landed');
      } else {
        events.push('touchdown');
      }
    } else if (strip && !plane.gear) {
      flight.phase = 'crashed';
      flight.crashReason = 'Landed with the gear up';
      events.push('crashed');
    } else if (strip && !gentle) {
      flight.phase = 'crashed';
      flight.crashReason = plane.speed >= 50 ? 'Too fast to land' : 'Came down too hard';
      events.push('crashed');
    } else if (terrainHeight(flight.course, plane.x, plane.z) > 2) {
      flight.phase = 'crashed';
      flight.crashReason = 'Flew into an island';
      events.push('crashed');
    } else {
      flight.phase = 'crashed';
      flight.crashReason = 'Ditched in the sea';
      events.push('splash');
    }
  }

  // Flying past the end runway without landing is a missed approach.
  if (!plane.ground && plane.z > flight.course.length + 420) {
    flight.phase = 'crashed';
    flight.crashReason = 'Flew past the runway';
    events.push('crashed');
  }

  return events;
}

/** Best score kept in the browser between runs. */
export function loadBest() {
  try {
    return Number(window.localStorage.getItem('coral-run-best') || 0) || 0;
  } catch (err) {
    return 0;
  }
}

export function saveBest(score) {
  try {
    const best = loadBest();
    if (score > best) window.localStorage.setItem('coral-run-best', String(score));
    return Math.max(best, score);
  } catch (err) {
    return score;
  }
}
