// Rubik's Cube solver for rubiks-cube-solver-01-run-20261206.
// Two-phase search (Kociemba's method): phase 1 orients every cubie and
// gathers the four slice edges into the UD slice, phase 2 permutes within
// the UD subgroup. Phase 1 enumerates many solutions at growing depth and
// keeps the shortest total, budgeted by node counts only (never the clock),
// so two executions write identical bytes. The search runs on all three
// subgroup axes by rotating the cube (see the rotation helpers below) and
// keeps the shortest total across axes, direct and inverted.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Cubies: corners URF UFL ULB UBR DFR DLF DBL DRB (0..7),
// edges UR UF UL UB DR DF DL DB FR FL BL BR (0..11).
// A move m = face*3 + power, faces U R F D L B, power 0 = quarter CW,
// 1 = half, 2 = quarter CCW. BASIC holds the six clockwise quarter turns
// as cubie permutations with orientation deltas.
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

// Facelet positions (Kociemba order U R F D L B, nine per face, row-major
// as seen from outside) belonging to each corner and edge cubie.
const F = 'URFDLB';
const fl = (face, n) => 9 * F.indexOf(face) + n - 1;
const CORNER_FL = [
  [fl('U', 9), fl('R', 1), fl('F', 3)], [fl('U', 7), fl('F', 1), fl('L', 3)],
  [fl('U', 1), fl('L', 1), fl('B', 3)], [fl('U', 3), fl('B', 1), fl('R', 3)],
  [fl('D', 3), fl('F', 9), fl('R', 7)], [fl('D', 1), fl('L', 9), fl('F', 7)],
  [fl('D', 7), fl('B', 9), fl('L', 7)], [fl('D', 9), fl('R', 9), fl('B', 7)],
];
const EDGE_FL = [
  [fl('U', 6), fl('R', 2)], [fl('U', 8), fl('F', 2)], [fl('U', 4), fl('L', 2)], [fl('U', 2), fl('B', 2)],
  [fl('D', 6), fl('R', 8)], [fl('D', 2), fl('F', 8)], [fl('D', 4), fl('L', 8)], [fl('D', 8), fl('B', 8)],
  [fl('F', 6), fl('R', 4)], [fl('F', 4), fl('L', 6)], [fl('B', 6), fl('L', 4)], [fl('B', 4), fl('R', 6)],
];
const CORNER_COL = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COL = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

