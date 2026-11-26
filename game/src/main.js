// Coral Run — Island Hopper: bootstrap, state machine and game loop.
// Screens: title -> checklist -> play <-> pause -> over / win, plus the
// settings screen from the title or the pause menu. A ?shot= query stages
// a deterministic screenshot scene instead of starting the live game.
import { buildCourse } from './course.js';
import { createFlight, stepFlight, loadBests, saveBest, VFE } from './flight.js';
import { createSound } from './audio.js';
import { createInput, clickedIn, GAME_W, GAME_H } from './input.js';
import { drawGame } from './render.js';
import { stageShot, cruisePilot } from './shots.js';
import { loadSettings, saveSettings, defaultSettings, liveryById } from './settings.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed') || 1) || 1;
const shotName = params.get('shot');
const shotCourse = params.get('course') || undefined;
const shotAircraft = params.get('aircraft') || undefined;
const startCamera = params.get('camera') === 'cockpit' ? 'cockpit' : 'chase';

const settings = loadSettings();
const input = createInput(canvas, settings.bindings);
input.attach();
const sound = createSound();
sound.applySettings(settings);

// Losing the window mid-flight pauses the game, so the plane never flies
// on unattended while the tab is in the background. (Not in a staged
// screenshot scene, which never advances on its own anyway.)
window.addEventListener('blur', () => {
  if (screen === 'play' && !shotView) togglePause();
});

let flight = null;
let screen = 'title';
let camera = settings.defaultCamera;
let bests = loadBests();
let best = 0;
let muted = settings.muted;
let ringFlash = 0;
let shake = 0;
let time = 0;
let last = performance.now();
let hintUntil = 0;
let shotView = null;
let settingsReturn = 'title';
let settingsTab = 'audio';
let capturing = null;
let checklist = { fuel: false, flaps: false, trim: false, lights: false, radio: false };
let atc = [];
let engineOff = false;
let autoPilot = false;
let prevGearWarn = false;
let landmarkFlash = 0;
let landmarkLabel = '';

function makeFlight() {
  const course = buildCourse(seed, settings.course);
  flight = createFlight(course, {
    difficulty: settings.difficulty,
    windEnabled: settings.wind,
    aircraft: settings.aircraft,
    mode: settings.mode,
  });
  best = bests[settings.mode === 'free' ? 'free' : settings.course] || 0;
  return flight;
}
makeFlight();

if (shotName) {
  shotView = stageShot(shotName, seed, shotCourse, shotAircraft);
  flight = shotView.flight;
  screen = shotView.screen;
  camera = shotView.camera;
  time = shotView.time;
  best = Math.max(best, flight.score);
}

function announce(text) {
  if (statusEl) statusEl.textContent = text;
}

/** ATC radio: keep the last three calls on the HUD. */
function pushAtc(text) {
  atc.push(text);
  if (atc.length > 3) atc = atc.slice(-3);
}

function atcForStage(stage) {
  const c = flight.course;
  if (stage === 'taxi') pushAtc(`TWR: Coral 27, taxi to runway ${c.startRunway.number} via Alpha`);
  else if (stage === 'takeoff') pushAtc(`TWR: Coral 27, cleared for takeoff runway ${c.startRunway.number}`);
  else if (stage === 'climb') pushAtc('TWR: Coral 27, climb and maintain 3000, contact Departure');
  else if (stage === 'cruise') pushAtc('DEP: Coral 27, radar contact, proceed on course');
  else if (stage === 'descent') pushAtc(`APP: Coral 27, descend and maintain 1500, expect runway ${c.endRunway.number}`);
  else if (stage === 'approach') pushAtc(`TWR: Coral 27, cleared to land runway ${c.endRunway.number}`);
  else if (stage === 'landed') pushAtc(`TWR: Coral 27, welcome to ${c.endAirport}, taxi to parking`);
  else if (stage === 'finished') pushAtc('Coral 27: end of chart — flight logged, well flown');
  else if (stage === 'crashed') pushAtc('TWR: Coral 27, report your status — rescue is rolling');
}

