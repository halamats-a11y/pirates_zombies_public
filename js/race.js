// Гонка: карты, физика, боты, круги, финиш.
import * as THREE from 'three';
import { HALF, WALL, nearest, angDiff } from './track.js';
import { buildLine } from './ailine.js';
import { makeKart, disposeKart } from './kart.js';
import { MODELS, COLORS, HELMETS, RIVAL_NAMES, DIFFS } from './data.js';
import { Sound } from './sound.js';

export const MAXV = 50;
const ACC = 17, BRK = 34, REV = 12, CAR_R = 1.35;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const fmt = t => { if (t == null || !isFinite(t)) return '—'; const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1); };

// opts: { laps, rivals, diff, model, color(id), helmet(index) }
// ui: { big(text,dur), flash(text), shake(v), finished(result) }
// случайные соперники: краски без повторов, модели по кругу, сила от сильного к слабому
export function makeRoster(n, diff, myCol) {
  const cols = shuffle(COLORS.filter(c => c.hex !== myCol)), names = shuffle([...RIVAL_NAMES]), models = shuffle(MODELS.map(m => m.id));
  return Array.from({ length: n }, (_, i) => ({
    name: names[i % names.length], color: cols[i % cols.length].hex, model: models[i % models.length],
    helmet: HELMETS[(Math.random() * HELMETS.length) | 0],
    skill: diff.skill[1] - (diff.skill[1] - diff.skill[0]) * (i / Math.max(1, n - 1)) + rnd(-0.01, 0.01)
  }));
}

