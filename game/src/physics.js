// physics.js — sliding-stone physics: ice friction, curl that grows as
// the stone slows, sweeping that measurably cuts friction and straightens
// the curl, and equal-mass stone collisions. The same stepper drives the
// live game, the aim ghost and the AI's shot search, so what the ghost
// promises is what the ice delivers (before sweeping).

import { SHEET, CENTRE_Y, FRICTION, speedOf } from './world.js';

const STOP_SPEED = 0.045;     // below this a stone is at rest
const RESTITUTION = 0.94;     // granite on granite keeps most of its pace
export const SWEEP_FRICTION_CUT = 0.12;  // full sweeping removes 12% of drag — metres of carry
export const SWEEP_CURL_CUT = 0.55;      // ...and 55% of the curl

// Advance every stone by dt seconds. `sweep` is 0..1 and applies only to
// the stone whose id is `sweptId` (the one being brushed). onClack, when
// given, hears collision strengths for sound and spark effects.
export function stepStones(stones, dt, sweep = 0, sweptId = -1, onClack = null) {
  for (const s of stones) {
    const sp = speedOf(s);
    if (sp <= 0) continue;
    const brushed = s.id === sweptId ? sweep : 0;
    const drag = FRICTION * (1 - SWEEP_FRICTION_CUT * brushed);
    // Curl: lateral acceleration across the direction of travel, gentle
    // at delivery pace and biting harder as the stone dies. Turn +1
    // curls down-sheet (toward larger y), -1 curls up-sheet.
    const curlBite = Math.min(1.2, Math.max(0.22, 1.35 - sp / 9));
    const curl = s.turn * 0.52 * curlBite * (1 - SWEEP_CURL_CUT * brushed);
    const ux = s.vx / sp, uy = s.vy / sp;
    s.vx += (-uy * curl - ux * drag) * dt;
    s.vy += (ux * curl - uy * drag) * dt;
    const sp2 = speedOf(s);
    if (sp2 < STOP_SPEED || (sp2 < sp && sp < drag * dt * 1.6)) {
      s.vx = 0; s.vy = 0;
    }
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.spin += s.turn * dt * (0.6 + sp * 0.12);
  }
  collide(stones, onClack);
  for (const s of stones) {
    if (Math.abs(s.y - CENTRE_Y) > SHEET.wid / 2 + SHEET.stoneR * 0.4 ||
        s.x > SHEET.len + 0.4 || s.x < -0.4) s.out = true;
  }
}

function collide(stones, onClack) {
  const minD = SHEET.stoneR * 2;
  for (let i = 0; i < stones.length; i++) {
    for (let j = i + 1; j < stones.length; j++) {
      const a = stones[i], b = stones[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= minD * minD || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d, ny = dy / d;
      // Separate the overlap, half each.
      const push = (minD - d) / 2;
      a.x -= nx * push; a.y -= ny * push;
      b.x += nx * push; b.y += ny * push;
      // Exchange the normal velocity components (equal masses), keeping
      // RESTITUTION of the closing speed; tangential pace is untouched.
      const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (closing > 0) {
        const impulse = closing * (1 + RESTITUTION) / 2;
        a.vx -= impulse * nx; a.vy -= impulse * ny;
        b.vx += impulse * nx; b.vy += impulse * ny;
        a.touched = true; b.touched = true;
        if (onClack) onClack(closing, (a.x + b.x) / 2, (a.y + b.y) / 2);
      }
    }
  }
}

export const anyMoving = (stones) => stones.some((s) => speedOf(s) > 0);

// Throw a hypothetical stone into a cloned sheet and run it to rest.
// Returns the final stones, the delivered stone's resting place and the
// path it traced (for the aim ghost). No sweeping: the ghost is the
// honest no-brush line, and sweeping only ever carries a stone farther.
export function simulate(stones, shot, wantPath = false) {
  const sim = stones.map((s) => ({ ...s, vx: 0, vy: 0 }));
  const thrown = {
    id: -99, team: shot.team, x: SHEET.hackX, y: CENTRE_Y,
    vx: Math.cos(shot.angle) * shot.speed,
    vy: Math.sin(shot.angle) * shot.speed,
    turn: shot.turn, spin: 0, delivered: true, touched: false, out: false,
  };
  sim.push(thrown);
  const path = wantPath ? [{ x: thrown.x, y: thrown.y }] : null;
  const dt = 1 / 90;
  for (let t = 0; t < 14 && anyMoving(sim); t += dt) {
    stepStones(sim, dt);
    if (path && Math.round(t / dt) % 6 === 0) path.push({ x: thrown.x, y: thrown.y });
    for (let i = sim.length - 1; i >= 0; i--) if (sim[i].out) sim.splice(i, 1);
  }
  if (path) path.push({ x: thrown.x, y: thrown.y });
  return { stones: sim, thrown, path };
}

// Delivery speed for a stone that should die after travelling `distance`
// units of ice with no sweeping: v = sqrt(2 * drag * distance).
export const speedForDistance = (distance) => Math.sqrt(2 * FRICTION * Math.max(0, distance));

// The weight control: 0..100 on the meter maps to delivery speed.
// ~41 is guard weight, ~46 draws to the button, 65+ is takeout pace.
export const speedForWeight = (weight) => 6 + (weight / 100) * 14.5;
export const weightForSpeed = (speed) => ((speed - 6) / 14.5) * 100;
