// Геометрия трассы: точки по осевой, касательные, нормали, кривизна.
import * as THREE from 'three';

export const W = 14;             // ширина дороги
export const HALF = W / 2;
export const WALL = HALF + 7.5;  // где стоят шины-отбойники

export const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };

export function buildTrack(pts) {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal');
  const L = curve.getLength(), N = Math.round(L / 2);
  const P = curve.getSpacedPoints(N).slice(0, N);
  const T = { L, N, step: L / N, x: new Float32Array(N), z: new Float32Array(N), tx: new Float32Array(N), tz: new Float32Array(N), nx: new Float32Array(N), nz: new Float32Array(N), curv: new Float32Array(N) };
  for (let i = 0; i < N; i++) { T.x[i] = P[i].x; T.z[i] = P[i].z; }
  for (let i = 0; i < N; i++) {
    const a = (i - 1 + N) % N, b = (i + 1) % N;
    let tx = T.x[b] - T.x[a], tz = T.z[b] - T.z[a]; const l = Math.hypot(tx, tz); tx /= l; tz /= l;
    T.tx[i] = tx; T.tz[i] = tz; T.nx[i] = tz; T.nz[i] = -tx;  // n — вправо по ходу
  }
  // кривизна наперёд: насколько повернёт дорога на ближайших 30 м
  for (let i = 0; i < N; i++) {
    const j = (i + 15) % N;
    T.curv[i] = Math.abs(angDiff(Math.atan2(T.tx[j], T.tz[j]), Math.atan2(T.tx[i], T.tz[i])));
  }
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let i = 0; i < N; i++) { x0 = Math.min(x0, T.x[i]); x1 = Math.max(x1, T.x[i]); z0 = Math.min(z0, T.z[i]); z1 = Math.max(z1, T.z[i]); }
  T.box = { x0, x1, z0, z1, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, r: Math.hypot(x1 - x0, z1 - z0) / 2 };
  return T;
}

// ближайшая точка трассы (ищем около подсказки; hint<0 — по всей трассе)
export function nearest(T, x, z, hint, win = 30) {
  let best = hint, bd = 1e18;
  const from = hint < 0 ? 0 : hint - win, to = hint < 0 ? T.N : hint + win;
  for (let k = from; k < to; k++) {
    const i = ((k % T.N) + T.N) % T.N, dx = x - T.x[i], dz = z - T.z[i], d = dx * dx + dz * dz;
    if (d < bd) { bd = d; best = i; }
  }
  const lat = (x - T.x[best]) * T.nx[best] + (z - T.z[best]) * T.nz[best];
  return { i: best, lat };
}

// SVG-контур трассы для карточек меню
export function trackSvgPath(pts, size = 100, pad = 8) {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal');
  const P = curve.getSpacedPoints(120);
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const p of P) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  const s = (size - pad * 2) / Math.max(x1 - x0, z1 - z0), ox = (size - (x1 - x0) * s) / 2, oz = (size - (z1 - z0) * s) / 2;
  const d = P.map((p, i) => (i ? 'L' : 'M') + (ox + (p.x - x0) * s).toFixed(1) + ' ' + (oz + (p.z - z0) * s).toFixed(1)).join('') + 'Z';
  return { d, sx: ox + (P[0].x - x0) * s, sz: oz + (P[0].z - z0) * s };
}