export function createRace(scene, T, world, opts, ui) {
  const NC = opts.rivals + 1, LAPS = opts.laps;
  const diff = (typeof opts.diff === 'object' ? opts.diff : DIFFS.find(d => d.id === opts.diff)) || DIFFS[1];
  const ST1 = { v: 1, a: 1, t: 1 };
  const myCol = (COLORS.find(c => c.id === opts.color) || COLORS[0]).hex;

  const cars = [];
  const meMesh = makeKart(opts.model, myCol, HELMETS[opts.helmet] || '#ffffff');
  scene.add(meMesh);
  cars.push({ k: 0, mesh: meMesh, name: 'Ты', color: myCol, ai: false, skill: 1, st: opts.stats || ST1 });
  // состав соперников: случайный или заданный (в кубке — одни и те же на все гонки)
  const roster = opts.roster || makeRoster(NC - 1, diff, myCol);
  for (let k = 1; k < NC; k++) {
    const r = roster[k - 1], mesh = makeKart(r.model, r.color, r.helmet); scene.add(mesh);
    cars.push({ k, mesh, name: r.name, color: r.color, ai: true, skill: r.skill + rnd(-0.005, 0.005), st: r.st || opts.botStats || ST1 });
  }
  const me = cars[0];
  const meRing = new THREE.Mesh(new THREE.RingGeometry(2.0, 2.45, 40), new THREE.MeshBasicMaterial({ color: '#ffcf33', transparent: true, opacity: 0.85, depthWrite: false }));
  meRing.rotation.x = -Math.PI / 2; meRing.position.y = 0.15; me.mesh.add(meRing);

  // --- старт: игрок — последним, сильные боты — впереди ---
  function placeGrid() {
    for (let slot = 0; slot < NC; slot++) {
      const c = slot === NC - 1 ? me : cars[slot + 1];
      const back = 5 + Math.floor(slot / 2) * 6.5 + (slot % 2) * 3.2, i = (T.N - Math.round(back / T.step)) % T.N, side = slot % 2 ? 3 : -3;
      c.x = T.x[i] + T.nx[i] * side; c.z = T.z[i] + T.nz[i] * side; c.h = Math.atan2(T.tx[i], T.tz[i]);
      Object.assign(c, { vx: 0, vz: 0, fv: 0, steer: 0, idx: i, lap: 0, cp: true, prog: 0, finished: null, lapStart: 0, best: null, lapTimes: [],
        slip: 0, slipAng: 0, drift: false, driftDir: 0, driftT: 0, exitT: 0, hop: 0, skid: false, wallT: 0, wheelRot: 0, lane: side, errT: 0, errLane: 0, errSp: 1, stuckT: 0, revT: 0, lat: side, off: false, inp: null });
      c.prog = -back;
    }
  }

  // --- боты ---
  // Едут по гоночной линии (ailine.js) со скоростью из профиля × сила бота. Иногда ошибаются (чаще на «Легко»).
  // Догонялки нет: скорость бота не зависит от игрока.
  const LINE = buildLine(T);
  function aiInput(c, dt) {
    const sp = Math.hypot(c.vx, c.vz);
    if (c.revT > 0) {
      const j = (c.idx + 6) % T.N, want = Math.atan2(T.x[j] - c.x, T.z[j] - c.z), d = angDiff(want, c.h);
      return { steer: -Math.sign(d), thr: 0, brk: 1, hand: false };
    }
    c.lane *= Math.exp(-dt / 2.5);                       // со стартовой позиции плавно уходим на линию
    if (c.errT > 0) c.errT -= dt;
    else if (state === 'race' && c !== me && Math.random() < diff.err * dt) { c.errT = rnd(0.7, 1.5); c.errLane = rnd(-2.5, 2.5); c.errSp = rnd(0.8, 0.9); }
    const err = c.errT > 0;
    let shift = c.lane + (err ? c.errLane : 0), blocked = false;
    for (const o of cars) {  // объезд того, кто впереди
      if (o === c) continue;
      const dx = o.x - c.x, dz = o.z - c.z, fwd = dx * Math.sin(c.h) + dz * Math.cos(c.h), side = dx * Math.cos(c.h) - dz * Math.sin(c.h);
      if (fwd > 0 && fwd < 11 && Math.abs(side) < 2.6) { shift += side > 0 ? -2.8 : 2.8; blocked = true; }
    }
    const N = T.N, look = Math.max(2, Math.round((5 + sp * 0.3) / T.step)), j = (c.idx + look) % N;
    const lane = clamp(LINE.off[j] + shift, -HALF + 1.2, HALF - 1.2);
    const tx = T.x[j] + T.nx[j] * lane, tz = T.z[j] + T.nz[j] * lane;
    const want = Math.atan2(tx - c.x, tz - c.z), d = angDiff(want, c.h);
    // скорость: минимум профиля на ближайших метрах (успеть затормозить)
    const lead = Math.round((2 + sp * 0.12) / T.step); let vt = 1e9;
    for (let k = 0; k <= lead; k++) vt = Math.min(vt, LINE.v[(c.idx + k) % N]);
    vt *= c.skill * c.st.v * (err ? c.errSp : 1) * (Math.abs(shift) > 1.5 ? 0.97 : 1);
    const fv = c.vx * Math.sin(c.h) + c.vz * Math.cos(c.h);
    return { steer: clamp(d * 2.6, -1, 1), thr: fv < vt ? 1 : 0, brk: fv > vt + 1.5 ? 1 : 0, hand: false };
  }

  // --- физика ---
  // Обычный поворот: скорость почти сразу разворачивается за носом карта (сильное сцепление, без заноса).
  // Дрифт (ручник + руль на скорости): направление скорости отстаёт от носа на ~30°, карт едет боком,
  // поворачивает круче и при этом ТЕРЯЕТ скорость. Пока держишь кнопку — дрифт в одну сторону:
  // руль внутрь — круче, наружу — шире.
  const GRIP_K = 12, GRIP_OFF = 7, DRIFT_K = 3.0, EXIT_T = 0.4;
  function physics(c, inp, dt) {
    const nr = nearest(T, c.x, c.z, c.idx);
    c.idx = nr.i; const lat = nr.lat;
    const off = Math.abs(lat) > HALF + 0.8, sand = Math.abs(lat) > HALF + 3.5;
    const sh0 = Math.sin(c.h), ch0 = Math.cos(c.h);
    const fv0 = c.vx * sh0 + c.vz * ch0;
    c.steer += (inp.steer - c.steer) * Math.min(1, dt * (c.ai ? 8 : 10));
    // вход / выход из дрифта
    if (!c.drift && inp.hand && Math.abs(inp.steer) > 0.3 && fv0 > 13) { c.drift = true; c.driftDir = Math.sign(inp.steer); c.driftT = 0; c.hop = 0.22; }
    if (c.drift && (!inp.hand || fv0 < 8)) { c.drift = false; c.exitT = EXIT_T; }
    if (c.drift) c.driftT += dt;
    c.exitT = Math.max(0, c.exitT - dt); c.hop = Math.max(0, c.hop - dt);
    // поворот кузова
    const sp01 = clamp(Math.abs(fv0) / MAXV, 0, 1.3);
    let turn;
    if (c.drift) {
      const s = clamp(c.steer * c.driftDir, -1, 1);           // +1 — в сторону дрифта, −1 — против
      turn = c.driftDir * (1.3 + 0.6 * s) * c.st.t * Math.min(1, c.driftT / 0.15 + 0.4);
    } else {
      turn = c.steer * 2.25 * c.st.t * clamp(Math.abs(fv0) / 7, 0, 1) * (1 - 0.42 * Math.min(1, sp01));
    }
    c.h += turn * Math.sign(fv0 || 1) * dt;
    const sh = Math.sin(c.h), ch = Math.cos(c.h);
    let fv = c.vx * sh + c.vz * ch, lv = c.vx * ch - c.vz * sh;
    // газ / тормоз (вдоль носа)
    const vmax = MAXV * c.st.v * (sand ? 0.42 : off ? 0.7 : 1) * (c.drift ? 0.9 : 1);
    if (inp.thr) { if (fv < vmax) fv += (ACC * c.st.a * (c.drift ? 0.45 : 1) * (1 - Math.max(0, fv) / (vmax * 1.08)) + 2) * dt; }
    if (inp.brk) { if (fv > 0.5) fv -= BRK * dt; else fv = Math.max(-REV, fv - 10 * dt); }
    if (inp.hand && !c.drift && Math.abs(fv) > 0.5) fv -= Math.sign(fv) * Math.min(Math.abs(fv), 16 * dt);  // ручник без руля — тормоз
    if (!inp.thr && !inp.brk) fv -= Math.sign(fv) * Math.min(Math.abs(fv), (4 + Math.abs(fv) * 0.03) * dt);
    if (sand || off) fv -= fv * (sand ? 1.4 : 0.5) * dt;
    if (fv > vmax) fv -= (fv - vmax) * 2.2 * dt;
    // сцепление: доворачиваем вектор скорости к носу, не прибавляя скорости
    let m = Math.hypot(fv, lv);
    if (m > 0.3) {
      let ang = Math.atan2(lv, Math.abs(fv));                 // угол заноса
      const kGrip = off ? GRIP_OFF : GRIP_K;
      const k = c.drift ? DRIFT_K : lerp(kGrip, DRIFT_K, c.exitT / EXIT_T);
      ang *= Math.exp(-k * dt);
      // потеря скорости от бокового скольжения; в дрифте — заметнее
      m -= m * Math.abs(Math.sin(ang)) * (c.drift ? 0.35 : 0.8) * dt + (c.drift ? 1.8 * dt : 0);
      m = Math.max(0, m);
      fv = Math.sign(fv || 1) * m * Math.cos(ang); lv = m * Math.sin(ang);
      c.slipAng = ang;
    } else { lv = 0; c.slipAng = 0; }
    c.vx = sh * fv + ch * lv; c.vz = ch * fv - sh * lv;
    c.slip = Math.abs(lv);
    // следы шин: дрифт, ручник на скорости или сильный занос после удара
    c.skid = (c.drift && m > 6) || (inp.hand && Math.abs(fv) > 6) || Math.abs(c.slipAng) > 0.4 && m > 8;
    c.x += c.vx * dt; c.z += c.vz * dt;
    // отбойник
    const nr2 = nearest(T, c.x, c.z, c.idx, 6);
    if (Math.abs(nr2.lat) > WALL - CAR_R) {
      const s = Math.sign(nr2.lat), i = nr2.i, nx = T.nx[i] * s, nz = T.nz[i] * s;
      const push = Math.abs(nr2.lat) - (WALL - CAR_R);
      c.x -= nx * push; c.z -= nz * push;
      const vn = c.vx * nx + c.vz * nz;
      if (vn > 0) {
        c.vx -= nx * vn * 1.4; c.vz -= nz * vn * 1.4; c.vx *= 0.82; c.vz *= 0.82;
        if (vn > 6 && c.wallT <= 0) { c.wallT = 0.4; if (c === me) { Sound.thud(); ui.shake(Math.min(1, vn / 25)); } }
      }
    }
    c.wallT -= dt;
    c.fv = fv; c.lat = nr2.lat; c.off = off;
  }
  function respawn(c) {
    const i = (c.idx + 2) % T.N;
    Object.assign(c, { x: T.x[i], z: T.z[i], h: Math.atan2(T.tx[i], T.tz[i]), vx: 0, vz: 0, steer: 0, stuckT: 0, revT: 0, idx: i });
    if (c === me) { ui.flash('Вернули на трассу'); ui.shake(0.3); }
  }
  function collisions() {
    for (let a = 0; a < NC; a++) for (let b = a + 1; b < NC; b++) {
      const A = cars[a], B = cars[b], dx = B.x - A.x, dz = B.z - A.z, d = Math.hypot(dx, dz), m = CAR_R * 2;
      if (d >= m || d < 1e-4) continue;
      const nx = dx / d, nz = dz / d, push = (m - d) / 2;
      A.x -= nx * push; A.z -= nz * push; B.x += nx * push; B.z += nz * push;
      const rv = (B.vx - A.vx) * nx + (B.vz - A.vz) * nz;
      if (rv < 0) { const j = -rv * 0.6; A.vx -= nx * j; A.vz -= nz * j; B.vx += nx * j; B.vz += nz * j; if ((A === me || B === me) && -rv > 5) { Sound.thud(); ui.shake(Math.min(0.7, -rv / 20)); } }
    }
  }
  function lapLogic(c, prevIdx) {
    const N = T.N;
    if (c.idx > N * 0.4 && c.idx < N * 0.6) c.cp = true;
    if (prevIdx > N * 0.85 && c.idx < N * 0.15 && c.cp) {
      c.lap++; c.cp = false;
      if (c.lap > 1) { const lt = raceT - c.lapStart; c.lapTimes.push(lt); if (c.best == null || lt < c.best) c.best = lt; }
      c.lapStart = raceT;
      if (c.lap > LAPS && c.finished == null) { c.finished = raceT; finishOrder.push(c); if (c === me) playerFinished(); }
      else if (c === me && c.lap > 1) { ui.flash(c.lap === LAPS ? 'Последний круг!' : 'Круг ' + c.lap + ' из ' + LAPS + (c.lapTimes.length ? ' · ' + fmt(c.lapTimes[c.lapTimes.length - 1]) : '')); Sound.blip(880, 0.15); }
    } else if (prevIdx < N * 0.15 && c.idx > N * 0.85 && c.lap > 0) { c.lap--; c.cp = true; }
    // прогресс: до первого пересечения линии (старт стоит перед ней) — отрицательный
    c.prog = c.lap === 0 ? -(T.N - c.idx) * T.step : (c.lap - 1) * T.L + c.idx * T.step;
  }

  // --- состояние ---
  let disposed = false, state = 'grid', raceT = 0, countT = 0, finishOrder = [], lastBig = '', wrongT = 0, endT = 0;
  function playerFinished() {
    state = 'done'; endT = 0; me.ai = true;
    const place = finishOrder.indexOf(me) + 1;
    ui.big(place === 1 ? 'ПОБЕДА!' : place + ' место', 2.5);
    Sound.fanfare(place === 1);
    setTimeout(() => { if (!disposed) ui.finished(results()); }, 2600);
  }
  function standings() {
    return [...cars].sort((a, b) => (a.finished != null && b.finished != null) ? a.finished - b.finished : ((b.finished != null) - (a.finished != null)) || b.prog - a.prog);
  }
  function results() {
    // кто не доехал — досчитываем время по средней скорости
    const order = standings();
    return {
      place: order.indexOf(me) + 1, time: me.finished, bestLap: me.best, laps: LAPS,
      rows: order.map(c => ({ name: c.name, color: c.color, me: c === me, time: c.finished != null ? c.finished : null, est: c.finished == null ? raceT + Math.max(0, (LAPS * T.L - c.prog)) / Math.max(15, Math.hypot(c.vx, c.vz)) : null }))
    };
  }

  function start() {
    placeGrid(); finishOrder = []; raceT = 0; countT = 3.6; state = 'count'; endT = 0; lastBig = ''; wrongT = 0;
    me.ai = false; world.setLights(0, false);
  }

  function update(dt, playerInput) {
    if (state === 'count') {
      countT -= dt;
      const n = Math.ceil(countT);
      if (n <= 3) {
        const txt = n > 0 ? String(n) : 'ВПЕРЁД!';
        if (txt !== lastBig) { lastBig = txt; ui.big(txt, n > 0 ? 0.9 : 0.8); Sound.blip(n > 0 ? 440 : 880, n > 0 ? 0.15 : 0.35); world.setLights(4 - Math.max(1, n), n <= 0); }
      }
      if (countT <= 0) { state = 'race'; raceT = 0; for (const c of cars) c.lapStart = 0; }
    }
    const racing = state === 'race' || state === 'done';
    if (racing) raceT += dt;
    if (state === 'done') { endT += dt; if (endT > 4) world.setLights(0, false); }
    for (const c of cars) {
      const prev = c.idx;
      if (!racing) { c.vx = c.vz = 0; c.fv = 0; c.inp = { steer: 0, thr: 0, brk: 0, hand: false }; continue; }
      const inp = c.ai ? aiInput(c, dt) : playerInput();
      c.inp = inp;
      physics(c, inp, dt);
      lapLogic(c, prev);
    }
    if (!racing) return;
    collisions();
    for (const c of cars) {  // застрял — задний ход / возврат на трассу
      if (c.revT > 0) { c.revT -= dt; continue; }
      const pushing = c.inp && c.inp.thr && Math.abs(c.fv) < 2.5;
      c.stuckT = pushing ? (c.stuckT || 0) + dt : Math.max(0, (c.stuckT || 0) - dt * 2);
      if (c.ai && c.stuckT > 1.0 && c.stuckT < 1.0 + dt * 1.5) c.revT = 1.1;
      if (c === me && !c.ai && c.stuckT > 1.4) ui.hint('stuck');
      if (c.stuckT > 4) respawn(c);
    }
    if (state === 'race') {
      const fwdDot = me.vx * T.tx[me.idx] + me.vz * T.tz[me.idx];
      wrongT = fwdDot < -4 ? wrongT + dt : 0;
      if (wrongT > 1.2) ui.hint('wrong');
    }
  }

  function sync(dt, now) {
    for (const c of cars) {
      const m = c.mesh, u = m.userData;
      m.position.set(c.x, 0, c.z);
      m.rotation.set(0, c.h, 0);
      m.rotateZ(clamp(-c.steer * Math.abs(c.fv || 0) / MAXV * 0.07, -0.08, 0.08));
      c.wheelRot += (c.fv || 0) * dt / 0.42;
      for (const w of u.wheels) w.rotation.x = c.wheelRot;
      for (const f of u.front) f.rotation.y = c.steer * 0.5;
      if (u.flag) { const a = Math.min(1, Math.abs(c.fv || 0) / 20); u.flag.rotation.x = -0.25 * a + Math.sin(now / 70 + c.k) * 0.06 * a; u.flag.rotation.z = c.steer * 0.2 * a; }
      m.position.y = c.hop > 0 ? Math.sin(Math.PI * (1 - c.hop / 0.22)) * 0.35 : 0;
      if (u.driver) u.driver.position.y = u.driverY + Math.sin(c.wheelRot * 0.15) * 0.004 * Math.min(1, Math.abs(c.fv || 0) / 10);
    }
  }

  function dispose() {
    disposed = true;
    for (const c of cars) { scene.remove(c.mesh); disposeKart(c.mesh); }
    meRing.geometry.dispose(); meRing.material.dispose();
  }

  placeGrid(); world.setLights(0, false);
  return {
    T, cars, me, NC, LAPS, start, update, sync, dispose, standings, results,
    get state() { return state; }, get raceT() { return raceT; }, set state(v) { state = v; }
  };
}
