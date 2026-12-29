// ai.js — the rival skip. It does not follow a script: it invents a
// spread of candidate shots (draws to several spots in the house, centre
// and corner guards, takeouts on your counting stones, freezes behind
// guards), throws each one through the real physics on a cloned sheet,
// and keeps the shot whose resulting position it likes best. Personality
// is a set of weights over shot kinds plus execution noise, so Mabel
// Frost genuinely plays a softer, guard-heavy game than the Cartographer.

import {
  SHEET, CENTRE_Y, TEAM, other, scoreEnd, inHouse, inFreeGuardZone,
  distToButton, STONES_PER_END,
} from './world.js';
import { simulate, speedForDistance } from './physics.js';

// How good a resting position is for `team`. Counting stones dominate,
// then shot rock, then guards sheltering the house, then stones that
// are merely close. `context` knows the hammer and stones remaining, so
// the AI protects a lead late and chases when it must.
function evaluate(stones, team, context) {
  const foe = other(team);
  const result = scoreEnd(stones);
  let value = 0;
  if (result.team === team) value += 14 * result.points;
  if (result.team === foe) value -= 14 * result.points;

  const mine = stones.filter((s) => s.team === team);
  const theirs = stones.filter((s) => s.team === foe);
  const myBest = Math.min(Infinity, ...mine.filter(inHouse).map(distToButton));
  const foeBest = Math.min(Infinity, ...theirs.filter(inHouse).map(distToButton));
  if (myBest < foeBest) value += 5 + Math.max(0, 3 - myBest) * 1.5;   // shot rock
  if (foeBest < myBest) value -= 5 + Math.max(0, 3 - foeBest) * 1.5;

  for (const s of mine) {
    if (inHouse(s)) value += Math.max(0, 3.2 - distToButton(s)) * 1.1;
    else if (inFreeGuardZone(s)) {
      // A guard earns more when it actually shelters a counting stone.
      const shelters = mine.some((m) => inHouse(m) && Math.abs(m.y - s.y) < 1.1);
      value += shelters ? 3.4 : 1.7;
    } else if (s.x > SHEET.hogFar) value += 0.4;
  }
  for (const s of theirs) {
    if (inHouse(s)) value -= Math.max(0, 3.2 - distToButton(s)) * 1.1;
    else if (inFreeGuardZone(s)) value -= 1.2;
  }
  // With the hammer, a blank end is fine; without it, stealing matters
  // and giving up two is the disaster to avoid.
  if (context.hammer === team && result.team === null) value += 2.5;
  if (context.hammer !== team && result.team === foe && result.points >= 2) value -= 6;
  if (context.lastStone && result.team === team) value += 4;
  return value;
}

function aimAt(x, y) {
  return Math.atan2(y - CENTRE_Y, x - SHEET.hackX);
}