/** Back to the checklist for a fresh flight on the selected course. */
function startFlight() {
  shotView = null; // leaving a staged ?shot= scene: the flight runs live now.
  makeFlight();
  screen = 'checklist';
  camera = settings.defaultCamera;
  ringFlash = 0;
  shake = 0;
  engineOff = false;
  atc = [];
  checklist = { fuel: false, flaps: false, trim: false, lights: false, radio: false };
  sound.ensure();
  sound.click();
  announce('Pre-flight checklist. Tick every item, then start the engine.');
}

/** Test hook flight: engine running, lined up on the runway, no checklist. */
function quickStart(courseId, opts) {
  shotView = null; // a test-hook start always runs live, even from a ?shot= page.
  if (courseId) settings.course = courseId;
  const o = opts || {};
  const course = buildCourse(seed, settings.course);
  flight = createFlight(course, {
    difficulty: settings.difficulty,
    windEnabled: settings.wind,
    skipProcedures: true,
    aircraft: o.aircraft || settings.aircraft,
    mode: o.mode || settings.mode,
  });
  best = bests[flight.mode === 'free' ? 'free' : settings.course] || 0;
  screen = 'play';
  camera = settings.defaultCamera;
  ringFlash = 0;
  shake = 0;
  engineOff = false;
  atc = [];
  sound.ensure();
  announce('Flying. Steer with the arrow keys, throttle with Shift.');
}

/** End a Free Flight from the pause menu: log it as a completed flight. */
function endFreeFlight() {
  flight.phase = 'finished';
  flight.stage = 'finished';
  screen = 'win';
  best = saveBest('free', flight.score);
  bests = loadBests();
  sound.thud();
  announce(`Free flight logged. ${flight.landings} landings, ${flight.landmarksVisited.length} landmarks, score ${flight.score}.`);
}

function toggleGear() {
  if (flight.aircraft === 'seabird') {
    announce('The Seabird has floats, not wheels.');
    return;
  }
  flight.plane.gear = !flight.plane.gear;
  sound.click();
  announce(flight.plane.gear ? 'Gear down.' : 'Gear up.');
}

function toggleCamera() {
  camera = camera === 'cockpit' ? 'chase' : 'cockpit';
  sound.click();
}

function togglePause() {
  if (screen === 'play') {
    screen = 'pause';
    announce('Paused.');
  } else if (screen === 'pause') {
    screen = 'play';
    announce('Flying.');
  }
}

function toggleMute() {
  muted = !muted;
  settings.muted = muted;
  saveSettings(settings);
  sound.setMuted(muted);
}

function changeFlaps(retract) {
  const plane = flight.plane;
  if (retract) {
    if (plane.flaps > 0) {
      plane.flaps -= 1;
      sound.click();
      announce(`Flaps ${plane.flaps}.`);
    }
    return;
  }
  if (plane.flaps >= 3) return;
  if (plane.speed >= VFE) {
    pushAtc('⚠ FLAPS OVERSPEED — slow below 87 kt first');
    sound.gearBeep();
    return;
  }
  plane.flaps += 1;
  sound.click();
  announce(`Flaps ${plane.flaps}.`);
}

function changeTrim(delta) {
  const plane = flight.plane;
  plane.trim = Math.max(-5, Math.min(5, plane.trim + delta));
  sound.click();
  announce(`Trim ${plane.trim > 0 ? '+' : ''}${plane.trim}.`);
}

function applySettings() {
  sound.applySettings(settings);
  input.setBindings(settings.bindings);
}

function allChecked() {
  return checklist.fuel && checklist.flaps && checklist.trim && checklist.lights && checklist.radio;
}

function openSettings(from) {
  settingsReturn = from;
  settingsTab = 'audio';
  capturing = null;
  input.cancelWaitKey();
  screen = 'settings';
  sound.click();
}

function closeSettings() {
  screen = settingsReturn;
  capturing = null;
  input.cancelWaitKey();
  sound.click();
}

function startCapture(action) {
  capturing = action;
  input.waitKey((code) => {
    if (code === 'Escape') {
      capturing = null;
      return;
    }
    // A key already in use swaps with the one being replaced.
    for (const key of Object.keys(settings.bindings)) {
      if (key !== action && settings.bindings[key] === code) {
        settings.bindings[key] = settings.bindings[action];
      }
    }
    settings.bindings[action] = code;
    capturing = null;
    saveSettings(settings);
    input.setBindings(settings.bindings);
    sound.click();
  });
}

