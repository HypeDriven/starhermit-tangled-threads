import { describe, it, expect } from './expect.mjs';
import {
  createGame, checkAction, applyAction, legalActions, scoreState, hashState,
  serialize, deserialize, replay, mulberry32, seedFromString, compareResults, isTerminal,
  coveredCount, isBridge, warpPartner, expireTime,
} from '../src/rules.js';
import {
  generateLevel, validateLevel, isValidLevelId, dailyPackIds, dailySeedString, STAGE_COUNT, stageId,
  PACKS, LIBRARY_COUNT, packLevelId, parsePackLevelId,
} from '../src/content.js';
import { Session } from '../src/session.js';

/* ---------------- rules: legality ---------------- */

const tinyLevel = {
  id: 'test', version: 1, cols: 3, rows: 3, par: 7, moveLimit: null,
  strands: [
    { color: 0, spool: 2, anchor: 0 },
    { color: 1, spool: 3, anchor: 8 },
  ],
  solution: [[0, 1, 2], [8, 7, 6, 3]],
};

describe('rules engine', () => {
  it('creates a deterministic initial state', () => {
    const a = createGame(tinyLevel);
    const b = createGame(tinyLevel);
    expect(hashState(a)).toBe(hashState(b));
    expect(a.tick).toBe(0);
  });

  it('accepts legal extend and rejects illegal ones with reasons', () => {
    let s = createGame(tinyLevel);
    expect(checkAction(s, { type: 'extend', strand: 0, cell: 1 }).ok).toBe(true);
    expect(checkAction(s, { type: 'extend', strand: 0, cell: 5 }).reason).toBe('not-adjacent');
    expect(checkAction(s, { type: 'extend', strand: 0, cell: 99 }).reason).toBe('out-of-bounds');
    expect(checkAction(s, { type: 'extend', strand: 9, cell: 1 }).reason).toBe('no-such-strand');
    expect(checkAction(s, { type: 'extend', strand: 0, cell: 3 }).reason).toBe('wrong-spool');
    s = applyAction(s, { type: 'extend', strand: 0, cell: 1 });
    s = applyAction(s, { type: 'extend', strand: 1, cell: 7 });
    s = applyAction(s, { type: 'extend', strand: 1, cell: 4 });
    expect(checkAction(s, { type: 'extend', strand: 0, cell: 4 }).reason).toBe('cell-occupied');
    expect(checkAction(s, { type: 'extend', strand: 1, cell: 7 }).reason).toBe('crosses-self');
  });

  it('retract requires length > 1 and is not a move', () => {
    let s = createGame(tinyLevel);
    expect(checkAction(s, { type: 'retract', strand: 0 }).reason).toBe('too-short');
    s = applyAction(s, { type: 'extend', strand: 0, cell: 1 });
    const before = s.moves;
    s = applyAction(s, { type: 'retract', strand: 0 });
    expect(s.moves).toBe(before); // retract is free
    expect(s.strands[0].path).toEqual([0]);
  });

  it('reel requires head on own spool and completes the board', () => {
    let s = createGame(tinyLevel);
    expect(checkAction(s, { type: 'reel', strand: 0 }).reason).toBe('not-at-spool');
    s = applyAction(s, { type: 'extend', strand: 0, cell: 1 });
    s = applyAction(s, { type: 'extend', strand: 0, cell: 2 });
    expect(checkAction(s, { type: 'reel', strand: 0 }).ok).toBe(true);
    s = applyAction(s, { type: 'reel', strand: 0 });
    expect(s.strands[0].done).toBe(true);
    expect(isTerminal(s)).toBe(false);
    s = applyAction(s, { type: 'extend', strand: 1, cell: 7 });
    s = applyAction(s, { type: 'extend', strand: 1, cell: 6 });
    s = applyAction(s, { type: 'extend', strand: 1, cell: 3 });
    s = applyAction(s, { type: 'reel', strand: 1 });
    expect(isTerminal(s)).toBe(true);
    expect(s.terminal.reason).toBe('complete');
    expect(checkAction(s, { type: 'extend', strand: 0, cell: 0 }).reason).toBe('game-over');
  });

  it('tick increases monotonically', () => {
    let s = createGame(tinyLevel);
    s = applyAction(s, { type: 'extend', strand: 0, cell: 1 });
    s = applyAction(s, { type: 'retract', strand: 0 });
    expect(s.tick).toBe(2);
  });

  it('legalActions only yields legal actions', () => {
    const s = createGame(tinyLevel);
    for (const a of legalActions(s)) {
      expect(checkAction(s, a).ok).toBe(true);
    }
    expect(legalActions(s).length).toBeGreaterThan(0);
  });

  it('scoring breakdown is integer and bounded', () => {
    let s = createGame(tinyLevel);
    for (const c of [1, 2]) s = applyAction(s, { type: 'extend', strand: 0, cell: c });
    s = applyAction(s, { type: 'reel', strand: 0 });
    for (const c of [7, 6, 3]) s = applyAction(s, { type: 'extend', strand: 1, cell: c });
    s = applyAction(s, { type: 'reel', strand: 1 });
    const sc = s.terminal.score;
    expect(sc.completion).toBe(1000);
    expect(sc.efficiency).toBe(500); // at par
    expect(sc.independence).toBe(200);
    expect(sc.discipline).toBe(100);
    expect(sc.total).toBe(1800);
    for (const k of Object.keys(sc)) expect(Number.isInteger(sc[k])).toBe(true);
  });

  it('move limit terminates with move-limit reason', () => {
    const lvl = { ...tinyLevel, moveLimit: 1 };
    let s = createGame(lvl);
    s = applyAction(s, { type: 'extend', strand: 0, cell: 1 });
    expect(isTerminal(s)).toBe(true);
    expect(s.terminal.reason).toBe('move-limit');
    expect(s.terminal.score.completion).toBe(0);
  });

  it('serializes and migrates', () => {
    let s = createGame(tinyLevel);
    s = applyAction(s, { type: 'extend', strand: 0, cell: 1 });
    const back = deserialize(serialize(s));
    expect(hashState(back)).toBe(hashState(s));
    expect(() => deserialize({ version: 999 })).toThrow();
  });

  it('tie-break comparison follows the spec order', () => {
    const base = { score: { completion: 1000, total: 1500 }, invalid: 0, elapsedMs: 100, sessionId: 'a' };
    expect(compareResults(base, { ...base, score: { completion: 500, total: 900 } })).toBeLessThan(0);
    expect(compareResults(base, { ...base, invalid: 2 })).toBeLessThan(0);
    expect(compareResults(base, { ...base, elapsedMs: 200 })).toBeLessThan(0);
    expect(compareResults(base, { ...base, sessionId: 'b' })).toBeLessThan(0);
  });
});

