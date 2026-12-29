// world.js — sheet geometry, match constants and the scoring rules of
// Pebble & Polish. Everything is measured in sheet units: the sheet is
// 38 units long (hack on the left, house on the right) and 10 wide.
// The renderer maps one unit to 30 pixels, so a stone is a chunky
// 33-pixel disc that stays readable at contact-sheet size.

export const SHEET = {
  len: 38,          // hack end (x=0) to back boards (x=38)
  wid: 10,          // centre line is y=5
  hackX: 2,         // where every delivery starts
  hogNear: 8.5,     // hog line in front of the hack
  hogFar: 26.5,     // hog line the stone must fully cross
  teeX: 32,         // centre of the house
  backX: 35.3,      // back line: stones past it leave play
  houseR: 2.7,      // outer ring of the house
  stoneR: 0.55,
};

export const CENTRE_Y = SHEET.wid / 2;
export const FRICTION = 2.7;        // units / s^2 of ice drag on a sliding stone
export const STONES_PER_END = 6;    // per team — a brisk end, stated in the help
export const ENDS_IN_MATCH = 8;
export const FGZ_SHOTS = 4;         // free-guard-zone protection for the first 4 deliveries

export const TEAM = { YOU: 'you', AI: 'ai' };
export const other = (team) => (team === TEAM.YOU ? TEAM.AI : TEAM.YOU);

let nextStoneId = 1;
export function makeStone(team, x, y) {
  return {
    id: nextStoneId++, team, x, y,
    vx: 0, vy: 0, turn: 1, spin: Math.random() * Math.PI * 2,
    delivered: false, touched: false, out: false,
  };
}

export const cloneStones = (stones) => stones.map((s) => ({ ...s }));
export const speedOf = (s) => Math.hypot(s.vx, s.vy);
export const distToButton = (s) => Math.hypot(s.x - SHEET.teeX, s.y - CENTRE_Y);
export const inHouse = (s) => distToButton(s) <= SHEET.houseR + SHEET.stoneR;

// A guard lives in the free guard zone: between the far hog line and the
// tee line, outside the house itself.
export const inFreeGuardZone = (s) =>
  s.x > SHEET.hogFar && s.x < SHEET.teeX && !inHouse(s) &&
  Math.abs(s.y - CENTRE_Y) < SHEET.wid / 2;

// Proper end scoring: only stones in the house count; the team holding
// the closest stone scores one for each of its stones that sits closer
// than the opponent's best. No stones in the house is a blank end.
export function scoreEnd(stones) {
  const counting = stones.filter(inHouse)
    .map((s) => ({ team: s.team, d: distToButton(s) }))
    .sort((a, b) => a.d - b.d);
  if (counting.length === 0) return { team: null, points: 0, counting: [] };
  const winner = counting[0].team;
  const bestLoser = counting.find((c) => c.team !== winner);
  const limit = bestLoser ? bestLoser.d : Infinity;
  const points = counting.filter((c) => c.team === winner && c.d < limit).length;
  return { team: winner, points, counting };
}

// Who throws next, given how many stones each team has delivered and who
// holds the hammer (last stone). The non-hammer team leads off.
export function nextThrower(thrown, hammer) {
  const lead = other(hammer);
  if (thrown[lead] >= STONES_PER_END && thrown[hammer] >= STONES_PER_END) return null;
  if (thrown[lead] === thrown[hammer]) return lead;
  return hammer;
}

// The three rival skips, a small ladder from club night to world class.
// noise perturbs the chosen shot; style tilts what the AI values.
export const SKIPS = [
  {
    id: 'mabel', name: 'Mabel Frost', title: 'Club skip · gentle',
    blurb: 'Loves a centre guard and a soft draw. Forgiving weight.',
    noiseAngle: 0.010, noiseSpeed: 0.55, sweep: 0.35,
    style: { guard: 2.2, draw: 1.6, takeout: 0.4 },
    colour: '#3f7fd6',
  },
  {
    id: 'juno', name: 'Juno Park', title: 'Provincial skip · sharp',
    blurb: 'Balanced calls: guards early, hits when it matters.',
    noiseAngle: 0.005, noiseSpeed: 0.28, sweep: 0.65,
    style: { guard: 1.2, draw: 1.2, takeout: 1.2 },
    colour: '#2b5fc7',
  },
  {
    id: 'cartographer', name: 'The Cartographer', title: 'World skip · ruthless',
    blurb: 'Maps every angle. Peels guards, freezes, rarely misses.',
    noiseAngle: 0.0018, noiseSpeed: 0.10, sweep: 0.95,
    style: { guard: 0.5, draw: 1.0, takeout: 2.4 },
    colour: '#1d3fae',
  },
];
