// Rendering: everything is drawn on one canvas in a fixed 1280-wide world that
// stretches to the window. The sky, hills and ground are painted first, then the
// bodies (each kind has its own look), then particles, the placement ghost and
// the drag line. Clouds drift only in live play; staged scenes keep them still
// so a screenshot is the same every time.
import { createRandom } from './random.js';

export const WORLD_W = 1280;

export function createRenderer(canvas, seed) {
  const ctx = canvas.getContext('2d');
  const rng = createRandom(seed ^ 0x9e3779b9);
  const clouds = [];
  for (let i = 0; i < 6; i += 1) {
    clouds.push({
      x: rng.range(0, WORLD_W),
      y: rng.range(30, 170),
      s: rng.range(0.7, 1.6),
      v: rng.range(4, 12),
    });
  }
  return {
    canvas,
    ctx,
    clouds,
    scale: 1,
    worldH: 720,
    resize() {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.scale = w / WORLD_W;
      this.worldH = h / this.scale;
      return this.worldH;
    },
    draw(world, view) {
      const { scale } = this;
      const W = WORLD_W;
      const H = this.worldH;
      const floorY = world.floorY;
      ctx.save();
      ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
      // sky
      const sky = ctx.createLinearGradient(0, 0, 0, floorY);
      sky.addColorStop(0, '#6fb7f2');
      sky.addColorStop(0.6, '#a8d8f8');
      sky.addColorStop(1, '#e8f6ff');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, canvas.clientWidth, floorY * scale);
      // sun
      ctx.fillStyle = '#ffd94d';
      ctx.beginPath();
      ctx.arc(W * 0.86 * scale, 66 * scale, 34 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 217, 77, 0.25)';
      ctx.beginPath();
      ctx.arc(W * 0.86 * scale, 66 * scale, 52 * scale, 0, Math.PI * 2);
      ctx.fill();
      // clouds
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      for (const c of clouds) {
        const cx = c.x * scale;
        const cy = c.y * scale;
        const s = c.s * scale;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 46 * s, 16 * s, 0, 0, Math.PI * 2);
        ctx.ellipse(cx - 26 * s, cy + 5 * s, 28 * s, 12 * s, 0, 0, Math.PI * 2);
        ctx.ellipse(cx + 28 * s, cy + 5 * s, 30 * s, 12 * s, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // hills
      ctx.fillStyle = '#8fce7e';
      ctx.beginPath();
      ctx.moveTo(0, floorY * scale);
      for (let x = 0; x <= W; x += 40) {
        const y = floorY - 70 - Math.sin((x / W) * Math.PI * 1.6) * 46;
        ctx.lineTo(x * scale, y * scale);
      }
      ctx.lineTo(W * scale, floorY * scale);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#6db35f';
      ctx.beginPath();
      ctx.moveTo(0, floorY * scale);
      for (let x = 0; x <= W; x += 40) {
        const y = floorY - 26 - Math.sin((x / W) * Math.PI * 2.4 + 1.2) * 22;
        ctx.lineTo(x * scale, y * scale);
      }
      ctx.lineTo(W * scale, floorY * scale);
      ctx.closePath();
      ctx.fill();
      // ground: dirt with a grass lip
      ctx.fillStyle = '#9c7a4d';
      ctx.fillRect(0, floorY * scale, canvas.clientWidth, (H - floorY) * scale);
      ctx.fillStyle = '#7c5f38';
      ctx.fillRect(0, (floorY + 26) * scale, canvas.clientWidth, (H - floorY - 26) * scale);
      ctx.fillStyle = '#5da24a';
      ctx.fillRect(0, (floorY - 4) * scale, canvas.clientWidth, 12 * scale);
      ctx.fillStyle = '#4c8a3d';
      for (let x = 8; x < W; x += 34) {
        ctx.fillRect(x * scale, (floorY - 8) * scale, 3 * scale, 6 * scale);
      }
      // bodies
      for (const body of world.bodies) {
        if (body.dead) continue;
        drawBody(ctx, body, scale);
      }
      // particles
      for (const p of world.particles) {
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2));
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x * scale, p.y * scale, p.size * scale, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      // placement ghost + drag line
      if (view.ghost) drawGhost(ctx, view.ghost, scale);
      if (view.dragLine) {
        ctx.strokeStyle = 'rgba(40, 40, 40, 0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(view.dragLine.x1 * scale, view.dragLine.y1 * scale);
        ctx.lineTo(view.dragLine.x2 * scale, view.dragLine.y2 * scale);
        ctx.stroke();
      }
      ctx.restore();
    },
  };
}