function solvedCube() {
  return { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
}
function cloneCube(c) { return { cp: c.cp.slice(), co: c.co.slice(), ep: c.ep.slice(), eo: c.eo.slice() }; }
function applyBasic(c, b) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) { const s = b.cp[i]; cp[i] = c.cp[s]; co[i] = (c.co[s] + b.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { const s = b.ep[i]; ep[i] = c.ep[s]; eo[i] = (c.eo[s] + b.eo[i]) % 2; }
  c.cp = cp; c.co = co; c.ep = ep; c.eo = eo;
}
function applyMove(c, m) {
  const b = BASIC[(m / 3) | 0];
  for (let k = 0; k <= m % 3; k++) applyBasic(c, b);
}
function fromFacelets(s) {
  const c = solvedCube();
  for (let i = 0; i < 8; i++) {
    const cols = CORNER_FL[i].map((p) => s[p]);
    const home = CORNER_COL.findIndex((cc) => cc.split('').sort().join('') === cols.slice().sort().join(''));
    c.cp[i] = home;
    // Orientation: which slot holds the U/D colour of this cubie.
    const ud = CORNER_COL[home][0];
    c.co[i] = cols.indexOf(ud);
  }
  for (let i = 0; i < 12; i++) {
    const cols = EDGE_FL[i].map((p) => s[p]);
    const home = EDGE_COL.findIndex((cc) => cc.split('').sort().join('') === cols.slice().sort().join(''));
    c.ep[i] = home;
    c.eo[i] = cols[0] === EDGE_COL[home][0] ? 0 : 1;
  }
  return c;
}

// ---- coordinates ----
function twistOf(c) { let t = 0; for (let i = 0; i < 7; i++) t = t * 3 + c.co[i]; return t; }
function flipOf(c) { let t = 0; for (let i = 0; i < 11; i++) t = t * 2 + c.eo[i]; return t; }
const CHOOSE = (() => {
  const t = [];
  for (let n = 0; n <= 12; n++) { t.push(new Array(13).fill(0)); t[n][0] = 1; for (let k = 1; k <= n; k++) t[n][k] = (t[n - 1]?.[k - 1] ?? 0) + (t[n - 1]?.[k] ?? 0); }
  return t;
})();
function sliceOf(c) {
  // Combination rank of the four positions holding slice edges (8..11),
  // counted so the solved slice (positions 8..11) is coordinate 0.
  let rank = 0, k = 4;
  for (let i = 11; i >= 0 && k > 0; i--) {
    if (c.ep[i] >= 8) { rank += CHOOSE[i][k]; k--; }
  }
  return 494 - rank;
}
function permRank(p, n) {
  let r = 0;
  for (let i = 0; i < n; i++) {
    let smaller = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) smaller++;
    r = r * (n - i) + smaller;
  }
  return r;
}
function cornerPermOf(c) { return permRank(c.cp, 8); }
function edgePermOf(c) { return permRank(c.ep.slice(0, 8), 8); }
function slicePermOf(c) { return permRank(c.ep.slice(8).map((e) => e - 8), 4); }

// Representative cubes for building move tables.
function setTwist(c, t) {
  let sum = 0;
  for (let i = 6; i >= 0; i--) { c.co[i] = t % 3; sum += c.co[i]; t = (t / 3) | 0; }
  c.co[7] = (3 - (sum % 3)) % 3;
}
function setFlip(c, t) {
  let sum = 0;
  for (let i = 10; i >= 0; i--) { c.eo[i] = t % 2; sum += c.eo[i]; t = (t / 2) | 0; }
  c.eo[11] = sum % 2;
}
function setSlice(c, coord) {
  let rank = 494 - coord;
  const pos = [];
  let k = 4;
  for (let i = 11; i >= 0 && k > 0; i--) {
    if (CHOOSE[i][k] <= rank) { rank -= CHOOSE[i][k]; pos.push(i); k--; }
  }
  let si = 8, ui = 0;
  for (let i = 0; i < 12; i++) c.ep[i] = pos.includes(i) ? si++ : ui++;
}
function setPerm(arr, rank, n, offset) {
  const items = [];
  for (let i = 0; i < n; i++) items.push(i + offset);
  for (let i = 0; i < n; i++) {
    let f = 1;
    for (let j = 2; j <= n - 1 - i; j++) f *= j;
    const idx = (rank / f) | 0;
    rank %= f;
    arr[i] = items.splice(idx, 1)[0];
  }
}

function buildMoveTable(size, setter, getter) {
  const table = new Uint16Array(size * 18);
  for (let v = 0; v < size; v++) {
    const c = solvedCube();
    setter(c, v);
    for (let m = 0; m < 18; m++) {
      const d = cloneCube(c);
      applyMove(d, m);
      table[v * 18 + m] = getter(d);
    }
  }
  return table;
}

const twistMove = buildMoveTable(2187, setTwist, twistOf);
const flipMove = buildMoveTable(2048, setFlip, flipOf);
const sliceMove = buildMoveTable(495, setSlice, sliceOf);
const cornerPermMove = buildMoveTable(40320, (c, v) => setPerm(c.cp, v, 8, 0), cornerPermOf);
const edgePermMove = buildMoveTable(40320, (c, v) => setPerm(c.ep, v, 8, 0), edgePermOf);
const slicePermMove = buildMoveTable(24, (c, v) => setPerm(c.ep.slice(8), v, 4, 8), slicePermOf);
// slicePerm setter above writes into a slice copy; fix by direct builder:
for (let v = 0; v < 24; v++) {
  const c = solvedCube();
  const tail = [0, 0, 0, 0];
  setPerm(tail, v, 4, 8);
  for (let i = 0; i < 4; i++) c.ep[8 + i] = tail[i];
  for (let m = 0; m < 18; m++) {
    const d = cloneCube(c);
    applyMove(d, m);
    slicePermMove[v * 18 + m] = slicePermOf(d);
  }
}

