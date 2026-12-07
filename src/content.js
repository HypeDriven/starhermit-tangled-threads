// Tangled Threads — versioned content: levels, themes, tutorials, validators.
// All generation is deterministic from the level id string.

import { seedFromString, mulberry32, createGame, checkAction, applyAction, isTerminal, hashState, warpPartner } from './rules.js';

export const CONTENT_VERSION = 1;

/* ---------------- themes (five visual themes) ---------------- */

export const STRAND_COLORS = [0xd62828, 0x2878d6, 0x32aa3c, 0xe6be28, 0x9650c8, 0xe06c1e];
// Color-vision-deficiency safe palette (Okabe-Ito derived).
export const STRAND_COLORS_CVD = [0xd55e00, 0x0072b2, 0x009e73, 0xf0e442, 0xcc79a7, 0x56b4e9];
export const STRAND_SHAPES = ['circle', 'square', 'triangle', 'diamond', 'star', 'hexagon'];

export const THEMES = [
  { name: 'Walnut Worktable', bg: 0x2b2320, table: 0x6b4a2f, boardA: 0x8a5a3b, boardB: 0xa9744f, cloth: 0x3a2f28 },
  { name: 'Rosewood Studio', bg: 0x2e2028, table: 0x7a4452, boardA: 0x96605e, boardB: 0xb08276, cloth: 0x402e38 },
  { name: 'Sage Sunroom', bg: 0x232a24, table: 0x5a6b4a, boardA: 0x77895f, boardB: 0x93a874, cloth: 0x2f3a30 },
  { name: 'Indigo Night', bg: 0x1c2130, table: 0x3a4670, boardA: 0x4c5a8a, boardB: 0x66749f, cloth: 0x262c40 },
  { name: 'Birch Morning', bg: 0x33302a, table: 0xb59a6b, boardA: 0xc9ad7d, boardB: 0xdcc495, cloth: 0x403a30 },
];

/* ---------------- level ids ---------------- */

export function dailySeedString(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `daily-${y}-${m}-${d}`;
}

export function dailyPackIds(date = new Date(), daysAgo = 0) {
  const day = new Date(date.getTime());
  day.setUTCDate(day.getUTCDate() - daysAgo);
  const seed = dailySeedString(day);
  return [seed, `${seed}-2`, `${seed}-3`];
}

const DAILY_ID = /^daily-(\d{4}-\d{2}-\d{2})(?:-([23]))?$/;

export const STAGE_COUNT = 40;

export const PACKS = [
  { id: 'kids',    name: 'Kids',       count: 250, kind: 'classic' },
  { id: 'starter', name: 'Starter',    count: 300, kind: 'classic' },
  { id: 'regular', name: 'Regular',    count: 300, kind: 'classic' },
  { id: 'jumbo',   name: 'Jumbo',      count: 300, kind: 'classic' },
  { id: 'extreme', name: 'Extreme',    count: 300, kind: 'classic' },
  { id: 'cover',   name: 'Full Loom',  count: 300, kind: 'cover'   },
  { id: 'bridges', name: 'Bridges',    count: 300, kind: 'bridges' },
  { id: 'warps',   name: 'Warps',      count: 300, kind: 'warps'   },
  { id: 'timed',   name: 'Time Trial', count: 200, kind: 'timed'   },
];
export const LIBRARY_COUNT = PACKS.reduce((sum, p) => sum + p.count, 0);

const PACK_BY_ID = new Map(PACKS.map((p, i) => [p.id, { ...p, index: i }]));
const PACK_LEVEL_ID = /^pack-([a-z]+)-(\d+)$/;

export function getPack(packId) { return PACK_BY_ID.get(packId) || null; }
export function packLevelId(packId, n) { return `pack-${packId}-${n}`; }
export function parsePackLevelId(id) {
  const m = PACK_LEVEL_ID.exec(id);
  if (!m) return null;
  const pack = PACK_BY_ID.get(m[1]);
  const n = +m[2];
  if (!pack || n < 1 || n > pack.count) return null;
  return { pack, n };
}

