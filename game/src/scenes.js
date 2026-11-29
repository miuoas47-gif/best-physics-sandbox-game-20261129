// Demo scenes: pre-built constructions the player can drop in with one click,
// and the staged scenes the screenshots are taken from. Every builder takes the
// world's floor and width, so scenes work at any window size. Positions are
// deterministic for a given seed.
import { addBody, addJoint, makeBody } from './physics.js';

export const WOOD = '#c98f4e';
export const WOOD_DARK = '#a86f35';
export const PLANK = '#b5773a';
export const METAL = '#7d838d';
export const BALL_COLORS = ['#e84a4a', '#3e9be8', '#43b581', '#f2b234', '#9b59d0'];
export const BALLOON_COLORS = ['#e84a4a', '#3e9be8', '#f2b234', '#43b581'];

function box(world, x, y, w, h, angle = 0, extra = {}) {
  return addBody(world, makeBody('box', 'box', x, y, {
    w, h, angle, restitution: 0.12, friction: 0.65, color: WOOD, ...extra,
  }));
}

function ball(world, x, y, r = 22, extra = {}) {
  return addBody(world, makeBody('ball', 'circle', x, y, {
    r, restitution: 0.72, friction: 0.35, color: BALL_COLORS[0], ...extra,
  }));
}

function wheel(world, x, y, r = 30) {
  return addBody(world, makeBody('wheel', 'circle', x, y, {
    r, restitution: 0.25, friction: 1.1, color: '#33383f', density: 1.4,
  }));
}

function balloon(world, x, y, color) {
  return addBody(world, makeBody('balloon', 'circle', x, y, {
    r: 26, restitution: 0.55, friction: 0.2, color, density: 0.25,
  }));
}

function plank(world, x, y, w, angle = 0, extra = {}) {
  return addBody(world, makeBody('plank', 'box', x, y, {
    w, h: 18, angle, restitution: 0.1, friction: 0.6, color: PLANK, ...extra,
  }));
}

function pin(world, x, y) {
  return addBody(world, makeBody('pin', 'circle', x, y, {
    r: 10, isStatic: true, color: METAL, restitution: 0.3, friction: 0.8,
  }));
}

/** A wobbly tower of boxes and planks, with balls and a balloon beside it. */
export function buildTower(world, rng) {
  const f = world.floorY;
  const cx = 640;
  box(world, cx - 60, f - 23, 120, 46);
  box(world, cx + 60, f - 23, 120, 46);
  plank(world, cx, f - 70, 300);
  box(world, cx - 50, f - 116, 92, 46);
  box(world, cx + 50, f - 116, 92, 46);
  plank(world, cx, f - 162, 250);
  box(world, cx, f - 208, 92, 46);
  plank(world, cx, f - 254, 200);
  box(world, cx - 30, f - 300, 70, 46);
  box(world, cx + 34, f - 300, 70, 46);
  plank(world, cx, f - 346, 170);
  ball(world, cx - 200, f - 22, 22, { color: BALL_COLORS[0] });
  ball(world, cx - 150, f - 22, 22, { color: BALL_COLORS[1] });
  ball(world, cx + 190, f - 22, 22, { color: BALL_COLORS[2] });
  balloon(world, cx + 280, f - 190, BALLOON_COLORS[1]);
  balloon(world, cx - 240, f - 170, BALLOON_COLORS[2]);
}

/** A bridge across three pillars, with balls rolling over it. */
export function buildBridge(world, rng) {
  const f = world.floorY;
  // three pillars, two columns wide and three boxes high, so the deck has a
  // solid footing and the balls cannot topple it.
  for (const px of [330, 640, 950]) {
    for (let level = 0; level < 3; level += 1) {
      box(world, px - 46, f - 23 - level * 46, 90, 46);
      box(world, px + 46, f - 23 - level * 46, 90, 46);
    }
  }
  // deck: two long planks, each resting on two pillars.
  const deckY = f - 147;
  plank(world, 485, deckY, 330, 0);
  plank(world, 795, deckY, 330, 0);
  // balls on the deck and rolling in.
  ball(world, 430, deckY - 22, 22, { color: BALL_COLORS[1], vx: 30 });
  ball(world, 640, deckY - 22, 22, { color: BALL_COLORS[0], vx: 20 });
  ball(world, 880, deckY - 22, 22, { color: BALL_COLORS[3], vx: -20 });
  ball(world, 180, f - 22, 22, { color: BALL_COLORS[2], vx: 100 });
  balloon(world, 1120, f - 180, BALLOON_COLORS[0]);
}