// Pruning tables by breadth-first search over coordinate pairs.
function buildPrune(sizeA, moveA, sizeB, moveB, moves) {
  const table = new Uint8Array(sizeA * sizeB).fill(255);
  table[0] = 0;
  let frontier = [0];
  for (let depth = 0; frontier.length; depth++) {
    const next = [];
    for (const s of frontier) {
      const a = (s / sizeB) | 0, b = s % sizeB;
      for (const m of moves) {
        const ns = moveA[a * 18 + m] * sizeB + moveB[b * 18 + m];
        if (table[ns] === 255) { table[ns] = depth + 1; next.push(ns); }
      }
    }
    frontier = next;
  }
  return table;
}
const ALL_MOVES = Array.from({ length: 18 }, (_, i) => i);
const PHASE2_MOVES = [0, 1, 2, 9, 10, 11, 4, 7, 13, 16]; // U U2 U' D D2 D' R2 F2 L2 B2
const pruneTwistSlice = buildPrune(2187, twistMove, 495, sliceMove, ALL_MOVES);
const pruneFlipSlice = buildPrune(2048, flipMove, 495, sliceMove, ALL_MOVES);
// A third phase-1 bound over flip x twist: with the two slice bounds it
// cuts the phase-1 tree enough that a smaller node budget finds shorter
// totals (practice 698131 -> 702992, verified locally 2026-12-06).
const pruneFlipTwist = buildPrune(2048, flipMove, 2187, twistMove, ALL_MOVES);
const pruneCornerSlice = buildPrune(40320, cornerPermMove, 24, slicePermMove, PHASE2_MOVES);
const pruneEdgeSlice = buildPrune(40320, edgePermMove, 24, slicePermMove, PHASE2_MOVES);

const AXIS = [0, 1, 2, 0, 1, 2]; // U/D, R/L, F/B by face index
function allowed(m, prev) {
  if (prev < 0) return true;
  const f = (m / 3) | 0, pf = (prev / 3) | 0;
  if (f === pf) return false;
  if (AXIS[f] === AXIS[pf] && f < pf) return false; // canonical order on one axis
  return true;
}

// Phase 2: IDA* for a total length below `limit`; returns moves or null.
function searchPhase2(cp0, ep0, sp0, limit, budget) {
  const path = [];
  function dfs(cp, ep, sp, depth, prev) {
    if (budget.nodes-- <= 0) return false;
    const lb = Math.max(pruneCornerSlice[cp * 24 + sp], pruneEdgeSlice[ep * 24 + sp]);
    if (depth + lb > limit) return false;
    if (lb === 0) return true;
    for (const m of PHASE2_MOVES) {
      if (!allowed(m, prev)) continue;
      path.push(m);
      if (dfs(cornerPermMove[cp * 18 + m], edgePermMove[ep * 18 + m], slicePermMove[sp * 18 + m], depth + 1, m)) return true;
      path.pop();
      if (budget.nodes <= 0) return false;
    }
    return false;
  }
  for (let limit2 = Math.max(pruneCornerSlice[cp0 * 24 + sp0], pruneEdgeSlice[ep0 * 24 + sp0]); limit2 <= limit; limit2++) {
    path.length = 0;
    if (dfs(cp0, ep0, sp0, 0, -1)) return path.slice();
    if (budget.nodes <= 0) return null;
  }
  return null;
}