/* ---------------- determinism / replay ---------------- */

describe('determinism and replay', () => {
  it('seeded random streams are reproducible', () => {
    const a = mulberry32(seedFromString('x'));
    const b = mulberry32(seedFromString('x'));
    for (let i = 0; i < 100; i++) expect(a()).toBe(b());
  });

  it('same version + seed + commands produce identical hashes (property test)', () => {
    for (const id of ['stage-1', 'stage-17', 'stage-40', 'challenge-3', dailySeedString()]) {
      const level = generateLevel(id);
      const commands = [];
      let n = 0;
      for (let i = 0; i < level.strands.length; i++) {
        for (const cell of level.solution[i].slice(1)) commands.push({ id: 'c' + (++n), type: 'extend', strand: i, cell });
        commands.push({ id: 'c' + (++n), type: 'reel', strand: i });
      }
      const r1 = replay(level, commands);
      const r2 = replay(level, commands);
      expect(r1.error).toBeUndefined();
      expect(r1.hashes).toEqual(r2.hashes);
      expect(hashState(r1.state)).toBe(hashState(r2.state));
      expect(isTerminal(r1.state)).toBe(true);
    }
  });

  it('replay rejects duplicates idempotently and reports bad commands', () => {
    const level = generateLevel('stage-1');
    const c1 = { id: 'x', type: 'extend', strand: 0, cell: level.solution[0][1] };
    const r = replay(level, [c1, c1]);
    expect(r.applied).toBe(1);
    const bad = replay(level, [{ id: 'y', type: 'extend', strand: 0, cell: 999 }]);
    expect(bad.error).toBe('out-of-bounds');
  });

  it('fuzz: malformed commands never hang or corrupt', () => {
    const level = generateLevel('stage-2');
    const rng = mulberry32(1234);
    for (let i = 0; i < 500; i++) {
      const cmd = {
        id: 'f' + i,
        type: ['extend', 'retract', 'reel', 'bogus'][Math.floor(rng() * 4)],
        strand: Math.floor(rng() * 8) - 1,
        cell: Math.floor(rng() * 50) - 5,
      };
      const r = replay(level, [cmd]);
      expect(Number.isNaN(hashState(r.state))).toBe(false);
    }
  });
});

