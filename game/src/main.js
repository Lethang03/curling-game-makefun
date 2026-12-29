// main.js — Pebble & Polish: game flow, input and the match state
// machine. You throw coral stones against a rival skip over eight ends,
// six stones a side. Aim with the mouse against an honest physics
// ghost, pick weight and curl, deliver, then scrub the brush to polish
// the ice ahead of your stone — sweeping cuts drag and straightens the
// curl, and the glossy trail shows exactly where the work went in.

import {
  SHEET, CENTRE_Y, TEAM, other, SKIPS, makeStone, cloneStones,
  scoreEnd, nextThrower, inFreeGuardZone, ENDS_IN_MATCH, FGZ_SHOTS,
} from './world.js';
import { stepStones, simulate, anyMoving, speedForWeight } from './physics.js';
import { chooseShot } from './ai.js';
import { draw, VIEW, toWorld } from './render.js';
import { RinkAudio } from './audio.js';

const canvas = document.getElementById('rink');
const ctx = canvas.getContext('2d');
const audio = new RinkAudio();

const G = {
  state: 'title',           // title | aim | slide | aiThink | endBanner | matchEnd
  overlay: 'title',         // title | help | pause | null
  time: 0,
  stones: [], trail: [], particles: [], flashes: [], buttons: [],
  end: 1, scores: { you: 0, ai: 0 }, endScores: [],
  hammer: TEAM.AI, thrown: { you: 0, ai: 0 }, shotNumber: 0,
  turnTeam: TEAM.YOU, deliveredId: -1, snapshot: null, aiPlan: null,
  skipIndex: 1, skip: SKIPS[1], skips: SKIPS,
  aim: { weight: 46, turn: 1, fine: 0 },
  aimPoint: { x: SHEET.teeX, y: CENTRE_Y - 0.8 },
  ghost: null,
  brush: { x: 20, y: 4, visible: false, level: 0 },
  sweepLevel: 0, holdSweep: false, mouseDown: false,
  mouse: { x: 900, y: 220, world: { x: 27, y: 5 }, speed: 0, lastT: 0 },
  message: 'Welcome to Pebble & Polish', hint: '',
  banner: { title: '', sub: '' }, winner: null,
  muted: false, frozen: false, aiTimer: 0, trailTimer: 0, clackAt: 0,
};

// ---------------------------------------------------------------- match flow

function setupTitle() {
  G.state = 'title'; G.overlay = 'title';
  G.end = 1; G.scores = { you: 0, ai: 0 }; G.endScores = [];
  G.hammer = TEAM.AI; G.thrown = { you: 0, ai: 0 }; G.shotNumber = 0;
  G.turnTeam = TEAM.YOU; G.winner = null; G.brush.visible = false;
  G.skip = SKIPS[G.skipIndex];
  // A dressed sheet behind the title panel.
  G.stones = [
    place(TEAM.YOU, 32.2, 4.6), place(TEAM.AI, 31.6, 5.5),
    place(TEAM.YOU, 28.6, 5.0), place(TEAM.AI, 30.5, 3.9),
    place(TEAM.YOU, 33.3, 5.9),
  ];
  G.trail = trailCurve(13, 4.9, 25, 4.5, 26);
  G.message = 'Eight ends. Six stones a side. Last stone wins ends.';
  G.hint = 'Pick a rival skip, then start the match.';
}

function place(team, x, y) {
  const s = makeStone(team, x, y);
  s.spin = (x * 1.7 + y * 2.3) % (Math.PI * 2);
  return s;
}

function trailCurve(x0, y0, x1, y1, n) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    pts.push({
      x: x0 + (x1 - x0) * t,
      y: y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * 0.35,
      a: 0.4 + 0.6 * t, w: 15 + 6 * t,
      angle: Math.atan2(y1 - y0, x1 - x0),
    });
  }
  return pts;
}

