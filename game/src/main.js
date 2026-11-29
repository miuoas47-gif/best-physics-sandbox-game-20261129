// Tumbleworks — boot, game loop, input and the toolbar.
// ?seed=N fixes the random stream. ?shot=start|build|collapse|flight (with
// &seed=N) stages that scene instead of running the loop, paints it twice and
// sets window.__shotReady for a screenshot.
import { STEP, addBody, createWorld, detonate, makeBody, removeBody, stepWorld } from './physics.js';
import { createRandom } from './random.js';
import { createRenderer, WORLD_W } from './render.js';
import { createAudio } from './audio.js';
import { buildBridge, buildDominoes, buildRacer, buildStarter, buildTower, BALL_COLORS, BALLOON_COLORS } from './scenes.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
const rng = createRandom(seed);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const titleCard = document.getElementById('titleCard');
const stats = document.getElementById('stats');
const renderer = createRenderer(canvas, seed);
const worldH = renderer.resize();
const world = createWorld(WORLD_W, worldH - 56);
const audio = createAudio();

const state = {
  tool: 'grab',
  paused: false,
  dragBody: null,
  dragStart: null,
  plankStart: null,
  pointer: { x: 0, y: 0, down: false },
  ballColor: 0,
  balloonColor: 0,
  placed: 0,
  frames: 0,
  fps: 60,
  lastFpsAt: performance.now(),
};

function announce(message) {
  status.textContent = message;
}

function setTool(tool) {
  state.tool = tool;
  for (const b of document.querySelectorAll('.tool')) {
    b.classList.toggle('active', b.dataset.tool === tool);
  }
  announce(`${tool} tool selected.`);
}

function toWorld(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (clientX - rect.left) / renderer.scale,
    y: (clientY - rect.top) / renderer.scale,
  };
}

function bodyAt(x, y) {
  for (let i = world.bodies.length - 1; i >= 0; i -= 1) {
    const b = world.bodies[i];
    if (b.dead) continue;
    if (b.shape === 'circle') {
      if (Math.hypot(x - b.x, y - b.y) <= b.r + 4) return b;
    } else {
      const c = Math.cos(-b.angle);
      const s = Math.sin(-b.angle);
      const dx = x - b.x;
      const dy = y - b.y;
      const lx = dx * c - dy * s;
      const ly = dx * s + dy * c;
      if (Math.abs(lx) <= b.hw + 4 && Math.abs(ly) <= b.hh + 4) return b;
    }
  }
  return null;
}

function spawnAt(tool, x, y) {
  const fx = Math.max(30, Math.min(WORLD_W - 30, x));
  const fy = Math.max(30, Math.min(world.floorY - 30, y));
  let body = null;
  if (tool === 'ball') {
    body = makeBody('ball', 'circle', fx, fy, {
      r: 22, restitution: 0.72, friction: 0.35,
      color: BALL_COLORS[state.ballColor++ % BALL_COLORS.length],
    });
  } else if (tool === 'box') {
    body = makeBody('box', 'box', fx, fy, {
      w: 46, h: 46, restitution: 0.12, friction: 0.65, color: '#c98f4e',
    });
  } else if (tool === 'wheel') {
    body = makeBody('wheel', 'circle', fx, fy, {
      r: 30, restitution: 0.25, friction: 1.1, color: '#33383f', density: 1.4,
    });
  } else if (tool === 'balloon') {
    body = makeBody('balloon', 'circle', fx, fy, {
      r: 26, restitution: 0.55, friction: 0.2, density: 0.25,
      color: BALLOON_COLORS[state.balloonColor++ % BALLOON_COLORS.length],
    });
  } else if (tool === 'bomb') {
    body = makeBody('bomb', 'circle', fx, fy, {
      r: 20, restitution: 0.2, friction: 0.4, color: '#22242a',
    });
  } else if (tool === 'pin') {
    body = makeBody('pin', 'circle', fx, fy, {
      r: 10, isStatic: true, restitution: 0.3, friction: 0.8, color: '#7d838d',
    });
  }
  if (!body) return null;
  addBody(world, body);
  state.placed += 1;
  return body;
}

function explodeBomb(bomb) {
  detonate(world, bomb);
  audio.boom();
  announce('Boom! The bomb went off.');
}

function clearWorld() {
  for (const b of world.bodies) b.dead = true;
  world.bodies = [];
  world.joints = [];
  world.particles = [];
  state.placed = 0;
  announce('Cleared. Build something new.');
}