export function isValidLevelId(id) {
  if (id === 'tutorial') return true;
  if (/^stage-(\d+)$/.test(id)) { const n = +id.slice(6); return n >= 1 && n <= STAGE_COUNT; }
  if (DAILY_ID.test(id)) return true;
  if (/^practice-(easy|medium|hard)$/.test(id)) return true;
  if (/^challenge-([1-9]|1[0-2])$/.test(id)) return true;
  if (/^cover-[1-8]$/.test(id)) return true;
  if (parsePackLevelId(id)) return true;
  return false;
}

/**
 * Array.prototype.sort as V8 runs it on these short arrays, comparator call
 * for comparator call. The generator shuffles with a random comparator, so a
 * level depends on the sort's exact calls. Chrome 156 (measured) sorts them
 * by binary insertion from the second element (v8Sort; most of the browser
 * build's levels, and every level of a fresh page), Node's V8 counts a
 * natural run first (v8RunSort), and the StarHermit runtime's interpreter
 * sorts otherwise; so the generator names its sort and every engine makes
 * the same levels.
 */
export function v8Sort(a, cmp) {
  const n = a.length;
  for (let start = 1; start < n; start++) binaryInsert(a, cmp, start);
  return a;
}
function binaryInsert(a, cmp, start) {
  let left = 0, right = start;
  const pivot = a[start];
  while (left < right) {
    const mid = left + ((right - left) >> 1);
    if (cmp(pivot, a[mid]) < 0) right = mid; else left = mid + 1;
  }
  for (let p = start; p > left; p--) a[p] = a[p - 1];
  a[left] = pivot;
}
/** Node's V8 (13.6) for arrays shorter than 64: CountAndMakeRun, then binary insertion. */
export function v8RunSort(a, cmp) {
  const n = a.length;
  if (n < 2) return a;
  let run = 2;
  const desc = cmp(a[1], a[0]) < 0;
  for (let i = 2; i < n; i++) {
    const o = cmp(a[i], a[i - 1]);
    if (desc ? o >= 0 : o < 0) break;
    run++;
  }
  if (desc) for (let i = 0, j = run - 1; i < j; i++, j--) { const t = a[i]; a[i] = a[j]; a[j] = t; }
  for (let start = run; start < n; start++) binaryInsert(a, cmp, start);
  return a;
}

/* ---------------- generator ---------------- */