function startMatch() {
  audio.ensure(); audio.click();
  G.skip = SKIPS[G.skipIndex];
  G.overlay = null;
  G.end = 1; G.scores = { you: 0, ai: 0 }; G.endScores = [];
  G.hammer = TEAM.AI;               // you lead off; the skip holds hammer first
  G.winner = null;
  beginEnd(`Match on! ${G.skip.name} holds the hammer — you throw first.`);
}

function beginEnd(message) {
  G.stones = []; G.trail = []; G.particles = []; G.flashes = [];
  G.thrown = { you: 0, ai: 0 }; G.shotNumber = 0;
  G.deliveredId = -1; G.brush.visible = false; G.sweepLevel = 0;
  G.message = message;
  advanceTurn();
}

function advanceTurn() {
  const next = nextThrower(G.thrown, G.hammer);
  if (next === null) { finishEnd(); return; }
  G.turnTeam = next;
  if (next === TEAM.AI) {
    G.state = 'aiThink'; G.aiTimer = 1.0;
    G.hint = `${G.skip.name} is reading the ice…`;
  } else {
    G.state = 'aim';
    G.aim.fine = 0;
    G.hint = 'Mouse aims · wheel weight · Q/E curl · click/SPACE delivers';
    if (G.thrown.you === 0 && G.thrown.ai === 0) {
      G.message = G.hammer === TEAM.YOU
        ? 'Your hammer this end — you throw last.'
        : `${G.skip.name} has hammer. Set the end up well.`;
    }
  }
}

function deliver(team, angle, speed, turn) {
  G.snapshot = cloneStones(G.stones);
  const stone = makeStone(team, SHEET.hackX, CENTRE_Y);
  stone.vx = Math.cos(angle) * speed;
  stone.vy = Math.sin(angle) * speed;
  stone.turn = turn;
  stone.delivered = true;
  G.stones.push(stone);
  G.deliveredId = stone.id;
  G.thrown[team]++;
  G.shotNumber++;
  G.turnTeam = team;
  G.state = 'slide';
  G.sweepLevel = 0;
  G.brush.visible = true;
  G.brush.x = SHEET.hackX - 1; G.brush.y = CENTRE_Y - 1.4;
  audio.deliver();
  G.hint = team === TEAM.YOU
    ? 'Scrub the mouse beside your stone to sweep — or hold SPACE'
    : `${G.skip.name}'s sweepers are on it…`;
}

function deliverPlayer() {
  if (G.state !== 'aim' || G.overlay) return;
  audio.ensure();
  deliver(TEAM.YOU, aimAngle(), speedForWeight(G.aim.weight), G.aim.turn);
  G.message = G.aim.weight >= 62 ? 'Takeout weight — away it goes!'
    : G.aim.weight <= 43 ? 'Guard weight — soft and short…'
    : 'Draw weight — now sweep it home!';
}

function aimAngle() {
  const raw = Math.atan2(G.aimPoint.y - CENTRE_Y, Math.max(6, G.aimPoint.x) - SHEET.hackX);
  return Math.max(-0.14, Math.min(0.14, raw)) + G.aim.fine;
}

function aiDeliver() {
  const context = {
    hammer: G.hammer,
    shotNumber: G.shotNumber + 1,
    lastStone: G.thrown.ai === 5,
  };
  const plan = chooseShot(G.stones, G.skip, context);
  G.aiPlan = plan;
  G.message = `${G.skip.name}: “${plan.call}”`;
  deliver(TEAM.AI, plan.angle, plan.speed, plan.turn);
}

