// Settings for Coral Run: every option the player can change, stored in
// localStorage and applied the moment it changes. One store, one key, so a
// reload always brings the same game back.
export const SETTINGS_KEY = 'coral-run-settings-v2';

export const DEFAULT_BINDINGS = {
  steerLeft: 'ArrowLeft',
  steerRight: 'ArrowRight',
  pitchUp: 'ArrowUp',
  pitchDown: 'ArrowDown',
  thrUp: 'ShiftLeft',
  thrDown: 'ControlLeft',
  gear: 'KeyG',
  camera: 'KeyC',
  pause: 'KeyP',
  flaps: 'KeyF',
  trimUp: 'KeyT',
  trimDown: 'KeyY',
};

// Fixed alternates that always work alongside the remappable primaries.
export const ALT_BINDINGS = {
  steerLeft: ['KeyA'],
  steerRight: ['KeyD'],
  pitchUp: ['KeyW'],
  pitchDown: ['KeyS'],
  thrUp: ['Equal'],
  thrDown: ['Minus'],
  gear: [],
  camera: [],
  pause: [],
  flaps: [],
  trimUp: [],
  trimDown: [],
};

export const BINDING_LABELS = {
  steerLeft: 'Steer left',
  steerRight: 'Steer right',
  pitchUp: 'Pitch up',
  pitchDown: 'Pitch down',
  thrUp: 'Throttle up',
  thrDown: 'Throttle down',
  gear: 'Gear',
  camera: 'Camera',
  pause: 'Pause',
  flaps: 'Flaps (Shift+F retract)',
  trimUp: 'Trim nose up',
  trimDown: 'Trim nose down',
};

export const LIVERIES = [
  { id: 'coral', name: 'Coral', wing: '#ff5a4e', bodyTop: '#ff7a6e', body: '#ff5a4e', bodyLow: '#c93327', tail: '#d63c32', tip: '#fff3d6' },
  { id: 'teal', name: 'Teal', wing: '#2ec4b6', bodyTop: '#5ed6c9', body: '#2ec4b6', bodyLow: '#1a7a72', tail: '#1f8f86', tip: '#fff3d6' },
  { id: 'sun', name: 'Sun', wing: '#ffc93c', bodyTop: '#ffd97a', body: '#ffc93c', bodyLow: '#c78f14', tail: '#d9a41f', tip: '#20262e' },
  { id: 'pearl', name: 'Pearl', wing: '#f2f0e6', bodyTop: '#ffffff', body: '#f2f0e6', bodyLow: '#b9b4a4', tail: '#c93327', tip: '#ff5a4e' },
];

export function defaultSettings() {
  return {
    volume: 70,
    engineSound: true,
    sfx: true,
    muted: false,
    quality: 'high',
    vignette: true,
    shake: true,
    steerSens: 1.0,
    pitchSens: 1.0,
    invertPitch: false,
    showButtons: true,
    bindings: { ...DEFAULT_BINDINGS },
    difficulty: 'normal',
    wind: true,
    defaultCamera: 'chase',
    hudFuel: true,
    hudCompass: true,
    units: 'imperial',
    course: 'hopper',
    livery: 'coral',
    mode: 'course',
    aircraft: 'hopper',
  };
}

function clampNum(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/** Load settings from localStorage, repaired against the defaults. */
export function loadSettings() {
  const out = defaultSettings();
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return out;
    const saved = JSON.parse(raw);
    if (!saved || typeof saved !== 'object') return out;
    out.volume = clampNum(saved.volume, 0, 100, out.volume);
    out.engineSound = saved.engineSound !== false;
    out.sfx = saved.sfx !== false;
    out.muted = saved.muted === true;
    out.quality = ['low', 'medium', 'high'].includes(saved.quality) ? saved.quality : out.quality;
    out.vignette = saved.vignette !== false;
    out.shake = saved.shake !== false;
    out.steerSens = clampNum(saved.steerSens, 0.5, 2, out.steerSens);
    out.pitchSens = clampNum(saved.pitchSens, 0.5, 2, out.pitchSens);
    out.invertPitch = saved.invertPitch === true;
    out.showButtons = saved.showButtons !== false;
    if (saved.bindings && typeof saved.bindings === 'object') {
      for (const key of Object.keys(DEFAULT_BINDINGS)) {
        if (typeof saved.bindings[key] === 'string' && saved.bindings[key].length > 0) {
          out.bindings[key] = saved.bindings[key];
        }
      }
    }
    out.difficulty = ['easy', 'normal', 'hard'].includes(saved.difficulty) ? saved.difficulty : out.difficulty;
    out.wind = saved.wind !== false;
    out.defaultCamera = saved.defaultCamera === 'cockpit' ? 'cockpit' : 'chase';
    out.hudFuel = saved.hudFuel !== false;
    out.hudCompass = saved.hudCompass !== false;
    out.units = saved.units === 'metric' ? 'metric' : 'imperial';
    out.course = ['hopper', 'ridge', 'storm', 'night', 'volcano'].includes(saved.course) ? saved.course : out.course;
    out.livery = LIVERIES.some((l) => l.id === saved.livery) ? saved.livery : out.livery;
    out.mode = saved.mode === 'free' ? 'free' : 'course';
    out.aircraft = saved.aircraft === 'seabird' ? 'seabird' : 'hopper';
  } catch (err) {
    // A corrupt store falls back to defaults; the next save repairs it.
  }
  return out;
}

/** Persist settings (one write, whole object). */
export function saveSettings(settings) {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (err) {
    // Private mode or a full store: the game still runs on defaults.
  }
}

/** The livery record for an id, falling back to coral. */
export function liveryById(id) {
  for (let i = 0; i < LIVERIES.length; i += 1) {
    if (LIVERIES[i].id === id) return LIVERIES[i];
  }
  return LIVERIES[0];
}

/** Difficulty multipliers: fuel burn, ring time bonus, wind strength. */
export function difficultyTuning(difficulty) {
  if (difficulty === 'easy') return { burn: 0.7, bonus: 1.25, wind: 0.5, label: 'Easy' };
  if (difficulty === 'hard') return { burn: 1.4, bonus: 0.75, wind: 1.5, label: 'Hard' };
  return { burn: 1, bonus: 1, wind: 1, label: 'Normal' };
}