/* ---------------- content ---------------- */

describe('content generation and validation', () => {
  it('level ids validate', () => {
    expect(isValidLevelId('tutorial')).toBe(true);
    expect(isValidLevelId('stage-40')).toBe(true);
    expect(isValidLevelId('stage-41')).toBe(false);
    expect(isValidLevelId(dailySeedString())).toBe(true);
    expect(isValidLevelId('practice-hard')).toBe(true);
    expect(isValidLevelId('challenge-12')).toBe(true);
    expect(isValidLevelId('nope')).toBe(false);
  });

  it('every stage, challenge, practice and tutorial passes the offline validator', () => {
    const ids = ['tutorial', 'practice-easy', 'practice-medium', 'practice-hard'];
    for (let n = 1; n <= STAGE_COUNT; n++) ids.push(stageId(n));
    for (let n = 1; n <= 12; n++) ids.push('challenge-' + n);
    for (const id of ids) {
      const level = generateLevel(id);
      const v = validateLevel(level);
      expect(v.errors, id).toEqual([]);
      expect(v.ok, id).toBe(true);
    }
  });

  it('generation is deterministic per id', () => {
    expect(generateLevel('stage-7')).toEqual(generateLevel('stage-7'));
  });

  it('daily seed format is stable per UTC day', () => {
    expect(dailySeedString(new Date(Date.UTC(2026, 0, 5)))).toBe('daily-2026-01-05');
  });

  it('daily packs roll over at UTC midnight and retain the previous pack and original seed', () => {
    const today = new Date('2027-01-01T00:00:00Z');
    const yesterday = new Date('2026-12-31T23:59:59Z');
    expect(dailyPackIds(today)[0]).toBe(dailySeedString(today));
    expect(dailyPackIds(today, 1)).toEqual(dailyPackIds(yesterday));
    expect(dailyPackIds(today, 1)).toEqual(['daily-2026-12-31', 'daily-2026-12-31-2', 'daily-2026-12-31-3']);
    expect(isValidLevelId('daily-2026-12-31-4')).toBe(false);
  });

  it('each board in both daily packs has a distinct, solvable, ranked identity', () => {
    const today = new Date('2026-12-03T12:00:00Z');
    const ids = [...dailyPackIds(today), ...dailyPackIds(today, 1)];
    const layouts = new Set();
    for (const id of ids) {
      const session = new Session(id);
      expect(session.ranked).toBe(true);
      expect(validateLevel(session.level).errors, id).toEqual([]);
      layouts.add(JSON.stringify([session.level.cols, session.level.solution]));
    }
    expect(layouts.size).toBe(ids.length);
  });
});

/* ---------------- cover the loom ---------------- */