// Everything that happens once the ice goes quiet: out-of-play stones,
// the free-guard-zone ruling, the hog-line ruling, then the next throw
// or the end score.
function settle() {
  G.brush.visible = false;
  G.sweepLevel = 0;
  audio.setLevels(0, 0);
  const delivered = G.stones.find((s) => s.id === G.deliveredId);
  const thrower = G.turnTeam;

  // Stones that sailed through the house or off the sides leave play.
  const before = G.stones.length;
  G.stones = G.stones.filter((s) =>
    !s.out && s.x - SHEET.stoneR <= SHEET.backX &&
    Math.abs(s.y - CENTRE_Y) <= SHEET.wid / 2 + SHEET.stoneR * 0.4);
  const removedAny = G.stones.length < before;

  // Free guard zone: in the first four deliveries, a rival guard in the
  // gold zone may not be removed. Break it and the sheet is restored,
  // your stone is taken away, and play moves on.
  if (G.shotNumber <= FGZ_SHOTS && G.snapshot) {
    const protectedIds = G.snapshot
      .filter((s) => s.team !== thrower && inFreeGuardZone(s))
      .map((s) => s.id);
    const violated = protectedIds.some((id) => !G.stones.some((s) => s.id === id));
    if (violated) {
      G.stones = cloneStones(G.snapshot);
      G.message = 'Free guard zone! The guard is restored and the thrown stone is removed.';
      audio.hogged();
      advanceTurn();
      return;
    }
  }

  // Hog line: a delivered stone that stops short of fully crossing the
  // far hog line, without touching another stone, is hogged.
  if (delivered && G.stones.includes(delivered) &&
      delivered.x - SHEET.stoneR < SHEET.hogFar && !delivered.touched) {
    G.stones = G.stones.filter((s) => s.id !== delivered.id);
    G.message = thrower === TEAM.YOU
      ? 'Hogged! Too light — the stone never crossed the hog line.'
      : `${G.skip.name} hogged it! A gift.`;
    audio.hogged();
  } else if (delivered && !G.stones.includes(delivered)) {
    G.message = thrower === TEAM.YOU
      ? 'Through the house and out — too much weight, or too much sweeping.'
      : `${G.skip.name} sailed it through. A gift.`;
  } else if (removedAny) {
    G.message = thrower === TEAM.YOU ? 'Stone removed — nicely played.' : 'Your stone is gone. Answer back.';
  } else {
    G.message = thrower === TEAM.YOU ? 'Settled. ' : 'Settled. ';
    const result = scoreEnd(G.stones);
    G.message += result.team === TEAM.YOU ? `You sit ${result.points} up in the house.`
      : result.team === TEAM.AI ? `${G.skip.name} sits ${result.points} up.`
      : 'Nobody counting yet.';
  }
  G.deliveredId = -1;
  advanceTurn();
}

function finishEnd() {
  const result = scoreEnd(G.stones);
  const entry = { you: 0, ai: 0 };
  if (result.team) {
    entry[result.team] = result.points;
    G.scores[result.team] += result.points;
  }
  G.endScores.push(entry);
  const matchOver = G.end >= ENDS_IN_MATCH && G.scores.you !== G.scores.ai;
  // Hammer: the team that did not score takes it; a blank end retains it.
  const hammerNote = result.team === null
    ? `Blank end — ${G.hammer === TEAM.YOU ? 'you keep' : `${G.skip.name} keeps`} the hammer.`
    : result.team === TEAM.YOU
      ? `Hammer passes to ${G.skip.name}.`
      : 'Hammer is yours next end.';
  if (result.team) G.hammer = other(result.team);

  if (matchOver) {
    G.winner = G.scores.you > G.scores.ai ? TEAM.YOU : TEAM.AI;
    G.state = 'matchEnd';
    G.message = G.winner === TEAM.YOU ? 'You win the match!' : `${G.skip.name} wins the match.`;
    G.hint = 'Enter for a rematch · R to change skip';
    if (G.winner === TEAM.YOU) { audio.win(); confetti(); } else audio.lose();
    return;
  }
  G.state = 'endBanner';
  G.banner = {
    title: result.team === null ? `End ${G.end}: blank`
      : result.team === TEAM.YOU ? `End ${G.end}: you score ${result.points}!`
      : `End ${G.end}: ${G.skip.name} scores ${result.points}`,
    sub: `${hammerNote}  ·  You ${G.scores.you} — ${G.scores.ai} ${G.skip.name}` +
      (G.end >= ENDS_IN_MATCH ? '  ·  Tied — extra end!' : ''),
  };
  G.message = G.banner.title;
  G.hint = 'Enter or click for the next end';
  if (result.team === TEAM.YOU) { audio.score(result.points); confetti(50); }
  else if (result.team === TEAM.AI) audio.blank();
  else audio.blank();
}

