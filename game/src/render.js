// render.js — all of the drawing: a top-down sheet with pebbled ice,
// the house, hog lines and hack; granite stones with coloured handles;
// the glossy brush trail sweepers polish into the ice; the aim ghost;
// and a HUD that always shows the end, the hammer and the score.
// Procedural canvas art only — no images, no fonts to load.

import { SHEET, CENTRE_Y, TEAM, STONES_PER_END, ENDS_IN_MATCH } from './world.js';

export const VIEW = { w: 1280, h: 480, scale: 30, ox: 70, cy: 236 };
export const px = (x) => VIEW.ox + x * VIEW.scale;
export const py = (y) => VIEW.cy + (y - CENTRE_Y) * VIEW.scale;
export const toWorld = (mx, my) => ({
  x: (mx - VIEW.ox) / VIEW.scale,
  y: CENTRE_Y + (my - VIEW.cy) / VIEW.scale,
});

const INK = '#10233c';
const YOU_COLOUR = '#e4572e';
const AI_COLOUR = '#2b5fc7';

// Deterministic pebble speckle so the ice looks the same every frame.
const PEBBLES = [];
{
  let seed = 1234567;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 900; i++) PEBBLES.push({ x: rnd() * SHEET.len, y: rnd() * SHEET.wid, r: 0.6 + rnd() * 1.5, a: 0.05 + rnd() * 0.10 });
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

function text(ctx, str, x, y, size, colour, align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.fillStyle = colour;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

export function draw(ctx, G) {
  G.buttons = [];
  drawArena(ctx);
  drawSheet(ctx, G);
  drawTrail(ctx, G);
  if (G.state === 'aim' && G.ghost) drawGhost(ctx, G);
  for (const s of G.stones) drawStone(ctx, s, G);
  drawFlashes(ctx, G);
  drawParticles(ctx, G);
  if (G.brush.visible) drawBrushAndSweeper(ctx, G);
  if (G.state === 'aim') drawAim(ctx, G);
  drawHud(ctx, G);
  drawBottomBar(ctx, G);
  if (G.overlay === 'title') drawTitle(ctx, G);
  else if (G.overlay === 'help') drawHelp(ctx, G);
  else if (G.overlay === 'pause') drawPause(ctx, G);
  else if (G.state === 'endBanner') drawEndBanner(ctx, G);
  else if (G.state === 'matchEnd') drawMatchEnd(ctx, G);
}

function drawArena(ctx) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW.h);
  grad.addColorStop(0, '#0d1f38');
  grad.addColorStop(0.5, '#12294a');
  grad.addColorStop(1, '#0a1830');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  // Crowd bokeh in the dark beyond the boards.
  for (let i = 0; i < 46; i++) {
    const x = (i * 173) % VIEW.w, y = 66 + ((i * 97) % 14);
    ctx.fillStyle = `rgba(150,190,235,${0.05 + (i % 5) * 0.02})`;
    ctx.beginPath(); ctx.arc(x, y, 3 + (i % 4), 0, Math.PI * 2); ctx.fill();
  }
}