describe('cover the loom', () => {
  it('cover ids validate and every cover board has a covering solution', () => {
    expect(isValidLevelId('cover-1')).toBe(true);
    expect(isValidLevelId('cover-8')).toBe(true);
    expect(isValidLevelId('cover-9')).toBe(false);
    for (let n = 1; n <= 8; n++) {
      const level = generateLevel('cover-' + n);
      expect(level.cover).toBe(true);
      expect(validateLevel(level).errors, 'cover-' + n).toEqual([]);
      const cells = new Set(level.solution.flat());
      expect(cells.size).toBe(level.cols * level.rows);
    }
  });

  it('a reel is refused until every cell is on a strand, then the board completes', () => {
    const s = new Session('cover-1');
    s.setPhase('active', 'test');
    const sol = s.level.solution;
    // Finish strand 0 but leave the other strands untouched: reel is refused.
    for (const cell of sol[0].slice(1)) expect(s.dispatch({ type: 'extend', strand: 0, cell }).ok).toBe(true);
    expect(s.dispatch({ type: 'reel', strand: 0 }).reason).toBe('board-not-covered');
    expect(s.state.strands[0].done).toBe(false);
    for (let i = 1; i < sol.length; i++) {
      for (const cell of sol[i].slice(1)) expect(s.dispatch({ type: 'extend', strand: i, cell }).ok).toBe(true);
    }
    for (let i = 0; i < sol.length; i++) expect(s.dispatch({ type: 'reel', strand: i }).ok).toBe(true);
    expect(s.phase).toBe('results');
    expect(s.state.terminal.reason).toBe('complete');
  });

  it('non-cover boards still allow empty cells and keep their state shape', () => {
    const s = createGame(tinyLevel);
    expect('cover' in s).toBe(false);
    let t = applyAction(s, { type: 'extend', strand: 0, cell: 1 });
    t = applyAction(t, { type: 'extend', strand: 0, cell: 2 });
    expect(checkAction(t, { type: 'reel', strand: 0 }).ok).toBe(true);
  });

  it('hints on a cover board never suggest an illegal reel', () => {
    const s = new Session('cover-2');
    s.setPhase('active', 'test');
    for (const cell of s.level.solution[0].slice(1)) s.dispatch({ type: 'extend', strand: 0, cell });
    const h = s.hint();
    expect(h.ok).toBe(true);
    expect(h.action.strand).toBe(1);
    expect(coveredCount(s.state)).toBeGreaterThan(s.level.strands.length);
  });
});

/* ---------------- time trial ---------------- */

describe('time trial', () => {
  it('ends the round with time-up when the clock expires and replays deterministically', () => {
    const s = new Session('pack-timed-1');
    expect(s.level.timeLimitMs).toBeGreaterThanOrEqual(20000);
    s.setPhase('active', 'test');
    expect(s.timeRemainingMs()).toBeGreaterThan(0);
    // Simulate clock running out.
    s.elapsedMs = s.level.timeLimitMs + 10;
    const term = s.checkTime();
    expect(term?.reason).toBe('time-up');
    expect(s.phase).toBe('results');
    const r = replay(s.level, s.log);
    expect(r.error).toBeUndefined();
    expect(r.state.terminal?.reason).toBe('time-up');
  });

  it('rejects timeout on untimed boards and allows finishing before time runs out', () => {
    const untimed = createGame(tinyLevel);
    expect(checkAction(untimed, { type: 'timeout' }).reason).toBe('no-time-limit');
    const level = generateLevel('pack-timed-2');
    const expired = expireTime(createGame(level));
    expect(expired.terminal?.reason).toBe('time-up');
    expect(expired.moves).toBe(0);
  });
});

/* ---------------- bridge cells ---------------- */