function paramsFor(id) {
  // { cols, rows, count, minLen, maxLen, theme, difficulty, moveLimit?, name, mode }
  if (id === 'tutorial') {
    return { cols: 3, rows: 3, count: 2, minLen: 2, maxLen: 3, theme: 0, difficulty: 1, name: 'First Stitches', mode: 'learn' };
  }
  let m;
  if ((m = /^stage-(\d+)$/.exec(id))) {
    const n = +m[1];
    const tier = Math.floor((n - 1) / 8); // 0..4
    const size = 4 + Math.min(2, Math.floor(tier / 2)); // 4,4,5,5,6
    return {
      cols: size, rows: size,
      count: Math.min(6, 2 + tier + (n % 2)),
      minLen: 2 + tier, maxLen: 4 + tier * 2,
      theme: (n - 1) % 5,
      difficulty: 1 + tier,
      name: 'Stage ' + n,
      mode: 'journey',
      mastery: n % 8 === 0, // periodic mastery stages
    };
  }
  if ((m = /^practice-(easy|medium|hard)$/.exec(id))) {
    const t = { easy: 0, medium: 2, hard: 4 }[m[1]];
    const size = 4 + Math.min(2, Math.floor(t / 2));
    return { cols: size, rows: size, count: 3 + t, minLen: 2 + t, maxLen: 4 + t * 2, theme: 0, difficulty: 1 + t, name: 'Practice (' + m[1] + ')', mode: 'practice' };
  }
  if ((m = /^challenge-(\d+)$/.exec(id))) {
    const n = +m[1];
    const tier = 1 + (n % 4);
    const size = 4 + Math.min(2, Math.floor(tier / 2));
    return { cols: size, rows: size, count: 3 + tier, minLen: 2 + tier, maxLen: 4 + tier * 2, theme: n % 5, difficulty: 2 + tier, name: 'Challenge ' + n, mode: 'challenge', challenge: true };
  }
  if ((m = /^cover-(\d+)$/.exec(id))) {
    // Cover the loom: every cell must be on a strand before any strand is reeled.
    const n = +m[1];
    const size = 4 + Math.min(2, Math.floor((n - 1) / 3)); // 4,4,4,5,5,5,6,6
    return { cols: size, rows: size, count: 2 + Math.ceil(n / 2), theme: n % 5, difficulty: 1 + Math.floor((n - 1) / 2), name: 'Cover ' + n, mode: 'cover', cover: true };
  }
  const pk = parsePackLevelId(id);
  if (pk) {
    const { pack, n } = pk;
    const theme = (n - 1 + pack.index) % 5;
    const name = `${pack.name} ${n}`;
    if (pack.id === 'kids') {
      return { cols: 4, rows: 4, count: n % 2 === 1 ? 2 : 3, minLen: 2, maxLen: 4, theme, difficulty: 1, name, mode: 'packs', packId: pack.id };
    }
    if (pack.id === 'starter') {
      return { cols: 5, rows: 5, count: 3 + (n % 2), minLen: 3, maxLen: 6, theme, difficulty: 2, name, mode: 'packs', packId: pack.id };
    }
    if (pack.id === 'regular') {
      const size = n <= 150 ? 5 : 6;
      return { cols: size, rows: size, count: size === 5 ? 4 : 5, minLen: 3, maxLen: 7, theme, difficulty: 3, name, mode: 'packs', packId: pack.id };
    }
    if (pack.id === 'jumbo') {
      const size = n <= 150 ? 6 : 7;
      return { cols: size, rows: size, count: size === 6 ? 5 : 6, minLen: 4, maxLen: 9, theme, difficulty: 4, name, mode: 'packs', packId: pack.id };
    }
    if (pack.id === 'extreme') {
      const size = n <= 150 ? 7 : 8;
      return { cols: size, rows: size, count: 6, minLen: 5, maxLen: 12, theme, difficulty: 5, name, mode: 'packs', packId: pack.id };
    }
    if (pack.id === 'cover') {
      const size = n <= 100 ? 4 : n <= 200 ? 5 : 6;
      const count = size === 4 ? 3 : size === 5 ? 4 + (n % 2) : 5 + (n % 2);
      return { cols: size, rows: size, count, theme, difficulty: size - 2, name, mode: 'packs', packId: pack.id, cover: true };
    }
    if (pack.id === 'bridges') {
      const size = n <= 100 ? 5 : n <= 200 ? 6 : 7;
      const bridgeCount = size === 5 ? 1 : size === 6 ? 1 + (n % 2) : 2 + (n % 2);
      const count = Math.min(6, bridgeCount * 2 + (size >= 6 ? 1 : 2));
      return { cols: size, rows: size, count, bridgeCount, theme, difficulty: size - 2, name, mode: 'packs', packId: pack.id, bridges: true };
    }
    if (pack.id === 'warps') {
      const size = n <= 100 ? 5 : n <= 200 ? 6 : 7;
      const warpCount = size === 5 ? 1 : 1 + (n % 2);
      const count = Math.min(6, size === 5 ? 4 : size === 6 ? 5 : 6);
      return { cols: size, rows: size, count, warpCount, theme, difficulty: size - 2, name, mode: 'packs', packId: pack.id, warps: true };
    }
    if (pack.id === 'timed') {
      const size = n <= 60 ? 4 : n <= 140 ? 5 : 6;
      const count = size === 4 ? 3 : size === 5 ? 4 + (n % 2) : 5 + (n % 2);
      return { cols: size, rows: size, count, minLen: size - 1, maxLen: size + 2, theme, difficulty: size - 2, name, mode: 'packs', packId: pack.id, timed: true };
    }
  }
  // Keep the first board's original parameters and seed for saves and replays.
  const [, day, board] = DAILY_ID.exec(id);
  const r = mulberry32(seedFromString('daily-params-' + day));
  const dayTier = 1 + Math.floor(r() * 4);
  const tier = board ? (board === '2' ? 1 : 3) : dayTier;
  const size = 4 + Math.min(2, Math.floor(tier / 2));
  return { cols: size, rows: size, count: 3 + tier, minLen: 2 + tier, maxLen: 4 + tier * 2, theme: Math.floor(r() * 5), difficulty: 1 + tier, name: 'Daily ' + day + (board ? ' · ' + board : ''), mode: 'daily' };
}