function drawSheet(ctx, G) {
  const x0 = px(0), x1 = px(SHEET.len);
  const y0 = py(0), y1 = py(SHEET.wid);
  // Boards with the rink's name painted along them.
  ctx.fillStyle = '#173a63';
  roundRect(ctx, x0 - 14, y0 - 20, (x1 - x0) + 28, (y1 - y0) + 40, 18); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '800 13px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let i = 0; i < 4; i++) {
    const bx = x0 + 150 + i * 300;
    ctx.fillText('PEBBLE & POLISH', bx, y0 - 10);
    ctx.fillText('SWEEP · SETTLE · SCORE', bx + 130, y1 + 10);
  }
  // Ice.
  const ice = ctx.createLinearGradient(x0, y0, x1, y1);
  ice.addColorStop(0, '#e8f4fb');
  ice.addColorStop(0.55, '#d7ecf8');
  ice.addColorStop(1, '#c9e4f4');
  ctx.fillStyle = ice;
  roundRect(ctx, x0, y0, x1 - x0, y1 - y0, 10); ctx.fill();
  ctx.save();
  roundRect(ctx, x0, y0, x1 - x0, y1 - y0, 10); ctx.clip();
  for (const p of PEBBLES) {
    ctx.fillStyle = `rgba(90,140,190,${p.a})`;
    ctx.beginPath(); ctx.arc(px(p.x), py(p.y), p.r, 0, Math.PI * 2); ctx.fill();
  }
  // Free guard zone tint, between far hog line and tee.
  ctx.fillStyle = 'rgba(255,196,64,0.13)';
  ctx.fillRect(px(SHEET.hogFar), y0, px(SHEET.teeX) - px(SHEET.hogFar), y1 - y0);
  // Centre line and side lines.
  ctx.strokeStyle = 'rgba(43,95,199,0.55)'; ctx.lineWidth = 2;
  line(ctx, px(0), py(CENTRE_Y), px(SHEET.len), py(CENTRE_Y));
  ctx.strokeStyle = 'rgba(16,35,60,0.35)';
  line(ctx, x0, y0 + 3, x1, y0 + 3); line(ctx, x0, y1 - 3, x1, y1 - 3);
  // Hog lines (thick red), tee line, back line.
  ctx.strokeStyle = '#d64541'; ctx.lineWidth = 7;
  line(ctx, px(SHEET.hogNear), y0, px(SHEET.hogNear), y1);
  line(ctx, px(SHEET.hogFar), y0, px(SHEET.hogFar), y1);
  ctx.strokeStyle = 'rgba(16,35,60,0.6)'; ctx.lineWidth = 2.5;
  line(ctx, px(SHEET.teeX), y0, px(SHEET.teeX), y1);
  line(ctx, px(SHEET.backX), y0, px(SHEET.backX), y1);
  // The house: blue, white, red rings and the button.
  const hx = px(SHEET.teeX), hy = py(CENTRE_Y);
  ring(ctx, hx, hy, SHEET.houseR * VIEW.scale, '#2b6cb0');
  ring(ctx, hx, hy, SHEET.houseR * 0.66 * VIEW.scale, '#f4fafe');
  ring(ctx, hx, hy, SHEET.houseR * 0.38 * VIEW.scale, '#d64541');
  ring(ctx, hx, hy, 13, '#f4fafe');
  ring(ctx, hx, hy, 5, INK);
  // Hack: two footholds the delivery starts from.
  ctx.fillStyle = '#33475e';
  roundRect(ctx, px(SHEET.hackX) - 22, py(CENTRE_Y) - 26, 30, 13, 4); ctx.fill();
  roundRect(ctx, px(SHEET.hackX) - 22, py(CENTRE_Y) + 13, 30, 13, 4); ctx.fill();
  ctx.restore();
  // Labels a new player can learn from.
  text(ctx, 'HACK', px(SHEET.hackX), y1 - 14, 11, 'rgba(16,35,60,0.55)', 'center', 800);
  text(ctx, 'HOG LINE', px(SHEET.hogFar), y0 + 14, 11, 'rgba(170,40,38,0.8)', 'center', 800);
  text(ctx, 'FREE GUARD ZONE', (px(SHEET.hogFar) + px(SHEET.teeX)) / 2, y1 - 14, 11, 'rgba(146,104,0,0.85)', 'center', 800);
  text(ctx, 'BACK LINE', px(SHEET.backX), y0 + 14, 11, 'rgba(16,35,60,0.55)', 'center', 800);
  if (G.state === 'aim' || G.state === 'slide') {
    text(ctx, G.turnTeam === TEAM.YOU ? 'YOUR STONE →' : `${G.skip.name.toUpperCase()} →`,
      px(15), y0 + 16, 13, 'rgba(16,35,60,0.5)', 'center', 800);
  }
}

