// Общий движок двух тестовых заездов: трасса, машины, физика, боты, гонка, интерфейс.
import * as THREE from 'three';
import { GLTFLoader } from './lib/addons/loaders/GLTFLoader.js';

// ================== Настройки ==================
const TRACK_PTS = [[0,60],[0,-80],[10,-170],[60,-215],[130,-215],[175,-175],[170,-115],[135,-80],[150,-35],[215,-20],[265,20],[270,95],[235,150],[165,160],[120,120],[75,125],[60,195],[-10,240],[-95,232],[-145,190],[-135,135],[-95,118],[-45,128],[-10,110]];
const W = 14;              // ширина дороги
const HALF = W / 2;
const WALL = HALF + 7.5;   // где стоят шины-отбойники
const LAPS = 3;
const CAR_R = 1.35;        // радиус карта для столкновений
const KARTS = [
  { id: 'oobi', name: 'Ооби', color: '#8b62e8' },
  { id: 'oodi', name: 'Ооди', color: '#ee5f93' },
  { id: 'ooli', name: 'Ооли', color: '#f2a531' },
  { id: 'oopi', name: 'Ооп', color: '#2fb59a' },
  { id: 'oozi', name: 'Оози', color: '#9b6a4f' }
];
const NC = KARTS.length;
const KART_SCALE = 3.1;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
const rnd = (a, b) => a + Math.random() * (b - a);
const $ = id => document.getElementById(id);

// ================== Трасса ==================
function buildTrack() {
  const curve = new THREE.CatmullRomCurve3(TRACK_PTS.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal');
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
  return T;
}
// ближайшая точка трассы (ищем около подсказки)
function nearest(T, x, z, hint, win = 30) {
  let best = hint, bd = 1e18;
  const from = hint < 0 ? 0 : hint - win, to = hint < 0 ? T.N : hint + win;
  for (let k = from; k < to; k++) {
    const i = ((k % T.N) + T.N) % T.N, dx = x - T.x[i], dz = z - T.z[i], d = dx * dx + dz * dz;
    if (d < bd) { bd = d; best = i; }
  }
  const lat = (x - T.x[best]) * T.nx[best] + (z - T.z[best]) * T.nz[best];
  return { i: best, lat };
}

// ================== Текстуры ==================
function canvasTex(w, h, draw, rep) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
}
const grassTex = () => canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#5aa845'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(40,110,40,.35)' : 'rgba(140,200,90,.3)'; g.fillRect(Math.random() * w, Math.random() * h, 2, 2 + Math.random() * 3); }
}, true);
const roadTex = () => canvasTex(128, 256, (g, w, h) => {
  g.fillStyle = '#4a4d55'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 1800; i++) { const v = 60 + Math.random() * 40 | 0; g.fillStyle = `rgba(${v},${v},${v + 6},.5)`; g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5); }
  g.fillStyle = 'rgba(255,255,255,.75)'; g.fillRect(w / 2 - 2, 0, 4, h * 0.5);  // пунктир по центру
}, true);
const checkTex = () => canvasTex(128, 32, (g, w, h) => {
  for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#fff'; g.fillRect(x * 8, y * 8, 8, 8); }
});

