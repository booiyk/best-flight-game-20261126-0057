// Coral Run — Island Hopper: bootstrap, state machine and game loop.
// Screens: title -> play <-> pause -> over / win. A ?shot= query stages a
// deterministic screenshot scene instead of starting the live game.
import { buildCourse } from './course.js';
import { createFlight, stepFlight, loadBest, saveBest } from './flight.js';
import { createSound } from './audio.js';
import { createInput, clickedIn, GAME_W, GAME_H } from './input.js';
import { drawGame } from './render.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed') || 1) || 1;
const shotName = params.get('shot');
const startCamera = params.get('camera') === 'cockpit' ? 'cockpit' : 'chase';

const input = createInput(canvas);
input.attach();
const sound = createSound();

// Losing the window mid-flight pauses the game, so the plane never flies
// on unattended while the tab is in the background. (Not in a staged
// screenshot scene, which never advances on its own anyway.)
window.addEventListener('blur', () => {
  if (screen === 'play' && !shotView) togglePause();
});

let flight = createFlight(buildCourse(seed));
let screen = 'title';
let camera = startCamera;
let best = loadBest();
let muted = false;
let ringFlash = 0;
let time = 0;
let last = performance.now();
let hintUntil = 0;
let shotView = null;

if (shotName) {
  shotView = stageShot(shotName, seed);
  flight = shotView.flight;
  screen = shotView.screen;
  camera = shotView.camera;
  time = shotView.time;
  best = Math.max(best, flight.score);
}

function announce(text) {
  if (statusEl) statusEl.textContent = text;
}

function startFlight() {
  flight = createFlight(buildCourse(seed));
  screen = 'play';
  camera = startCamera;
  ringFlash = 0;
  hintUntil = time + 12;
  sound.ensure();
  sound.click();
  announce('Flying. Steer with the arrow keys, throttle with Shift.');
}

function toggleGear() {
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
  sound.setMuted(muted);
}

function handleEvents(events) {
  for (let i = 0; i < events.length; i += 1) {
    const event = events[i];
    if (event === 'ring') {
      ringFlash = 1;
      sound.chime();
      announce(`Ring ${flight.ringsHit} of 8. Score ${flight.score}.`);
    } else if (event === 'takeoff') {
      sound.thud();
      announce('Airborne. Fly through the rings.');
    } else if (event === 'landed') {
      screen = 'win';
      best = saveBest(flight.score);
      sound.thud();
      announce(`Landed. Mission complete. Score ${flight.score}.`);
    } else if (event === 'crashed' || event === 'splash') {
      screen = 'over';
      best = saveBest(flight.score);
      sound.crash();
      announce(`${flight.crashReason}. Score ${flight.score}. Press R to fly again.`);
    } else if (event === 'touchdown') {
      sound.thud();
    } else if (event === 'fuelout') {
      announce('Fuel empty. Glide her down.');
    }
  }
}

function handleClicks() {
  const clicks = input.takeClicks();
  if (clicks.length === 0) return;
  sound.ensure();
  const buttons = currentButtons;
  if (screen === 'title') {
    if (clickedIn(clicks, buttonById(buttons, 'fly'))) startFlight();
    return;
  }
  if (screen === 'pause') {
    if (clickedIn(clicks, buttonById(buttons, 'resume'))) togglePause();
    return;
  }
  if (screen === 'over' || screen === 'win') {
    if (clickedIn(clicks, buttonById(buttons, 'again'))) startFlight();
    return;
  }
  if (clickedIn(clicks, buttonById(buttons, 'thrUp'))) flight.plane.throttle = Math.min(1, flight.plane.throttle + 0.15);
  if (clickedIn(clicks, buttonById(buttons, 'thrDown'))) flight.plane.throttle = Math.max(0, flight.plane.throttle - 0.15);
  if (clickedIn(clicks, buttonById(buttons, 'gear'))) toggleGear();
  if (clickedIn(clicks, buttonById(buttons, 'camera'))) toggleCamera();
}

function buttonById(buttons, id) {
  for (let i = 0; i < buttons.length; i += 1) {
    if (buttons[i].id === id) return buttons[i];
  }
  return { x: -9999, y: -9999, w: 0, h: 0 };
}

let currentButtons = [];

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!shotView) time += dt;
  ringFlash = Math.max(0, ringFlash - dt * 1.4);

  // One-frame key edges.
  if (input.hit('Enter') && (screen === 'title' || screen === 'over' || screen === 'win')) startFlight();
  if (input.hit('KeyR') && (screen === 'over' || screen === 'win' || screen === 'play' || screen === 'pause')) startFlight();
  if (input.hit('KeyM')) toggleMute();
  if (input.hit('KeyP') || input.hit('Escape')) togglePause();
  if (input.hit('KeyC') && screen === 'play') toggleCamera();
  if (input.hit('KeyG') && screen === 'play') toggleGear();

  handleClicks();

  if (screen === 'play' && !shotView) {
    const ctl = {
      steer: input.steer(),
      pitch: input.pitch(),
      throttle: input.throttleDelta(),
    };
    const events = stepFlight(flight, ctl, dt);
    handleEvents(events);
    sound.setEngine(flight.plane.throttle, flight.plane.speed, !flight.plane.ground);
  } else {
    sound.setEngine(0, 0, false);
  }

  const view = {
    flight,
    plane: flight.plane,
    camera,
    screen,
    time,
    best,
    muted,
    ringFlash,
    mouse: input.mouse,
    buttons: currentButtons,
  };
  drawGame(ctx, view);
  currentButtons = view.buttons;

  // Hint line during the first seconds of flight.
  if (screen === 'play' && time < hintUntil && camera === 'chase') {
    ctx.fillStyle = 'rgba(8, 16, 28, 0.6)';
    ctx.fillRect(360, GAME_H - 130, 560, 30);
    ctx.fillStyle = '#fff3d6';
    ctx.font = '15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('← → steer   •   ↑ ↓ pitch   •   Shift throttle   •   G gear   •   C camera', 640, GAME_H - 110);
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
  start: startFlight,
};