/**
 * Generate a level deterministically from its id.
 * Solutions are grown by random walks from each spool into free cells, so a
 * non-crossing solution always exists by construction.
 */
export function generateLevel(id) {
  if (!isValidLevelId(id)) throw new Error('unknown level id: ' + id);
  if (id.startsWith('cover-')) return coverLevel(id);
  const pk = parsePackLevelId(id);
  if (pk) {
    if (pk.pack.kind === 'cover') return coverLevel(id);
    if (pk.pack.kind === 'bridges') return bridgeLevel(id);
    if (pk.pack.kind === 'warps') return warpLevel(id);
    return classicPackLevel(id);
  }
  // Retry salted seeds until every strand gets a real path (length >= 2).
  for (let attempt = 0; attempt < 64; attempt++) {
    const level = tryGenerate(id, attempt, v8Sort);
    if (level) return level;
  }
  // A few ids (Challenge 11 and some Daily dates) have no board with Chrome's sort in 64 salts (the
  // browser build threw there): those take the first board Node's sort gives, as its server did.
  for (let attempt = 0; attempt < 64; attempt++) {
    const level = tryGenerate(id, attempt, v8RunSort);
    if (level) return level;
  }
  if (DAILY_ID.test(id)) return fallbackDaily(id);
  throw new Error('could not generate level: ' + id);
}

function classicPackLevel(id) {
  for (let attempt = 0; attempt < 32; attempt++) {
    const level = tryGenerate(id, attempt, v8Sort);
    if (level) return level;
  }
  return fallbackDaily(id);
}

function cellNeighbors(cell, cols, rows) {
  const r = Math.floor(cell / cols), c = cell % cols;
  const out = [];
  if (r > 0) out.push(cell - cols);
  if (r < rows - 1) out.push(cell + cols);
  if (c > 0) out.push(cell - 1);
  if (c < cols - 1) out.push(cell + 1);
  return out;
}

/** Partition a row-by-row traversal into disjoint paths when the random walks get stuck. */
function fallbackDaily(id) {
  const p = paramsFor(id);
  const rng = mulberry32(seedFromString('daily-fallback-' + id));
  const reverseRows = rng() < 0.5, reverseCols = rng() < 0.5;
  const cells = [];
  for (let row = 0; row < p.rows; row++) {
    for (let col = 0; col < p.cols; col++) {
      const r = reverseRows ? p.rows - 1 - row : row;
      const c = (row % 2 !== 0) !== reverseCols ? p.cols - 1 - col : col;
      cells.push(r * p.cols + c);
    }
  }
  const solution = [];
  for (let i = 0; i < p.count; i++) {
    const path = cells.slice(Math.floor(i * cells.length / p.count), Math.floor((i + 1) * cells.length / p.count));
    solution.push(rng() < 0.5 ? path.reverse() : path);
  }
  return makeLevel(id, p, solution);
}

/**
 * A full-cover board: a seeded Hamiltonian path randomized via backbite moves
 * over every cell, cut into one path per strand (each path at least 2 cells),
 * so a varied covering solution exists by construction.
 */