// ================== Мир ==================
function buildWorld(scene, T) {
  // земля
  const gt = grassTex(); gt.repeat.set(120, 120);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), new THREE.MeshLambertMaterial({ map: gt, polygonOffset: true, polygonOffsetFactor: 6, polygonOffsetUnits: 6 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(65, 0, 10); ground.receiveShadow = true; scene.add(ground);

  // лента вдоль трассы
  function ribbon(off0, off1, y, mat, vRep, colorFn) {
    const pos = [], uv = [], col = [], idx = [];
    for (let k = 0; k <= T.N; k++) {
      const i = k % T.N;
      for (const o of [off0, off1]) { pos.push(T.x[i] + T.nx[i] * o, y, T.z[i] + T.nz[i] * o); uv.push(o === off0 ? 0 : 1, k * T.step / vRep); if (colorFn) { const c = colorFn(k); col.push(c.r, c.g, c.b); } }
      if (k < T.N) { const a = k * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    if (colorFn) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; scene.add(m); return m;
  }
  const rt = roadTex();
  ribbon(-HALF - 3.5, HALF + 3.5, 0.04, new THREE.MeshLambertMaterial({ color: '#c9b48a' }), 1);           // обочина-песок
  ribbon(-HALF, HALF, 0.08, new THREE.MeshLambertMaterial({ map: rt }), 8);                                 // асфальт
  const red = new THREE.Color('#d8322a'), wht = new THREE.Color('#f4f4f4');
  const kerbMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const kc = k => (Math.floor(k / 2) % 2 ? red : wht);
  ribbon(HALF - 0.2, HALF + 1.1, 0.11, kerbMat, 1, kc);
  ribbon(-HALF - 1.1, -HALF + 0.2, 0.11, kerbMat, 1, kc);

  // старт-финиш
  const sl = new THREE.Mesh(new THREE.PlaneGeometry(W, 2.4), new THREE.MeshLambertMaterial({ map: checkTex() }));
  sl.rotation.x = -Math.PI / 2;
  sl.position.set(T.x[0], 0.13, T.z[0]); sl.rotation.order = 'YXZ'; sl.rotation.y = Math.atan2(T.tx[0], T.tz[0]); scene.add(sl);
  // арка над стартом
  const archMat = new THREE.MeshLambertMaterial({ color: '#2b2f3a' });
  const h0 = Math.atan2(T.tx[0], T.tz[0]);
  const arch = new THREE.Group();
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.8, 7, 0.8), archMat); p.position.set(s * (HALF + 2), 3.5, 0); p.castShadow = true; arch.add(p); }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(W + 5, 1.6, 0.9), archMat); beam.position.y = 7.4; beam.castShadow = true; arch.add(beam);
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(W + 4, 1.2), new THREE.MeshBasicMaterial({ map: canvasTex(512, 48, (g, w, h) => { g.fillStyle = '#ffcf33'; g.fillRect(0, 0, w, h); g.fillStyle = '#1b1f2a'; g.font = 'bold 34px Rubik, sans-serif'; g.textAlign = 'center'; g.fillText('СТАРТ  •  ФИНИШ', w / 2, 36); }), side: THREE.DoubleSide }));
  banner.position.set(0, 7.4, 0.5); arch.add(banner);
  arch.position.set(T.x[0], 0, T.z[0]); arch.rotation.y = h0; scene.add(arch);

  // шины-отбойники по обе стороны
  const tyreGeo = new THREE.CylinderGeometry(0.75, 0.75, 1.1, 10);
  const nT = Math.floor(T.N / 0.7) * 2 + 4;
  const tyres = new THREE.InstancedMesh(tyreGeo, new THREE.MeshLambertMaterial({ color: '#ffffff' }), nT);
  const m4 = new THREE.Matrix4(), cA = new THREE.Color('#222'), cB = new THREE.Color('#e33');
  let n = 0;
  for (let k = 0; k < T.N && n < nT - 1; k += 0.7) {
    const i = Math.floor(k);
    for (const s of [-1, 1]) {
      const o = s * (WALL + 0.6);
      m4.makeTranslation(T.x[i] + T.nx[i] * o, 0.55, T.z[i] + T.nz[i] * o); tyres.setMatrixAt(n, m4);
      tyres.setColorAt(n, (Math.floor(k / 5) % 2) ? cB : cA); n++;
    }
  }
  tyres.count = n; tyres.castShadow = true; scene.add(tyres);

  // деревья
  const trunkGeo = new THREE.CylinderGeometry(0.35, 0.5, 2.2, 6); trunkGeo.translate(0, 1.1, 0);
  const leafGeo = new THREE.ConeGeometry(2.4, 5.5, 7); leafGeo.translate(0, 4.6, 0);
  const NT = 900;
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshLambertMaterial({ color: '#7a4f2c' }), NT);
  const leaves = new THREE.InstancedMesh(leafGeo, new THREE.MeshLambertMaterial({ color: '#ffffff' }), NT);
  const greens = ['#2f7d3b', '#3c9147', '#256b33', '#4aa14f'].map(c => new THREE.Color(c));
  let t = 0, tries = 0;
  while (t < NT && tries < 20000) {
    tries++;
    const near = Math.random() < 0.55;
    let x, z;
    if (near) { const i = (Math.random() * T.N) | 0, o = (Math.random() < 0.5 ? -1 : 1) * rnd(WALL + 4, WALL + 30); x = T.x[i] + T.nx[i] * o; z = T.z[i] + T.nz[i] * o; }
    else { x = rnd(-330, 470); z = rnd(-400, 420); }
    const nr = nearest(T, x, z, -1);
    if (Math.abs(nr.lat) < WALL + 4) continue;
    if (Math.hypot(x - T.x[0] - T.nx[0] * -(WALL + 14), z - T.z[0] - T.nz[0] * -(WALL + 14)) < 30) continue; // место для трибуны
    const s = rnd(0.7, 1.35);
    m4.makeRotationY(rnd(0, 6.28)); m4.scale(new THREE.Vector3(s, s, s)); m4.setPosition(x, 0, z);
    trunks.setMatrixAt(t, m4); leaves.setMatrixAt(t, m4); leaves.setColorAt(t, greens[t % 4]); t++;
  }
  trunks.count = leaves.count = t; trunks.castShadow = leaves.castShadow = true; scene.add(trunks, leaves);

  // горы по кругу — чтобы горизонт не был пустым
  const mtnGeo = new THREE.ConeGeometry(1, 1, 5);
  const mtns = new THREE.InstancedMesh(mtnGeo, new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true }), 46);
  const mc = ['#7d9a6a', '#6e8c62', '#8aa57a', '#93a9a0'].map(c => new THREE.Color(c));
  for (let k = 0; k < 46; k++) {
    const a = k / 46 * Math.PI * 2 + rnd(-0.05, 0.05), r = rnd(620, 720), hgt = rnd(60, 150), wd = rnd(90, 160);
    m4.makeScale(wd, hgt, wd); m4.setPosition(65 + Math.cos(a) * r, hgt / 2 - 5, 10 + Math.sin(a) * r);
    mtns.setMatrixAt(k, m4); mtns.setColorAt(k, mc[k % 4]);
  }
  scene.add(mtns);

  // трибуна слева от старта
  const stand = new THREE.Group();
  const seatCols = ['#3d6fd1', '#e8402a', '#f2b705'];
  for (let r = 0; r < 5; r++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(34, 1, 2.2), new THREE.MeshLambertMaterial({ color: r % 2 ? '#9aa0ab' : '#b8bdc6' }));
    step.position.set(0, 0.5 + r, -r * 2.2); step.castShadow = step.receiveShadow = true; stand.add(step);
    // зрители — цветные кубики
    for (let k = 0; k < 14; k++) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.1, 0.8), new THREE.MeshLambertMaterial({ color: seatCols[(k + r) % 3] }));
      p.position.set(-15 + k * 2.3 + rnd(-0.4, 0.4), 1.55 + r, -r * 2.2); stand.add(p);
    }
  }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(36, 0.5, 13), new THREE.MeshLambertMaterial({ color: '#e8402a' }));
  roof.position.set(0, 9, -4.4); roof.castShadow = true; stand.add(roof);
  for (const s of [-17, 17]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.6, 9, 0.6), archMat); p.position.set(s, 4.5, -9.5); stand.add(p); }
  const so = -(WALL + 5);
  stand.position.set(T.x[6] + T.nx[6] * so, 0, T.z[6] + T.nz[6] * so);
  stand.rotation.y = h0 + Math.PI / 2;
  scene.add(stand);
}

// ================== Карт (модель Kenney Car Kit) ==================
const KART_SRC = {};
async function loadKarts() {
  const L = new GLTFLoader();
  await Promise.all(KARTS.map(k => L.loadAsync('models/car-kit/kart-' + k.id + '.glb').then(g => { KART_SRC[k.id] = g.scene; })));
}
function makeKart(id, opts = {}) {
  const g = new THREE.Group();
  const m = KART_SRC[id].clone(true);
  m.scale.setScalar(KART_SCALE);
  const wheels = [], front = [];
  let driver = null;
  const K = KARTS.find(k => k.id === id), col = new THREE.Color(K.color);
  m.traverse(o => {
    if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; }
    // корпус (сам карт, без колёс и пилота) красим в цвет гонщика
    if (o.isMesh && o.name.startsWith('kart-' + id)) { o.material = o.material.clone(); o.material.color = new THREE.Color('#ffffff').lerp(col, 0.85); }
    if (o.name && o.name.startsWith('wheel-')) { o.rotation.order = 'YXZ'; wheels.push(o); if (o.name.includes('front')) front.push(o); }
    if (o.name === 'character') driver = o;
  });
  g.add(m);
  // антенна с шариком цвета гонщика — видно издалека, кто есть кто
  if (!opts.noFlag) {
    const ant = new THREE.Group(); ant.position.set(0.62, 0.75, -1.15); g.add(ant);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.9, 5), new THREE.MeshLambertMaterial({ color: '#2a2d36' }));
    pole.position.y = 0.95; ant.add(pole);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), new THREE.MeshLambertMaterial({ color: col, emissive: col, emissiveIntensity: 0.25 }));
    ball.position.y = 1.95; ball.castShadow = true; ant.add(ball);
    g.userData.flag = ant;
  }
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 3.4), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.25, depthWrite: false }));
  sh.rotation.x = -Math.PI / 2; sh.position.y = 0.14; g.add(sh);
  Object.assign(g.userData, { wheels, front, driver, driverY: driver ? driver.position.y : 0 });
  return g;
}

