// Tumbleworks physics: a small 2D rigid-body engine, written for this game.
// Bodies are circles or oriented boxes. The world steps in fixed 1/60 s slices,
// solves contacts with sequential impulses (normal + friction, with restitution
// and a positional correction), and keeps everything inside a floor and two walls.
// No dependencies, no network, no wall-clock use: stepping is fully deterministic
// for a given sequence of inputs, so staged scenes always render the same frame.

export const STEP = 1 / 60;

let nextId = 1;

/** A body: position, angle, velocities, shape, material and kind. */
export function makeBody(kind, shape, x, y, opts = {}) {
  const body = {
    id: nextId,
    kind,
    shape,
    x,
    y,
    angle: opts.angle ?? 0,
    vx: opts.vx ?? 0,
    vy: opts.vy ?? 0,
    av: opts.av ?? 0,
    r: opts.r ?? 0,
    w: opts.w ?? 0,
    h: opts.h ?? 0,
    restitution: opts.restitution ?? 0.2,
    friction: opts.friction ?? 0.5,
    isStatic: opts.isStatic ?? false,
    color: opts.color ?? '#888888',
    // balloons rise; bombs detonate; pins never move.
    balloon: kind === 'balloon',
    bomb: kind === 'bomb',
    pin: kind === 'pin',
    dead: false,
    // corners, recomputed each step for boxes.
    corners: null,
    // half extents, for boxes.
    hw: 0,
    hh: 0,
    invMass: 0,
    invI: 0,
  };
  nextId += 1;
  if (shape === 'circle') {
    const density = opts.density ?? 1;
    const mass = Math.PI * body.r * body.r * density * 0.001;
    body.invMass = body.isStatic ? 0 : 1 / mass;
    body.invI = body.isStatic ? 0 : 1 / (0.5 * mass * body.r * body.r);
  } else {
    body.hw = body.w / 2;
    body.hh = body.h / 2;
    const density = opts.density ?? 1;
    const mass = body.w * body.h * density * 0.001;
    body.invMass = body.isStatic ? 0 : 1 / mass;
    body.invI = body.isStatic ? 0 : 1 / ((mass * (body.w * body.w + body.h * body.h)) / 12);
  }
  if (body.isStatic) {
    body.invMass = 0;
    body.invI = 0;
  }
  return body;
}

export function createWorld(width, floorY) {
  return {
    width,
    floorY,
    gravity: 900,
    wind: 0,
    bodies: [],
    particles: [],
    // bodies removed this step (popped balloons, detonated bombs, escapees).
    removed: [],
    // distance joints: { a, b, ax, ay, bx, by, rest } in local anchor coords.
    joints: [],
    // strongest impact this step, for sound + dust.
    maxImpact: 0,
    // the mouse spring, set by the game: { body, lx, ly, tx, ty } or null.
    drag: null,
    paused: false,
    time: 0,
  };
}

export function addBody(world, body) {
  world.bodies.push(body);
  return body;
}

export function removeBody(world, body) {
  body.dead = true;
}

/** World-space corners of a box body. */
function computeCorners(body) {
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  const { hw, hh } = body;
  const local = [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
  ];
  body.corners = local.map(([lx, ly]) => ({
    x: body.x + lx * c - ly * s,
    y: body.y + lx * s + ly * c,
  }));
}

function pointVelocity(body, px, py) {
  const rx = px - body.x;
  const ry = py - body.y;
  return { vx: body.vx - body.av * ry, vy: body.vy + body.av * rx };
}

function applyImpulse(body, px, py, jx, jy) {
  if (body.invMass === 0) return;
  body.vx += jx * body.invMass;
  body.vy += jy * body.invMass;
  const rx = px - body.x;
  const ry = py - body.y;
  body.av += body.invI * (rx * jy - ry * jx);
}

// ---- contacts ---------------------------------------------------------------

/** One contact point between two bodies (or a body and the floor/walls). */
function makeContact(a, b, px, py, nx, ny, pen) {
  return { a, b, px, py, nx, ny, pen, jn: 0, jt: 0 };
}

function circleCircle(a, b, out) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const distSq = dx * dx + dy * dy;
  const rSum = a.r + b.r;
  if (distSq >= rSum * rSum || distSq === 0) return;
  const dist = Math.sqrt(distSq);
  const nx = dx / dist;
  const ny = dy / dist;
  out.push(makeContact(a, b, a.x + nx * a.r, a.y + ny * a.r, nx, ny, rSum - dist));
}