function coverLevel(id) {
  const p = paramsFor(id);
  const rng = mulberry32(seedFromString('cover-v' + CONTENT_VERSION + '-' + id));
  const transpose = rng() < 0.5, reverseRows = rng() < 0.5, reverseCols = rng() < 0.5;
  const cells = [];
  for (let row = 0; row < p.rows; row++) {
    for (let col = 0; col < p.cols; col++) {
      const a = reverseRows ? p.rows - 1 - row : row;
      const b = (row % 2 !== 0) !== reverseCols ? p.cols - 1 - col : col;
      cells.push(transpose ? b * p.cols + a : a * p.cols + b);
    }
  }
  const total = cells.length;
  const pos = new Int32Array(total);
  for (let i = 0; i < total; i++) pos[cells[i]] = i;
  // Backbite Markov chain: preserves Hamiltonian path while creating organic twists.
  const steps = total * 4;
  for (let s = 0; s < steps; s++) {
    const fromBack = rng() < 0.5;
    const end = fromBack ? cells[total - 1] : cells[0];
    const adjIdx = fromBack ? total - 2 : 1;
    const cands = cellNeighbors(end, p.cols, p.rows).filter((nb) => pos[nb] !== adjIdx);
    if (!cands.length) continue;
    const idx = pos[cands[Math.floor(rng() * cands.length)]];
    let lo = fromBack ? idx + 1 : 0;
    let hi = fromBack ? total - 1 : idx - 1;
    while (lo < hi) {
      const tmp = cells[lo]; cells[lo] = cells[hi]; cells[hi] = tmp;
      pos[cells[lo]] = lo; pos[cells[hi]] = hi;
      lo++; hi--;
    }
  }
  const lens = new Array(p.count).fill(2);
  for (let extra = total - 2 * p.count; extra > 0; extra--) lens[Math.floor(rng() * p.count)]++;
  const solution = [];
  let at = 0;
  for (const len of lens) {
    const path = cells.slice(at, at + len);
    at += len;
    solution.push(rng() < 0.5 ? path.reverse() : path);
  }
  return makeLevel(id, p, solution);
}

/** Grow an open strand path outward from either end into free cells. */
function growBothEnds(path, used, blocked, cols, rows, extraSteps, rng) {
  for (let step = 0; step < extraSteps; step++) {
    const growBack = rng() < 0.5;
    const tip = growBack ? path[path.length - 1] : path[0];
    const free = cellNeighbors(tip, cols, rows).filter((nb) => !used.has(nb) && !blocked.has(nb));
    if (!free.length) continue;
    const next = free[Math.floor(rng() * free.length)];
    used.add(next);
    if (growBack) path.push(next); else path.unshift(next);
  }
}

/**
 * A bridge board: places 1–3 interior bridge cells with disjoint plus-neighborhoods,
 * routes one horizontal and one vertical strand straight across each bridge, then
 * fills remaining strand slots in unused space.
 */
function bridgeLevel(id) {
  const p = paramsFor(id);
  const rng = mulberry32(seedFromString('bridge-v' + CONTENT_VERSION + '-' + id));
  const interior = [];
  for (let r = 1; r < p.rows - 1; r++) {
    for (let c = 1; c < p.cols - 1; c++) interior.push(r * p.cols + c);
  }
  for (let i = interior.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = interior[i]; interior[i] = interior[j]; interior[j] = t;
  }
  const used = new Set();
  const bridges = [];
  const bridgeSet = new Set();
  const solutions = [];
  for (const b of interior) {
    if (bridges.length >= p.bridgeCount) break;
    const cross = [b, b - 1, b + 1, b - p.cols, b + p.cols];
    if (cross.some((c) => used.has(c))) continue;
    for (const c of cross) used.add(c);
    bridges.push(b);
    bridgeSet.add(b);
    solutions.push([b - 1, b, b + 1]);
    solutions.push([b - p.cols, b, b + p.cols]);
  }
  const extraSteps = Math.max(1, Math.floor(p.cols / 2));
  for (let i = 0; i < solutions.length; i++) {
    growBothEnds(solutions[i], used, bridgeSet, p.cols, p.rows, extraSteps, rng);
    if (rng() < 0.5) solutions[i].reverse();
  }
  fillExtraStrands(solutions, p, used, bridgeSet, rng);
  return makeLevel(id, p, solutions, { bridges });
}