function handleEvents(events) {
  for (let i = 0; i < events.length; i += 1) {
    const event = events[i];
    if (event === 'ring') {
      ringFlash = 1;
      if (settings.shake) shake = Math.max(shake, 0.6);
      sound.chime();
      announce(`Ring ${flight.ringsHit} of ${flight.course.rings.length}. Score ${flight.score}.`);
    } else if (event === 'takeoff') {
      sound.thud();
      announce('Airborne. Fly through the rings.');
    } else if (event === 'landed') {
      screen = 'win';
      best = saveBest(settings.course, flight.score);
      bests = loadBests();
      sound.thud();
      announce(`Landed. Mission complete. Score ${flight.score}.`);
    } else if (event === 'finished') {
      screen = 'win';
      best = saveBest('free', flight.score);
      bests = loadBests();
      announce(`End of chart. Free flight logged. Score ${flight.score}.`);
    } else if (event === 'refuel') {
      pushAtc('GND: Coral 27, tanks full — have a good flight');
      announce('Refuelled. Tanks full.');
    } else if (event === 'waterland') {
      sound.thud();
      announce(`Water landing. Score ${flight.score}.`);
    } else if (event.startsWith('landmark:')) {
      const lm = flight.course.landmarks.find((m) => m.id === event.slice(9));
      landmarkLabel = lm ? lm.label : 'Landmark';
      landmarkFlash = 1;
      sound.chime();
      announce(`Landmark: ${landmarkLabel}. Score ${flight.score}.`);
    } else if (event === 'crashed' || event === 'splash') {
      screen = 'over';
      bests = loadBests();
      sound.crash();
      announce(`${flight.crashReason}. Score ${flight.score}. Press R to fly again.`);
    } else if (event === 'touchdown') {
      if (settings.shake) shake = Math.max(shake, 0.3);
      sound.thud();
    } else if (event === 'fuelout') {
      announce('Fuel empty. Glide her down.');
    } else if (event === 'engine') {
      pushAtc('TWR: Coral 27, engine start approved — taxi when ready');
      announce('Engine running. Taxi to the runway.');
    } else if (event.startsWith('stage:')) {
      atcForStage(event.slice(6));
    }
  }
}

function sliderValueFromClick(button, click) {
  const frac = Math.max(0, Math.min(1, (click.x - button.x) / button.w));
  const raw = button.min + frac * (button.max - button.min);
  const stepped = Math.round(raw / button.step) * button.step;
  return Math.max(button.min, Math.min(button.max, stepped));
}

function applySettingChange(id, value) {
  settings[id] = value;
  saveSettings(settings);
  applySettings();
}

function handleSettingsClick(button, clicks) {
  const click = clicks[0];
  if (button.kind === 'tab') {
    settingsTab = button.id.slice(4);
    sound.click();
    return;
  }
  if (button.kind === 'slider') {
    applySettingChange(button.id, sliderValueFromClick(button, click));
    return;
  }
  if (button.kind === 'toggle') {
    applySettingChange(button.id, !settings[button.id]);
    sound.click();
    return;
  }
  if (button.kind === 'choice') {
    const sep = button.id.lastIndexOf(':');
    applySettingChange(button.id.slice(0, sep), button.id.slice(sep + 1));
    sound.click();
    return;
  }
  if (button.kind === 'binding') {
    startCapture(button.id.slice(5));
    return;
  }
  if (button.id === 'settingsReset') {
    const keep = { course: settings.course, livery: settings.livery };
    const fresh = defaultSettings();
    fresh.course = keep.course;
    fresh.livery = keep.livery;
    Object.assign(settings, fresh);
    saveSettings(settings);
    applySettings();
    sound.click();
    return;
  }
  if (button.id === 'settingsBack') closeSettings();
}