function circleBox(circle, box, out) {
  const c = Math.cos(-box.angle);
  const s = Math.sin(-box.angle);
  const dx = circle.x - box.x;
  const dy = circle.y - box.y;
  const lx = dx * c - dy * s;
  const ly = dx * s + dy * c;
  const cx = Math.max(-box.hw, Math.min(box.hw, lx));
  const cy = Math.max(-box.hh, Math.min(box.hh, ly));
  const inside = lx === cx && ly === cy;
  // back to world space: rotate the clamped point by the box angle.
  const wc = Math.cos(box.angle);
  const ws = Math.sin(box.angle);
  const px = box.x + cx * wc - cy * ws;
  const py = box.y + cx * ws + cy * wc;
  if (inside) {
    // push the circle out along the shallowest axis.
    const pxPen = box.hw - Math.abs(lx);
    const pyPen = box.hh - Math.abs(ly);
    let nx;
    let ny;
    let pen;
    if (pxPen < pyPen) {
      nx = (lx >= 0 ? 1 : -1) * wc;
      ny = (lx >= 0 ? 1 : -1) * ws;
      pen = pxPen + circle.r;
    } else {
      nx = (ly >= 0 ? 1 : -1) * -ws;
      ny = (ly >= 0 ? 1 : -1) * wc;
      pen = pyPen + circle.r;
    }
    // normal must point from the box toward the circle.
    const dot = (circle.x - box.x) * nx + (circle.y - box.y) * ny;
    if (dot < 0) {
      nx = -nx;
      ny = -ny;
    }
    out.push(makeContact(box, circle, px, py, nx, ny, pen));
    return;
  }
  const ddx = circle.x - px;
  const ddy = circle.y - py;
  const distSq = ddx * ddx + ddy * ddy;
  if (distSq >= circle.r * circle.r || distSq === 0) return;
  const dist = Math.sqrt(distSq);
  out.push(makeContact(box, circle, px, py, ddx / dist, ddy / dist, circle.r - dist));
}