function runDemo(name) {
  clearWorld();
  // a demo is something to watch: make sure the world is running.
  if (state.paused) togglePause();
  if (name === 'tower') buildTower(world, rng);
  else if (name === 'bridge') buildBridge(world, rng);
  else if (name === 'racer') buildRacer(world, rng);
  else if (name === 'dominoes') buildDominoes(world, rng);
  announce(`Demo: ${name}.`);
}

// ---- pointer input -----------------------------------------------------------

canvas.addEventListener('pointerdown', (event) => {
  audio.unlock();
  hideTitle();
  const p = toWorld(event.clientX, event.clientY);
  state.pointer = { x: p.x, y: p.y, down: true };
  canvas.setPointerCapture(event.pointerId);
  if (state.tool === 'grab') {
    const body = bodyAt(p.x, p.y);
    if (body && !body.isStatic) {
      state.dragBody = body;
      const c = Math.cos(-body.angle);
      const s = Math.sin(-body.angle);
      const dx = p.x - body.x;
      const dy = p.y - body.y;
      world.drag = {
        body,
        lx: dx * c - dy * s,
        ly: dx * s + dy * c,
        tx: p.x,
        ty: p.y,
      };
    }
    return;
  }
  if (state.tool === 'erase') {
    const body = bodyAt(p.x, p.y);
    if (body) {
      removeBody(world, body);
      audio.click();
    }
    return;
  }
  if (state.tool === 'bomb') {
    const body = bodyAt(p.x, p.y);
    if (body && body.kind === 'bomb') {
      explodeBomb(body);
      return;
    }
  }
  if (state.tool === 'plank') {
    state.plankStart = p;
    return;
  }
  spawnAt(state.tool, p.x, p.y);
  audio.click();
});

canvas.addEventListener('pointermove', (event) => {
  const p = toWorld(event.clientX, event.clientY);
  state.pointer = { x: p.x, y: p.y, down: state.pointer.down };
  if (world.drag) {
    world.drag.tx = p.x;
    world.drag.ty = p.y;
  }
  if (state.tool === 'erase' && state.pointer.down) {
    const body = bodyAt(p.x, p.y);
    if (body) removeBody(world, body);
  }
});

function endPointer(event) {
  const p = toWorld(event.clientX, event.clientY);
  if (state.plankStart && state.tool === 'plank') {
    const a = state.plankStart;
    const dx = p.x - a.x;
    const dy = p.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len >= 30) {
      const clamped = Math.min(len, 320);
      const angle = Math.atan2(dy, dx);
      const mx = a.x + (Math.cos(angle) * clamped) / 2;
      const my = a.y + (Math.sin(angle) * clamped) / 2;
      addBody(world, makeBody('plank', 'box', mx, my, {
        w: clamped, h: 18, angle, restitution: 0.1, friction: 0.6, color: '#b5773a',
      }));
      state.placed += 1;
      audio.click();
    }
    state.plankStart = null;
  }
  state.pointer.down = false;
  state.dragBody = null;
  world.drag = null;
}

canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

window.addEventListener('keydown', (event) => {
  const keys = { 1: 'grab', 2: 'ball', 3: 'box', 4: 'plank', 5: 'wheel', 6: 'balloon', 7: 'bomb', 8: 'pin', 9: 'erase' };
  if (keys[event.key]) {
    setTool(keys[event.key]);
    hideTitle();
  } else if (event.key === ' ') {
    event.preventDefault();
    togglePause();
  } else if (event.key === 'c' || event.key === 'C') {
    clearWorld();
  }
});

function hideTitle() {
  titleCard.classList.add('hidden');
}

function togglePause() {
  state.paused = !state.paused;
  world.paused = state.paused;
  document.getElementById('pauseBtn').textContent = state.paused ? 'Play' : 'Pause';
  announce(state.paused ? 'Paused.' : 'Playing.');
}

// ---- toolbar -----------------------------------------------------------------

