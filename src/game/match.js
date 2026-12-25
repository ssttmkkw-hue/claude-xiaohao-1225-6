// Match state: players, turns, scores and ball inventories. This module has no
// rendering or physics in it, and a shot is described by a plain ShotCommand
// object, so the same state could later be driven over a network.
import { SPECIALS } from './balls.js';

export const MODES = {
  versus: {
    name: 'Friendly Competition',
    blurb: 'Take turns in one shared arena. Most treasure wins.',
    shotsEach: 7,
  },
  coop: {
    name: 'Cooperative Treasure Hunt',
    blurb: 'Share 14 shots and empty the arena together.',
    shotsShared: 14,
  },
  sandbox: {
    name: 'Free Play Sandbox',
    blurb: 'Unlimited shots, every ball, reset whenever you like.',
  },
};

export const PLAYER_COLORS = ['#ff7a59', '#3fa9f5'];

/**
 * @typedef {Object} ShotCommand
 * @property {string} ball   ball id from BALLS
 * @property {number} az     launcher position around the table (radians)
 * @property {number} yaw    aim offset from the table centre (radians)
 * @property {number} loft   launch elevation (radians)
 * @property {number} power  0..1
 */

function newStats() {
  return {
    shots: 0, bestShot: 0, longestChain: 0, biggestCollapse: 0, treasures: 0, rarest: null, rarestRank: -1,
    secrets: 0, chests: 0, assists: 0, luckyBounces: 0, blocksOff: 0, moments: [],
  };
}

export class Match {
  constructor({ mode, arenaId, names, seed = Date.now() }) {
    this.mode = mode;
    this.arenaId = arenaId;
    this.seed = seed >>> 0;
    this.turn = 0;
    this.current = 0;
    this.over = false;
    this.sharedShots = mode === 'coop' ? MODES.coop.shotsShared : Infinity;
    this.startedAt = Date.now();
    this.players = [0, 1].map((i) => ({
      index: i,
      name: names?.[i] || `Player ${i + 1}`,
      color: PLAYER_COLORS[i],
      score: 0,
      shots: mode === 'versus' ? MODES.versus.shotsEach : Infinity,
      bonusShots: 0,
      inventory: this._startInventory(),
      stats: newStats(),
    }));
  }

  rand() {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  _startInventory() {
    if (this.mode === 'sandbox') return {};
    const inv = { heavy: 1, bouncy: 1, mini: 1 };
    const pool = SPECIALS.filter((b) => !inv[b]);
    for (let i = 0; i < 2; i++) {
      const pick = pool.splice(Math.floor(this.rand() * pool.length), 1)[0];
      inv[pick] = 1;
    }
    return inv;
  }

  get active() {
    return this.players[this.current];
  }

  get other() {
    return this.players[1 - this.current];
  }

  get teamScore() {
    return this.players[0].score + this.players[1].score;
  }

  shotsLeft(i = this.current) {
    if (this.mode === 'sandbox') return Infinity;
    if (this.mode === 'coop') return this.sharedShots;
    return this.players[i].shots;
  }

  ballCount(type, i = this.current) {
    if (type === 'classic' || this.mode === 'sandbox') return Infinity;
    return this.players[i].inventory[type] ?? 0;
  }

  consume(type) {
    if (type === 'classic' || this.mode === 'sandbox') return;
    const inv = this.active.inventory;
    inv[type] = Math.max(0, (inv[type] ?? 0) - 1);
  }

  grantBall(type, i = this.current) {
    const inv = this.players[i].inventory;
    inv[type] = (inv[type] ?? 0) + 1;
  }

  // Extra shot for the active player. Capped so nobody gets shut out.
  grantShot() {
    if (this.mode === 'sandbox') return false;
    const p = this.active;
    if (p.bonusShots >= 2) return false;
    p.bonusShots++;
    if (this.mode === 'coop') this.sharedShots++;
    else p.shots++;
    return true;
  }

  award(points, i = this.current) {
    this.players[i].score += points;
  }

  // Called once a shot has fully played out.
  endShot() {
    this.turn++;
    if (this.mode === 'coop') this.sharedShots--;
    else if (this.mode === 'versus') this.active.shots--;
    this.active.stats.shots++;
    if (this.mode === 'versus') {
      if (this.players[0].shots <= 0 && this.players[1].shots <= 0) this.over = true;
      else if (this.other.shots > 0) this.current = 1 - this.current;
    } else {
      if (this.mode === 'coop' && this.sharedShots <= 0) this.over = true;
      this.current = 1 - this.current;
    }
    return this.over;
  }

  finish() {
    this.over = true;
  }

  winner() {
    if (this.mode !== 'versus') return null;
    const [a, b] = this.players;
    return a.score === b.score ? null : a.score > b.score ? a : b;
  }

  toJSON() {
    return {
      mode: this.mode, arenaId: this.arenaId, turn: this.turn, current: this.current, over: this.over,
      sharedShots: this.sharedShots,
      players: this.players.map((p) => ({ name: p.name, score: p.score, shots: p.shots, inventory: { ...p.inventory } })),
    };
  }
}

// Friendly titles for the end screen. Both players always get at least one.
export function awardTitles(match) {
  const [a, b] = match.players;
  const titles = [[], []];
  const give = (key, label, desc, min = 1) => {
    const va = a.stats[key], vb = b.stats[key];
    if (Math.max(va, vb) < min) return;
    const who = va === vb ? null : va > vb ? 0 : 1;
    const text = (v) => ({ label, desc: desc(v) });
    if (who === null) { titles[0].push(text(va)); titles[1].push(text(vb)); }
    else titles[who].push(text(who === 0 ? va : vb));
  };
  give('longestChain', 'Chain Reaction Champion', (v) => `Set ${v} pieces moving with a single shot`, 8);
  give('biggestCollapse', 'Demolition Expert', (v) => `Sent ${v} blocks off the table in one go`, 3);
  give('bestShot', 'Shot of the Match', (v) => `${v} points from one launch`, 40);
  give('rarestRank', 'Treasure Nose', () => '', 1);
  give('secrets', 'Secret Finder', (v) => `Uncovered ${v} hidden ${v === 1 ? 'treasure' : 'treasures'}`);
  give('assists', 'Setup Artist', (v) => `Set up ${v} big ${v === 1 ? 'moment' : 'moments'} for a friend`);
  give('luckyBounces', 'Lucky Bouncer', (v) => `${v} happy ${v === 1 ? 'accident' : 'accidents'}`);
  give('chests', 'Chest Cracker', (v) => `Opened ${v} ${v === 1 ? 'chest' : 'chests'}`);
  for (const i of [0, 1]) {
    const p = match.players[i];
    for (const t of titles[i]) if (t.label === 'Treasure Nose') t.desc = `Found the rarest prize: ${p.stats.rarest}`;
    if (!titles[i].length) {
      titles[i].push(p.stats.treasures > 0
        ? { label: 'Steady Collector', desc: `Gathered ${p.stats.treasures} treasures` }
        : { label: 'Good Sport', desc: 'Kept the table lively' });
    }
  }
  return titles;
}
