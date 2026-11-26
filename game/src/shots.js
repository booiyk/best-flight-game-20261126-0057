// Deterministic screenshot scenes behind ?shot=start|play|cockpit|end.
// Each scene plays the real flight model forward from a fresh course with
// a simple autopilot, so the frame is what a real flight looks like and the
// same seed always gives the same frame.
import { buildCourse } from './course.js';
import { createFlight, stepFlight } from './flight.js';
import { clamp } from './rng.js';

const STEP = 1 / 30;

/** Steer toward a target point (x, y) and manage throttle for a leg. */
function autopilot(flight, targetX, targetY, throttle, gain = 60) {
  const plane = flight.plane;
  const steer = clamp((targetX - plane.x) / 90, -1, 1);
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
function cruisePilot(flight) {
  const plane = flight.plane;
  const ring = nextRing(flight);
  if (plane.ground) {
    return { steer: 0, pitch: plane.speed > 26 ? 1 : 0, throttle: 0.45 };
  }
  // Glide path down to the runway threshold: 4 m at z = 6100, rising
  // 12 cm per metre back along the course.
  const glideY = clamp(4 + (6100 - plane.z) * 0.12, 4, 400);
  if (ring) {
    const index = flight.course.rings.indexOf(ring);
    // From the seventh ring on, blend the ring with the glide path so the
    // plane is already descending when the last ring is behind it.
    const targetY = index >= 6 ? Math.min(ring.y, glideY) : ring.y;
    if (!plane.gear && plane.z > 400) plane.gear = true;
    return autopilot(flight, ring.x, targetY, index >= 6 ? 0.6 : 0.78);
  }
  // Final approach: glide down the centreline to runway 27. Aim at the
  // runway itself once close, and never dive steeper than -8 degrees, so
  // the touchdown stays gentle (slower than a 7 m/s sink).
  if (plane.z > 5200 && !plane.gear) plane.gear = true;
  const targetY = plane.z > 5800 ? -15 : glideY;
  const ctl = autopilot(flight, 0, targetY, 0.34, 25);
  ctl.pitch = Math.max(ctl.pitch, -0.66);
  return ctl;
}

/**
 * Stage the named scene and return the view to draw: the flight, the screen
 * and the camera. Names: start, play, cockpit, end; anything else is start.
 */
export function stageShot(name, seed) {
  const course = buildCourse(seed);
  const flight = createFlight(course);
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