/** A little car (chassis plank jointed to two wheels) at the top of a ramp. */
export function buildRacer(world, rng) {
  const f = world.floorY;
  // one long launch ramp, high on the left, its lip in the air on the right,
  // held up by two static posts.
  plank(world, 315, f - 205, 560, 0.24, { isStatic: true, color: '#8a6b4a' });
  box(world, 150, f - 118, 70, 236, 0, { isStatic: true, color: '#8a6b4a' });
  box(world, 420, f - 85, 70, 170, 0, { isStatic: true, color: '#8a6b4a' });
  // car: chassis + two wheels on revolute axles (a joint with rest 0 pins the
  // wheel centre to the point 39 px below the chassis centreline), so the
  // wheels spin freely and the car rolls down the ramp as one.
  const chassis = plank(world, 150, f - 320, 150, 0.24, { color: '#d95f4b' });
  const w1 = wheel(world, 97, f - 293, 28);
  const w2 = wheel(world, 184, f - 272, 28);
  addJoint(world, chassis, w1, -45, 39, 0, 0);
  addJoint(world, chassis, w2, 45, 39, 0, 0);
  // (No passenger: a box riding on top slides forward as the car picks up
  // speed and pitches the chassis nose-down, lifting the rear wheel.)
  // ground props: balls waiting near the landing zone, balloons above.
  ball(world, 700, f - 22, 22, { color: BALL_COLORS[2] });
  ball(world, 760, f - 22, 22, { color: BALL_COLORS[3] });
  ball(world, 1080, f - 22, 22, { color: BALL_COLORS[0] });
  balloon(world, 900, f - 200, BALLOON_COLORS[3]);
  balloon(world, 1150, f - 220, BALLOON_COLORS[1]);
  pin(world, 1000, f - 10);
}

/** A row of domino planks, with a ball to knock the first one over. */
export function buildDominoes(world, rng) {
  const f = world.floorY;
  for (let i = 0; i < 9; i += 1) {
    const x = 300 + i * 62;
    // standing planks, each leaning a hair toward the next.
    plank(world, x, f - 55, 18, 0, { w: 18, h: 110, angle: 0.02, color: i % 2 ? '#3e9be8' : '#e84a4a' });
  }
  // the trigger ball, rolling in from the left.
  ball(world, 120, f - 22, 22, { color: BALL_COLORS[3], vx: 260 });
  // a little tower at the end for the last domino to hit.
  box(world, 950, f - 23, 90, 46);
  box(world, 950, f - 69, 70, 46);
  ball(world, 950, f - 114, 20, { color: BALL_COLORS[1] });
  balloon(world, 1150, f - 170, BALLOON_COLORS[0]);
}

/** The scene a fresh load opens with: a small tower, balls, a balloon. */
export function buildStarter(world, rng) {
  const f = world.floorY;
  box(world, 560, f - 23, 110, 46);
  box(world, 680, f - 23, 110, 46);
  plank(world, 620, f - 70, 260);
  box(world, 620, f - 116, 80, 46);
  plank(world, 620, f - 162, 190);
  ball(world, 420, f - 22, 22, { color: BALL_COLORS[0] });
  ball(world, 820, f - 22, 22, { color: BALL_COLORS[2] });
  ball(world, 900, f - 22, 22, { color: BALL_COLORS[1] });
  balloon(world, 1050, f - 170, BALLOON_COLORS[2]);
}