function nextEnd() {
  G.end++;
  beginEnd(G.end > ENDS_IN_MATCH
    ? 'Extra end — winner takes the match!'
    : `End ${G.end} of ${ENDS_IN_MATCH}. ${G.hammer === TEAM.YOU ? 'Your hammer.' : `${G.skip.name} has hammer.`}`);
}

function confetti(n = 130) {
  const colours = ['#ffd166', '#e4572e', '#2b5fc7', '#14b8a6', '#ffffff'];
  for (let i = 0; i < n; i++) {
    G.particles.push({
      x: SHEET.teeX + (Math.random() - 0.5) * 7,
      y: CENTRE_Y + (Math.random() - 0.5) * 6,
      vx: (Math.random() - 0.5) * 2.4, vy: (Math.random() - 0.5) * 2.4 - 0.6,
      life: 0.9 + Math.random() * 0.9, size: 2 + Math.random() * 3,
      colour: colours[i % colours.length],
    });
  }
}

// ---------------------------------------------------------------- update

function update(dt) {
  if (G.overlay === 'pause') return;
  G.time += dt;
  for (const t of G.trail) if (!G.frozen) t.a -= dt * 0.045;
  G.trail = G.trail.filter((t) => t.a > 0.02);
  for (const p of G.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += dt * 0.7; p.life -= dt * 0.55; }
  G.particles = G.particles.filter((p) => p.life > 0);
  for (const f of G.flashes) f.life -= dt * 1.8;
  G.flashes = G.flashes.filter((f) => f.life > 0);
  G.mouse.speed *= Math.pow(0.02, dt);          // scrub energy decays fast

  if (G.state === 'aim' && !G.overlay) {
    G.ghost = simulate(G.stones, {
      team: TEAM.YOU, angle: aimAngle(),
      speed: speedForWeight(G.aim.weight), turn: G.aim.turn,
    }, true);
  }
  if (G.state === 'aiThink' && !G.overlay) {
    G.aiTimer -= dt;
    if (G.aiTimer <= 0) aiDeliver();
  }
  if (G.state === 'slide' && !G.frozen) updateSlide(dt);
}