/**
 * A warp board: places 1–2 non-adjacent warp pairs and routes a strand through
 * each pair (entering one portal and emerging from its partner), then fills
 * remaining strand slots in unused space.
 */
function warpLevel(id) {
  const p = paramsFor(id);
  const rng = mulberry32(seedFromString('warp-v' + CONTENT_VERSION + '-' + id));
  const total = p.cols * p.rows;
  const allCells = Array.from({ length: total }, (_, i) => i);
  const shuffle = (arr) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  };
  const used = new Set();
  const warps = [];
  const warpSet = new Set();
  const solutions = [];
  const manhattan = (a, b) => Math.abs(Math.floor(a / p.cols) - Math.floor(b / p.cols)) + Math.abs((a % p.cols) - (b % p.cols));
  for (let w = 0; w < p.warpCount; w++) {
    const cands = shuffle(allCells.filter((c) => !used.has(c)));
    let placed = false;
    for (const minDist of [3, 2]) {
      for (const a of cands) {
        if (used.has(a)) continue;
        const nA = shuffle(cellNeighbors(a, p.cols, p.rows).filter((c) => !used.has(c)));
        if (!nA.length) continue;
        const preA = nA[0];
        for (const b of cands) {
          if (b === a || b === preA || used.has(b) || manhattan(a, b) < minDist) continue;
          const nB = shuffle(cellNeighbors(b, p.cols, p.rows).filter((c) => !used.has(c) && c !== a && c !== preA));
          if (!nB.length) continue;
          const postB = nB[0];
          used.add(preA); used.add(a); used.add(b); used.add(postB);
          warps.push([a, b]);
          warpSet.add(a); warpSet.add(b);
          const path = [preA, a, b, postB];
          growBothEnds(path, used, warpSet, p.cols, p.rows, Math.max(1, Math.floor(p.cols / 2)), rng);
          if (rng() < 0.5) path.reverse();
          solutions.push(path);
          placed = true;
          break;
        }
        if (placed) break;
      }
      if (placed) break;
    }
  }
  fillExtraStrands(solutions, p, used, warpSet, rng);
  return makeLevel(id, p, solutions, { warps });
}

function fillExtraStrands(solutions, p, used, blocked, rng) {
  const total = p.cols * p.rows;
  let guard = 0;
  while (solutions.length < p.count && guard++ < 200) {
    const start = Math.floor(rng() * total);
    if (used.has(start) || blocked.has(start)) continue;
    const path = [start];
    const local = new Set([start]);
    const target = 2 + Math.floor(rng() * Math.max(2, p.cols - 1));
    for (let step = 0; step < target; step++) {
      const head = path[path.length - 1];
      const free = cellNeighbors(head, p.cols, p.rows).filter((nb) => !used.has(nb) && !blocked.has(nb) && !local.has(nb));
      if (!free.length) break;
      const next = free[Math.floor(rng() * free.length)];
      path.push(next); local.add(next);
    }
    if (path.length < 2) continue;
    for (const c of path) used.add(c);
    solutions.push(rng() < 0.5 ? path.reverse() : path);
  }
}