for (const b of document.querySelectorAll('.tool')) {
  b.addEventListener('click', () => {
    setTool(b.dataset.tool);
    hideTitle();
    audio.unlock();
    audio.click();
  });
}
for (const b of document.querySelectorAll('.demo')) {
  b.addEventListener('click', () => {
    runDemo(b.dataset.scene);
    hideTitle();
    audio.unlock();
    audio.click();
  });
}
document.getElementById('pauseBtn').addEventListener('click', togglePause);
document.getElementById('clearBtn').addEventListener('click', () => {
  clearWorld();
  audio.click();
});
document.getElementById('soundBtn').addEventListener('click', (event) => {
  const muted = audio.toggleMute();
  event.currentTarget.textContent = muted ? 'Sound off' : 'Sound on';
});
const gravityRange = document.getElementById('gravityRange');
const gravityVal = document.getElementById('gravityVal');
gravityRange.addEventListener('input', () => {
  world.gravity = Number(gravityRange.value);
  gravityVal.textContent = `${world.gravity} px/s²`;
});
const windRange = document.getElementById('windRange');
const windVal = document.getElementById('windVal');
windRange.addEventListener('input', () => {
  world.wind = Number(windRange.value);
  windVal.textContent = windRange.value > 0 ? `wind +${windRange.value}` : `wind ${windRange.value}`;
});

// ---- views, loop and shots ----------------------------------------------------

function currentView() {
  const view = { ghost: null, dragLine: null };
  if (state.tool === 'plank' && state.plankStart) {
    const a = state.plankStart;
    const p = state.pointer;
    const dx = p.x - a.x;
    const dy = p.y - a.y;
    const len = Math.min(Math.hypot(dx, dy), 320);
    const angle = Math.atan2(dy, dx);
    view.ghost = {
      shape: 'box',
      x: a.x + (Math.cos(angle) * len) / 2,
      y: a.y + (Math.sin(angle) * len) / 2,
      w: Math.max(len, 1),
      h: 18,
      angle,
      color: '#b5773a',
    };
  } else if (state.tool !== 'grab' && state.tool !== 'erase') {
    const p = state.pointer;
    if (p.x > 0 && p.y > 0 && p.y < world.floorY) {
      const spec = {
        ball: { shape: 'circle', r: 22, color: '#e84a4a' },
        box: { shape: 'box', w: 46, h: 46, color: '#c98f4e' },
        wheel: { shape: 'circle', r: 30, color: '#33383f' },
        balloon: { shape: 'circle', r: 26, color: '#3e9be8' },
        bomb: { shape: 'circle', r: 20, color: '#22242a' },
        pin: { shape: 'circle', r: 10, color: '#7d838d' },
      }[state.tool];
      if (spec) view.ghost = { ...spec, x: p.x, y: p.y, angle: 0 };
    }
  }
  if (world.drag && state.dragBody) {
    view.dragLine = {
      x1: state.dragBody.x,
      y1: state.dragBody.y,
      x2: state.pointer.x,
      y2: state.pointer.y,
    };
  }
  return view;
}

function handleRemovals() {
  for (const body of world.removed) {
    if (body.kind === 'balloon') audio.pop();
  }
  world.removed = [];
}

function tickStats(now) {
  state.frames += 1;
  if (now - state.lastFpsAt >= 500) {
    state.fps = Math.round((state.frames * 1000) / (now - state.lastFpsAt));
    state.frames = 0;
    state.lastFpsAt = now;
    stats.textContent = `${world.bodies.length} parts · ${state.fps} fps · ${state.placed} placed`;
  }
}

function runGame() {
  buildStarter(world, rng);
  announce('Tumbleworks. Pick a tool, then click the world to build.');
  let last = performance.now();
  let acc = 0;
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.25);
    last = now;
    acc += dt;
    let n = 0;
    while (acc >= STEP && n < 5) {
      stepWorld(world, STEP);
      acc -= STEP;
      n += 1;
    }
    if (n === 5) acc = 0;
    if (world.maxImpact > 300) audio.thud(world.maxImpact);
    handleRemovals();
    // clouds drift with the wind, live only.
    for (const c of renderer.clouds) {
      c.x += (world.wind * 0.02 + c.v * 0.1) * dt;
      if (c.x > WORLD_W + 80) c.x = -80;
      if (c.x < -90) c.x = WORLD_W + 80;
    }
    renderer.draw(world, currentView());
    tickStats(now);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

function runShot(name) {
  const scene = stageShot(name, world, rng);
  titleCard.classList.toggle('hidden', !scene.title);
  setTool(scene.tool || 'grab');
  stats.textContent = `${world.bodies.length} parts · staged scene`;
  const view = { ghost: scene.ghost || null, dragLine: null };
  let painted = 0;
  function paint() {
    renderer.draw(world, view);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

window.addEventListener('resize', () => {
  const h = renderer.resize();
  world.floorY = h - 56;
});

setTool('grab');
if (shot) runShot(shot);
else runGame();