function handleClicks() {
  const clicks = input.takeClicks();
  if (clicks.length === 0) return;
  sound.ensure();
  const buttons = currentButtons;
  const find = (id) => {
    for (let i = 0; i < buttons.length; i += 1) {
      if (buttons[i].id === id) return buttons[i];
    }
    return null;
  };
  const hit = (id) => {
    const b = find(id);
    return b ? clickedIn(clicks, b) : false;
  };
  if (screen === 'title') {
    if (hit('mode:course') || hit('mode:free')) {
      settings.mode = hit('mode:free') ? 'free' : 'course';
      saveSettings(settings);
      makeFlight();
      sound.click();
      return;
    }
    for (const id of ['hopper', 'ridge', 'storm', 'night', 'volcano']) {
      if (hit(`course:${id}`)) {
        settings.course = id;
        saveSettings(settings);
        makeFlight();
        sound.click();
        return;
      }
    }
    for (const id of ['hopper', 'seabird']) {
      if (hit(`aircraft:${id}`)) {
        settings.aircraft = id;
        saveSettings(settings);
        makeFlight();
        sound.click();
        return;
      }
    }
    for (const id of ['coral', 'teal', 'sun', 'pearl']) {
      if (hit(`livery:${id}`)) {
        settings.livery = id;
        saveSettings(settings);
        sound.click();
        return;
      }
    }
    if (hit('fly')) startFlight();
    else if (hit('settings')) openSettings('title');
    return;
  }
  if (screen === 'checklist') {
    for (const item of ['fuel', 'flaps', 'trim', 'lights', 'radio']) {
      if (hit(`check:${item}`)) {
        checklist[item] = !checklist[item];
        sound.click();
        return;
      }
    }
    if (hit('engineStart') && allChecked()) {
      flight.plane.starting = true;
      screen = 'play';
      hintUntil = time + 14;
      sound.ensure();
      pushAtc('Coral 27: starting engine…');
      announce('Starting engine.');
    } else if (hit('checklistBack')) {
      screen = 'title';
    }
    return;
  }
  if (screen === 'settings') {
    for (let i = 0; i < buttons.length; i += 1) {
      if (clickedIn(clicks, buttons[i])) {
        handleSettingsClick(buttons[i], clicks);
        return;
      }
    }
    return;
  }
  if (screen === 'pause') {
    if (hit('resume')) togglePause();
    else if (hit('restart')) startFlight();
    else if (hit('pauseSettings')) openSettings('pause');
    else if (hit('endFlight') && flight.mode === 'free') endFreeFlight();
    else if (hit('quit')) {
      screen = 'title';
      makeFlight();
    }
    return;
  }
  if (screen === 'over' || screen === 'win') {
    if (hit('again')) startFlight();
    else if (hit('shutdown') && screen === 'win') {
      engineOff = true;
      flight.plane.engineRunning = false;
      sound.setStallWarn(false);
      sound.click();
      announce('Engine off. Flight complete.');
    }
    return;
  }
  if (screen === 'play') {
    if (hit('thrUp')) flight.plane.throttle = Math.min(1, flight.plane.throttle + 0.15);
    if (hit('thrDown')) flight.plane.throttle = Math.max(0, flight.plane.throttle - 0.15);
    if (hit('gear')) toggleGear();
    if (hit('camera')) toggleCamera();
  }
}