function tryGenerate(id, attempt, sort) {
  const p = paramsFor(id);
  const rng = mulberry32(seedFromString('level-v' + CONTENT_VERSION + '-' + id + '-' + attempt));

  const total = p.cols * p.rows;
  const used = new Set();
  const spools = [];
  // Place spools on distinct cells, biased to edges for readability.
  let guard = 0;
  while (spools.length < p.count && guard++ < 500) {
    const cell = Math.floor(rng() * total);
    if (used.has(cell)) continue;
    if (spools.length < p.count - 1 && rng() < 0.5) {
      const r = Math.floor(cell / p.cols), c = cell % p.cols;
      const edge = r === 0 || c === 0 || r === p.rows - 1 || c === p.cols - 1;
      if (!edge) continue;
    }
    used.add(cell);
    spools.push(cell);
  }

  // Grow a solution path for each strand, longest-target first.
  const order = sort(spools.map((_, i) => i), () => rng() - 0.5);
  const solutions = new Array(p.count).fill(null);
  for (const i of order) {
    const target = Math.max(1, Math.round(p.minLen + rng() * (p.maxLen - p.minLen)));
    const path = [spools[i]];
    const local = new Set([spools[i]]);
    for (let step = 0; step < target; step++) {
      const head = path[path.length - 1];
      const r = Math.floor(head / p.cols), c = head % p.cols;
      const nbrs = [];
      if (r > 0) nbrs.push(head - p.cols);
      if (r < p.rows - 1) nbrs.push(head + p.cols);
      if (c > 0) nbrs.push(head - 1);
      if (c < p.cols - 1) nbrs.push(head + 1);
      const free = nbrs.filter((n) => !used.has(n) && !local.has(n));
      if (!free.length) break;
      const next = free[Math.floor(rng() * free.length)];
      path.push(next); local.add(next);
    }
    for (const cell of path) used.add(cell);
    // path runs spool -> anchor; solution for play runs anchor -> spool.
    solutions[i] = path.slice().reverse();
  }

  if (solutions.some((sol) => sol.length < 2)) return null; // degenerate path; retry with next salt
  return makeLevel(id, p, solutions);
}

function makeLevel(id, p, solutions, extra = {}) {
  const strands = solutions.map((path, color) => ({ color, spool: path[path.length - 1], anchor: path[0] }));
  const warpMap = new Map();
  if (extra.warps) for (const [a, b] of extra.warps) { warpMap.set(a, b); warpMap.set(b, a); }
  let par = 0;
  for (const sol of solutions) {
    let moves = 1; // reel
    for (let k = 1; k < sol.length; k++) {
      moves++;
      if (warpMap.get(sol[k]) === sol[k + 1]) k++; // warp pair jump counts as one extend
    }
    par += moves;
  }
  const level = {
    version: CONTENT_VERSION,
    id,
    name: p.name,
    mode: p.mode,
    difficulty: p.difficulty,
    mastery: !!p.mastery,
    cols: p.cols,
    rows: p.rows,
    theme: p.theme,
    par,
    moveLimit: p.challenge ? par + 2 : null,
    strands,
    solution: solutions, // accepted solution class (not necessarily unique)
  };
  if (p.packId) level.packId = p.packId;
  if (p.cover) level.cover = true;
  if (p.timed) level.timeLimitMs = Math.max(20000, Math.round((par * 2.5 + 12) / 5) * 5 * 1000);
  if (extra.bridges?.length) level.bridges = extra.bridges.slice();
  if (extra.warps?.length) level.warps = extra.warps.map((pair) => [pair[0], pair[1]]);
  return level;
}

/* ---------------- validator ---------------- */

/**
 * Offline validator: legality, reachable goals, bounded duration, no soft locks.
 * Replays the authored solution through the real rules engine.
 */
