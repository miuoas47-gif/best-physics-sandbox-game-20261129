// Screenshot scenes: each one plays the real game forward from a fresh world for
// a fixed number of steps, so the frame is what a short game really looks like and
// the same seed always gives the same frame. The four scenes match the four
// screenshots: the title scene, a build in progress, a tower mid-collapse after a
// bomb, and the little car mid-flight off its ramp.
import { STEP, addBody, detonate, makeBody, stepWorld } from './physics.js';
import { buildBridge, buildRacer, buildTower } from './scenes.js';

const START_SECONDS = 3;
const BUILD_SECONDS = 4;

/**
 * Stage `name` in `world` and describe what the page should show over it:
 * whether the title card is up, which tool is active, and a placement ghost.
 */
export function stageShot(name, world, rng) {
  if (name === 'build') {
    buildBridge(world, rng);
    for (let i = 0; i < BUILD_SECONDS / STEP; i += 1) stepWorld(world, STEP);
    return {
      title: false,
      tool: 'plank',
      ghost: { shape: 'box', x: 640, y: world.floorY - 200, w: 150, h: 18, angle: 0.1, color: '#b5773a' },
      hint: 'Drag a plank into place — then watch the balls roll over your bridge.',
    };
  }
  if (name === 'collapse') {
    buildTower(world, rng);
    for (let i = 0; i < 1.0 / STEP; i += 1) stepWorld(world, STEP);
    // a bomb at the tower's foot, then the blast, then the debris in the air.
    const bomb = addBody(world, makeBody('bomb', 'circle', 640, world.floorY - 60, {
      r: 20, restitution: 0.2, friction: 0.4, color: '#22242a',
    }));
    detonate(world, bomb);
    for (let i = 0; i < 0.55 / STEP; i += 1) stepWorld(world, STEP);
    return { title: false, tool: 'bomb', ghost: null, hint: '' };
  }
  if (name === 'flight') {
    buildRacer(world, rng);
    // roll the car down the ramp and catch it just past the lip, in the air.
    let chassis = null;
    for (const b of world.bodies) {
      if (b.kind === 'plank' && !b.isStatic && b.color === '#d95f4b') chassis = b;
    }
    for (let i = 0; i < 300; i += 1) {
      stepWorld(world, STEP);
      if (chassis && chassis.x > 640) break;
    }
    return { title: false, tool: 'grab', ghost: null, hint: '' };
  }
  // start (and anything unknown): the tower, settled, under the title card.
  buildTower(world, rng);
  for (let i = 0; i < START_SECONDS / STEP; i += 1) stepWorld(world, STEP);
  return { title: true, tool: 'grab', ghost: null, hint: '' };
}