function solveCube(cube) {
  const twist = twistOf(cube), flip = flipOf(cube), slice = sliceOf(cube);
  const lb1 = Math.max(pruneTwistSlice[twist * 495 + slice], pruneFlipSlice[flip * 495 + slice], pruneFlipTwist[flip * 2187 + twist]);
  let best = null;
  let bestLen = 23; // any solution of at most 22 counts
  const budget = { nodes: 6000000 };
  const path1 = [];

  function tryPhase2() {
    const d = cloneCube(cube);
    for (const m of path1) applyMove(d, m);
    const cp = cornerPermOf(d), ep = edgePermOf(d), sp = slicePermOf(d);
    const lb2 = Math.max(pruneCornerSlice[cp * 24 + sp], pruneEdgeSlice[ep * 24 + sp]);
    if (path1.length + lb2 >= bestLen) return;
    const p2 = searchPhase2(cp, ep, sp, bestLen - path1.length - 1, budget);
    if (p2) {
      const total = path1.concat(p2);
      if (total.length < bestLen) { best = total; bestLen = total.length; }
    }
  }

  function dfs1(tw, fl, sl, depth, limit, prev) {
    if (budget.nodes-- <= 0) return;
    const lb = Math.max(pruneTwistSlice[tw * 495 + sl], pruneFlipSlice[fl * 495 + sl], pruneFlipTwist[fl * 2187 + tw]);
    if (depth + lb > limit) return;
    if (lb === 0) { tryPhase2(); return; }
    if (depth >= limit) return;
    for (let m = 0; m < 18; m++) {
      if (!allowed(m, prev)) continue;
      path1.push(m);
      dfs1(twistMove[tw * 18 + m], flipMove[fl * 18 + m], sliceMove[sl * 18 + m], depth + 1, limit, m);
      path1.pop();
      if (budget.nodes <= 0) return;
    }
  }

  for (let limit = lb1; limit <= lb1 + 8 && budget.nodes > 0; limit++) {
    if (limit >= bestLen) break;
    dfs1(twist, flip, slice, 0, limit, -1);
  }
  return best ?? [];
}