let currentButtons = [];

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!shotView) time += dt;
  ringFlash = Math.max(0, ringFlash - dt * 1.4);
  landmarkFlash = Math.max(0, landmarkFlash - dt * 0.5);
  shake = Math.max(0, shake - dt * 1.8);
  if (engineOff) flight.plane.rpm = Math.max(0, flight.plane.rpm - 300 * dt);

  // One-frame key edges (not while capturing a remap key).
  if (!capturing) {
    if (input.hit('Enter') && screen === 'title') startFlight();
    else if (input.hit('Enter') && (screen === 'over' || screen === 'win')) startFlight();
    if (input.hit('KeyR') && (screen === 'over' || screen === 'win' || screen === 'play' || screen === 'pause')) startFlight();
    if (input.hit('KeyM')) toggleMute();
    if ((input.hit(settings.bindings.pause) || input.hit('Escape')) && (screen === 'play' || screen === 'pause')) togglePause();
    if (input.hit(settings.bindings.camera) && screen === 'play') toggleCamera();
    if (input.hit(settings.bindings.gear) && screen === 'play') toggleGear();
    if (input.hit(settings.bindings.flaps) && screen === 'play') {
      changeFlaps(input.down('ShiftLeft') || input.down('ShiftRight'));
    }
    if (input.hit(settings.bindings.trimUp) && screen === 'play') changeTrim(1);
    if (input.hit(settings.bindings.trimDown) && screen === 'play') changeTrim(-1);
  }

  handleClicks();

  if (screen === 'play' && !shotView) {
    let ctl;
    if (autoPilot) {
      ctl = cruisePilot(flight);
    } else {
      const steer = Math.max(-1, Math.min(1, input.steer() * settings.steerSens));
      const pitchRaw = input.pitch() * settings.pitchSens;
      const pitch = settings.invertPitch ? -pitchRaw : pitchRaw;
      ctl = {
        steer,
        pitch: Math.max(-1, Math.min(1, pitch)),
        throttle: input.throttleDelta(),
      };
    }
    const events = stepFlight(flight, ctl, dt);
    handleEvents(events);
    sound.setEngine(flight.plane.rpm, flight.plane.throttle, !flight.plane.ground);
    sound.setStallWarn(flight.plane.stalled);
    if (flight.gearWarn && !prevGearWarn) {
      sound.gearBeep();
      pushAtc('⚠ GEAR — lower the gear for landing');
    }
    prevGearWarn = flight.gearWarn;
  } else {
    sound.setEngine(0, 0, false);
    sound.setStallWarn(false);
  }

  const view = {
    flight,
    plane: flight.plane,
    camera,
    screen,
    time,
    best,
    bests,
    muted,
    ringFlash,
    landmarkFlash,
    landmarkLabel,
    shake: settings.shake ? shake : 0,
    mouse: input.mouse,
    buttons: currentButtons,
    settings,
    quality: settings.quality,
    vignette: settings.vignette,
    livery: liveryById(settings.livery),
    checklist,
    allChecked: allChecked(),
    settingsTab,
    capturing,
    atc,
    engineOff,
  };
  drawGame(ctx, view);
  currentButtons = view.buttons;

  // Hint line during the first seconds of flight.
  if (screen === 'play' && time < hintUntil && camera === 'chase') {
    ctx.fillStyle = 'rgba(8, 16, 28, 0.6)';
    ctx.fillRect(300, GAME_H - 130, 680, 30);
    ctx.fillStyle = '#fff3d6';
    ctx.font = '15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('← → steer   •   ↑ ↓ pitch   •   Shift throttle   •   G gear   •   F flaps   •   T/Y trim', 640, GAME_H - 110);
  }

  input.endFrame();
  requestAnimationFrame(frame);
}

// Fit the 1280x800 canvas into the window, keeping its aspect.
function fit() {
  const scale = Math.min(window.innerWidth / GAME_W, window.innerHeight / GAME_H);
  canvas.style.width = `${Math.floor(GAME_W * scale)}px`;
  canvas.style.height = `${Math.floor(GAME_H * scale)}px`;
}
window.addEventListener('resize', fit);
fit();
canvas.width = GAME_W;
canvas.height = GAME_H;

announce('Coral Run, Island Hopper. Press Enter to fly.');
requestAnimationFrame(frame);

// Exposed for automated play-testing only.
window.__coral = {
  get screen() {
    return screen;
  },
  get flight() {
    return flight;
  },
  get camera() {
    return camera;
  },
  get settings() {
    return settings;
  },
  get courseId() {
    return settings.course;
  },
  get mode() {
    return settings.mode;
  },
  get aircraft() {
    return settings.aircraft;
  },
  get atc() {
    return atc;
  },
  start: startFlight,
  quickStart,
  setCourse(id) {
    settings.course = id;
    saveSettings(settings);
    makeFlight();
  },
  setMode(mode) {
    settings.mode = mode === 'free' ? 'free' : 'course';
    saveSettings(settings);
    makeFlight();
  },
  setAircraft(id) {
    settings.aircraft = id === 'seabird' ? 'seabird' : 'hopper';
    saveSettings(settings);
    makeFlight();
  },
  endFreeFlight,
  setLivery(id) {
    settings.livery = id;
    saveSettings(settings);
  },
  setAutopilot(on) {
    autoPilot = !!on;
  },
  openSettings(tab) {
    if (tab) settingsTab = tab;
    openSettings(screen === 'pause' ? 'pause' : 'title');
  },
};