describe('bridge cells', () => {
  const bridgeFixture = {
    id: 'bridge-test', version: 1, cols: 3, rows: 3, par: 6, moveLimit: null,
    bridges: [4],
    strands: [
      { color: 0, anchor: 3, spool: 5 }, // horizontal: 3 -> 4 -> 5
      { color: 1, anchor: 1, spool: 7 }, // vertical:   1 -> 4 -> 7
    ],
    solution: [[3, 4, 5], [1, 4, 7]],
  };

  it('allows two perpendicular strands to cross a bridge, blocks turning and same-axis overlap', () => {
    let st = createGame(bridgeFixture);
    expect(isBridge(st, 4)).toBe(true);
    st = applyAction(st, { type: 'extend', strand: 0, cell: 4 });
    // Turning 90 degrees off a bridge is rejected.
    expect(checkAction(st, { type: 'extend', strand: 0, cell: 7 }).reason).toBe('bridge-straight');
    expect(checkAction(st, { type: 'extend', strand: 0, cell: 1 }).reason).toBe('bridge-straight');
    // Continuing straight across succeeds.
    st = applyAction(st, { type: 'extend', strand: 0, cell: 5 });
    // Second strand crosses perpendicularly through cell 4.
    expect(checkAction(st, { type: 'extend', strand: 1, cell: 4 }).ok).toBe(true);
    st = applyAction(st, { type: 'extend', strand: 1, cell: 4 });
    expect(checkAction(st, { type: 'extend', strand: 1, cell: 5 }).reason).toBe('bridge-straight');
    st = applyAction(st, { type: 'extend', strand: 1, cell: 7 });
    st = applyAction(st, { type: 'reel', strand: 0 });
    st = applyAction(st, { type: 'reel', strand: 1 });
    expect(st.terminal?.reason).toBe('complete');
  });

  it('generated bridge boards cross every bridge with two distinct strands', () => {
    for (const n of [1, 50, 101, 201, 300]) {
      const level = generateLevel(packLevelId('bridges', n));
      expect(level.bridges.length).toBeGreaterThanOrEqual(1);
      expect(validateLevel(level).errors, `bridges-${n}`).toEqual([]);
      for (const b of level.bridges) {
        const users = level.solution.filter((sol) => sol.includes(b));
        expect(users.length, `bridges-${n} cell ${b}`).toBe(2);
      }
    }
  });
});

/* ---------------- warp pairs ---------------- */

describe('warp pairs', () => {
  const warpFixture = {
    id: 'warp-test', version: 1, cols: 4, rows: 3, par: 5, moveLimit: null,
    warps: [[1, 10]],
    strands: [
      { color: 0, anchor: 0, spool: 11 }, // 0 -> (1=>10) -> 11
      { color: 1, anchor: 4, spool: 5 },
    ],
    solution: [[0, 1, 10, 11], [4, 5]],
  };

  it('warps from portal A to B in one extend, retracts both, and occupies both cells', () => {
    let st = createGame(warpFixture);
    expect(warpPartner(st, 1)).toBe(10);
    expect(warpPartner(st, 10)).toBe(1);
    st = applyAction(st, { type: 'extend', strand: 0, cell: 1 });
    expect(st.strands[0].path).toEqual([0, 1, 10]);
    expect(st.moves).toBe(1);
    // Retract pops both portal cells together.
    const back = applyAction(st, { type: 'retract', strand: 0 });
    expect(back.strands[0].path).toEqual([0]);
    // Continue from portal exit 10 to 11 and complete.
    st = applyAction(st, { type: 'extend', strand: 0, cell: 11 });
    st = applyAction(st, { type: 'reel', strand: 0 });
    st = applyAction(st, { type: 'extend', strand: 1, cell: 5 });
    st = applyAction(st, { type: 'reel', strand: 1 });
    expect(st.terminal?.reason).toBe('complete');
    expect(st.moves).toBe(5);
  });

  it('hints and validation work seamlessly across generated warp boards', () => {
    const s = new Session(packLevelId('warps', 1));
    expect(s.level.warps.length).toBeGreaterThanOrEqual(1);
    expect(validateLevel(s.level).errors).toEqual([]);
    s.setPhase('active', 'test');
    let steps = 0;
    while (!s.state.terminal && steps++ < 120) {
      const h = s.hint();
      expect(h.ok).toBe(true);
      expect(s.dispatch(h.action).ok).toBe(true);
    }
    expect(s.state.terminal?.reason).toBe('complete');
  });
});