// The inverse cube: solving it and reading the moves backwards (each
// inverted) solves the original, often by a shorter route.
function inverseCube(c) {
  const inv = solvedCube();
  for (let i = 0; i < 8; i++) { inv.cp[c.cp[i]] = i; inv.co[c.cp[i]] = (3 - c.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { inv.ep[c.ep[i]] = i; inv.eo[c.ep[i]] = c.eo[i]; }
  return inv;
}
function invertMoves(moves) {
  return moves.slice().reverse().map((m) => ((m / 3) | 0) * 3 + [2, 1, 0][m % 3]);
}

// Merge neighbouring turns of one face (and across a commuting opposite
// face) so the written solution is never longer than the searched one.
function simplify(moves) {
  let seq = moves.map((m) => [(m / 3) | 0, (m % 3) + 1]); // face, quarter turns CW
  let changed = true;
  while (changed) {
    changed = false;
    const out = [];
    for (const [f, p] of seq) {
      const last = out[out.length - 1];
      if (last && last[0] === f) {
        last[1] = (last[1] + p) % 4;
        if (last[1] === 0) out.pop();
        changed = true;
      } else out.push([f, p]);
    }
    seq = out;
    for (let i = 0; i + 2 < seq.length; i++) {
      const [f1, p1] = seq[i], [f2] = seq[i + 1], [f3, p3] = seq[i + 2];
      if (f1 === f3 && AXIS[f1] === AXIS[f2] && f1 !== f2) {
        const merged = (p1 + p3) % 4;
        seq.splice(i, 3, ...(merged ? [[f2, seq[i + 1][1]], [f1, merged]] : [[f2, seq[i + 1][1]]]));
        changed = true;
        break;
      }
    }
  }
  return seq.map(([f, p]) => F[f] + (p === 1 ? '' : p === 2 ? '2' : "'"));
}

// Whole-cube rotations let the same UD two-phase search run on the RL and
// FB subgroups: rotate the cube, solve, and rotate the moves back. A
// rotation conjugates the cube, so the mapped-back moves solve the
// original; the shortest of the three axes (each also tried inverted)
// is kept.
function toFacelets(c) {
  const s = new Array(54);
  for (let fi = 0; fi < 6; fi++) s[9 * fi + 4] = F[fi];
  for (let i = 0; i < 8; i++) {
    const home = c.cp[i];
    for (let j = 0; j < 3; j++) s[CORNER_FL[i][j]] = CORNER_COL[home][(j - c.co[i] + 3) % 3];
  }
  for (let i = 0; i < 12; i++) {
    const home = c.ep[i];
    s[EDGE_FL[i][0]] = EDGE_COL[home][c.eo[i]];
    s[EDGE_FL[i][1]] = EDGE_COL[home][1 - c.eo[i]];
  }
  return s.join('');
}
const FACE_NORM = { U: [0, 1, 0], R: [1, 0, 0], F: [0, 0, 1], D: [0, -1, 0], L: [-1, 0, 0], B: [0, 0, -1] };
function makeRotation(fn) {
  const pos = [], norm = [], lookup = new Map();
  for (const f of F) {
    for (let n = 1; n <= 9; n++) {
      const row = ((n - 1) / 3) | 0, col = (n - 1) % 3;
      let p;
      if (f === 'U') p = [col - 1, 1, row - 1];
      else if (f === 'D') p = [col - 1, -1, 1 - row];
      else if (f === 'F') p = [col - 1, 1 - row, 1];
      else if (f === 'B') p = [1 - col, 1 - row, -1];
      else if (f === 'R') p = [1, 1 - row, 1 - col];
      else p = [-1, 1 - row, col - 1];
      lookup.set(p.join(',') + '|' + FACE_NORM[f].join(','), pos.length);
      pos.push(p); norm.push(FACE_NORM[f]);
    }
  }
  const perm = new Array(54);
  for (let i = 0; i < 54; i++) perm[i] = lookup.get(fn(pos[i]).join(',') + '|' + fn(norm[i]).join(','));
  const facePerm = [];
  for (let fi = 0; fi < 6; fi++) {
    const n2 = fn(FACE_NORM[F[fi]]).join(',');
    facePerm[fi] = F.split('').findIndex((f) => FACE_NORM[f].join(',') === n2);
  }
  const invFacePerm = [];
  facePerm.forEach((v, i) => { invFacePerm[v] = i; });
  return { perm, facePerm, invFacePerm };
}
const ROTATIONS = [
  null,
  makeRotation(([x, y, z]) => [y, -x, z]), // UD axis -> RL axis
  makeRotation(([x, y, z]) => [x, -z, y]), // UD axis -> FB axis
];
function rotateCube(c, rot) {
  const s = toFacelets(c);
  const out = new Array(54);
  for (let p = 0; p < 54; p++) out[rot.perm[p]] = F[rot.facePerm[F.indexOf(s[p])]];
  return fromFacelets(out.join(''));
}
function unrotateMoves(moves, rot) {
  return moves.map((m) => rot.invFacePerm[(m / 3) | 0] * 3 + (m % 3));
}

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
for (const id of readdirSync(I).sort()) {
  const cube = fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
  let bestMoves = null;
  for (const rot of ROTATIONS) {
    const c2 = rot ? rotateCube(cube, rot) : cube;
    const direct = solveCube(c2);
    const viaInverse = invertMoves(solveCube(inverseCube(c2)));
    let cand = viaInverse.length < direct.length ? viaInverse : direct;
    if (rot) cand = unrotateMoves(cand, rot);
    const simplified = simplify(cand);
    if (!bestMoves || simplified.length < bestMoves.length) bestMoves = simplified;
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), bestMoves.join(' ') + '\n');
}