function line(ctx, x1, y1, x2, y2) {
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
}
function ring(ctx, x, y, r, colour) {
  ctx.fillStyle = colour;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
}

// The polished ribbon the brush leaves behind: glossy streaks that fade
// as the frost grows back. This is the visible record of sweeping.
function drawTrail(ctx, G) {
  for (const t of G.trail) {
    ctx.save();
    ctx.translate(px(t.x), py(t.y));
    ctx.rotate(t.angle);
    const grad = ctx.createLinearGradient(0, -t.w, 0, t.w);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.5, `rgba(190,235,255,${0.85 * t.a})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, 0, 26, t.w, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(255,255,255,${0.75 * t.a})`;
    ctx.lineWidth = 1.4;
    for (const off of [-0.55, 0, 0.55]) {
      ctx.beginPath(); ctx.moveTo(-24, off * t.w); ctx.lineTo(24, off * t.w); ctx.stroke();
    }
    ctx.restore();
  }
}

function drawGhost(ctx, G) {
  const { path, thrown } = G.ghost;
  ctx.save();
  ctx.setLineDash([2, 9]);
  ctx.strokeStyle = 'rgba(16,90,140,0.85)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  path.forEach((p, i) => (i === 0 ? ctx.moveTo(px(p.x), py(p.y)) : ctx.lineTo(px(p.x), py(p.y))));
  ctx.stroke();
  ctx.setLineDash([]);
  // Resting ghost: teal when the stone stays in play, red when it would
  // hog or sail out — the weight lesson, before you throw.
  const hogged = thrown.x - SHEET.stoneR < SHEET.hogFar && !thrown.touched;
  const gone = !G.ghost.stones.some((s) => s.id === thrown.id);
  const colour = hogged || gone ? '#d64541' : '#0e9f8a';
  ctx.strokeStyle = colour; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(px(thrown.x), py(thrown.y), SHEET.stoneR * VIEW.scale, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = colour;
  ctx.beginPath(); ctx.arc(px(thrown.x), py(thrown.y), 4, 0, Math.PI * 2); ctx.fill();
  const label = gone ? 'OUT!' : hogged ? 'HOGGED — too light' :
    thrown.x > SHEET.teeX + SHEET.houseR ? 'through the house' : 'resting spot (no sweep)';
  text(ctx, label, px(thrown.x), py(thrown.y) - 30, 13, colour, 'center', 800);
  ctx.restore();
}

function drawStone(ctx, s, G) {
  const x = px(s.x), y = py(s.y), r = SHEET.stoneR * VIEW.scale;
  const colour = s.team === TEAM.YOU ? YOU_COLOUR : AI_COLOUR;
  const moving = Math.hypot(s.vx, s.vy) > 0;
  ctx.fillStyle = 'rgba(16,35,60,0.28)';
  ctx.beginPath(); ctx.ellipse(x + 3, y + 5, r, r * 0.92, 0, 0, Math.PI * 2); ctx.fill();
  const granite = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.15, x, y, r);
  granite.addColorStop(0, '#9fb2c4');
  granite.addColorStop(0.7, '#64798e');
  granite.addColorStop(1, '#42566b');
  ctx.fillStyle = granite;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(10,22,38,0.55)'; ctx.lineWidth = 2; ctx.stroke();
  // Polished running band and speckles that rotate as the stone turns.
  ctx.strokeStyle = 'rgba(230,242,252,0.5)'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(x, y, r * 0.78, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  for (let i = 0; i < 5; i++) {
    const a = s.spin + i * 1.26;
    ctx.beginPath(); ctx.arc(x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62, 1.8, 0, Math.PI * 2); ctx.fill();
  }
  // Coloured handle: a gooseneck arc and grip, pointing with the spin.
  ctx.save();
  ctx.translate(x, y); ctx.rotate(s.spin);
  ctx.strokeStyle = colour; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(0, 0, r * 0.52, Math.PI * 0.95, Math.PI * 2.05); ctx.stroke();
  ctx.fillStyle = colour;
  roundRect(ctx, -r * 0.62, -5, r * 1.24, 10, 5); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath(); ctx.arc(0, 0, 4.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  if (moving && s.id === G.deliveredId) {
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 2;
    ctx.setLineDash([5, 6]);
    ctx.beginPath(); ctx.arc(x, y, r + 6, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawFlashes(ctx, G) {
  for (const f of G.flashes) {
    ctx.strokeStyle = `rgba(255,214,90,${f.life})`;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(px(f.x), py(f.y), 14 + (1 - f.life) * 30, 0, Math.PI * 2); ctx.stroke();
  }
}

function drawParticles(ctx, G) {
  for (const p of G.particles) {
    ctx.fillStyle = p.colour;
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.beginPath(); ctx.arc(px(p.x), py(p.y), p.size, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// The brush itself, mid-scrub, with a sweeper leaning over it. The head
// oscillates across the stone's path; the trail behind shows the work.
function drawBrushAndSweeper(ctx, G) {
  const b = G.brush;
  const x = px(b.x), y = py(b.y);
  const scrub = Math.sin(G.time * 26) * (4 + b.level * 9);
  const teamColour = G.turnTeam === TEAM.YOU ? YOU_COLOUR : AI_COLOUR;
  ctx.save();
  ctx.translate(x, y);
  // Sweeper: boots, leaning torso, head — a simple rink-side figure.
  ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.lineCap = 'round';
  line(ctx, -34, 26, -22, 2); line(ctx, -18, 27, -20, 2);
  ctx.strokeStyle = teamColour; ctx.lineWidth = 9;
  line(ctx, -21, 2, -6, -20);
  ctx.fillStyle = '#f2c49b';
  ctx.beginPath(); ctx.arc(-2, -27, 8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = teamColour;
  ctx.beginPath(); ctx.arc(-2, -30, 8.5, Math.PI, Math.PI * 2); ctx.fill();
  // Arms to the handle, handle to the head.
  ctx.strokeStyle = INK; ctx.lineWidth = 4.5;
  line(ctx, -8, -14, 14, 6);
  ctx.strokeStyle = '#8a5a33'; ctx.lineWidth = 5;
  line(ctx, 10, 2, 30, 22 + scrub * 0.3);
  // Brush head with bristles, scrubbing side to side.
  ctx.save();
  ctx.translate(34, 25 + scrub);
  ctx.rotate(0.5);
  ctx.fillStyle = '#ffb703';
  roundRect(ctx, -26, -8, 52, 15, 5); ctx.fill();
  ctx.strokeStyle = 'rgba(120,72,0,0.8)'; ctx.lineWidth = 2;
  for (let i = -22; i <= 22; i += 6) line(ctx, i, 7, i + 2, 15);
  ctx.restore();
  if (b.level > 0.15) {
    text(ctx, 'SWEEP!', 6, -48, 15, '#0e7c86', 'center', 900);
  }
  ctx.restore();
}

function drawAim(ctx, G) {
  // The skip's broom: the target marker your aim line runs to.
  const ax = px(Math.min(SHEET.len - 0.5, Math.max(4, G.aimPoint.x)));
  const ay = py(Math.min(SHEET.wid - 0.4, Math.max(0.4, G.aimPoint.y)));
  ctx.strokeStyle = 'rgba(16,90,140,0.35)'; ctx.lineWidth = 2;
  ctx.setLineDash([3, 7]);
  line(ctx, px(SHEET.hackX), py(CENTRE_Y), ax, ay);
  ctx.setLineDash([]);
  ctx.strokeStyle = '#8a5a33'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  line(ctx, ax, ay - 26, ax, ay + 4);
  ctx.fillStyle = '#ffb703';
  roundRect(ctx, ax - 15, ay + 2, 30, 10, 4); ctx.fill();
  // Delivery stone waiting in the hack, turn arrow curling off it.
  drawStone(ctx, { x: SHEET.hackX, y: CENTRE_Y, vx: 0, vy: 0, team: TEAM.YOU, spin: 0.4, id: -1 }, G);
  ctx.strokeStyle = '#0e7c86'; ctx.lineWidth = 3.5;
  ctx.beginPath();
  const dir = G.aim.turn;
  ctx.arc(px(SHEET.hackX) + 34, py(CENTRE_Y) + dir * 16, 17,
    dir > 0 ? Math.PI * 1.15 : Math.PI * 0.85,
    dir > 0 ? Math.PI * 1.95 : Math.PI * 0.05, dir < 0);
  ctx.stroke();
  text(ctx, dir > 0 ? 'curls down' : 'curls up', px(SHEET.hackX) + 40,
    py(CENTRE_Y) + dir * 52, 12, '#0e7c86', 'left', 800);
}

function pips(ctx, x, y, remaining, colour) {
  for (let i = 0; i < STONES_PER_END; i++) {
    ctx.fillStyle = i < remaining ? colour : 'rgba(255,255,255,0.18)';
    ctx.beginPath(); ctx.arc(x + i * 17, y, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1; ctx.stroke();
  }
}

function drawHud(ctx, G) {
  ctx.fillStyle = 'rgba(8,20,38,0.92)';
  ctx.fillRect(0, 0, VIEW.w, 58);
  ctx.fillStyle = '#ffb703';
  ctx.fillRect(0, 58, VIEW.w, 3);
  text(ctx, 'PEBBLE & POLISH', 18, 29, 19, '#ffffff', 'left', 900);
  // End, score and hammer — always on screen, big enough to read small.
  const endLabel = G.end > ENDS_IN_MATCH ? `EXTRA END ${G.end - ENDS_IN_MATCH}` : `END ${G.end}/${ENDS_IN_MATCH}`;
  pill(ctx, 252, 11, 118, 36, '#173a63');
  text(ctx, endLabel, 311, 29, 17, '#ffd166', 'center', 900);
  text(ctx, `YOU  ${G.scores.you} — ${G.scores.ai}  ${G.skip.name.toUpperCase()}`,
    640, 29, 24, '#ffffff', 'center', 900);
  const hammerYou = G.hammer === TEAM.YOU;
  pill(ctx, 892, 11, 168, 36, hammerYou ? YOU_COLOUR : AI_COLOUR);
  text(ctx, `HAMMER: ${hammerYou ? 'YOU' : G.skip.name.split(' ').pop().toUpperCase()}`,
    976, 29, 16, '#ffffff', 'center', 900);
  // Stones remaining this end, both teams.
  text(ctx, 'YOU', 1082, 19, 11, '#ffb59d', 'left', 800);
  pips(ctx, 1088, 40, STONES_PER_END - G.thrown.you, YOU_COLOUR);
  text(ctx, G.skip.name.split(' ')[0].toUpperCase(), 1186, 19, 11, '#a9c6f5', 'left', 800);
  pips(ctx, 1192, 40, STONES_PER_END - G.thrown.ai, AI_COLOUR);
}

function pill(ctx, x, y, w, h, colour) {
  ctx.fillStyle = colour;
  roundRect(ctx, x, y, w, h, h / 2); ctx.fill();
}

function drawBottomBar(ctx, G) {
  ctx.fillStyle = 'rgba(8,20,38,0.92)';
  ctx.fillRect(0, 404, VIEW.w, 76);
  text(ctx, G.message, 18, 428, 21, '#ffffff', 'left', 800);
  text(ctx, G.hint, 18, 456, 14, 'rgba(200,220,245,0.85)', 'left', 600);
  if (G.state === 'aim') drawWeightMeter(ctx, G);
  else if (G.state === 'slide') drawSweepMeter(ctx, G);
  // Small always-available buttons.
  const labels = [['help', 'H Help'], ['pause', 'P Pause'], ['mute', G.muted ? 'M Unmute' : 'M Mute']];
  labels.forEach(([id, label], i) => {
    const bx = 1046 + i * 76;
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    roundRect(ctx, bx, 416, 68, 26, 7); ctx.fill();
    text(ctx, label, bx + 34, 429, 12, '#dbeafe', 'center', 700);
    G.buttons.push({ id, x: bx, y: 416, w: 68, h: 26 });
  });
}

function drawWeightMeter(ctx, G) {
  const x = 700, y = 420, w = 320;
  text(ctx, 'WEIGHT', x, y - 2, 12, '#ffd166', 'left', 900);
  text(ctx, `${Math.round(G.aim.weight)}`, x + w, y - 2, 15, '#ffffff', 'right', 900);
  const grad = ctx.createLinearGradient(x, 0, x + w, 0);
  grad.addColorStop(0, '#38b2ac'); grad.addColorStop(0.5, '#ffd166'); grad.addColorStop(1, '#e4572e');
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  roundRect(ctx, x, y + 10, w, 14, 7); ctx.fill();
  ctx.fillStyle = grad;
  roundRect(ctx, x, y + 10, (w * G.aim.weight) / 100, 14, 7); ctx.fill();
  // Named zones so weight means something before the ghost confirms it.
  for (const [at, label] of [[41, 'guard'], [46, 'draw'], [68, 'takeout']]) {
    const zx = x + (w * at) / 100;
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
    line(ctx, zx, y + 8, zx, y + 26);
    text(ctx, label, zx, y + 38, 11, 'rgba(220,235,255,0.9)', 'center', 700);
  }
}

function drawSweepMeter(ctx, G) {
  const x = 700, y = 420, w = 320;
  text(ctx, 'SWEEPING — less drag, straighter line', x, y - 2, 12, '#7fe7dc', 'left', 900);
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  roundRect(ctx, x, y + 10, w, 14, 7); ctx.fill();
  ctx.fillStyle = '#14b8a6';
  roundRect(ctx, x, y + 10, w * Math.min(1, G.sweepLevel), 14, 7); ctx.fill();
  text(ctx, G.sweepLevel > 0.15 ? 'the ice is polishing — it will carry!' : 'scrub the mouse by the stone, or hold SPACE',
    x, y + 38, 11, 'rgba(220,235,255,0.9)', 'left', 700);
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(7,18,34,0.88)';
  roundRect(ctx, x, y, w, h, 18); ctx.fill();
  ctx.strokeStyle = 'rgba(255,183,3,0.7)'; ctx.lineWidth = 2.5; ctx.stroke();
}

function drawTitle(ctx, G) {
  ctx.fillStyle = 'rgba(6,14,28,0.45)';
  ctx.fillRect(0, 61, VIEW.w, 343);
  panel(ctx, 240, 78, 800, 312);
  text(ctx, 'PEBBLE & POLISH', 640, 116, 44, '#ffffff', 'center', 900);
  text(ctx, 'A curling duel in eight ends · six stones a side · hammer to the loser of each end',
    640, 148, 15, '#ffd166', 'center', 700);
  text(ctx, 'Choose your rival skip:', 640, 178, 15, '#dbeafe', 'center', 700);
  G.skips.forEach((skip, i) => {
    const bx = 286 + i * 252, by = 196, bw = 232, bh = 104;
    const chosen = G.skipIndex === i;
    ctx.fillStyle = chosen ? 'rgba(255,183,3,0.22)' : 'rgba(255,255,255,0.07)';
    roundRect(ctx, bx, by, bw, bh, 12); ctx.fill();
    ctx.strokeStyle = chosen ? '#ffb703' : 'rgba(255,255,255,0.35)';
    ctx.lineWidth = chosen ? 3 : 1.5; ctx.stroke();
    text(ctx, `${i + 1}. ${skip.name}`, bx + bw / 2, by + 24, 18, '#ffffff', 'center', 900);
    text(ctx, skip.title, bx + bw / 2, by + 46, 12.5, '#ffd166', 'center', 700);
    wrapText(ctx, skip.blurb, bx + bw / 2, by + 70, bw - 24, 13, 'rgba(220,235,255,0.92)');
    G.buttons.push({ id: `skip${i}`, x: bx, y: by, w: bw, h: bh });
  });
  ctx.fillStyle = '#e4572e';
  roundRect(ctx, 520, 316, 240, 46, 23); ctx.fill();
  text(ctx, '▶  START MATCH (Enter)', 640, 339, 18, '#ffffff', 'center', 900);
  G.buttons.push({ id: 'start', x: 520, y: 316, w: 240, h: 46 });
  text(ctx, 'Mouse aims · wheel / ↑↓ weight · Q/E curl · click or SPACE delivers · scrub to sweep · H help',
    640, 378, 13.5, 'rgba(220,235,255,0.9)', 'center', 600);
}

function wrapText(ctx, str, cx, y, maxW, size, colour) {
  ctx.font = `600 ${size}px "Segoe UI", system-ui, sans-serif`;
  const words = str.split(' ');
  let row = '', rows = [];
  for (const word of words) {
    if (ctx.measureText(`${row} ${word}`).width > maxW && row) { rows.push(row); row = word; }
    else row = row ? `${row} ${word}` : word;
  }
  if (row) rows.push(row);
  rows.forEach((r, i) => text(ctx, r, cx, y + i * (size + 4), size, colour, 'center', 600));
}

function drawHelp(ctx, G) {
  ctx.fillStyle = 'rgba(6,14,28,0.55)';
  ctx.fillRect(0, 61, VIEW.w, 343);
  panel(ctx, 250, 74, 780, 322);
  text(ctx, 'HOW TO PLAY', 640, 102, 28, '#ffffff', 'center', 900);
  const rows = [
    ['Aim', 'Move the mouse — the dotted ghost shows the no-sweep line and resting spot.'],
    ['Weight', 'Mouse wheel or ↑ / ↓. Guard ≈ 41, draw to the button ≈ 46, takeout 65+.'],
    ['Curl', 'Q curls the stone up-sheet, E down-sheet. Curl bites harder as it slows.'],
    ['Deliver', 'Click or press SPACE. ← / → nudges the aim for fine lines.'],
    ['Sweep', 'While it slides, scrub the mouse beside the stone (or hold SPACE):'],
    ['', 'sweeping cuts drag by up to 12% and straightens the curl — watch the trail.'],
    ['Rules', '8 ends, 6 stones each. Closest stone scores; count every stone closer'],
    ['', 'than the rival’s best. Blank end keeps the hammer; scoring hands it over.'],
    ['', 'First 4 stones: guards in the gold zone cannot be removed (free guard zone).'],
    ['', 'A stone that stops short of the far hog line untouched is hogged — removed.'],
    ['Keys', 'P pause · H help · M mute · R back to title · 1/2/3 choose skip'],
  ];
  rows.forEach(([k, v], i) => {
    text(ctx, k, 300, 140 + i * 23, 15, '#ffd166', 'left', 900);
    text(ctx, v, 392, 140 + i * 23, 15, '#e6f0fd', 'left', 600);
  });
  ctx.fillStyle = '#e4572e';
  roundRect(ctx, 560, 352, 160, 36, 18); ctx.fill();
  text(ctx, 'CLOSE (H)', 640, 370, 15, '#ffffff', 'center', 900);
  G.buttons.push({ id: 'closeHelp', x: 560, y: 352, w: 160, h: 36 });
}

function drawPause(ctx, G) {
  ctx.fillStyle = 'rgba(6,14,28,0.55)';
  ctx.fillRect(0, 61, VIEW.w, 343);
  panel(ctx, 440, 150, 400, 170);
  text(ctx, 'PAUSED', 640, 196, 36, '#ffffff', 'center', 900);
  text(ctx, `End ${G.end} · You ${G.scores.you} — ${G.scores.ai} ${G.skip.name}`,
    640, 234, 16, '#dbeafe', 'center', 700);
  ctx.fillStyle = '#e4572e';
  roundRect(ctx, 540, 258, 200, 42, 21); ctx.fill();
  text(ctx, 'RESUME (P)', 640, 279, 16, '#ffffff', 'center', 900);
  G.buttons.push({ id: 'resume', x: 540, y: 258, w: 200, h: 42 });
}

function scoreTable(ctx, G, cy) {
  const ends = G.endScores;
  if (ends.length === 0) return;
  const cellW = 52, x0 = 640 - ((ends.length + 1) * cellW) / 2;
  text(ctx, 'END', x0 + cellW / 2, cy, 12, '#ffd166', 'center', 900);
  ends.forEach((e, i) => text(ctx, `${i + 1}`, x0 + cellW * (i + 1.5), cy, 13, '#dbeafe', 'center', 700));
  text(ctx, 'YOU', x0 + cellW / 2, cy + 24, 12, '#ffb59d', 'center', 900);
  text(ctx, G.skip.name.split(' ')[0].toUpperCase(), x0 + cellW / 2, cy + 46, 12, '#a9c6f5', 'center', 900);
  ends.forEach((e, i) => {
    text(ctx, `${e.you}`, x0 + cellW * (i + 1.5), cy + 24, 15, '#ffffff', 'center', 800);
    text(ctx, `${e.ai}`, x0 + cellW * (i + 1.5), cy + 46, 15, '#ffffff', 'center', 800);
  });
}

function drawEndBanner(ctx, G) {
  panel(ctx, 330, 120, 620, 240);
  text(ctx, G.banner.title, 640, 162, 34, '#ffffff', 'center', 900);
  text(ctx, G.banner.sub, 640, 198, 16, '#ffd166', 'center', 700);
  scoreTable(ctx, G, 232);
  ctx.fillStyle = '#e4572e';
  roundRect(ctx, 520, 306, 240, 42, 21); ctx.fill();
  text(ctx, 'NEXT END (Enter)', 640, 327, 16, '#ffffff', 'center', 900);
  G.buttons.push({ id: 'nextEnd', x: 520, y: 306, w: 240, h: 42 });
}

function drawMatchEnd(ctx, G) {
  ctx.fillStyle = 'rgba(6,14,28,0.45)';
  ctx.fillRect(0, 61, VIEW.w, 343);
  panel(ctx, 300, 92, 680, 296);
  const won = G.winner === TEAM.YOU;
  text(ctx, won ? '🏆 YOU WIN THE MATCH!' : `${G.skip.name.toUpperCase()} TAKES IT`,
    640, 140, 36, won ? '#ffd166' : '#ffffff', 'center', 900);
  text(ctx, `Final score — You ${G.scores.you} · ${G.skip.name} ${G.scores.ai}`,
    640, 180, 19, '#dbeafe', 'center', 800);
  scoreTable(ctx, G, 216);
  ctx.fillStyle = '#e4572e';
  roundRect(ctx, 420, 308, 200, 44, 22); ctx.fill();
  text(ctx, 'REMATCH (Enter)', 520, 330, 16, '#ffffff', 'center', 900);
  G.buttons.push({ id: 'rematch', x: 420, y: 308, w: 200, h: 44 });
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  roundRect(ctx, 660, 308, 200, 44, 22); ctx.fill();
  text(ctx, 'CHANGE SKIP (R)', 760, 330, 16, '#ffffff', 'center', 900);
  G.buttons.push({ id: 'title', x: 660, y: 308, w: 200, h: 44 });
}