// ================== Звук ==================
const Sound = {
  ctx: null, on: localStorage.getItem('race_mute') !== '1',
  init() {
    if (this.ctx) return;
    try {
      const C = new (window.AudioContext || window.webkitAudioContext)(); this.ctx = C;
      this.master = C.createGain(); this.master.gain.value = this.on ? 0.5 : 0; this.master.connect(C.destination);
      const lp = C.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.connect(this.master);
      this.eg = C.createGain(); this.eg.gain.value = 0; this.eg.connect(lp);
      this.o1 = C.createOscillator(); this.o1.type = 'sawtooth'; this.o1.connect(this.eg); this.o1.start();
      this.o2 = C.createOscillator(); this.o2.type = 'square'; const g2 = C.createGain(); g2.gain.value = 0.35; this.o2.connect(g2); g2.connect(this.eg); this.o2.start();
      const buf = C.createBuffer(1, C.sampleRate, C.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.noise = C.createBufferSource(); this.noise.buffer = buf; this.noise.loop = true;
      const bp = C.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 0.8;
      this.sg = C.createGain(); this.sg.gain.value = 0; this.noise.connect(bp); bp.connect(this.sg); this.sg.connect(this.master); this.noise.start();
    } catch (e) { this.ctx = null; }
  },
  engine(speed01, thr, skid, nitro) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, gear = (speed01 * 4.2) % 1, f = 55 + speed01 * 120 + gear * 55 + thr * 12 + (nitro ? 25 : 0);
    this.o1.frequency.setTargetAtTime(f, t, 0.05); this.o2.frequency.setTargetAtTime(f * 0.5, t, 0.05);
    this.eg.gain.setTargetAtTime(0.12 + thr * 0.1 + speed01 * 0.06, t, 0.08);
    this.sg.gain.setTargetAtTime(skid * 0.18, t, 0.05);
  },
  blip(freq, dur = 0.12, type = 'square', vol = 0.25) {
    if (!this.ctx) return;
    const C = this.ctx, o = C.createOscillator(), g = C.createGain(); o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, C.currentTime); g.gain.exponentialRampToValueAtTime(0.001, C.currentTime + dur);
    o.connect(g); g.connect(this.master); o.start(); o.stop(C.currentTime + dur);
  },
  thud() { this.blip(70, 0.18, 'sine', 0.5); },
  silence() { if (this.ctx) { const t = this.ctx.currentTime; this.eg.gain.setTargetAtTime(0, t, 0.1); this.sg.gain.setTargetAtTime(0, t, 0.05); } },
  toggle() { this.on = !this.on; localStorage.setItem('race_mute', this.on ? '0' : '1'); if (this.master) this.master.gain.value = this.on ? 0.5 : 0; }
};

// ================== Интерфейс ==================
const CSS = `
@font-face{font-family:Rubik;src:url(fonts/rubik.woff2) format('woff2');font-weight:300 900}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none}
html,body{margin:0;height:100%;overflow:hidden;background:#1b1f2a;font-family:Rubik,system-ui,sans-serif;color:#fff;touch-action:none}
canvas#gl{position:fixed;inset:0;width:100%;height:100%;display:block}
.hud{position:fixed;pointer-events:none;z-index:5}
.pill{background:rgba(20,24,34,.72);border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:6px 12px;backdrop-filter:blur(4px)}
#tl{left:10px;top:max(10px,env(safe-area-inset-top));display:flex;gap:8px;align-items:stretch}
#pos{font-size:30px;font-weight:900;line-height:1;display:flex;align-items:baseline;gap:2px}
#pos small{font-size:15px;opacity:.7;font-weight:700}
.lb{font-size:11px;opacity:.65;font-weight:700;letter-spacing:.06em;text-transform:uppercase}
.vl{font-size:18px;font-weight:800;font-variant-numeric:tabular-nums}
#tr{right:10px;top:max(10px,env(safe-area-inset-top));display:flex;gap:8px;pointer-events:auto}
.rb{width:42px;height:42px;border-radius:50%;background:rgba(20,24,34,.72);border:1px solid rgba(255,255,255,.15);color:#fff;font-size:18px;display:flex;align-items:center;justify-content:center;cursor:pointer}
#mm{right:10px;top:calc(max(10px,env(safe-area-inset-top)) + 52px);width:130px;height:130px;border-radius:14px;background:rgba(20,24,34,.55);border:1px solid rgba(255,255,255,.12)}
#spd{right:16px;bottom:calc(16px + env(safe-area-inset-bottom));text-align:right}
#spd b{font-size:46px;font-weight:900;font-style:italic;line-height:1;font-variant-numeric:tabular-nums}
#spd span{font-size:14px;opacity:.7;font-weight:700;margin-left:4px}
#nitro{width:150px;height:10px;border-radius:6px;background:rgba(255,255,255,.15);overflow:hidden;margin-top:6px;margin-left:auto}
#nitro i{display:block;height:100%;width:50%;background:linear-gradient(90deg,#29c5ff,#a46bff);border-radius:6px}
#big{left:0;right:0;top:30%;text-align:center;font-size:clamp(60px,16vw,130px);font-weight:900;font-style:italic;text-shadow:0 6px 0 rgba(0,0,0,.35);opacity:0;transition:opacity .2s}
#big.on{opacity:1}
#msg{left:0;right:0;top:20%;text-align:center;font-size:22px;font-weight:800;text-shadow:0 2px 6px rgba(0,0,0,.6);opacity:0;transition:opacity .25s}
#msg.on{opacity:1}
.ov{position:fixed;inset:0;z-index:20;display:flex;align-items:center;justify-content:center;background:rgba(15,18,26,.6);backdrop-filter:blur(3px);padding:16px}
.card{background:#232838;border:1px solid rgba(255,255,255,.1);border-radius:22px;padding:22px;max-width:420px;width:100%;box-shadow:0 20px 50px rgba(0,0,0,.45)}
.card h1{margin:0 0 4px;font-size:30px;font-weight:900;font-style:italic}
.card h2{margin:0 0 14px;font-size:14px;opacity:.6;font-weight:600}
.btn{display:block;width:100%;border:0;border-radius:14px;padding:14px;font:800 18px Rubik,sans-serif;color:#1b1f2a;background:#ffcf33;cursor:pointer;margin-top:10px;text-align:center;text-decoration:none}
.btn.alt{background:rgba(255,255,255,.1);color:#fff}
.keys{font-size:14px;line-height:1.7;opacity:.85}
.keys b{display:inline-block;min-width:26px;padding:0 6px;border-radius:6px;background:rgba(255,255,255,.12);text-align:center;margin-right:2px}
.kp{display:flex;gap:6px;margin-top:6px}
.kp button{flex:1;border:2px solid transparent;border-radius:12px;background:rgba(255,255,255,.07);padding:4px 2px;cursor:pointer;color:#fff;font:700 11px Rubik,sans-serif;display:flex;flex-direction:column;align-items:center;gap:2px}
.kp button.on{border-color:#ffcf33;background:rgba(255,207,51,.15)}
.kp img{width:100%;max-width:64px;aspect-ratio:1;object-fit:contain}
table.res{width:100%;border-collapse:collapse;margin:8px 0 4px;font-size:15px}
table.res td{padding:7px 4px;border-bottom:1px solid rgba(255,255,255,.07)}
table.res tr.me td{color:#ffcf33;font-weight:800}
table.res td:last-child{text-align:right;font-variant-numeric:tabular-nums}
.dot{display:inline-block;width:12px;height:12px;border-radius:50%;margin-right:6px;vertical-align:-1px}
.stat{display:flex;gap:8px;margin:6px 0}
.stat div{flex:1;background:rgba(255,255,255,.06);border-radius:12px;padding:8px;text-align:center}
.stat b{display:block;font-size:20px}
#touch{position:fixed;inset:0;z-index:6;pointer-events:none;display:none}
body.touch #touch{display:block}
body.touch #spd{bottom:calc(200px + env(safe-area-inset-bottom))}
.tb{position:absolute;pointer-events:auto;border-radius:50%;background:rgba(20,24,34,.55);border:2px solid rgba(255,255,255,.22);display:flex;align-items:center;justify-content:center;font-weight:900;color:#fff;font-size:15px;touch-action:none}
.tb.on{background:rgba(255,207,51,.45);border-color:#ffcf33}
.tb svg{width:34px;height:34px}
#tL{left:14px;bottom:calc(22px + env(safe-area-inset-bottom));width:84px;height:84px}
#tR{left:110px;bottom:calc(22px + env(safe-area-inset-bottom));width:84px;height:84px}
#tG{right:14px;bottom:calc(22px + env(safe-area-inset-bottom));width:96px;height:96px;background:rgba(39,179,106,.45)}
#tB{right:122px;bottom:calc(16px + env(safe-area-inset-bottom));width:70px;height:70px;background:rgba(232,64,42,.4)}
#tN{right:14px;bottom:calc(128px + env(safe-area-inset-bottom));width:66px;height:66px;background:rgba(41,140,255,.4)}
#tD{right:94px;bottom:calc(100px + env(safe-area-inset-bottom));width:66px;height:66px}
@media (max-width:600px){#mm{width:104px;height:104px}#spd b{font-size:36px}}
`;
const HTML = `
<canvas id="gl"></canvas>
<div id="tl" class="hud">
  <div class="pill"><div class="lb">Место</div><div id="pos">1<small>/5</small></div></div>
  <div class="pill"><div class="lb">Круг</div><div class="vl" id="lap">1/3</div><div class="lb" style="margin-top:4px">Время</div><div class="vl" id="time">0:00.0</div></div>
</div>
<div id="tr" class="hud"><div class="rb" id="mute"></div><div class="rb" id="pause">❚❚</div></div>
<canvas id="mm" class="hud" width="260" height="260"></canvas>
<div id="spd" class="hud"><b id="kmh">0</b><span>км/ч</span><div id="nitro"><i></i></div></div>
<div id="big" class="hud"></div>
<div id="msg" class="hud"></div>
<div id="touch">
  <div class="tb" id="tL"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
  <div class="tb" id="tR"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
  <div class="tb" id="tG">ГАЗ</div>
  <div class="tb" id="tB">ТОРМ</div>
  <div class="tb" id="tN">НИТРО</div>
  <div class="tb" id="tD">ДРИФТ</div>
</div>
<div class="ov" id="ov"></div>`;