function updateSlide(dt) {
  const stone = G.stones.find((s) => s.id === G.deliveredId);
  // How hard is the brush working? The player scrubs the mouse beside
  // the stone or holds SPACE/button for a steady sweep; the AI sweeps
  // when its plan called for it.
  let target = 0;
  if (stone && Math.hypot(stone.vx, stone.vy) > 0.4) {
    if (G.turnTeam === TEAM.YOU) {
      const d = Math.hypot(G.mouse.world.x - stone.x, G.mouse.world.y - stone.y);
      if (G.holdSweep || G.mouseDown) {
        target = 0.7;   // a steady sweep; hard scrubbing reaches 1.0
        G.brush.x = stone.x + 0.9;
        G.brush.y = stone.y - 1.15 + Math.sin(G.time * 9) * 0.35;
      } else if (d < 2.6) {
        target = Math.min(1, G.mouse.speed / 850);
        G.brush.x = G.mouse.world.x - 1.1;
        G.brush.y = G.mouse.world.y - 0.8;
      } else {
        G.brush.x = stone.x + 0.9;
        G.brush.y = stone.y - 1.6;
      }
    } else {
      target = G.aiPlan ? G.aiPlan.sweepLevel : 0;
      if (stone.x > SHEET.teeX - 2) target = 0;
      G.brush.x = stone.x + 0.9;
      G.brush.y = stone.y - 1.15 + Math.sin(G.time * 9) * 0.35;
    }
  }
  G.sweepLevel += (target - G.sweepLevel) * Math.min(1, dt * 7);
  G.brush.level = G.sweepLevel;
  G.brush.visible = !!stone;

  // Polish a visible ribbon into the ice wherever the brush works.
  G.trailTimer -= dt;
  if (stone && G.sweepLevel > 0.14 && G.trailTimer <= 0) {
    G.trailTimer = 0.035;
    G.trail.push({
      x: G.brush.x + 1.15, y: G.brush.y + 0.85,
      a: 0.55 + G.sweepLevel * 0.45, w: 11 + G.sweepLevel * 8,
      angle: Math.atan2(stone.vy, stone.vx),
    });
    if (G.trail.length > 260) G.trail.splice(0, G.trail.length - 260);
  }

  const sub = 4;
  for (let i = 0; i < sub; i++) {
    stepStones(G.stones, dt / sub, G.sweepLevel, G.deliveredId, (strength, x, y) => {
      const now = performance.now();
      if (now - G.clackAt > 70) {
        G.clackAt = now;
        audio.clack(strength);
        G.flashes.push({ x, y, life: 1 });
        for (let k = 0; k < 7; k++) {
          G.particles.push({
            x, y, vx: (Math.random() - 0.5) * 2.6, vy: (Math.random() - 0.5) * 2.6,
            life: 0.5, size: 1.8, colour: '#ffffff',
          });
        }
      }
    });
  }
  G.stones = G.stones.filter((s) => !s.out || s.id === G.deliveredId);
  const pace = stone ? Math.hypot(stone.vx, stone.vy) : 0;
  audio.setLevels(pace, G.sweepLevel);
  if (!anyMoving(G.stones)) settle();
}

// ---------------------------------------------------------------- input

function fitCanvas() {
  const scale = Math.min(window.innerWidth / VIEW.w, window.innerHeight / VIEW.h);
  canvas.style.width = `${Math.floor(VIEW.w * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW.h * scale)}px`;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

function mousePos(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (VIEW.w / rect.width),
    y: (event.clientY - rect.top) * (VIEW.h / rect.height),
  };
}

canvas.addEventListener('mousemove', (event) => {
  const pos = mousePos(event);
  const now = performance.now();
  const dt = Math.max(1, now - G.mouse.lastT) / 1000;
  const dist = Math.hypot(pos.x - G.mouse.x, pos.y - G.mouse.y);
  G.mouse.speed = Math.max(G.mouse.speed * 0.55, dist / dt);
  G.mouse.lastT = now;
  G.mouse.x = pos.x; G.mouse.y = pos.y;
  G.mouse.world = toWorld(pos.x, pos.y);
  if (G.state === 'aim' && !G.overlay) {
    G.aimPoint = {
      x: Math.max(8, Math.min(SHEET.len - 0.5, G.mouse.world.x)),
      y: Math.max(0.5, Math.min(SHEET.wid - 0.5, G.mouse.world.y)),
    };
    G.aim.fine = 0;
  }
});

canvas.addEventListener('mousedown', (event) => {
  audio.ensure();
  const pos = mousePos(event);
  const button = [...G.buttons].reverse().find((b) =>
    pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h);
  if (button) { pressButton(button.id); return; }
  if (G.overlay) return;
  if (G.state === 'aim') { deliverPlayer(); G.mouseDown = true; }
  else if (G.state === 'slide') G.mouseDown = true;
  else if (G.state === 'endBanner') nextEnd();
});
window.addEventListener('mouseup', () => { G.mouseDown = false; });

canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  if (G.state === 'aim' && !G.overlay) {
    G.aim.weight = Math.max(5, Math.min(100, G.aim.weight - Math.sign(event.deltaY) * 1.6));
  }
}, { passive: false });

function pressButton(id) {
  audio.ensure(); audio.click();
  if (id.startsWith('skip')) { G.skipIndex = Number(id.slice(4)); G.skip = SKIPS[G.skipIndex]; }
  else if (id === 'start' || id === 'rematch') startMatch();
  else if (id === 'title') setupTitle();
  else if (id === 'nextEnd') nextEnd();
  else if (id === 'help') G.overlay = G.overlay === 'help' ? (G.state === 'title' ? 'title' : null) : 'help';
  else if (id === 'closeHelp') G.overlay = G.state === 'title' ? 'title' : null;
  else if (id === 'pause') { if (G.state !== 'title') G.overlay = G.overlay === 'pause' ? null : 'pause'; }
  else if (id === 'resume') G.overlay = null;
  else if (id === 'mute') toggleMute();
}

function toggleMute() {
  G.muted = !G.muted;
  audio.ensure();
  audio.setMuted(G.muted);
}

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) event.preventDefault();
  audio.ensure();
  if (key === 'm') { toggleMute(); return; }
  if (key === 'h') { pressButton('help'); return; }
  if (key === 'p' || key === 'escape') { pressButton('pause'); return; }
  if (G.overlay === 'pause' || G.overlay === 'help') return;
  if (G.overlay === 'title') {
    if (['1', '2', '3'].includes(key)) { G.skipIndex = Number(key) - 1; G.skip = SKIPS[G.skipIndex]; }
    if (key === 'enter' || key === ' ') startMatch();
    return;
  }
  if (key === 'r') { setupTitle(); return; }
  if (G.state === 'endBanner' && (key === 'enter' || key === ' ')) { nextEnd(); return; }
  if (G.state === 'matchEnd' && key === 'enter') { startMatch(); return; }
  if (G.state === 'aim') {
    if (key === 'arrowup' || key === 'w') G.aim.weight = Math.min(100, G.aim.weight + 1.2);
    else if (key === 'arrowdown' || key === 's') G.aim.weight = Math.max(5, G.aim.weight - 1.2);
    else if (key === 'arrowleft' || key === 'a') G.aim.fine -= 0.0016;
    else if (key === 'arrowright' || key === 'd') G.aim.fine += 0.0016;
    else if (key === 'q') G.aim.turn = -1;
    else if (key === 'e') G.aim.turn = 1;
    else if (key === ' ' || key === 'enter') { deliverPlayer(); G.holdSweep = true; }
  } else if (G.state === 'slide' && key === ' ') {
    G.holdSweep = true;
  }
});
window.addEventListener('keyup', (event) => {
  if (event.key === ' ') G.holdSweep = false;
});

