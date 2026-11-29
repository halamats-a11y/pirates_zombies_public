// Бесконечная дорога: шоссе на 4 полосы с попутным трафиком, чекпоинты с таймером, 3 жизни,
// «впритирку» за опасные обгоны, монетки (идут в деньги карьеры). Местность меняется: лес → каньон → снег.
import * as THREE from 'three';
import { GLTFLoader } from '../lib/addons/loaders/GLTFLoader.js';
import { makeKart, disposeKart, KART_SCALE } from './kart.js';
import { instanced, propSize, hasProp } from './props.js';
import { THEMES, canvasTex } from './world.js';
import { Sound } from './sound.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[(Math.random() * a.length) | 0];
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const MAXV = 50;
const ACC = 17, BRK = 34;
const LANE = 4.2, LANES = [-1.5, -0.5, 0.5, 1.5].map(k => k * LANE);   // справа (−x) медленные, слева быстрые
const HALF = LANE * 2, WALL = HALF + 2.6, CH = 60, AHEAD = 480, BEHIND = 70;
const ZONE = 1600, BIOMES = ['forest', 'desert', 'snow'];
const CP = 1000;                                   // чекпоинт каждые 1000 м
export const TRAFFIC = ['sedan', 'taxi', 'police', 'van', 'truck', 'suv', 'delivery', 'hatchback-sports', 'ambulance', 'sedan-sports', 'suv-luxury', 'firetruck', 'garbage-truck'];
const DEBRIS = ['debris-tire', 'debris-bumper', 'debris-door', 'debris-plate-a', 'debris-spoiler-a'];

// ось дороги: x = f(z), плавные изгибы
const fx = z => 38 * Math.sin(z / 310) + 16 * Math.sin(z / 97 + 1.3) + 6 * Math.sin(z / 47 + 0.4) * smooth(200, 600, z);
const fd = z => 38 / 310 * Math.cos(z / 310) + 16 / 97 * Math.cos(z / 97 + 1.3) + 6 / 47 * Math.cos(z / 47 + 0.4) * smooth(200, 600, z);
const biomeAt = z => BIOMES[((Math.floor(Math.max(0, z) / ZONE) % 3) + 3) % 3];

const SRC = {}; let BOX = {}; const ITEM = {};
export async function loadTraffic(onProgress) {
  const L = new GLTFLoader(), list = [...TRAFFIC.map(n => 'car-kit/' + n), ...DEBRIS.map(n => 'car-kit/' + n), 'toy-car-kit/item-coin-gold', 'toy-car-kit/item-box', 'toy-car-kit/item-cone'];
  let done = 0;
  await Promise.all(list.filter(n => !SRC[n]).map(n => L.loadAsync('models/' + n + '.glb').then(g => {
    g.scene.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
    SRC[n] = g.scene; onProgress && onProgress(++done / list.length);
  })));
  // предметы: реальные габариты (внутри GLB свой масштаб) → множитель под нужный размер и сдвиг до земли
  for (const [n, h] of [['item-coin-gold', 1.3], ['item-box', 1.6], ['item-cone', 1.1]]) {
    const o = SRC['toy-car-kit/' + n]; o.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(o), sz = b.getSize(new THREE.Vector3()), k = h / Math.max(sz.x, sz.y, sz.z);
    ITEM[n] = { k, y0: -b.min.y * k, cy: (b.min.y + b.max.y) / 2 * k };
  }
  for (const n of TRAFFIC) {   // габариты машин после масштаба
    const o = SRC['car-kit/' + n].clone(); o.scale.setScalar(KART_SCALE); o.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(o); BOX[n] = { hw: (b.max.x - b.min.x) / 2, hl: (b.max.z - b.min.z) / 2 };
  }
}
export const trafficReady = () => TRAFFIC.every(n => SRC['car-kit/' + n]);