const fmt = t => { if (t == null || !isFinite(t)) return '—'; const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1); };

// ================== Игра ==================
const THUMBS = {};
function makeThumbs() {
  const R = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  R.setSize(128, 128); R.outputColorSpace = THREE.SRGBColorSpace;
  const sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight('#ffffff', '#667788', 2.2)); const d = new THREE.DirectionalLight('#fff', 1.6); d.position.set(3, 5, 4); sc.add(d);
  const cm = new THREE.PerspectiveCamera(30, 1, 0.1, 50); cm.position.set(5.5, 4.2, 7.5); cm.lookAt(0, 0.9, 0);
  for (const k of KARTS) { const m = makeKart(k.id, { noFlag: true }); m.children[1].visible = false; m.rotation.y = 0.5; sc.add(m); R.render(sc, cm); THUMBS[k.id] = R.domElement.toDataURL(); sc.remove(m); }
  R.dispose();
}
export async function startGame(opt) {
  document.body.insertAdjacentHTML('beforeend', '<div id="loading" style="position:fixed;inset:0;display:flex;align-items:center;justify-content:center;font:800 22px Rubik,sans-serif;color:#fff;background:#1b1f2a">Загрузка…</div>');
  try { await loadKarts(); } catch (e) { document.getElementById('loading').textContent = 'Не загрузились модели. Обнови страницу.'; console.error(e); return; }
  makeThumbs();
  document.getElementById('loading').remove();
  return startGame2(opt);
}
function startGame2(opt) {
  const VIEW = opt.view; // 'top' | 'chase'
  const OTHER = VIEW === 'top' ? { href: 'chase.html', name: '3D-гонку' } : { href: 'topdown.html', name: 'вид сверху' };
  document.head.insertAdjacentHTML('beforeend', `<style>${CSS}</style>`);
  document.body.insertAdjacentHTML('beforeend', HTML);
  const IS_TOUCH = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;
  if (IS_TOUCH) document.body.classList.add('touch');

  // --- рендер ---
  const canvas = $('gl');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, IS_TOUCH ? 1.5 : 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9fd4f2');
  scene.fog = VIEW === 'chase' ? new THREE.Fog('#b4dcf2', 160, 900) : null;
  const camera = new THREE.PerspectiveCamera(VIEW === 'top' ? 38 : 62, 1, VIEW === 'top' ? 2 : 0.8, 1200);
  scene.add(new THREE.HemisphereLight('#dff1ff', '#5c7a3a', 1.6));
  const sun = new THREE.DirectionalLight('#fff3dc', 2.3);
  sun.castShadow = true; sun.shadow.mapSize.set(IS_TOUCH ? 1024 : 2048, IS_TOUCH ? 1024 : 2048);
  const SC = VIEW === 'top' ? 70 : 60;
  Object.assign(sun.shadow.camera, { left: -SC, right: SC, top: SC, bottom: -SC, near: 1, far: 260 });
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);

  const T = buildTrack();
  buildWorld(scene, T);

  // --- дым ---
  const smokeTex = canvasTex(64, 64, (g, w, h) => { const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  const SMOKE = [];
  for (let i = 0; i < 70; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, color: '#e8e8e8', transparent: true, opacity: 0, depthWrite: false }));
    s.visible = false; scene.add(s); SMOKE.push({ s, life: 0, max: 1, vx: 0, vz: 0, nitro: false });
  }
  let smokeI = 0;
  function puff(x, z, vx, vz, nitro) {
    const p = SMOKE[smokeI = (smokeI + 1) % SMOKE.length];
    p.s.visible = true; p.s.position.set(x, 0.5, z); p.life = p.max = nitro ? 0.35 : rnd(0.6, 1.0); p.vx = vx; p.vz = vz; p.nitro = nitro;
    p.s.material.color.set(nitro ? '#5fc8ff' : '#e8e8e8'); p.s.scale.setScalar(nitro ? 0.9 : 1.2);
  }
  // следы шин
  const SKID_N = 600;
  const skidGeo = new THREE.PlaneGeometry(0.35, 0.9); skidGeo.rotateX(-Math.PI / 2);
  const skids = new THREE.InstancedMesh(skidGeo, new THREE.MeshBasicMaterial({ color: '#1a1a1a', transparent: true, opacity: 0.35, depthWrite: false }), SKID_N);
  skids.count = 0; skids.frustumCulled = false; scene.add(skids);
  let skidI = 0; const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), tmpV = new THREE.Vector3();
  function skidMark(x, z, h) {
    q.setFromAxisAngle(up, h); tmpV.set(x, 0.1, z); mtx.compose(tmpV, q, one);
    skids.setMatrixAt(skidI, mtx); skidI = (skidI + 1) % SKID_N; skids.count = Math.max(skids.count, skidI === 0 ? SKID_N : skidI); skids.instanceMatrix.needsUpdate = true;
  }

  // --- машины ---
  const cars = [];
  function placeGrid() {
    for (let k = 0; k < NC; k++) {
      const c = cars[k === NC - 1 ? 0 : k + 1];
      const back = 5 + Math.floor(k / 2) * 6.5 + (k % 2) * 3.2, i = (T.N - Math.round(back / T.step)) % T.N, side = k % 2 ? 3 : -3;
      c.x = T.x[i] + T.nx[i] * side; c.z = T.z[i] + T.nz[i] * side; c.h = Math.atan2(T.tx[i], T.tz[i]);
      c.vx = c.vz = 0; c.steer = 0; c.idx = i; c.lap = 0; c.cp = true; c.prog = 0; c.finished = null; c.lapStart = 0; c.best = null; c.lapTimes = [];
      c.nitro = 0.5; c.nitroOn = false; c.drift = 0; c.slip = 0; c.wallT = 0; c.wheelRot = 0;
      c.lane = side; c.laneT = rnd(0, 10); c.stuckT = 0; c.revT = 0;
    }
  }
  // свой карт — первым, остальные — соперники
  const myKart = Math.max(0, KARTS.findIndex(k => k.id === localStorage.getItem('race_kart')));
  const order = [myKart, ...KARTS.map((_, i) => i).filter(i => i !== myKart)];
  for (let k = 0; k < NC; k++) {
    const K = KARTS[order[k]], mesh = makeKart(K.id); scene.add(mesh);
    cars.push({ k, mesh, name: k === 0 ? 'Ты (' + K.name + ')' : K.name, color: K.color, ai: k > 0, skill: [1, 0.965, 0.945, 0.925, 0.9][k] });
  }
  const me = cars[0];
  // жёлтое кольцо под своим картом
  const meRing = new THREE.Mesh(new THREE.RingGeometry(2.0, 2.45, 40), new THREE.MeshBasicMaterial({ color: '#ffcf33', transparent: true, opacity: 0.85, depthWrite: false }));
  meRing.rotation.x = -Math.PI / 2; meRing.position.y = 0.15; me.mesh.add(meRing);

  // --- ввод ---
  const keys = new Set();
  const touchSt = { L: false, R: false, G: false, B: false, N: false, D: false };
  addEventListener('keydown', e => {
    keys.add(e.code);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (e.code === 'Escape' || e.code === 'KeyP') togglePause();
    if (e.code === 'KeyM') { Sound.toggle(); muteIcon(); }
    if (e.code === 'KeyR' && state !== 'menu') restart();
  });
  addEventListener('keyup', e => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); for (const k in touchSt) touchSt[k] = false; });
  for (const id of ['L', 'R', 'G', 'B', 'N', 'D']) {
    const el = $('t' + id), ptrs = new Set();
    const upd = () => { touchSt[id] = ptrs.size > 0; el.classList.toggle('on', touchSt[id]); };
    el.addEventListener('pointerdown', e => { e.preventDefault(); ptrs.add(e.pointerId); try { el.setPointerCapture(e.pointerId); } catch (_) {} upd(); Sound.init(); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, e => { ptrs.delete(e.pointerId); upd(); });
  }
  const K = (...c) => c.some(x => keys.has(x));
  function playerInput() {
    const left = K('KeyA', 'ArrowLeft') || touchSt.L, right = K('KeyD', 'ArrowRight') || touchSt.R;
    return {
      steer: (left ? 1 : 0) - (right ? 1 : 0), // c.h растёт = поворот влево
      thr: K('KeyW', 'ArrowUp') || touchSt.G ? 1 : 0,
      brk: K('KeyS', 'ArrowDown') || touchSt.B ? 1 : 0,
      hand: K('Space') || touchSt.D,
      nitro: K('ShiftLeft', 'ShiftRight', 'KeyE') || touchSt.N
    };
  }

  // --- ИИ ---
  function aiInput(c) {
    const sp = Math.hypot(c.vx, c.vz);
    if (c.revT > 0) {
      const j = (c.idx + 6) % T.N, want = Math.atan2(T.x[j] - c.x, T.z[j] - c.z), d = angDiff(want, c.h);
      return { steer: -Math.sign(d), thr: 0, brk: 1, hand: false, nitro: false };
    }
    c.laneT += 0.016;
    let lane = c.lane * 0.8 + Math.sin(c.laneT * 0.35 + c.k) * 1.6;
    // объезд машины впереди
    for (const o of cars) {
      if (o === c) continue;
      const dx = o.x - c.x, dz = o.z - c.z, fwd = dx * Math.sin(c.h) + dz * Math.cos(c.h), side = dx * Math.cos(c.h) - dz * Math.sin(c.h);
      if (fwd > 0 && fwd < 12 && Math.abs(side) < 2.6) lane += side > 0 ? -3.2 : 3.2;
    }
    lane = clamp(lane, -HALF + 2, HALF - 2);
    const look = Math.round((7 + sp * 0.45) / T.step), j = (c.idx + look) % T.N;
    const tx = T.x[j] + T.nx[j] * lane, tz = T.z[j] + T.nz[j] * lane;
    const want = Math.atan2(tx - c.x, tz - c.z), d = angDiff(want, c.h);
    // скорость под поворот
    const ahead = (c.idx + Math.round((10 + sp * 0.9) / T.step)) % T.N;
    const cv = Math.max(T.curv[ahead], T.curv[(ahead + 8) % T.N]);
    let vmax = MAXV * c.skill * (1 - clamp(cv * 0.62, 0, 0.55));
    // резинка: сильно отстал — чуть быстрее, сильно впереди игрока — чуть медленнее
    if (c !== me && state === 'race') { const gap = me.prog - c.prog; vmax *= 1 + clamp(gap / 900, -0.06, 0.07); }
    const fv = c.vx * Math.sin(c.h) + c.vz * Math.cos(c.h);
    return { steer: clamp(d * 2.6, -1, 1), thr: fv < vmax ? 1 : 0, brk: fv > vmax + 4 ? 1 : 0, hand: false, nitro: c.nitro > 0.6 && cv < 0.12 && fv > 25 && Math.random() < 0.02 };
  }

  // --- физика ---
  const MAXV = 50, ACC = 17, BRK = 34, REV = 12;
  function physics(c, inp, dt) {
    const nr = nearest(T, c.x, c.z, c.idx);
    c.idx = nr.i; const lat = nr.lat;
    const off = Math.abs(lat) > HALF + 0.8, sand = Math.abs(lat) > HALF + 3.5;
    // 1) руль: поворачиваем кузов, скорость пока остаётся прежней — так появляется занос
    let fv0 = c.vx * Math.sin(c.h) + c.vz * Math.cos(c.h);
    c.steer += (inp.steer - c.steer) * Math.min(1, dt * (c.ai ? 8 : 10));
    const sp01 = clamp(Math.abs(fv0) / MAXV, 0, 1.3);
    const turn = c.steer * 2.25 * clamp(Math.abs(fv0) / 7, 0, 1) * (1 - 0.42 * Math.min(1, sp01)) * (inp.hand ? 1.5 : 1);
    c.h += turn * Math.sign(fv0 || 1) * dt;
    // 2) раскладываем скорость по новому курсу
    const sh = Math.sin(c.h), ch = Math.cos(c.h);
    let fv = c.vx * sh + c.vz * ch, lv = c.vx * ch - c.vz * sh;
    const nitroOn = inp.nitro && c.nitro > 0.02 && fv > 3;
    c.nitroOn = nitroOn;
    if (nitroOn) c.nitro = Math.max(0, c.nitro - dt * 0.33);
    const vmax = MAXV * (nitroOn ? 1.32 : 1) * (sand ? 0.42 : off ? 0.7 : 1);
    // газ / тормоз
    if (inp.thr) { if (fv < vmax) fv += (ACC * (nitroOn ? 1.7 : 1) * (1 - Math.max(0, fv) / (vmax * 1.08)) + 2) * dt; }
    if (inp.brk) { if (fv > 0.5) fv -= BRK * dt; else fv = Math.max(-REV, fv - 10 * dt); }
    if (!inp.thr && !inp.brk) fv -= Math.sign(fv) * Math.min(Math.abs(fv), (4 + Math.abs(fv) * 0.03) * dt);
    if (sand || off) fv -= fv * (sand ? 1.4 : 0.5) * dt;
    if (fv > vmax) fv -= (fv - vmax) * 2.2 * dt;
    // 3) сцепление гасит боковую скорость; на ручнике — слабо (дрифт)
    const grip = inp.hand ? 1.2 : (off ? 4 : 6.5);
    const lv0 = lv;
    lv *= Math.exp(-grip * dt);
    fv += Math.abs(lv0 - lv) * 0.35 * Math.sign(fv);   // часть заноса переходит обратно в ход
    if (inp.hand) fv -= fv * 0.3 * dt;
    c.vx = sh * fv + ch * lv; c.vz = ch * fv - sh * lv;
    c.slip = Math.abs(lv);
    // заряд нитро за дрифт
    if (c.slip > 3.5 && Math.abs(fv) > 12) c.nitro = Math.min(1, c.nitro + dt * 0.2);
    c.nitro = Math.min(1, c.nitro + dt * 0.012);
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
        if (vn > 6 && c.wallT <= 0) { c.wallT = 0.4; if (c === me) { Sound.thud(); shake = Math.min(1, vn / 25); } }
      }
    }
    c.wallT -= dt;
    c.fv = fv; c.lat = nr2.lat; c.off = off;
  }
  function respawn(c) {
    const i = (c.idx + 2) % T.N;
    c.x = T.x[i]; c.z = T.z[i]; c.h = Math.atan2(T.tx[i], T.tz[i]); c.vx = c.vz = 0; c.steer = 0; c.stuckT = 0; c.revT = 0; c.idx = i;
    if (c === me) { flash('Вернули на трассу'); shake = 0.3; }
  }
  function carCollisions() {
    for (let a = 0; a < NC; a++) for (let b = a + 1; b < NC; b++) {
      const A = cars[a], B = cars[b], dx = B.x - A.x, dz = B.z - A.z, d = Math.hypot(dx, dz), m = CAR_R * 2;
      if (d >= m || d < 1e-4) continue;
      const nx = dx / d, nz = dz / d, push = (m - d) / 2;
      A.x -= nx * push; A.z -= nz * push; B.x += nx * push; B.z += nz * push;
      const rv = (B.vx - A.vx) * nx + (B.vz - A.vz) * nz;
      if (rv < 0) { const j = -rv * 0.6; A.vx -= nx * j; A.vz -= nz * j; B.vx += nx * j; B.vz += nz * j; if ((A === me || B === me) && -rv > 5) { Sound.thud(); shake = Math.min(0.7, -rv / 20); } }
    }
  }
  function lapLogic(c, prevIdx) {
    const N = T.N;
    if (c.idx > N * 0.4 && c.idx < N * 0.6) c.cp = true;
    if (prevIdx > N * 0.85 && c.idx < N * 0.15 && c.cp) {
      c.lap++; c.cp = false;
      if (c.lap > 1) { const lt = raceT - c.lapStart; c.lapTimes.push(lt); if (c.best == null || lt < c.best) c.best = lt; }
      c.lapStart = raceT;
      if (c.lap > LAPS && c.finished == null) { c.finished = raceT; finishOrder.push(c); if (c === me) onPlayerFinish(); }
      else if (c === me && c.lap > 1) { flash(c.lap === LAPS ? 'Последний круг!' : 'Круг ' + c.lap + ' из ' + LAPS + (c.lapTimes.length ? ' · ' + fmt(c.lapTimes[c.lapTimes.length - 1]) : '')); Sound.blip(880, 0.15); }
    } else if (prevIdx < N * 0.15 && c.idx > N * 0.85 && c.lap > 0) { c.lap--; c.cp = true; }  // задом через линию
    c.prog = c.lap * T.L + c.idx * T.step;
  }

  // --- состояние гонки ---
  let state = 'menu', raceT = 0, countT = 0, finishOrder = [], shake = 0, paused = false, endT = 0, wrongT = 0;
  const bestKey = 'race_best_' + VIEW;
  function restart() {
    placeGrid(); finishOrder = []; raceT = 0; countT = 3; state = 'count'; paused = false; endT = 0;
    skids.count = 0; skidI = 0; for (const p of SMOKE) { p.life = 0; p.s.visible = false; }
    $('ov').style.display = 'none'; snapCamera(); lastBig = '';
  }
  function onPlayerFinish() {
    state = 'done'; endT = 0; me.ai = true;
    const place = finishOrder.indexOf(me) + 1;
    big(place === 1 ? 'ПОБЕДА!' : place + ' место', 2.5);
    Sound.blip(660, 0.15); setTimeout(() => Sound.blip(990, 0.25), 150);
    const prev = +localStorage.getItem(bestKey) || 0;
    if (!prev || me.finished < prev) localStorage.setItem(bestKey, me.finished.toFixed(2));
    setTimeout(showResults, 2600);
  }
  function showResults() {
    const order = [...finishOrder, ...cars.filter(c => !finishOrder.includes(c)).sort((a, b) => b.prog - a.prog)];
    const place = order.indexOf(me) + 1;
    const rows = order.map((c, i) => `<tr class="${c === me ? 'me' : ''}"><td>${i + 1}.</td><td><span class="dot" style="background:${c.color}"></span>${c.name}</td><td>${c.finished != null ? fmt(c.finished) : 'на трассе'}</td></tr>`).join('');
    const best = +localStorage.getItem(bestKey) || null;
    showOv(`<div class="card"><h1>${place === 1 ? 'Победа!' : place + ' место'}</h1><h2>${VIEW === 'top' ? 'Вид сверху' : '3D-гонка'} · ${LAPS} круга</h2>
      <div class="stat"><div><span class="lb">Время</span><b>${fmt(me.finished)}</b></div><div><span class="lb">Лучший круг</span><b>${fmt(me.best)}</b></div><div><span class="lb">Рекорд</span><b>${fmt(best)}</b></div></div>
      <table class="res">${rows}</table>
      <button class="btn" id="again">Ещё раз</button>
      <a class="btn alt" href="${OTHER.href}">Попробовать ${OTHER.name}</a>
      <a class="btn alt" href="proto.html">В меню</a></div>`);
    $('again').onclick = () => { Sound.init(); restart(); };
  }
  function showOv(html) { const o = $('ov'); o.innerHTML = html; o.style.display = 'flex'; }
  function showMenu() {
    const best = +localStorage.getItem(bestKey) || null;
    const keysHtml = IS_TOUCH
      ? `<div class="keys">Слева — <b>◀</b><b>▶</b> руль<br>Справа — <b>ГАЗ</b>, <b>ТОРМ</b>, <b>НИТРО</b> и <b>ДРИФТ</b><br>Дрифт заряжает нитро</div>`
      : `<div class="keys"><b>W</b><b>A</b><b>S</b><b>D</b> или стрелки — езда<br><b>Пробел</b> — дрифт (ручник), заряжает нитро<br><b>Shift</b> — нитро &nbsp; <b>R</b> — заново &nbsp; <b>Esc</b> — пауза</div>`;
    showOv(`<div class="card"><h1>${VIEW === 'top' ? 'Вид сверху' : '3D-гонка'}</h1><h2>Тестовый заезд · ${LAPS} круга · ${NC - 1} соперника${best ? ' · рекорд ' + fmt(best) : ''}</h2>${keysHtml}
      <div class="lb" style="margin-top:14px">Твой карт</div><div class="kp">${KARTS.map((k, i) => `<button data-k="${k.id}" class="${i === myKart ? 'on' : ''}"><img src="${THUMBS[k.id]}" alt=""><span>${k.name}</span></button>`).join('')}</div>
      <button class="btn" id="go">Старт</button><a class="btn alt" href="${OTHER.href}">Лучше ${OTHER.name}</a></div>`);
    $('go').onclick = () => { Sound.init(); restart(); };
    document.querySelectorAll('.kp button').forEach(b => b.onclick = () => { if (b.dataset.k === KARTS[myKart].id) return; localStorage.setItem('race_kart', b.dataset.k); location.reload(); });
  }
  function togglePause() {
    if (state !== 'race' && state !== 'count' && !paused) return;
    paused = !paused;
    if (paused) {
      Sound.silence();
      showOv(`<div class="card"><h1>Пауза</h1><h2>${VIEW === 'top' ? 'Вид сверху' : '3D-гонка'}</h2><button class="btn" id="res">Продолжить</button><button class="btn alt" id="rst">Заново</button><a class="btn alt" href="proto.html">В меню</a></div>`);
      $('res').onclick = togglePause; $('rst').onclick = restart;
    } else { $('ov').style.display = 'none'; last = performance.now(); }
  }
  $('pause').onclick = togglePause;
  const muteIcon = () => { $('mute').textContent = Sound.on ? '🔊' : '🔇'; };
  muteIcon(); $('mute').onclick = () => { Sound.init(); Sound.toggle(); muteIcon(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden && (state === 'race' || state === 'count') && !paused) togglePause(); });

  let lastBig = '', bigT = 0, msgT = 0;
  function big(t, dur = 0.9) { $('big').textContent = t; $('big').classList.add('on'); bigT = dur; }
  function flash(t) { $('msg').textContent = t; $('msg').classList.add('on'); msgT = 2.2; }

  // --- камера ---
  const cam = { x: 0, y: 0, z: 0, lx: 0, lz: 0, fov: 62 };
  function camTarget(dt) {
    const sp = Math.hypot(me.vx, me.vz);
    if (VIEW === 'top') {
      const aspect = innerWidth / innerHeight, port = aspect < 1;
      const h = (port ? 58 : 44) + sp * (port ? 0.55 : 0.4);
      const lead = port ? 0.5 : 0.42;
      const ax = me.x + me.vx * lead, az = me.z + me.vz * lead;
      return { x: ax, y: h, z: az + h * 0.62, lx: ax, ly: 0, lz: az, k: 4 };
    } else {
      const back = 9.0 + sp * 0.03, hh = 5.2;
      const vh = sp > 6 ? Math.atan2(me.vx, me.vz) : me.h;
      const hd = me.h + angDiff(vh, me.h) * 0.35;
      return { x: me.x - Math.sin(hd) * back, y: hh, z: me.z - Math.cos(hd) * back, lx: me.x + Math.sin(me.h) * 9, ly: 0.8, lz: me.z + Math.cos(me.h) * 9, k: 7 };
    }
  }
  function snapCamera() { const t = camTarget(0); Object.assign(cam, t); cam.ly = t.ly; }
  function updateCamera(dt) {
    const t = camTarget(dt), k = 1 - Math.exp(-t.k * dt);
    cam.x = lerp(cam.x, t.x, k); cam.y = lerp(cam.y, t.y, k); cam.z = lerp(cam.z, t.z, k);
    cam.lx = lerp(cam.lx, t.lx, Math.min(1, k * 1.6)); cam.ly = t.ly; cam.lz = lerp(cam.lz, t.lz, Math.min(1, k * 1.6));
    const s = shake * shake * (VIEW === 'top' ? 1.6 : 0.5);
    camera.position.set(cam.x + rnd(-s, s), cam.y + rnd(-s, s) * 0.5, cam.z + rnd(-s, s));
    camera.lookAt(cam.lx, cam.ly, cam.lz);
    if (VIEW === 'chase') {
      const port = innerWidth < innerHeight;
      const sp = Math.hypot(me.vx, me.vz), f = (port ? 80 : 60) + sp * (port ? 0.22 : 0.32) + (me.nitroOn ? 10 : 0);
      cam.fov = lerp(cam.fov, f, 1 - Math.exp(-4 * dt)); camera.fov = cam.fov; camera.updateProjectionMatrix();
    }
    shake = Math.max(0, shake - dt * 2.5);
    // тень следует за игроком
    sun.position.set(me.x + 50, 90, me.z + 30); sun.target.position.set(me.x, 0, me.z);
  }

  // --- миникарта ---
  const mm = $('mm'), mg = mm.getContext('2d');
  let mmB; { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < T.N; i++) { x0 = Math.min(x0, T.x[i]); x1 = Math.max(x1, T.x[i]); z0 = Math.min(z0, T.z[i]); z1 = Math.max(z1, T.z[i]); } const s = 220 / Math.max(x1 - x0, z1 - z0); mmB = { x0, z0, s, ox: (260 - (x1 - x0) * s) / 2, oz: (260 - (z1 - z0) * s) / 2 }; }
  const MX = x => mmB.ox + (x - mmB.x0) * mmB.s, MZ = z => mmB.oz + (z - mmB.z0) * mmB.s;
  function drawMinimap() {
    mg.clearRect(0, 0, 260, 260);
    mg.lineJoin = 'round'; mg.beginPath();
    for (let i = 0; i <= T.N; i += 2) { const j = i % T.N; i ? mg.lineTo(MX(T.x[j]), MZ(T.z[j])) : mg.moveTo(MX(T.x[j]), MZ(T.z[j])); }
    mg.closePath(); mg.strokeStyle = 'rgba(255,255,255,.85)'; mg.lineWidth = 9; mg.stroke(); mg.strokeStyle = '#4a4d55'; mg.lineWidth = 6; mg.stroke();
    mg.fillStyle = '#fff'; mg.fillRect(MX(T.x[0]) - 6, MZ(T.z[0]) - 2, 12, 4);
    for (const c of [...cars].reverse()) { mg.beginPath(); mg.arc(MX(c.x), MZ(c.z), c === me ? 8 : 6, 0, 7); mg.fillStyle = c.color; mg.fill(); mg.lineWidth = 2.5; mg.strokeStyle = '#fff'; mg.stroke(); }
  }

  // --- обновление ---
  let last = performance.now();
  function update(dt) {
    if (state === 'count') {
      countT -= dt;
      const n = Math.ceil(countT);
      const txt = n > 0 ? String(n) : 'ВПЕРЁД!';
      if (txt !== lastBig) { lastBig = txt; big(txt, n > 0 ? 0.9 : 0.8); Sound.blip(n > 0 ? 440 : 880, n > 0 ? 0.15 : 0.35); }
      if (countT <= 0) { state = 'race'; raceT = 0; for (const c of cars) c.lapStart = 0; }
    }
    const racing = state === 'race' || state === 'done';
    if (racing) raceT += dt;
    for (const c of cars) {
      const prev = c.idx;
      if (!racing) { c.vx = c.vz = 0; c.fv = 0; c.inp = { steer: 0, thr: 0, brk: 0, hand: false, nitro: false }; continue; }
      const inp = c.ai ? aiInput(c) : playerInput();
      c.inp = inp;
      physics(c, inp, dt);
      if (racing) lapLogic(c, prev);
    }
    carCollisions();
    // застрял — задний ход / возврат на трассу
    if (racing) for (const c of cars) {
      if (c.revT > 0) { c.revT -= dt; continue; }
      const pushing = c.inp && c.inp.thr && Math.abs(c.fv) < 2.5;
      c.stuckT = pushing ? (c.stuckT || 0) + dt : Math.max(0, (c.stuckT || 0) - dt * 2);
      if (c.ai && c.stuckT > 1.0 && c.stuckT < 1.0 + dt * 1.5) c.revT = 1.1;
      if (c === me && !c.ai && c.stuckT > 1.4 && msgT <= 0.3) flash(IS_TOUCH ? 'Застрял? Жми ТОРМ — задний ход' : 'Застрял? S — задний ход');
      if (c.stuckT > 4) respawn(c);
    }
    // не туда едешь
    if (state === 'race') {
      const fwdDot = me.vx * T.tx[me.idx] + me.vz * T.tz[me.idx];
      wrongT = fwdDot < -4 ? wrongT + dt : 0;
      if (wrongT > 1.2 && msgT <= 0.3) flash('Не туда! Разворачивайся');
    }
    if (state === 'done') { endT += dt; }
    // эффекты
    for (const c of cars) {
      const back = -1.4, sh = Math.sin(c.h), ch = Math.cos(c.h);
      if (c.slip > 3.2 && Math.abs(c.fv) > 6 && Math.random() < 0.6) {
        for (const s of [-0.95, 0.95]) {
          const x = c.x + sh * back + ch * s, z = c.z + ch * back - sh * s;
          skidMark(x, z, c.h); if (Math.random() < 0.35) puff(x, z, rnd(-1, 1), rnd(-1, 1), false);
        }
      }
      if (c.nitroOn && Math.random() < 0.8) puff(c.x - sh * 2.3, c.z - ch * 2.3, -c.vx * 0.2, -c.vz * 0.2, true);
      if (c.off && Math.abs(c.fv) > 10 && Math.random() < 0.25) puff(c.x - sh * 1.8, c.z - ch * 1.8, 0, 0, false);
    }
    for (const p of SMOKE) {
      if (p.life <= 0) continue;
      p.life -= dt; const a = p.life / p.max;
      p.s.position.x += p.vx * dt; p.s.position.z += p.vz * dt; p.s.position.y += dt * 0.8;
      p.s.material.opacity = a * (p.nitro ? 0.8 : 0.45); p.s.scale.setScalar((p.nitro ? 0.6 : 1.2) + (1 - a) * (p.nitro ? 0.6 : 2.6));
      if (p.life <= 0) p.s.visible = false;
    }
    if (bigT > 0) { bigT -= dt; if (bigT <= 0) $('big').classList.remove('on'); }
    if (msgT > 0) { msgT -= dt; if (msgT <= 0) $('msg').classList.remove('on'); }
    const sp01 = clamp(Math.abs(me.fv || 0) / MAXV, 0, 1.3);
    if (state !== 'menu' && !paused) Sound.engine(sp01, me.inp ? me.inp.thr : 0, clamp((me.slip - 3) / 8, 0, 1), me.nitroOn);
  }
  function syncMeshes(dt) {
    for (const c of cars) {
      const m = c.mesh, u = m.userData;
      m.position.set(c.x, 0, c.z);
      // крен в повороте и заносе
      m.rotation.set(0, c.h, 0);
      const roll = clamp(-c.steer * Math.abs(c.fv || 0) / MAXV * 0.07, -0.08, 0.08);
      m.rotateZ(roll);
      c.wheelRot += (c.fv || 0) * dt / 0.42;
      for (const w of u.wheels) w.rotation.x = c.wheelRot;
      for (const f of u.front) f.rotation.y = c.steer * 0.5;
      if (u.flag) { const a = Math.min(1, Math.abs(c.fv || 0) / 20); u.flag.rotation.x = -0.25 * a + Math.sin(performance.now() / 70 + c.k) * 0.06 * a; u.flag.rotation.z = c.steer * 0.2 * a; }
      if (u.driver) u.driver.position.y = u.driverY + Math.sin(c.wheelRot * 0.15) * 0.004 * Math.min(1, Math.abs(c.fv || 0) / 10);
    }
  }
  function hud() {
    const order = [...cars].sort((a, b) => (a.finished != null && b.finished != null) ? a.finished - b.finished : (b.finished != null) - (a.finished != null) || b.prog - a.prog);
    const place = order.indexOf(me) + 1;
    $('pos').innerHTML = place + '<small>/' + NC + '</small>';
    $('lap').textContent = clamp(me.lap, 1, LAPS) + '/' + LAPS;
    $('time').textContent = fmt(state === 'done' ? me.finished : raceT);
    $('kmh').textContent = Math.round(Math.abs(me.fv || 0) * 3.6);
    $('nitro').firstChild.style.width = (me.nitro * 100).toFixed(0) + '%';
    drawMinimap();
  }

  function resize() {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize); resize();

  let hudT = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (paused) { renderer.render(scene, camera); return; }
    const steps = Math.ceil(dt / (1 / 120)), h = dt / steps, tb = window.RACE_TURBO || 1;
    for (let i = 0; i < steps * tb; i++) update(h);
    syncMeshes(dt); updateCamera(dt);
    hudT -= dt; if (hudT <= 0) { hudT = 0.08; hud(); }
    renderer.render(scene, camera);
  }

  placeGrid(); snapCamera(); hud();
  showMenu();
  requestAnimationFrame(frame);
  window.RACE = { cars, T, get state() { return state; }, restart, me, keys, touchSt };
}