export function validateLevel(level) {
  const errors = [];
  const total = level.cols * level.rows;
  const cells = new Set();
  for (const s of level.strands) {
    if (cells.has(s.spool)) errors.push('duplicate-spool');
    if (cells.has(s.anchor)) errors.push('anchor-overlap');
    cells.add(s.spool); cells.add(s.anchor);
    if (s.spool < 0 || s.spool >= total) errors.push('spool-out-of-bounds');
    if (s.anchor < 0 || s.anchor >= total) errors.push('anchor-out-of-bounds');
  }
  const bridgeSet = new Set();
  if (level.bridges) {
    for (const b of level.bridges) {
      if (!Number.isInteger(b) || b < 0 || b >= total) errors.push('bridge-out-of-bounds');
      if (cells.has(b)) errors.push('bridge-on-endpoint');
      if (bridgeSet.has(b)) errors.push('duplicate-bridge');
      bridgeSet.add(b);
    }
  }
  if (level.warps) {
    const warpSet = new Set();
    for (const pair of level.warps) {
      if (!Array.isArray(pair) || pair.length !== 2 || pair[0] === pair[1]) { errors.push('bad-warp-pair'); continue; }
      for (const c of pair) {
        if (!Number.isInteger(c) || c < 0 || c >= total) errors.push('warp-out-of-bounds');
        if (cells.has(c)) errors.push('warp-on-endpoint');
        if (bridgeSet.has(c)) errors.push('warp-on-bridge');
        if (warpSet.has(c)) errors.push('duplicate-warp');
        warpSet.add(c);
      }
    }
  }
  if (level.timeLimitMs != null && (!Number.isInteger(level.timeLimitMs) || level.timeLimitMs <= 0)) {
    errors.push('bad-time-limit');
  }
  let state = createGame(level);
  for (let i = 0; i < level.strands.length; i++) {
    const sol = level.solution[i];
    if (!sol || sol[0] !== level.strands[i].anchor || sol[sol.length - 1] !== level.strands[i].spool) {
      errors.push('bad-solution-endpoints-' + i);
      continue;
    }
    for (let k = 1; k < sol.length; k++) {
      const a = { type: 'extend', strand: i, cell: sol[k] };
      const chk = checkAction(state, a);
      if (!chk.ok) { errors.push(`solution-${i}-step-${k}-${chk.reason}`); break; }
      state = applyAction(state, a);
      if (warpPartner(state, sol[k]) === sol[k + 1]) k++;
    }
  }
  // Reels come after every strand is routed, so a cover board is fully covered by then.
  for (let i = 0; i < level.strands.length; i++) {
    const chk = checkAction(state, { type: 'reel', strand: i });
    if (!chk.ok) errors.push(`solution-${i}-reel-${chk.reason}`);
    else state = applyAction(state, { type: 'reel', strand: i });
  }
  if (!errors.length && !isTerminal(state)) errors.push('solution-not-terminal');
  if (state.moves > level.par) errors.push('par-too-low');
  return { ok: errors.length === 0, errors, finalHash: hashState(state) };
}

/* ---------------- journey / tutorial metadata ---------------- */

export function stageId(n) { return 'stage-' + n; }

export const TUTORIAL_STEPS = [
  { text: 'Welcome to the worktable! Each colored strand must reach the spool of the same color and shape. Tap the red strand to select it.', require: { type: 'select', strand: 0 } },
  { text: 'Now drag or tap into an empty neighboring cell to route the strand. Strands may never cross or share a cell.', require: { type: 'extend', strand: 0 } },
  { text: 'Route the strand until its tip rests on the matching spool.', require: { type: 'at-spool', strand: 0 } },
  { text: 'The tip is on the spool — reel it in! Tap the spool again or press R.', require: { type: 'reel', strand: 0 } },
  { text: 'Now finish the blue strand on your own. Wrong turns? Tap behind the tip or press U to undo.', require: { type: 'reel', strand: 1 } },
];

export const ACHIEVEMENTS = [
  { key: 'first-completion', name: 'First Completion', desc: 'Finish your first board.' },
  { key: 'mechanic-mastery', name: 'Mechanic Mastery', desc: 'Finish a mastery stage.' },
  { key: 'streak-3', name: 'Steady Hands', desc: 'Finish boards on 3 different days.' },
  { key: 'milestone-20', name: 'Half the Journey', desc: 'Complete 20 journey stages.' },
  { key: 'journeyman-40', name: 'Master of Threads', desc: 'Complete all 40 journey stages.' },
];