/* ---------------- difficulty packs & large puzzle library ---------------- */

describe('difficulty packs and puzzle library', () => {
  it('provides named packs from Kids to Extreme plus specials totaling >= 2,500 puzzles', () => {
    const ids = PACKS.map((p) => p.id);
    expect(ids).toContain('kids');
    expect(ids).toContain('extreme');
    expect(ids).toContain('cover');
    expect(ids).toContain('bridges');
    expect(ids).toContain('warps');
    expect(ids).toContain('timed');
    expect(LIBRARY_COUNT).toBeGreaterThanOrEqual(2500);
    expect(parsePackLevelId('pack-kids-1')?.n).toBe(1);
    expect(parsePackLevelId('pack-kids-251')).toBe(null);
    expect(isValidLevelId('pack-extreme-300')).toBe(true);
  });

  it('every single board in the 2,550-puzzle library generates and passes validateLevel', () => {
    for (const pack of PACKS) {
      for (let n = 1; n <= pack.count; n++) {
        const id = packLevelId(pack.id, n);
        const level = generateLevel(id);
        const v = validateLevel(level);
        expect(v.ok, `${id}: ${v.errors.join(',')}`).toBe(true);
      }
    }
  });
});

/* ---------------- session ---------------- */

describe('session', () => {
  it('dispatches validated commands and tracks undo/hint', () => {
    const s = new Session('stage-1');
    s.setPhase('active', 'test');
    expect(s.dispatch({ type: 'extend', strand: 0, cell: 999 }).ok).toBe(false);
    expect(s.state.invalid).toBe(1);
    const cell = s.level.solution[0][1];
    expect(s.dispatch({ type: 'extend', strand: 0, cell }).ok).toBe(true);
    expect(s.undo().ok).toBe(true);
    expect(s.state.strands[0].path.length).toBe(1);
    const h = s.hint();
    expect(h.ok).toBe(true);
    expect(h.action.type).toBe('extend');
    expect(s.state.hints).toBe(1);
  });

  it('rejects commands while paused', () => {
    const s = new Session('stage-1');
    s.setPhase('active', 'test');
    s.setPhase('paused', 'test');
    expect(s.dispatch({ type: 'extend', strand: 0, cell: 0 }).reason).toBe('not-active');
  });

  it('rejects undo in the daily challenge', () => {
    const s = new Session(dailySeedString(new Date('2026-09-09T12:00:00Z')));
    s.setPhase('active', 'test');
    const cell = s.level.solution[0][1];
    expect(s.dispatch({ type: 'extend', strand: 0, cell }).ok).toBe(true);
    expect(s.undo()).toEqual({ ok: false, reason: 'no-undo' });
    expect(s.state.strands[0].path.length).toBe(2);
  });

  it('snapshot restore reconstructs the exact state', () => {
    const s = new Session('stage-3');
    s.setPhase('active', 'test');
    for (const cell of s.level.solution[0].slice(1)) s.dispatch({ type: 'extend', strand: 0, cell });
    const snap = s.snapshot();
    const r = Session.restore(snap);
    expect(hashState(r.state)).toBe(hashState(s.state));
    expect(r.phase).toBe('reconnecting');
  });

  it('completes a full stage end-to-end and produces a replay envelope', () => {
    const s = new Session('stage-5');
    s.setPhase('active', 'test');
    for (let i = 0; i < s.level.strands.length; i++) {
      for (const cell of s.level.solution[i].slice(1)) {
        expect(s.dispatch({ type: 'extend', strand: i, cell }).ok).toBe(true);
      }
      expect(s.dispatch({ type: 'reel', strand: i }).ok).toBe(true);
    }
    expect(s.phase).toBe('results');
    const env = s.replayEnvelope();
    expect(env.result.reason).toBe('complete');
    expect(env.stateHashes.length).toBe(env.commands.length + 1);
    expect(env.finalHash).toBe(env.stateHashes[env.stateHashes.length - 1]);
  });
});