// Candidate shots, each tagged with its kind so personality can tilt the
// choice. Angles point at a target; speeds come from the distance the
// stone must travel, with a small spread either side.
function candidates(stones, team, context) {
  const foe = other(team);
  const list = [];
  const add = (kind, angle, speed, turn) => list.push({ kind, angle, speed, turn });
  const drawTo = (kind, x, y, extra = 0) => {
    for (const turn of [1, -1]) {
      // Aim off by the expected curl so the stone bends onto the spot.
      const bend = turn * 0.028;
      for (const fudge of [-0.35, 0, 0.35]) {
        add(kind, aimAt(x, y) - bend, speedForDistance(x - SHEET.hackX + extra) + fudge, turn);
      }
    }
  };

  // Draws: button, both sides of it, back of the house, freeze spots.
  drawTo('draw', SHEET.teeX, CENTRE_Y);
  drawTo('draw', SHEET.teeX - 0.9, CENTRE_Y - 1.1);
  drawTo('draw', SHEET.teeX - 0.9, CENTRE_Y + 1.1);
  drawTo('draw', SHEET.teeX + 1.3, CENTRE_Y - 0.7);
  drawTo('draw', SHEET.teeX + 1.3, CENTRE_Y + 0.7);
  for (const s of stones.filter((st) => st.team === team && inHouse(st))) {
    drawTo('draw', s.x - 1.15, s.y);                    // freeze onto our own
  }
  // Guards: centre and corners, only while they can still matter.
  if (context.shotNumber <= 8) {
    drawTo('guard', 28.4, CENTRE_Y);
    drawTo('guard', 28.8, CENTRE_Y - 1.7);
    drawTo('guard', 28.8, CENTRE_Y + 1.7);
    drawTo('guard', 27.6, CENTRE_Y);
  }
  // Takeouts and peels: hit your counting stones and your guards hard
  // enough to clear them, with a touch of angle either side.
  const targets = stones.filter((s) => s.team === foe &&
    (inHouse(s) || (inFreeGuardZone(s) && context.shotNumber > 4)));
  for (const s of targets) {
    for (const side of [-0.35, 0, 0.35]) {
      for (const pace of [15.5, 17.5, 19.5]) {
        add('takeout', aimAt(s.x, s.y + side), pace, side >= 0 ? 1 : -1);
      }
    }
    // A soft tap that nudges it out and stays: hit-and-roll weight.
    add('takeout', aimAt(s.x, s.y), speedForDistance(s.x - SHEET.hackX) + 2.6, 1);
    add('takeout', aimAt(s.x, s.y), speedForDistance(s.x - SHEET.hackX) + 2.6, -1);
  }
  // Raise our own guard into the house when it lines up.
  for (const s of stones.filter((st) => st.team === team && inFreeGuardZone(st))) {
    add('draw', aimAt(s.x, s.y), speedForDistance(s.x - SHEET.hackX) + 2.2, 1);
    add('draw', aimAt(s.x, s.y), speedForDistance(s.x - SHEET.hackX) + 2.2, -1);
  }
  return list;
}

const CALLS = {
  draw: ['Draw to the button…', 'Soft weight, curl it in…', 'Draw behind cover…'],
  guard: ['Guard up front…', 'Centre guard, please…', 'Corner guard…'],
  takeout: ['Take it out!', 'Hit and stay…', 'Peel it away!'],
};

// Choose and describe a shot for the AI. Returns angle/speed/turn ready
// to deliver, the kind of call, and whether its sweepers should work
// (when the chosen stone is predicted to die short of the house).
export function chooseShot(stones, skip, context, rng = Math.random) {
  const team = TEAM.AI;
  let best = null;
  for (const cand of candidates(stones, team, context)) {
    const { stones: after, thrown } = simulate(stones, { ...cand, team });
    // A stone that never crosses the far hog line or leaves play is a
    // wasted delivery unless it removed something on the way.
    let value = evaluate(after, team, context);
    const stillThere = after.some((s) => s.id === thrown.id);
    if (!stillThere) value -= 3;
    if (stillThere && thrown.x - SHEET.stoneR < SHEET.hogFar && !thrown.touched) value -= 9;
    value += (skip.style[cand.kind] || 0) * 1.4;
    value += rng() * 0.35;                              // break ties organically
    if (!best || value > best.value) best = { ...cand, value, restX: thrown.x, stillThere };
  }
  // Execution noise is the difficulty dial: the Cartographer barely
  // wobbles, Mabel's weight wanders.
  const angle = best.angle + (rng() * 2 - 1) * skip.noiseAngle;
  const speed = Math.max(5, best.speed + (rng() * 2 - 1) * skip.noiseSpeed);
  const calls = CALLS[best.kind];
  return {
    angle, speed, turn: best.turn, kind: best.kind,
    call: calls[Math.floor(rng() * calls.length)],
    sweepLevel: best.restX < SHEET.teeX - 1.2 && best.kind !== 'takeout' ? skip.sweep : 0,
    stonesLeft: STONES_PER_END,
  };
}