export function createEndless(scene, env, opts, ui) {
  const root = new THREE.Group(); scene.add(root);
  const own = [];                               // свои геометрии/материалы/текстуры — на удаление
  const keep = o => { own.push(o); return o; };

  // ---------- небо, земля ----------
  const skyMat = keep(new THREE.ShaderMaterial({
    uniforms: { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 hor; varying vec3 vP; void main(){ float h = normalize(vP).y; vec3 c = mix(hor, top, pow(clamp(h * 1.15, 0.0, 1.0), 0.55)); gl_FragColor = vec4(c, 1.0);\n#include <colorspace_fragment>\n}',
    side: THREE.BackSide, depthWrite: false, fog: false
  }));
  const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(1, 32, 16)), skyMat); sky.scale.setScalar(820); sky.frustumCulled = false; sky.renderOrder = -10; root.add(sky);
  const detail = keep(canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); for (let i = 0; i < 3500; i++) { const v = 200 + Math.random() * 55 | 0; g.fillStyle = `rgba(${v},${v},${v},.55)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2 + Math.random() * 3); } }, true));
  detail.repeat.set(100, 100);
  const groundMat = keep(new THREE.MeshLambertMaterial({ map: detail, color: '#5aa543' }));
  const ground = new THREE.Mesh(keep(new THREE.PlaneGeometry(1600, 1600)), groundMat); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; ground.receiveShadow = true; root.add(ground);
  // дальние горы — кольцо вокруг игрока
  const mtnG = keep(new THREE.ConeGeometry(1, 1, 5, 1)), mtnMat = keep(new THREE.MeshLambertMaterial({ color: '#7d8a7a', flatShading: true }));
  const mtn = new THREE.InstancedMesh(mtnG, mtnMat, 40); { const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(); for (let i = 0; i < 40; i++) { const a = i / 40 * 6.283 + rnd(-0.05, 0.05), r = rnd(560, 680), h = rnd(70, 160), w = rnd(90, 160); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd(0, 6)); m4.compose(new THREE.Vector3(Math.cos(a) * r, h / 2 - 5, Math.sin(a) * r), q, new THREE.Vector3(w, h, w)); mtn.setMatrixAt(i, m4); } }
  mtn.frustumCulled = false; root.add(mtn);

  // ---------- текстуры дороги ----------
  const roadT = keep(canvasTex(256, 512, (g, w, h) => {
    g.fillStyle = '#44474e'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 6000; i++) { const v = 55 + Math.random() * 60 | 0; g.fillStyle = `rgba(${v},${v},${v + 5},.6)`; g.fillRect(Math.random() * w, Math.random() * h, 1.6, 1.6); }
    g.fillStyle = 'rgba(255,255,255,.92)'; g.fillRect(w * 0.02, 0, w * 0.018, h); g.fillRect(w * 0.962, 0, w * 0.018, h);
    g.fillStyle = 'rgba(255,255,255,.85)'; for (const u of [0.25, 0.5, 0.75]) g.fillRect(w * u - 3, 0, 6, h * 0.42);
  }, true));
  const roadMat = keep(new THREE.MeshLambertMaterial({ map: roadT }));
  const shMats = {}; for (const b of BIOMES) shMats[b] = keep(new THREE.MeshLambertMaterial({ color: THEMES[b].shoulder }));

  function ribbon(z0, z1, o0, o1, y, mat, vRep) {
    const n = Math.ceil((z1 - z0) / 3), pos = [], uv = [], idx = [];
    for (let k = 0; k <= n; k++) {
      const z = z0 + (z1 - z0) * k / n, c = fx(z);
      pos.push(c + o0, y, z, c + o1, y, z); uv.push(0, z / vRep, 1, z / vRep);
      if (k < n) { const a = k * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; return m;
  }

  // ---------- куски дороги ----------
  const chunks = new Map();
  const NAT = {
    forest: { big: ['tree_pineTallA_detailed', 'tree_pineTallB_detailed', 'tree_pineTallC_detailed', 'tree_pineRoundA', 'tree_oak', 'tree_fat', 'tree_default'].map(n => 'nature/' + n), h: [10, 19], small: ['plant_bush', 'plant_bushLarge', 'flower_redA', 'flower_yellowA', 'rock_largeA', 'stump_oldTall'].map(n => 'nature/' + n), sh: [1.2, 3] },
    desert: { big: ['cactus_tall', 'cactus_short', 'tree_palmTall', 'rock_tallA', 'rock_tallB', 'rock_tallE'].map(n => 'nature/' + n), h: [5, 16], small: ['rock_largeA', 'rock_largeB', 'plant_bushSmall', 'grass_leafsLarge'].map(n => 'nature/' + n), sh: [1.2, 4] },
    snow: { big: ['holiday/tree-snow-a', 'holiday/tree-snow-b', 'holiday/tree-snow-c', 'nature/tree_pineTallA_detailed'], h: [10, 18], small: ['holiday/snow-pile', 'holiday/rocks-medium', 'holiday/rocks-small', 'holiday/snowman'], sh: [1.5, 4] }
  };
  const tint = b => THEMES[b].tint, dens = opts.gfx === 'low' ? 0.5 : opts.gfx === 'mid' ? 0.75 : 1;
  function buildChunk(ci) {
    const z0 = ci * CH, z1 = z0 + CH, g = new THREE.Group(), geos = [];
    const b = biomeAt(z0 + CH / 2);
    const add = m => { if (Array.isArray(m)) m.forEach(x => g.add(x)); else { g.add(m); if (m.geometry && !m.userData.lib) geos.push(m.geometry); } };
    add(ribbon(z0, z1, -HALF, HALF, 0.09, roadMat, 14));
    add(ribbon(z0, z1, -HALF - 2.8, -HALF, 0.05, shMats[b], 8)); add(ribbon(z0, z1, HALF, HALF + 2.8, 0.05, shMats[b], 8));
    // отбойники
    const sz = propSize('racing-kit/barrierWhite'), sc = 1 / sz.y, reds = [], whites = [];
    for (const side of [-1, 1]) for (let z = z0; z < z1; z += 4) {
      const x1 = fx(z) + side * WALL, x2 = fx(z + 4) + side * WALL, len = Math.hypot(x2 - x1, 4);
      ((z / 4) % 2 ? reds : whites).push({ x: (x1 + x2) / 2, z: z + 2, ry: Math.atan2(-4, x2 - x1), s: sc, sx: (len + 0.1) / sz.x });
    }
    add(instanced('racing-kit/barrierRed', reds, { tint: { red: THEMES[b].barrier.red } }));
    add(instanced('racing-kit/barrierWhite', whites, { tint: { grey: THEMES[b].barrier.grey } }));
    // природа
    const groups = new Map(), put = (n, it) => { if (!hasProp(n)) return; if (!groups.has(n)) groups.set(n, []); groups.get(n).push(it); };
    const nat = NAT[b];
    for (let i = 0; i < 26 * dens; i++) { const z = rnd(z0, z1), side = Math.random() < 0.5 ? -1 : 1, x = fx(z) + side * rnd(WALL + 4, WALL + 70), n = pick(nat.big); put(n, { x, z, y: 0, ry: rnd(0, 6.28), s: rnd(nat.h[0], nat.h[1]) / propSize(n).y }); }
    for (let i = 0; i < 16 * dens; i++) { const z = rnd(z0, z1), side = Math.random() < 0.5 ? -1 : 1, x = fx(z) + side * rnd(WALL + 2.5, WALL + 25), n = pick(nat.small); put(n, { x, z, y: 0, ry: rnd(0, 6.28), s: rnd(nat.sh[0], nat.sh[1]) / propSize(n).y }); }
    // фонари вдоль дороги
    if (ci % 2 === 0) { const z = z0 + 10, side = ci % 4 ? 1 : -1; put('racing-kit/lightPostLarge', { x: fx(z) + side * (WALL + 1.6), z, ry: side > 0 ? -Math.PI / 2 : Math.PI / 2, s: 11 / propSize('racing-kit/lightPostLarge').y }); }
    for (const [n, items] of groups) add(instanced(n, items, { tint: n.startsWith('racing') ? THEMES[b].rk : tint(b) }));
    // чекпоинт
    const cpZ = Math.ceil(z0 / CP) * CP;
    if (cpZ >= z0 && cpZ < z1 && cpZ > 0) g.add(gate(cpZ));
    root.add(g);
    chunks.set(ci, { g, geos });
  }
  const gateMat = keep(new THREE.MeshLambertMaterial({ color: '#2b2f3a' })), gateMat2 = keep(new THREE.MeshLambertMaterial({ color: '#e9ecf1' }));
  const gateTex = keep(canvasTex(512, 48, (g, w) => { g.fillStyle = '#2fd17a'; g.fillRect(0, 0, w, 48); g.fillStyle = '#10301f'; g.font = 'bold 34px Rubik, sans-serif'; g.textAlign = 'center'; g.fillText('ЧЕКПОИНТ  •  +ВРЕМЯ', w / 2, 36); }));
  const gateBanner = keep(new THREE.MeshBasicMaterial({ map: gateTex })), pillarG = keep(new THREE.BoxGeometry(1.2, 9, 1.2)), beamG = keep(new THREE.BoxGeometry(WALL * 2 + 2, 1.8, 1)), banG = keep(new THREE.PlaneGeometry(WALL * 2, 1.4));
  const chk = keep(canvasTex(128, 32, (g) => { for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#fff'; g.fillRect(x * 8, y * 8, 8, 8); } }));
  const chkMat = keep(new THREE.MeshLambertMaterial({ map: chk })), lineG = keep(new THREE.PlaneGeometry(HALF * 2, 2.4));
  function gate(z) {
    const g = new THREE.Group();
    for (const s of [-1, 1]) { const p = new THREE.Mesh(pillarG, gateMat2); p.position.set(s * (WALL + 0.8), 4.5, 0); p.castShadow = true; g.add(p); }
    const beam = new THREE.Mesh(beamG, gateMat); beam.position.y = 9; g.add(beam);
    for (const s of [1, -1]) { const bn = new THREE.Mesh(banG, gateBanner); bn.position.set(0, 9, -0.51 * s); if (s > 0) bn.rotation.y = Math.PI; g.add(bn); }
    const ln = new THREE.Mesh(lineG, chkMat); ln.rotation.x = -Math.PI / 2; ln.position.y = 0.1; g.add(ln);
    g.position.set(fx(z), 0, z); g.rotation.y = Math.atan(fd(z)); return g;
  }
  function updateChunks(z) {
    const c0 = Math.floor((z - BEHIND) / CH), c1 = Math.floor((z + AHEAD) / CH);
    for (const [ci, c] of chunks) if (ci < c0 || ci > c1) { root.remove(c.g); c.g.traverse(o => { if (o.userData.lib) o.dispose(); }); c.geos.forEach(g => g.dispose()); chunks.delete(ci); }
    let built = 0;
    for (let ci = c0; ci <= c1; ci++) if (!chunks.has(ci) && (built++ < 2 || !started)) buildChunk(ci);
  }

  // ---------- игрок ----------
  const st = opts.stats || { v: 1, a: 1, t: 1 };
  const meMesh = makeKart(opts.model, opts.colorHex, opts.helmetHex); root.add(meMesh);
  const me = { mesh: meMesh, name: 'Ты', color: opts.colorHex, x: fx(0) + LANES[1], z: 0, h: Math.atan(fd(0)), vx: 0, vz: 0, fv: 0, steer: 0, wheelRot: 0, inp: null, skid: false, off: false, hop: 0, st };
  const cars = [me];

  // ---------- трафик ----------
  const traffic = [];
  function spawnCar(zMin, zMax, lane = (Math.random() * 4) | 0) {
    const z = rnd(zMin, zMax);
    if (closedAt(lane, z, 40)) return false;
    if (traffic.some(c => c.lane === lane && Math.abs(c.z - z) < 20) || traffic.some(c => Math.abs(c.x - LANES[lane]) < LANE * 0.7 && Math.abs(c.z - z) < 20)) return false;
    const n = pick(TRAFFIC), m = SRC['car-kit/' + n].clone(true); m.scale.setScalar(KART_SCALE);
    const wheels = []; m.traverse(o => { if (o.name && o.name.startsWith('wheel')) wheels.push(o); });
    root.add(m);
    const v = [14, 18, 22, 26][lane] + rnd(-2, 2) + Math.min(8, dist / 700);
    traffic.push({ m, n, lane, tl: lane, x: LANES[lane], z, v, v0: v, ...BOX[n], wheels, wr: 0, rel: z - me.z, hit: false, near: false });
    return true;
  }
  function updateTraffic(dt) {
    const want = Math.min(28, 9 + dist / 220);
    let tries = 0; while (traffic.length < want && tries++ < 4) spawnCar(me.z + 300, me.z + 440);
    for (let i = traffic.length - 1; i >= 0; i--) {
      const c = traffic[i];
      // не въезжать в того, кто впереди в той же полосе
      let lim = c.v0;
      for (const o of traffic) if (o !== c && o.z > c.z && o.z - c.z < 16 + c.hl + o.hl && Math.abs(o.x - c.x) < LANE * 0.8) lim = Math.min(lim, o.v - 1);
      c.v += clamp(lim - c.v, -12 * dt, 4 * dt);
      // ремонт впереди — уходим из полосы
      const wz = closedAt(c.tl, c.z + 70, 70);
      if (wz) c.tl = wz.lane === 0 ? 1 : 2;
      // смена полосы
      else if (c.tl === c.lane && Math.random() < 0.035 * dt * (1 + dist / 4000)) {
        const tl = c.lane + (Math.random() < 0.5 ? -1 : 1);
        if (tl >= 0 && tl < 4 && !closedAt(tl, c.z + 60, 80) && !traffic.some(o => o !== c && (o.lane === tl || o.tl === tl) && Math.abs(o.z - c.z) < 16)) c.tl = tl;
      }
      const tx = LANES[c.tl], dx = tx - c.x;
      c.x += clamp(dx, -2 * dt, 2 * dt); if (Math.abs(dx) < 0.05) c.lane = c.tl;
      c.z += c.v * dt; c.wr += c.v * dt / 0.5;
      const rel = c.z - me.z;
      // «впритирку»: обогнали машину вплотную и не задели
      if (state === 'race' && c.rel > 0 && rel <= 0 && !c.hit) {
        const gap = Math.abs((me.x - fx(me.z)) - c.x) - c.hw - 0.95;
        if (gap < 1.4 && me.fv > 18) nearMiss(gap);
      }
      c.rel = rel;
      if (rel < -BEHIND || rel > AHEAD + 60) { root.remove(c.m); traffic.splice(i, 1); }
    }
  }
  function syncTraffic() {
    for (const c of traffic) {
      if (c.spin) { c.sy = (c.sy || 0) + c.spin * 0.016; c.spin *= 0.97; if (Math.abs(c.spin) < 0.05) c.spin = 0; }
      const yaw = Math.atan(fd(c.z)) + clamp((LANES[c.tl] - c.x) * 0.08, -0.12, 0.12) + (c.sy || 0);
      c.m.position.set(fx(c.z) + c.x, 0, c.z); c.m.rotation.set(0, yaw, 0);
      for (const w of c.wheels) w.rotation.x = c.wr;
    }
  }

  // ---------- монетки ----------
  const coins = [];
  function spawnCoins(z) {
    const lane = (Math.random() * 4) | 0, n = 5 + ((Math.random() * 4) | 0);
    for (let k = 0; k < n; k++) { const m = SRC['toy-car-kit/item-coin-gold'].clone(true); m.scale.setScalar(ITEM['item-coin-gold'].k); root.add(m); coins.push({ m, x: LANES[lane], z: z + k * 6 }); }
  }
  let nextCoins = 180;

  // ---------- дорожные работы: крайняя полоса закрыта конусами ----------
  const works = [], cones = [];
  let nextWorks = 700;
  function closedAt(lane, z, pad = 0) { for (const w of works) if (w.lane === lane && z > w.z0 - pad && z < w.z1 + 10) return w; return null; }
  function spawnWorks(z0) {
    const lane = Math.random() < 0.5 ? 0 : 3, len = rnd(70, 130), z1 = z0 + len, side = lane === 0 ? 1 : -1;
    const outer = LANES[lane] - side * LANE * 0.45, inner = LANES[lane] + side * LANE * 0.5;
    works.push({ lane, z0, z1 });
    const put = (x, z) => { const m = SRC['toy-car-kit/item-cone'].clone(true); m.scale.setScalar(ITEM['item-cone'].k); root.add(m); cones.push({ m, x, z, y: ITEM['item-cone'].y0, vy: 0, vx: 0, vz: 0, r: 0, hit: false, life: 2 }); };
    for (let k = 0; k <= 5; k++) put(outer + (inner - outer) * k / 5, z0 - 26 + k * 26 / 5);
    for (let z = z0 + 6; z <= z1; z += 7) put(inner, z);
    for (let z = z0 + 12; z < z1 - 6; z += 22) put(LANES[lane], z);
  }

  // ---------- бонусы: коробки-сюрпризы ----------
  const boxes = [];
  let nextBox = 380, nitroT = 0, magT = 0, shieldOn = false, shieldT = 0;
  const BONUS = [['nitro', 30], ['shield', 25], ['magnet', 25], ['clock', 20]];
  const shieldMat = keep(new THREE.MeshBasicMaterial({ color: '#5fd0ff', transparent: true, opacity: 0.22, depthWrite: false }));
  const shield = new THREE.Mesh(keep(new THREE.SphereGeometry(2.7, 24, 16)), shieldMat); shield.visible = false; root.add(shield);
  function spawnBox(z) {
    let lane = (Math.random() * 4) | 0; if (closedAt(lane, z, 30)) lane = lane === 0 ? 1 : 2;
    const m = SRC['toy-car-kit/item-box'].clone(true); m.scale.setScalar(ITEM['item-box'].k); root.add(m); boxes.push({ m, x: LANES[lane], z });
  }
  function giveBonus(force) {
    let r = Math.random() * 100, id = 'clock'; for (const [b, w] of BONUS) { if ((r -= w) < 0) { id = b; break; } }
    if (force) id = force;
    if (id === 'shield' && shieldOn) id = 'nitro';
    if (id === 'nitro') { nitroT = 3.5; ui.flash('🚀 Нитро! Тарань машины'); Sound.boost(); }
    else if (id === 'shield') { shieldOn = true; shieldT = 25; ui.flash('🛡️ Щит — одна авария не в счёт'); Sound.blip(520, 0.25, 'triangle', 0.25); }
    else if (id === 'magnet') { magT = 9; ui.flash('🧲 Магнит для монет'); Sound.blip(980, 0.2, 'triangle', 0.22); }
    else { time += 6; ui.flash('⏱️ +6 секунд'); Sound.blip(1200, 0.15, 'square', 0.2); }
  }
  function ram(c) {
    c.hit = true; c.spin = (Math.random() < 0.5 ? -1 : 1) * rnd(4, 7); c.v = Math.max(c.v, me.fv * 0.85);
    const pts = 150; bonus += pts; ui.flash('💥 Таран! +' + pts); ui.shake(0.5); Sound.thud();
    crashFx(fx(me.z) + (me.x - fx(me.z) + c.x) / 2, (me.z + c.z) / 2);
  }

  // ---------- обломки ----------
  const debris = [];
  function crashFx(x, z) {
    for (let k = 0; k < 5; k++) {
      const m = SRC['car-kit/' + pick(DEBRIS)].clone(true); m.scale.setScalar(KART_SCALE * 0.9); root.add(m);
      debris.push({ m, x, y: 1, z, vx: rnd(-6, 6), vy: rnd(5, 10), vz: me.fv * 0.4 + rnd(-3, 6), r: rnd(-8, 8), life: 2.4 });
    }
  }

  // ---------- состояние ----------
  let state = 'grid', countT = 0, lastBig = '', time = 40, dist = 0, bonus = 0, nCoins = 0, hearts = 3, inv = 0, combo = 0, comboT = 0, nextCP = CP, cpN = 0, endT = 0, started = false, best = 0;
  function nearMiss(gap) {
    combo = comboT > 0 ? Math.min(10, combo + 1) : 1; comboT = 4;
    const pts = (gap < 0.5 ? 80 : 50) * combo; bonus += pts;
    ui.flash((gap < 0.5 ? 'Впритирку!!' : 'Впритирку!') + ' +' + pts + (combo > 1 ? '  · комбо ×' + combo : ''));
    Sound.blip(660 + combo * 60, 0.08, 'square', 0.18);
  }
  function crash(c) {
    if (shieldOn) { shieldOn = false; inv = 1.2; c.hit = true; c.spin = (Math.random() < 0.5 ? -1 : 1) * rnd(2, 4); me.fv *= 0.8; ui.flash('🛡️ Щит спас!'); Sound.blip(300, 0.3, 'triangle', 0.3); ui.shake(0.6); return; }
    c.hit = true; hearts--; inv = 2; combo = 0; comboT = 0; me.fv *= 0.55; c.spin = (Math.random() < 0.5 ? -1 : 1) * rnd(2, 4);
    crashFx(fx(me.z) + (me.x - fx(me.z) + c.x) / 2, (me.z + c.z) / 2);
    Sound.thud(); Sound.blip(90, 0.35, 'sawtooth', 0.35); ui.shake(1);
    if (hearts <= 0) finish('crash');
    else ui.flash('Авария! ' + '❤'.repeat(hearts) + ' осталось');
  }
  function finish(reason) {
    if (state !== 'race') return;
    state = 'done'; endT = 0;
    ui.big(reason === 'time' ? 'ВРЕМЯ ВЫШЛО' : 'КОНЕЦ', 2.4);
    Sound.fanfare(false);
    setTimeout(() => { if (!disposed) ui.finished({ reason, dist: Math.floor(dist), score: score(), coins: nCoins, cp: cpN }); }, 2400);
  }
  const score = () => Math.floor(dist) + bonus + nCoins * 10;
  const cpBonus = k => Math.max(24, 34 - k * 1.2);

  let idleT = 0;
  function idle(dt) {
    idleT -= dt;
    if (idleT <= 0 && traffic.length < 14) { idleT = rnd(0.6, 1.6); spawnCar(me.z - 90, me.z - 60, pick([0, 2, 3])); }
    for (let i = traffic.length - 1; i >= 0; i--) { const c = traffic[i]; c.z += c.v * dt; c.wr += c.v * dt / 0.5; if (c.z - me.z > AHEAD) { root.remove(c.m); traffic.splice(i, 1); } }
  }
  function start() {
    for (const c of traffic) root.remove(c.m); traffic.length = 0;
    state = 'count'; countT = 3.6; lastBig = ''; started = false;
    updateChunks(0); started = true;
    for (let i = 0; i < 9; i++) spawnCar(40, 420);
  }

  // автопилот для тестов: самая свободная полоса впереди
  let autoLane = 1;
  function auto() {
    const ml = me.x - fx(me.z), free = LANES.map((lx, k) => { let d = 200; for (const c of traffic) { const dz = c.z - me.z; if (dz > -4 && Math.abs(c.x - lx) < LANE * 0.9) d = Math.min(d, dz - (me.fv - c.v) * 0.3); } for (const w of works) if (w.lane === k && w.z1 > me.z - 2) d = Math.min(d, w.z0 - 28 - me.z); return d - Math.abs(k - autoLane) * 6; });
    autoLane = free.indexOf(Math.max(...free));
    const tx = LANES[autoLane], want = Math.atan(fd(me.z)) + clamp((tx - ml) * 0.09, -0.35, 0.35), dh = want - me.h;
    return { steer: clamp(dh * 6, -1, 1), thr: free[autoLane] > 25 ? 1 : 0, brk: free[autoLane] < 12 ? 1 : 0, hand: false };
  }
  function update(dt, playerInput) {
    if (state === 'count') {
      countT -= dt; const n = Math.ceil(countT);
      if (n <= 3) { const txt = n > 0 ? String(n) : 'ВПЕРЁД!'; if (txt !== lastBig) { lastBig = txt; ui.big(txt, n > 0 ? 0.9 : 0.8); Sound.blip(n > 0 ? 440 : 880, n > 0 ? 0.15 : 0.35); } }
      if (countT <= 0) state = 'race';
    }
    const racing = state === 'race' || state === 'done';
    const inp = !racing ? { steer: 0, thr: 0, brk: 0, hand: false } : state === 'done' ? { steer: 0, thr: 0, brk: 1, hand: false } : me.ai ? auto() : playerInput();
    me.inp = inp;
    // --- физика карта (аркадная: сцепление полное, на прямой — лёгкое выравнивание по дороге) ---
    const sp01 = clamp(Math.abs(me.fv) / MAXV, 0, 1.3);
    me.steer += (inp.steer - me.steer) * Math.min(1, dt * 10);
    const roadH = Math.atan(fd(me.z));
    me.h += me.steer * 2.1 * st.t * clamp(Math.abs(me.fv) / 7, 0, 1) * (1 - 0.42 * Math.min(1, sp01)) * dt;
    if (Math.abs(me.steer) < 0.15) me.h += (roadH - me.h) * Math.min(1, 1.2 * dt);
    me.h = roadH + clamp(me.h - roadH, -0.9, 0.9);
    const lat = me.x - fx(me.z), off = Math.abs(lat) > HALF + 0.6;
    const vmax = MAXV * st.v * (off ? 0.75 : 1) * (nitroT > 0 ? 1.3 : 1);
    if (nitroT > 0 && racing) me.fv = Math.min(vmax, me.fv + 26 * dt);
    me.nitro = nitroT > 0;
    if (inp.thr && me.fv < vmax) me.fv += (ACC * st.a * (1 - Math.max(0, me.fv) / (vmax * 1.08)) + 2) * dt;
    if (inp.brk) me.fv = Math.max(0, me.fv - BRK * dt);
    if (inp.hand) me.fv = Math.max(0, me.fv - 16 * dt);
    if (!inp.thr && !inp.brk) me.fv = Math.max(0, me.fv - (4 + me.fv * 0.03) * dt);
    if (me.fv > vmax) me.fv -= (me.fv - vmax) * 2.2 * dt;
    me.vx = Math.sin(me.h) * me.fv; me.vz = Math.cos(me.h) * me.fv;
    me.x += me.vx * dt; me.z += me.vz * dt; me.off = off;
    // отбойники
    const lat2 = me.x - fx(me.z);
    if (Math.abs(lat2) > WALL - 1.3) {
      const s = Math.sign(lat2); me.x = fx(me.z) + s * (WALL - 1.3);
      const into = Math.sin(me.h - roadH) * s;
      if (into > 0) { me.h = roadH - s * 0.05; if (me.fv > 12 && into > 0.12) { Sound.thud(); ui.shake(0.4); } me.fv *= 1 - Math.min(0.5, into * 0.9); }
    }
    if (racing) {
      dist = Math.max(dist, me.z);
      inv = Math.max(0, inv - dt); comboT = Math.max(0, comboT - dt); if (comboT === 0) combo = 0;
      if (state === 'race') {
        time -= dt;
        if (dist >= nextCP) { cpN++; const b = Math.round(cpBonus(cpN)); time += b; nextCP += CP; ui.flash('Чекпоинт ' + cpN + '! +' + b + ' с'); Sound.fanfare(true); }
        if (time <= 0) { time = 0; finish('time'); }
      }
      updateTraffic(dt);
      // столкновения с машинами (в координатах дороги)
      const ml = me.x - fx(me.z);
      for (const c of traffic) {
        const dx = ml - c.x, dz = me.z - c.z, ox = c.hw + 0.95 - Math.abs(dx), oz = c.hl + 1.25 - Math.abs(dz);
        if (ox > 0 && oz > 0) {
          if (ox < oz) { me.x += Math.sign(dx || 1) * ox; me.h += Math.sign(dx || 1) * 0.15; }
          else if (dz < 0) { me.z -= oz; me.fv = Math.min(me.fv, c.v * 0.55); } else { me.z += oz; c.v *= 0.7; }
          if (nitroT > 0 && state === 'race' && !c.hit) ram(c);
          else if (inv <= 0 && state === 'race' && !c.hit) crash(c); else if (!c.hit) c.hit = true;
        }
      }
      // монетки
      if (dist > nextCoins) { spawnCoins(me.z + 260); nextCoins += rnd(170, 300); }
      nitroT = Math.max(0, nitroT - dt); magT = Math.max(0, magT - dt);
      if (shieldOn && (shieldT -= dt) <= 0) shieldOn = false;
      for (let i = coins.length - 1; i >= 0; i--) {
        const c = coins[i];
        if (magT > 0 && c.z - me.z < 45 && c.z - me.z > -2 && Math.abs(ml - c.x) < 16) { c.x += (ml - c.x) * Math.min(1, 6 * dt); if (c.z - me.z < 12) c.z += (me.z - c.z) * Math.min(1, 8 * dt); }
        if (Math.abs(ml - c.x) < 1.8 && Math.abs(me.z - c.z) < 2 && state === 'race') { nCoins++; Sound.blip(1320, 0.06, 'square', 0.15); root.remove(c.m); coins.splice(i, 1); continue; }
        if (c.z < me.z - BEHIND) { root.remove(c.m); coins.splice(i, 1); }
      }
      // коробки
      if (dist > nextBox) { spawnBox(me.z + 280); nextBox += rnd(420, 650); }
      for (let i = boxes.length - 1; i >= 0; i--) {
        const b = boxes[i];
        if (Math.abs(ml - b.x) < 2 && Math.abs(me.z - b.z) < 2.2 && state === 'race') { giveBonus(); root.remove(b.m); boxes.splice(i, 1); continue; }
        if (b.z < me.z - BEHIND) { root.remove(b.m); boxes.splice(i, 1); }
      }
      // ремонт дороги
      if (dist > nextWorks) { spawnWorks(me.z + 380); nextWorks += rnd(900, 1400); }
      for (let i = works.length - 1; i >= 0; i--) if (works[i].z1 < me.z - BEHIND) works.splice(i, 1);
      for (let i = cones.length - 1; i >= 0; i--) {
        const c = cones[i];
        if (!c.hit && Math.abs(ml - c.x) < 1.4 && Math.abs(me.z - c.z) < 1.7) {
          c.hit = true; c.vy = rnd(6, 9); c.vz = me.fv * 0.7; c.vx = rnd(-4, 4); c.r = rnd(-10, 10);
          if (nitroT <= 0) { me.fv *= 0.82; ui.shake(0.25); } Sound.blip(180, 0.08, 'square', 0.2); combo = 0; comboT = 0;
        }
        if (c.hit) { c.life -= dt; c.vy -= 22 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; if (c.y < ITEM['item-cone'].y0) { c.y = ITEM['item-cone'].y0; c.vy *= -0.3; c.vz *= 0.6; c.vx *= 0.6; } }
        if ((c.hit && c.life <= 0) || c.z < me.z - BEHIND) { root.remove(c.m); cones.splice(i, 1); }
      }
      if (state === 'done') endT += dt;
    }
    for (let i = debris.length - 1; i >= 0; i--) {
      const d = debris[i]; d.life -= dt; d.vy -= 22 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      if (d.y < 0.2) { d.y = 0.2; d.vy *= -0.35; d.vx *= 0.7; d.vz *= 0.7; }
      if (d.life <= 0) { root.remove(d.m); debris.splice(i, 1); }
    }
  }

  function sync(dt, now) {
    const m = me.mesh, u = m.userData;
    m.position.set(me.x, 0, me.z); m.rotation.set(0, me.h, 0);
    m.rotateZ(clamp(-me.steer * me.fv / MAXV * 0.07, -0.08, 0.08));
    me.wheelRot += me.fv * dt / 0.42;
    for (const w of u.wheels) w.rotation.x = me.wheelRot;
    for (const f of u.front) f.rotation.y = me.steer * 0.5;
    if (u.flag) { const a = Math.min(1, me.fv / 20); u.flag.rotation.x = -0.25 * a + Math.sin(now / 70) * 0.06 * a; }
    m.visible = inv <= 0 || Math.floor(now / 90) % 2 === 0;
    syncTraffic();
    for (const b of boxes) { b.m.position.set(fx(b.z) + b.x, 1.5 - ITEM['item-box'].cy + Math.sin(now / 250 + b.z) * 0.2, b.z); b.m.rotation.set(0.3, now / 400 + b.z, 0.2); }
    for (const c of cones) { c.m.position.set(fx(c.z) + c.x, c.y, c.z); if (c.hit) { c.m.rotation.x += c.r * dt; c.m.rotation.z += c.r * 0.6 * dt; } }
    shield.visible = shieldOn; if (shieldOn) { shield.position.set(me.x, 1.1, me.z); shieldMat.opacity = 0.16 + 0.08 * Math.sin(now / 120) + (shieldT < 4 && Math.floor(now / 150) % 2 ? -0.1 : 0); }
    for (const c of coins) { c.m.position.set(fx(c.z) + c.x, 1.2 - ITEM['item-coin-gold'].cy + Math.sin(now / 300 + c.z) * 0.15, c.z); c.m.rotation.y = now / 300 + c.z; }
    for (const d of debris) { d.m.position.set(d.x, d.y, d.z); d.m.rotation.x += d.r * dt; d.m.rotation.z += d.r * 0.7 * dt; }
  }

  // ---------- окружение: смена местности ----------
  const ca = new THREE.Color(), cb = new THREE.Color();
  const mix = (k, t) => { const A = THEMES[envA][k], B = THEMES[envB][k]; return ca.set(A).lerp(cb.set(B), t); };
  let envA = 'forest', envB = 'forest', envT = 0;
  function world_update(dt, camPos) {
    sky.position.copy(camPos); mtn.position.set(camPos.x, 0, camPos.z);
    ground.position.set(Math.round(camPos.x / 32) * 32, -0.02, Math.round(camPos.z / 32) * 32);
    updateChunks(me.z);
    const z = me.z, zi = Math.floor(Math.max(0, z) / ZONE), f = (Math.max(0, z) - zi * ZONE) / ZONE;
    envA = BIOMES[zi % 3]; envB = BIOMES[(zi + 1) % 3]; envT = smooth(0.88, 1, f);
    // земля следует за местностью у игрока (переход совпадает с куском, где начинается новая зона)
    groundMat.color.set(new THREE.Color(THEMES[envA].ground[0]).lerp(new THREE.Color(THEMES[envB].ground[0]), envT));
    mtnMat.color.set(new THREE.Color(THEMES[envA].rock).lerp(new THREE.Color(THEMES[envB].rock), envT)).lerp(new THREE.Color(THEMES[envA].fog), 0.35);
    skyMat.uniforms.top.value.copy(mix('skyTop', envT)); skyMat.uniforms.hor.value.copy(mix('skyHor', envT));
    if (env.scene.fog) env.scene.fog.color.copy(mix('fog', envT));
    env.scene.background.copy(mix('skyHor', envT));
    env.hemi.color.set(new THREE.Color(THEMES[envA].hemi[0]).lerp(new THREE.Color(THEMES[envB].hemi[0]), envT));
    env.hemi.groundColor.set(new THREE.Color(THEMES[envA].hemi[1]).lerp(new THREE.Color(THEMES[envB].hemi[1]), envT));
    env.sun.intensity = THEMES[envA].sun[1] * (1 - envT) + THEMES[envB].sun[1] * envT;
  }

  let disposed = false;
  function dispose() {
    disposed = true; scene.remove(root);
    for (const [, c] of chunks) { c.g.traverse(o => { if (o.userData.lib) o.dispose(); }); c.geos.forEach(g => g.dispose()); }
    chunks.clear();
    disposeKart(meMesh);
    for (const o of own) { if (o.dispose) o.dispose(); }
  }
  const world = { group: new THREE.Group(), update: world_update, dispose() {}, setLights() {}, theme: THEMES.forest, skyRadius: 820 };
  return {
    isEndless: true, debug: { root, bonus: giveBonus, works: z => spawnWorks(me.z + z), box: z => spawnBox(me.z + z) }, me, cars, NC: 1, LAPS: 1, world, start, update, sync, dispose, idle,
    standings: () => [me], results: () => null,
    get state() { return state; }, set state(v) { state = v; }, get raceT() { return 0; },
    hud: () => ({ time, next: Math.max(0, Math.ceil(nextCP - dist)), dist: Math.floor(dist), score: score(), hearts, coins: nCoins, nitro: nitroT, mag: magT, shield: shieldOn ? shieldT : 0, combo: comboT > 0 ? combo : 0, cp: cpN, biome: biomeAt(me.z), kmh: Math.round(me.fv * 3.6) })
  };
}