// ------------------------------------------------------- staged screenshots
// ?shot=1..4 stages a real mid-game moment through the game's own state
// and renderer (used for the entry screenshots): both teams' stones, the
// house, a polished brush trail, and end/hammer/score in the HUD.
function setupShot(n) {
  G.overlay = null; G.frozen = true; G.skipIndex = 1; G.skip = SKIPS[1];
  G.state = 'slide'; G.sweepLevel = 0.85; G.brush.visible = true; G.brush.level = 0.85;
  const scenes = {
    1: {
      end: 5, scores: { you: 4, ai: 3 }, hammer: TEAM.YOU,
      thrown: { you: 3, ai: 3 }, turn: TEAM.YOU,
      stones: [
        [TEAM.YOU, 32.3, 4.5], [TEAM.AI, 31.5, 5.6], [TEAM.YOU, 28.6, 5.0],
        [TEAM.AI, 30.3, 4.0], [TEAM.YOU, 33.5, 6.0], [TEAM.AI, 28.9, 6.8],
      ],
      delivered: [TEAM.YOU, 24.6, 4.35], brush: [23.1, 3.35],
      trail: [12, 5.1, 25.6, 4.55],
      message: 'Draw weight — sweep it home!',
    },
    2: {
      end: 2, scores: { you: 1, ai: 0 }, hammer: TEAM.AI,
      thrown: { you: 2, ai: 2 }, turn: TEAM.AI,
      stones: [
        [TEAM.YOU, 28.5, 5.0], [TEAM.YOU, 32.4, 5.3], [TEAM.AI, 31.3, 4.4],
        [TEAM.AI, 29.2, 3.6], [TEAM.YOU, 33.1, 4.5],
      ],
      delivered: [TEAM.AI, 20.2, 5.9], brush: [18.7, 6.85],
      trail: [9, 5.4, 21.2, 6.35],
      message: 'Juno Park: “Corner guard…”',
    },
    3: {
      end: 7, scores: { you: 5, ai: 5 }, hammer: TEAM.YOU,
      thrown: { you: 4, ai: 4 }, turn: TEAM.YOU,
      stones: [
        [TEAM.AI, 31.8, 5.0], [TEAM.YOU, 32.9, 6.0], [TEAM.AI, 30.5, 6.3],
        [TEAM.YOU, 28.7, 4.6], [TEAM.AI, 33.3, 4.2], [TEAM.YOU, 31.0, 3.7],
      ],
      delivered: [TEAM.YOU, 29.6, 4.65], brush: [28.1, 3.65],
      trail: [11, 5.2, 30.6, 5.0],
      message: 'Takeout weight — peel the shot rock!',
    },
    4: {
      end: 8, scores: { you: 6, ai: 6 }, hammer: TEAM.YOU,
      thrown: { you: 6, ai: 6 }, turn: TEAM.YOU,
      stones: [
        [TEAM.AI, 32.2, 5.3], [TEAM.AI, 31.2, 4.4], [TEAM.YOU, 33.0, 6.0],
        [TEAM.YOU, 28.7, 5.1], [TEAM.AI, 28.9, 6.6], [TEAM.YOU, 30.7, 6.5],
      ],
      delivered: [TEAM.YOU, 26.9, 4.15], brush: [25.4, 3.15],
      trail: [12, 5.0, 27.9, 4.5],
      message: 'Last stone of the match — for the win!',
    },
  };
  const scene = scenes[n] || scenes[1];
  G.end = scene.end; G.scores = scene.scores; G.hammer = scene.hammer;
  G.thrown = scene.thrown; G.turnTeam = scene.turn;
  G.endScores = Array.from({ length: scene.end - 1 }, () => ({ you: 0, ai: 0 }));
  G.stones = scene.stones.map(([team, x, y]) => place(team, x, y));
  const stone = place(scene.delivered[0], scene.delivered[1], scene.delivered[2]);
  stone.vx = 7; stone.vy = 0.2; stone.delivered = true;
  G.stones.push(stone);
  G.deliveredId = stone.id;
  G.brush.x = scene.brush[0]; G.brush.y = scene.brush[1];
  G.trail = trailCurve(...scene.trail, 34);
  G.message = scene.message;
  G.hint = 'Scrub the mouse beside your stone to sweep — or hold SPACE';
}

// ---------------------------------------------------------------- boot

const shotParam = new URLSearchParams(location.search).get('shot');
if (shotParam) setupShot(Number(shotParam));
else setupTitle();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  draw(ctx, G);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// A small handle for automated playtests: read state, start a match,
// throw with the current aim. Harmless in normal play.
window.__pebble = {
  G, startMatch, deliverPlayer, nextEnd,
  summary: () => ({
    state: G.state, overlay: G.overlay, end: G.end,
    scores: { ...G.scores }, hammer: G.hammer,
    thrown: { ...G.thrown }, stones: G.stones.length,
    message: G.message, sweepLevel: G.sweepLevel,
    trail: G.trail.length,
  }),
};
