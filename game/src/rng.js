// Seeded random numbers for Coral Run. One tiny generator (mulberry32) so the
// same seed always builds the same course, the same rings and the same sky.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A number in [min, max). */
export function range(rand, min, max) {
  return min + rand() * (max - min);
}

/** An integer in [min, max]. */
export function int(rand, min, max) {
  return Math.floor(range(rand, min, max + 1));
}

/** One element of an array. */
export function pick(rand, list) {
  return list[Math.floor(rand() * list.length)];
}

/** A shuffled copy of a list (Fisher-Yates), so the same seed shuffles the same way. */
export function shuffle(rand, list) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

/** Clamp a value into [min, max]. */
export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

/** Move `value` toward `target` by at most `step`. */
export function approach(value, target, step) {
  if (value < target) return Math.min(target, value + step);
  if (value > target) return Math.max(target, value - step);
  return value;
}

/** Degrees to radians. */
export function rad(deg) {
  return (deg * Math.PI) / 180;
}
