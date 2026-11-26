// Deterministic screenshot scenes behind ?shot=start|play|cockpit|end.
// Each scene plays the real flight model forward from a fresh course with
// a simple autopilot, so the frame is what a real flight looks like and the
// same seed always gives the same frame.
import { buildCourse, terrainHeight } from './course.js';
import { createFlight, stepFlight, vSpeeds } from './flight.js';
import { clamp } from './rng.js';

const STEP = 1 / 30;

/** Steer toward a target point (x, y) and manage throttle for a leg. */
function autopilot(flight, targetX, targetY, throttle, gain = 60, steerGain = 90) {
  const plane = flight.plane;
  const steer = clamp((targetX - plane.x) / steerGain, -1, 1);
  const pitch = clamp((targetY - plane.y) / gain, -1, 1);
  const throttleDelta = clamp((throttle - plane.throttle) * 2, -0.45, 0.45);
  return { steer, pitch, throttle: throttleDelta };
}

/** The next ring the plane has not reached yet, or null. */
function nextRing(flight) {
  for (let i = 0; i < flight.course.rings.length; i += 1) {
    const ring = flight.course.rings[i];
    if (!ring.passed && !ring.missed) return ring;
  }
  return null;
}

/** Run the autopilot for `seconds` of simulated flight. */
function flyFor(flight, seconds, pilot) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (flight.phase === 'crashed' || flight.phase === 'landed') break;
    const ctl = pilot(flight);
    stepFlight(flight, ctl, STEP);
  }
}

/** Autopilot for the cruise: chase rings, then line up for the runway. */
export function cruisePilot(flight) {
  const plane = flight.plane;
  const speeds = vSpeeds(plane.flaps, plane.aircraft);
  const ring = nextRing(flight);
  const endZ = flight.course.endRunway.z0;
  if (plane.ground) {
    // Hold the nose down until rotation speed, then rotate.
    return { steer: 0, pitch: plane.speed >= speeds.vr ? 1 : 0, throttle: 0.45 };
  }
  // Flaps come out in stages as the speed bleeds off on the approach.
  if (plane.z > endZ - 600 && plane.speed < speeds.vfe) plane.flaps = 3;
  else if (plane.z > endZ - 1000 && plane.speed < speeds.vfe) plane.flaps = 2;
  else if (plane.z > endZ - 1500 && plane.speed < speeds.vfe) plane.flaps = 1;
  // Glide path down to the runway threshold: 4 m at the threshold, rising
  // 12 cm per metre back along the course.
  const glideY = clamp(4 + (endZ - 200 - plane.z) * 0.12, 4, 400);
  if (ring) {
    const index = flight.course.rings.indexOf(ring);
    // From the last four rings on, blend the ring with the glide path so
    // the plane is already descending when the last ring is behind it —
    // but never more than 50 m below the ring, or the ring is missed
    // (hit radius 67 m).
    const blendFrom = flight.course.rings.length - 4;
    let targetY = ring.y;
    if (index >= blendFrom) {
      targetY = Math.max(Math.min(ring.y, glideY), ring.y - 50);
    }
    // Terrain floor: never fly below the hills ahead plus 35 m. Sampled at
    // three points ahead and at both the plane's x and the target ring's x,
    // so an island's near edge — and a hill the plane steers toward — is
    // caught too. A ring below the floor is missed, not flown into.
    // A miss beats a crash.
    const floor = Math.max(
      terrainHeight(flight.course, plane.x, plane.z + 100),
      terrainHeight(flight.course, plane.x, plane.z + 250),
      terrainHeight(flight.course, plane.x, plane.z + 400),
      terrainHeight(flight.course, ring.x, plane.z + 100),
      terrainHeight(flight.course, ring.x, plane.z + 250),
      terrainHeight(flight.course, ring.x, plane.z + 400),
    ) + 35;
    targetY = Math.max(targetY, floor);
    if (!plane.gear && plane.z > 400) plane.gear = true;
    // Climb hard when the next ring sits well above: full throttle buys
    // climb rate. Pitch gain 40 answers altitude errors faster.
    const climbBoost = ring.y - plane.y > 120;
    const throttle = index >= blendFrom ? 0.6 : climbBoost ? 0.95 : 0.78;
    return autopilot(flight, ring.x, targetY, throttle, 40);
  }
  // Final approach: ride the glide path down to the threshold, cross it at
  // a few metres, then flare — aim just below the runway so the plane
  // settles onto the strip instead of floating past it. A proportional
  // controller chasing y=0.5 asymptotes: the sink decays to nothing and
  // the plane flies the whole runway at 2 m without ever touching down.
  // Aiming below the strip keeps a steady 1.5-3 m/s sink. Stay fast until
  // on the glide path: a slow, draggy plane cannot descend steeply enough
  // to catch a path it is far above. Gain 12 tracks the glide path
  // aggressively from above; strong centreline steering (gain 50) lines
  // the plane up for the strip.
  if (plane.z > endZ - 1000 && !plane.gear) plane.gear = true;
  const highAbove = plane.y - glideY > 25;
  const flaring = plane.z > endZ - 200 && !highAbove;
  const throttle = flaring || !highAbove ? 0.28 : 0.55;
  const targetY = flaring ? -6 : glideY;
  const ctl = autopilot(flight, 0, targetY, throttle, flaring ? 25 : 12, 50);
  ctl.pitch = Math.max(ctl.pitch, -0.9);
  return ctl;
}

/**
 * Stage the named scene and return the view to draw: the flight, the screen
 * and the camera. Names: start, play, cockpit, end; anything else is start.
 * `courseId` picks the course (default Island Hopper), `aircraftId` picks
 * the aircraft (default the Hopper).
 */
export function stageShot(name, seed, courseId, aircraftId) {
  const course = buildCourse(seed, courseId);
  // Staged scenes skip the checklist and taxi: engine running, on runway.
  const flight = createFlight(course, { skipProcedures: true, aircraft: aircraftId });
  if (name === 'play') {
    flyFor(flight, 26, cruisePilot);
    return { flight, screen: 'play', camera: 'chase', time: 26 };
  }
  if (name === 'cockpit') {
    flyFor(flight, 34, cruisePilot);
    return { flight, screen: 'play', camera: 'cockpit', time: 34 };
  }
  if (name === 'end') {
    flyFor(flight, 400, cruisePilot);
    const screen = flight.phase === 'landed' ? 'win' : 'over';
    return { flight, screen, camera: 'chase', time: flight.time };
  }
  // Start: the plane idles on the runway at dawn, title over the scene.
  return { flight, screen: 'title', camera: 'chase', time: 4 };
}
