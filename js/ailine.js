// Гоночная линия для ботов: смещение от осевой в каждой точке + безопасная скорость (с точками торможения).
// Линию подбираем перебором плавных «горбов» смещения: оставляем только те, что уменьшают время круга
// по той же физике, что в race.js (предел поворота руля, разгон, торможение).
import { HALF } from './track.js';

export const PHYS = { MAXV: 50, ACC: 17, BRK: 34, TURN: 2.25, TURN_DROP: 0.42 };

function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }

// время круга и профиль скорости для набора смещений
export function evalLine(T, o, out) {
  const N = T.N, { MAXV, ACC, BRK, TURN, TURN_DROP } = PHYS, S = 3;
  const X = out.X, Z = out.Z, seg = out.seg, vc = out.vc, v = out.v;
  for (let i = 0; i < N; i++) { X[i] = T.x[i] + T.nx[i] * o[i]; Z[i] = T.z[i] + T.nz[i] * o[i]; }
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N; seg[i] = Math.hypot(X[j] - X[i], Z[j] - Z[i]);
    const a = (i - S + N) % N, b = (i + S) % N;
    const ax = X[i] - X[a], az = Z[i] - Z[a], bx = X[b] - X[i], bz = Z[b] - Z[i], cx = X[b] - X[a], cz = Z[b] - Z[a];
    const k = 2 * Math.abs(ax * bz - az * bx) / (Math.hypot(ax, az) * Math.hypot(bx, bz) * Math.hypot(cx, cz) + 1e-9);
    vc[i] = Math.min(MAXV, TURN / (k + 1e-6 + TURN * TURN_DROP / MAXV));
  }
  for (let i = 0; i < N; i++) v[i] = vc[i];
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < N; i++) { const j = (i + 1) % N, acc = ACC * (1 - v[i] / (MAXV * 1.08)) + 2; const w = Math.sqrt(v[i] * v[i] + 2 * acc * seg[i]); if (w < v[j]) v[j] = w; }
    for (let i = N - 1; i >= 0; i--) { const j = (i + 1) % N, w = Math.sqrt(v[j] * v[j] + 2 * BRK * seg[i]); if (w < v[i]) v[i] = w; }
  }
  let t = 0; for (let i = 0; i < N; i++) t += seg[i] / ((v[i] + v[(i + 1) % N]) / 2);
  return t;
}

export function buildLine(T, { lim = HALF - 1.2, iters = 2500, seed = 7 } = {}) {
  if (T._line) return T._line;
  const N = T.N, mk = () => new Float32Array(N);
  const buf = { X: mk(), Z: mk(), seg: mk(), vc: mk(), v: mk() };
  let o = mk(), best = evalLine(T, o, buf);
  const tryO = mk(), R = rng(seed);
  for (let it = 0; it < iters; it++) {
    const c = (R() * N) | 0, w = 8 + ((R() * 50) | 0), amp = (R() * 2 - 1) * (it < iters / 2 ? 2.5 : 0.8);
    tryO.set(o);
    for (let k = -w; k <= w; k++) { const i = (c + k + N) % N; tryO[i] = Math.max(-lim, Math.min(lim, tryO[i] + amp * 0.5 * (1 + Math.cos(Math.PI * k / w)))); }
    const t = evalLine(T, tryO, buf);
    if (t < best) { best = t; o.set(tryO); }
  }
  evalLine(T, o, buf);
  T._line = { off: o, v: Float32Array.from(buf.v), lap: best };
  return T._line;
}