function drawBody(ctx, body, scale) {
  ctx.save();
  ctx.translate(body.x * scale, body.y * scale);
  ctx.rotate(body.angle);
  const s = scale;
  if (body.shape === 'circle') {
    const r = body.r * s;
    if (body.kind === 'ball') {
      const g = ctx.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.25, body.color);
      g.addColorStop(1, shade(body.color, -40));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.lineWidth = 2;
      ctx.stroke();
      // a dot so spin is visible
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(r * 0.45, 0, r * 0.14, 0, Math.PI * 2);
      ctx.fill();
    } else if (body.kind === 'wheel') {
      ctx.fillStyle = '#2b2f36';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#565d66';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#2b2f36';
      ctx.lineWidth = 3;
      for (let i = 0; i < 5; i += 1) {
        const a = (i / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r * 0.2, Math.sin(a) * r * 0.2);
        ctx.lineTo(Math.cos(a) * r * 0.58, Math.sin(a) * r * 0.58);
        ctx.stroke();
      }
      ctx.fillStyle = '#d95f4b';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2);
      ctx.fill();
    } else if (body.kind === 'balloon') {
      // string first, then the envelope
      ctx.strokeStyle = 'rgba(60,60,60,0.7)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, r * 0.9);
      ctx.quadraticCurveTo(r * 0.3, r * 1.7, 0, r * 2.1);
      ctx.stroke();
      const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r * 1.05);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.3, body.color);
      g.addColorStop(1, shade(body.color, -45));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.92, r * 1.05, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.2)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.32, -r * 0.42, r * 0.2, r * 0.3, -0.4, 0, Math.PI * 2);
      ctx.fill();
    } else if (body.kind === 'bomb') {
      ctx.fillStyle = '#22242a';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.beginPath();
      ctx.arc(-r * 0.3, -r * 0.35, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
      // fuse + spark
      ctx.strokeStyle = '#8a6b4a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.9);
      ctx.quadraticCurveTo(r * 0.3, -r * 1.3, r * 0.5, -r * 1.15);
      ctx.stroke();
      ctx.fillStyle = '#ffd23e';
      ctx.beginPath();
      ctx.arc(r * 0.55, -r * 1.18, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
    } else if (body.kind === 'pin') {
      ctx.fillStyle = '#9aa0a8';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#5d636b';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 0.55, 0);
      ctx.lineTo(r * 0.55, 0);
      ctx.moveTo(0, -r * 0.55);
      ctx.lineTo(0, r * 0.55);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }
  // boxes: planks, wood boxes, the ramp
  const w = body.w * s;
  const h = body.h * s;
  const isRamp = body.isStatic && body.kind === 'plank';
  ctx.fillStyle = isRamp ? '#8a6b4a' : body.color;
  roundRect(ctx, -w / 2, -h / 2, w, h, Math.min(6 * s, h / 2));
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.lineWidth = 2;
  ctx.stroke();
  if (body.kind === 'plank' && !isRamp) {
    // wood grain
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-w / 2 + 6 * s, 0);
    ctx.lineTo(w / 2 - 6 * s, 0);
    ctx.stroke();
    // end caps
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.fillRect(-w / 2, -h / 2, 5 * s, h);
    ctx.fillRect(w / 2 - 5 * s, -h / 2, 5 * s, h);
  } else if (body.kind === 'box') {
    ctx.strokeStyle = 'rgba(0,0,0,0.16)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-w / 2 + 5 * s, -h / 2 + 5 * s, w - 10 * s, h - 10 * s);
    // nail dots
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    for (const [nx, ny] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      ctx.beginPath();
      ctx.arc((nx * w) / 3.4, (ny * h) / 3.4, 2.2 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawGhost(ctx, ghost, scale) {
  ctx.save();
  ctx.globalAlpha = 0.45;
  ctx.translate(ghost.x * scale, ghost.y * scale);
  ctx.rotate(ghost.angle || 0);
  ctx.fillStyle = ghost.color;
  if (ghost.shape === 'circle') {
    ctx.beginPath();
    ctx.arc(0, 0, ghost.r * scale, 0, Math.PI * 2);
    ctx.fill();
  } else {
    roundRect(ctx, (-ghost.w / 2) * scale, (-ghost.h / 2) * scale, ghost.w * scale, ghost.h * scale, 5);
    ctx.fill();
  }
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Darken (negative) or lighten (positive) a #rrggbb colour. */
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amt));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 0xff) + amt));
  const b = Math.max(0, Math.min(255, (n & 0xff) + amt));
  return `rgb(${r},${g},${b})`;
}