function projectOnto(corners, ax, ay) {
  let min = Infinity;
  let max = -Infinity;
  for (const p of corners) {
    const v = p.x * ax + p.y * ay;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return { min, max };
}

function vertexInsideBox(px, py, box) {
  const c = Math.cos(-box.angle);
  const s = Math.sin(-box.angle);
  const dx = px - box.x;
  const dy = py - box.y;
  const lx = dx * c - dy * s;
  const ly = dx * s + dy * c;
  return Math.abs(lx) <= box.hw + 0.5 && Math.abs(ly) <= box.hh + 0.5;
}

function boxBox(a, b, out) {
  const axes = [];
  for (const body of [a, b]) {
    const c = Math.cos(body.angle);
    const s = Math.sin(body.angle);
    axes.push([c, s]);
    axes.push([-s, c]);
  }
  let bestOverlap = Infinity;
  let bestAxis = null;
  for (const [ax, ay] of axes) {
    const pa = projectOnto(a.corners, ax, ay);
    const pb = projectOnto(b.corners, ax, ay);
    const overlap = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min);
    if (overlap <= 0) return;
    if (overlap < bestOverlap) {
      bestOverlap = overlap;
      bestAxis = [ax, ay];
    }
  }
  let [nx, ny] = bestAxis;
  // normal points from A toward B.
  if ((b.x - a.x) * nx + (b.y - a.y) * ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  // contacts: vertices of each box that lie inside the other, deepest two.
  const found = [];
  for (const p of a.corners) if (vertexInsideBox(p.x, p.y, b)) found.push(p);
  for (const p of b.corners) if (vertexInsideBox(p.x, p.y, a)) found.push(p);
  if (found.length === 0) {
    // boxes overlap but no vertex is inside (edge crossing): use the midpoint.
    found.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  }
  // deepest first, keep at most two, so a stack rests on two points.
  found.sort((p, q) => {
    const dp = (p.x - a.x) * nx + (p.y - a.y) * ny;
    const dq = (q.x - a.x) * nx + (q.y - a.y) * ny;
    return dq - dp;
  });
  for (const p of found.slice(0, 2)) out.push(makeContact(a, b, p.x, p.y, nx, ny, bestOverlap));
}

function collide(a, b, out) {
  if (a.isStatic && b.isStatic) return;
  if (a.shape === 'circle' && b.shape === 'circle') circleCircle(a, b, out);
  else if (a.shape === 'circle' && b.shape === 'box') circleBox(a, b, out);
  else if (a.shape === 'box' && b.shape === 'circle') circleBox(b, a, out);
  else boxBox(a, b, out);
}

/** Contacts with the floor and side walls, as contacts against a static body. */
function boundsContacts(world, body, out) {
  const floor = { isStatic: true, invMass: 0, invI: 0, x: 0, y: world.floorY, shape: 'plane' };
  if (body.shape === 'circle') {
    if (body.y + body.r > world.floorY) {
      out.push(makeContact(floor, body, body.x, world.floorY, 0, -1, body.y + body.r - world.floorY));
    }
    if (body.x - body.r < 0) {
      out.push(makeContact(floor, body, 0, body.y, 1, 0, body.r - body.x));
    }
    if (body.x + body.r > world.width) {
      out.push(makeContact(floor, body, world.width, body.y, -1, 0, body.x + body.r - world.width));
    }
    return;
  }
  // box: its deepest corners against each plane.
  const floorHits = [];
  const leftHits = [];
  const rightHits = [];
  for (const p of body.corners) {
    if (p.y > world.floorY) floorHits.push(p);
    if (p.x < 0) leftHits.push(p);
    if (p.x > world.width) rightHits.push(p);
  }
  floorHits.sort((p, q) => q.y - p.y);
  for (const p of floorHits.slice(0, 2)) {
    out.push(makeContact(floor, body, p.x, world.floorY, 0, -1, p.y - world.floorY));
  }
  leftHits.sort((p, q) => p.x - q.x);
  for (const p of leftHits.slice(0, 2)) {
    out.push(makeContact(floor, body, 0, p.y, 1, 0, -p.x));
  }
  rightHits.sort((p, q) => q.x - p.x);
  for (const p of rightHits.slice(0, 2)) {
    out.push(makeContact(floor, body, world.width, p.y, -1, 0, p.x - world.width));
  }
}

// ---- stepping ---------------------------------------------------------------

function solveContacts(contacts, world) {
  for (const c of contacts) {
    const { a, b } = c;
    const va = a.shape === 'plane' ? { vx: 0, vy: 0 } : pointVelocity(a, c.px, c.py);
    const vb = b.shape === 'plane' ? { vx: 0, vy: 0 } : pointVelocity(b, c.px, c.py);
    const rvx = vb.vx - va.vx;
    const rvy = vb.vy - va.vy;
    const vn = rvx * c.nx + rvy * c.ny;
    const restitution = Math.max(a.restitution ?? 0, b.restitution ?? 0);
    const bias = vn < -60 ? -restitution * vn : 0;
    const invMassSum =
      (a.invMass ?? 0) + (b.invMass ?? 0) +
      (a.invI ?? 0) * Math.pow((c.px - a.x) * c.ny - (c.py - a.y) * c.nx, 2) +
      (b.invI ?? 0) * Math.pow((c.px - b.x) * c.ny - (c.py - b.y) * c.nx, 2);
    if (invMassSum === 0) continue;
    // normal impulse, accumulated and clamped so contacts never pull.
    let jn = (-(vn - bias)) / invMassSum;
    const oldJn = c.jn;
    c.jn = Math.max(0, oldJn + jn);
    jn = c.jn - oldJn;
    applyImpulse(a, c.px, c.py, -jn * c.nx, -jn * c.ny);
    applyImpulse(b, c.px, c.py, jn * c.nx, jn * c.ny);
    // friction, from the fresh relative velocity.
    const va2 = a.shape === 'plane' ? { vx: 0, vy: 0 } : pointVelocity(a, c.px, c.py);
    const vb2 = b.shape === 'plane' ? { vx: 0, vy: 0 } : pointVelocity(b, c.px, c.py);
    const tx = -c.ny;
    const ty = c.nx;
    const vt = (vb2.vx - va2.vx) * tx + (vb2.vy - va2.vy) * ty;
    const friction = ((a.friction ?? 0.5) + (b.friction ?? 0.5)) / 2;
    let jt = -vt / invMassSum;
    const maxFriction = friction * c.jn;
    const oldJt = c.jt;
    c.jt = Math.max(-maxFriction, Math.min(maxFriction, oldJt + jt));
    jt = c.jt - oldJt;
    applyImpulse(a, c.px, c.py, -jt * tx, -jt * ty);
    applyImpulse(b, c.px, c.py, jt * tx, jt * ty);
    if (vn < -world.maxImpact) world.maxImpact = -vn;
  }
}

function positionalCorrection(contacts) {
  for (const c of contacts) {
    const { a, b } = c;
    const totalInv = (a.invMass ?? 0) + (b.invMass ?? 0);
    if (totalInv === 0 || c.pen <= 0.5) continue;
    const push = Math.min(c.pen - 0.5, 4) * 0.4;
    const ax = (c.nx * push * (a.invMass ?? 0)) / totalInv;
    const ay = (c.ny * push * (a.invMass ?? 0)) / totalInv;
    const bx = (c.nx * push * (b.invMass ?? 0)) / totalInv;
    const by = (c.ny * push * (b.invMass ?? 0)) / totalInv;
    a.x -= ax;
    a.y -= ay;
    b.x += bx;
    b.y += by;
  }
}

function applyDrag(world, dt) {
  const drag = world.drag;
  if (!drag || !drag.body || drag.body.dead) return;
  const body = drag.body;
  const px = body.x + drag.lx * Math.cos(body.angle) - drag.ly * Math.sin(body.angle);
  const py = body.y + drag.lx * Math.sin(body.angle) + drag.ly * Math.cos(body.angle);
  const pv = pointVelocity(body, px, py);
  // stiff spring + damping toward the cursor; clamped so a fling stays sane.
  let ax = (drag.tx - px) * 60 - pv.vx * 12;
  let ay = (drag.ty - py) * 60 - pv.vy * 12;
  const mag = Math.hypot(ax, ay);
  const maxA = 9000;
  if (mag > maxA) {
    ax = (ax / mag) * maxA;
    ay = (ay / mag) * maxA;
  }
  // impulse = mass * acceleration * dt, applied at the grab point.
  if (body.invMass > 0) {
    applyImpulse(body, px, py, (ax * dt) / body.invMass, (ay * dt) / body.invMass);
  }
}

export function addJoint(world, a, b, ax, ay, bx, by) {
  // anchors are local to each body: rotate them into the world to measure the rest length.
  const ca = Math.cos(a.angle);
  const sa = Math.sin(a.angle);
  const cb = Math.cos(b.angle);
  const sb = Math.sin(b.angle);
  const pax = a.x + ax * ca - ay * sa;
  const pay = a.y + ax * sa + ay * ca;
  const pbx = b.x + bx * cb - by * sb;
  const pby = b.y + bx * sb + by * cb;
  const rest = Math.hypot(pbx - pax, pby - pay);
  world.joints.push({ a, b, ax, ay, bx, by, rest });
  return world.joints[world.joints.length - 1];
}

/** Keep two bodies' anchor points at their rest distance: a weld with a little
 * give. A joint whose anchors start together (rest 0) pins them: a revolute
 * axle, so a wheel spins freely around the point on the chassis. */
function solveJoints(world, dt) {
  for (const j of world.joints) {
    if (j.a.dead || j.b.dead) continue;
    const ca = Math.cos(j.a.angle);
    const sa = Math.sin(j.a.angle);
    const cb = Math.cos(j.b.angle);
    const sb = Math.sin(j.b.angle);
    const pax = j.a.x + j.ax * ca - j.ay * sa;
    const pay = j.a.y + j.ax * sa + j.ay * ca;
    const pbx = j.b.x + j.bx * cb - j.by * sb;
    const pby = j.b.y + j.bx * sb + j.by * cb;
    let dx = pbx - pax;
    let dy = pby - pay;
    const dist = Math.hypot(dx, dy);
    if (dist === 0) continue;
    dx /= dist;
    dy /= dist;
    const va = pointVelocity(j.a, pax, pay);
    const vb = pointVelocity(j.b, pbx, pby);
    const vn = (vb.vx - va.vx) * dx + (vb.vy - va.vy) * dy;
    const bias = (0.12 * (dist - j.rest)) / dt;
    const invMassSum =
      j.a.invMass + j.b.invMass +
      j.a.invI * Math.pow((pax - j.a.x) * dy - (pay - j.a.y) * dx, 2) +
      j.b.invI * Math.pow((pbx - j.b.x) * dy - (pby - j.b.y) * dx, 2);
    if (invMassSum === 0) continue;
    const impulse = (-(vn + bias)) / invMassSum;
    applyImpulse(j.a, pax, pay, -impulse * dx, -impulse * dy);
    applyImpulse(j.b, pbx, pby, impulse * dx, impulse * dy);
  }
}

export function stepWorld(world, dt) {
  if (world.paused) return;
  world.time += dt;
  world.maxImpact = 0;
  const sub = 2;
  const h = dt / sub;
  for (let s = 0; s < sub; s += 1) {
    // forces
    for (const body of world.bodies) {
      if (body.dead || body.isStatic) continue;
      body.vy += world.gravity * h;
      body.vx += world.wind * h;
      if (body.balloon) {
        // buoyancy: rises only a little faster than gravity pulls, with drag,
        // so a balloon drifts up slowly instead of rocketing off the top.
        body.vy -= world.gravity * 1.06 * h;
        body.vx *= 1 - 0.9 * h;
        body.vy *= 1 - 0.9 * h;
      }
      body.vx *= 1 - 0.02 * h;
      body.vy *= 1 - 0.005 * h;
    }
    applyDrag(world, h);
    // integrate
    for (const body of world.bodies) {
      if (body.dead || body.isStatic) continue;
      body.x += body.vx * h;
      body.y += body.vy * h;
      body.angle += body.av * h;
      body.av *= 1 - 0.1 * h;
      if (body.shape === 'box') computeCorners(body);
    }
    // contacts
    const contacts = [];
    const list = world.bodies;
    for (let i = 0; i < list.length; i += 1) {
      const a = list[i];
      if (a.dead) continue;
      if (a.shape === 'box') computeCorners(a);
      boundsContacts(world, a, contacts);
      for (let j = i + 1; j < list.length; j += 1) {
        const b = list[j];
        if (b.dead) continue;
        collide(a, b, contacts);
      }
    }
    for (let iter = 0; iter < 10; iter += 1) {
      solveContacts(contacts, world);
      solveJoints(world, h);
    }
    positionalCorrection(contacts);
  }
  // cleanup: popped balloons, escaped bodies, dead ones.
  const kept = [];
  for (const body of world.bodies) {
    if (body.dead) {
      world.removed.push(body);
      continue;
    }
    if (body.balloon && body.y < -80) {
      world.removed.push(body);
      spawnBurst(world, body.x, Math.max(body.y, 10), body.color, 10);
      continue;
    }
    if (body.y > world.floorY + 1200 || body.x < -2000 || body.x > world.width + 2000) {
      world.removed.push(body);
      continue;
    }
    kept.push(body);
  }
  world.bodies = kept;
  world.joints = world.joints.filter((j) => !j.a.dead && !j.b.dead);
  // particles
  const alive = [];
  for (const p of world.particles) {
    p.life -= dt;
    if (p.life <= 0) continue;
    p.vy += 500 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    alive.push(p);
  }
  world.particles = alive;
}

export function spawnBurst(world, x, y, color, count) {
  for (let i = 0; i < count; i += 1) {
    const a = (i / count) * Math.PI * 2 + 0.3;
    const speed = 60 + ((i * 37) % 140);
    world.particles.push({
      x,
      y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed - 60,
      life: 0.5 + ((i * 13) % 10) / 20,
      size: 2 + ((i * 7) % 4),
      color,
    });
  }
}

/** Detonate a bomb: radial impulse, particles, and the bomb is gone. */
export function detonate(world, bomb) {
  const R = 260;
  const power = 1000;
  for (const body of world.bodies) {
    if (body.dead || body.isStatic || body === bomb) continue;
    const dx = body.x - bomb.x;
    const dy = body.y - bomb.y;
    const d = Math.hypot(dx, dy);
    if (d > R || d === 0) continue;
    const f = (1 - d / R) * power;
    const nx = dx / d;
    const ny = dy / d;
    // velocity change: near the blast a body picks up a few hundred px/s.
    body.vx += nx * f * body.invMass * 2.0;
    body.vy += (ny * f - 120) * body.invMass * 2.0;
    body.av += ((dx > 0 ? 1 : -1) * f * 0.002);
  }
  for (let i = 0; i < 42; i += 1) {
    const a = (i / 42) * Math.PI * 2;
    const speed = 120 + ((i * 53) % 320);
    world.particles.push({
      x: bomb.x,
      y: bomb.y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      life: 0.4 + ((i * 11) % 10) / 25,
      size: 3 + ((i * 5) % 5),
      color: ['#ffb020', '#ff7a1a', '#ffd23e', '#ff5a3c'][(i * 7) % 4],
    });
  }
  bomb.dead = true;
}
