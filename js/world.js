// Окружение трассы: рельеф с холмами и горами, небо с облаками, дорога, отбойники,
// трибуны/боксы (Racing Kit) и природа (Nature Kit / Holiday Kit) под три темы.
import * as THREE from 'three';
import { W, HALF, WALL, nearest, angDiff } from './track.js';
import { instanced, propSize, hasProp, rayProp } from './props.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[(Math.random() * a.length) | 0];
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------- темы ----------
export const THEMES = {
  forest: {
    skyTop: '#3f8fdc', skyHor: '#cfe6f4', fog: '#cfe6f4', exposure: 1.0,
    hemi: ['#e4f2ff', '#5b7a3c', 1.25], sun: ['#fff1d6', 2.6],
    ground: ['#5aa543', '#79b94e', '#4b8b39'], rock: '#8b9183', snow: '#f4f7fa', strata: null,
    hill: 9, mount: 150, mesa: false, snowLine: 0.62,
    shoulder: '#bfae86', barrier: { red: '#df3b30', grey: '#f2f2f2' },
    tint: { leafsGreen: '#3f9a3e', leafsDark: '#2b7a3a', leafsGreenLight: '#5fb24a', grass: '#4fa844', woodBark: '#7a4f2c', woodBarkDark: '#5a3920', dirt: '#8d8378', stone: '#9a9a96', colorRed: '#e0444c', colorYellow: '#f2c53a', colorPurple: '#9b6ad8' },
    rk: { red: '#d93a31', grey: '#eceef2', _defaultMat: '#d9dce2' }
  },
  desert: {
    skyTop: '#3d8fd6', skyHor: '#f3dfbd', fog: '#f0dcb8', exposure: 1.0,
    hemi: ['#fff0da', '#b08050', 1.25], sun: ['#ffe7c0', 2.7],
    ground: ['#e3b46f', '#d8a25c', '#cf9550'], rock: '#b8613a', snow: null, strata: ['#b8613a', '#a24f30', '#c97a4b'],
    hill: 7, mount: 120, mesa: true, snowLine: 9,
    shoulder: '#c79257', barrier: { red: '#df3b30', grey: '#f2f2f2' },
    tint: { leafsGreen: '#4f9a45', leafsDark: '#3d7f3a', grass: '#c9a160', woodBark: '#9a6b40', woodBarkDark: '#7a5030', dirt: '#c0703f', stone: '#c48a5a' },
    rk: { red: '#d93a31', grey: '#f0ebe2', _defaultMat: '#dcd6cc' }
  },
  snow: {
    skyTop: '#5b95cf', skyHor: '#e6eef6', fog: '#e3ecf4', exposure: 0.95,
    hemi: ['#eef6ff', '#8a9eb6', 1.3], sun: ['#ffffff', 2.2],
    ground: ['#eef3f8', '#e3ebf3', '#d6e1ec'], rock: '#7f8d9e', snow: '#ffffff', strata: null,
    hill: 10, mount: 160, mesa: false, snowLine: 0.25,
    shoulder: '#c2cfdc', barrier: { red: '#2d6fd6', grey: '#f2f4f8' }, snowfall: true,
    tint: { leafsGreen: '#2c6b48', leafsDark: '#24583c', grass: '#dfe8ef', woodBark: '#6d4a2e', woodBarkDark: '#553820', dirt: '#8090a0' },
    rk: { red: '#2d6fd6', grey: '#eef1f6', _defaultMat: '#dde3ea' }
  }
};

// какие модели нужны (грузятся один раз при старте)
export const PROP_LIST = [
  ...['grandStandCovered', 'pitsGarage', 'pitsOffice', 'tent', 'tentLong', 'flagCheckers', 'bannerTowerRed', 'bannerTowerGreen', 'lightPostLarge', 'barrierRed', 'barrierWhite'].map(n => 'racing-kit/' + n),
  ...['tree_pineTallA_detailed', 'tree_pineTallB_detailed', 'tree_pineTallC_detailed', 'tree_pineTallD_detailed', 'tree_pineRoundA', 'tree_pineRoundC', 'tree_pineRoundE', 'tree_oak', 'tree_default', 'tree_detailed', 'tree_fat', 'tree_tall',
    'tree_palmTall', 'tree_palmBend', 'tree_palmDetailedTall', 'cactus_tall', 'cactus_short', 'plant_bush', 'plant_bushLarge', 'plant_bushSmall', 'plant_bushDetailed', 'grass_large', 'grass_leafsLarge',
    'flower_redA', 'flower_yellowA', 'flower_purpleA', 'rock_tallA', 'rock_tallB', 'rock_tallC', 'rock_tallE', 'rock_tallG', 'rock_largeA', 'rock_largeB', 'rock_largeC', 'rock_largeD',
    'stone_largeA', 'stone_largeC', 'stone_tallB', 'stump_oldTall', 'log_large', 'mushroom_redGroup'].map(n => 'nature/' + n),
  ...['tree-snow-a', 'tree-snow-b', 'tree-snow-c', 'tree-decorated-snow', 'snowman', 'snow-pile', 'snow-bunker', 'rocks-large', 'rocks-medium', 'rocks-small', 'present-a-cube', 'present-b-round', 'present-a-rectangle', 'lantern', 'sled', 'reindeer'].map(n => 'holiday/' + n)
];

export function canvasTex(w, h, draw, rep) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
}

// ---------- шум для рельефа ----------
function hash(i, j) { let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, z, oct = 4) { let s = 0, a = 0.5, f = 1; for (let o = 0; o < oct; o++) { s += a * vnoise(x * f, z * f); f *= 2.03; a *= 0.5; } return s / 0.9375; }

export function buildWorld(T, themeId, quality = 'high') {
  const th = THEMES[themeId];
  const group = new THREE.Group();
  const add = o => { if (Array.isArray(o)) o.forEach(x => group.add(x)); else group.add(o); return o; };
  const B = T.box, R = B.r, cx = B.cx, cz = B.cz;
  const dens = quality === 'low' ? 0.45 : quality === 'mid' ? 0.7 : 1;
  const seed = themeId.length * 13.7;

  // ================= рельеф =================
  const GS = R * 2 + 1500, SEG = quality === 'low' ? 150 : 210, cell = GS / SEG, X0 = cx - GS / 2, Z0 = cz - GS / 2;
  const NV = (SEG + 1) * (SEG + 1), H = new Float32Array(NV), D = new Float32Array(NV);
  const tx = [], tz = []; for (let i = 0; i < T.N; i += 3) { tx.push(T.x[i]); tz.push(T.z[i]); }
  const distTrack = (x, z) => { let bd = 1e18; for (let k = 0; k < tx.length; k++) { const dx = x - tx[k], dz = z - tz[k], d = dx * dx + dz * dz; if (d < bd) bd = d; } return Math.sqrt(bd); };
  const heightFn = (x, z, d) => {
    const flat = smooth(WALL + 14, WALL + 80, d);
    const rc = Math.hypot(x - cx, z - cz), mt = smooth(R + 90, R + 480, rc);
    let h = flat * th.hill * (fbm(x * 0.009 + seed, z * 0.009) * 1.8 - 0.25);
    let m = mt * th.mount * (0.3 + 0.9 * fbm(x * 0.0042 + 11 + seed, z * 0.0042 + 5, 5));
    if (th.mesa) { const st = 18, t = m / st, f = t - Math.floor(t); m = (Math.floor(t) + smooth(0.72, 1, f)) * st; }
    return Math.max(0, h) + m;
  };
  for (let r = 0; r <= SEG; r++) for (let c = 0; c <= SEG; c++) {
    const x = X0 + c * cell, z = Z0 + r * cell, k = r * (SEG + 1) + c;
    const d = distTrack(x, z); D[k] = d; H[k] = heightFn(x, z, d);
  }
  const heightAt = (x, z) => {
    const fc = (x - X0) / cell, fr = (z - Z0) / cell, c = Math.max(0, Math.min(SEG - 1, Math.floor(fc))), r = Math.max(0, Math.min(SEG - 1, Math.floor(fr)));
    const u = fc - c, v = fr - r, k = r * (SEG + 1) + c;
    return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + SEG + 1] * (1 - u) + H[k + SEG + 2] * u) * v;
  };
  {
    const geo = new THREE.PlaneGeometry(GS, GS, SEG, SEG); geo.rotateX(-Math.PI / 2); geo.translate(cx, 0, cz);
    const pos = geo.attributes.position, col = new Float32Array(NV * 3);
    const g0 = new THREE.Color(th.ground[0]), g1 = new THREE.Color(th.ground[1]), g2 = new THREE.Color(th.ground[2]);
    const rock = new THREE.Color(th.rock), snow = th.snow ? new THREE.Color(th.snow) : null, strata = th.strata ? th.strata.map(c => new THREE.Color(c)) : null;
    const tc = new THREE.Color();
    for (let r = 0; r <= SEG; r++) for (let c = 0; c <= SEG; c++) {
      const k = r * (SEG + 1) + c, x = X0 + c * cell, z = Z0 + r * cell, h = H[k];
      pos.setY(k, h);
      // уклон — по соседям
      const hx = H[r * (SEG + 1) + Math.min(SEG, c + 1)] - H[r * (SEG + 1) + Math.max(0, c - 1)];
      const hz = H[Math.min(SEG, r + 1) * (SEG + 1) + c] - H[Math.max(0, r - 1) * (SEG + 1) + c];
      const slope = Math.hypot(hx, hz) / (2 * cell);
      const n = fbm(x * 0.02 + 3, z * 0.02 + 9, 3);
      tc.copy(g0).lerp(g1, smooth(0.35, 0.7, n));
      tc.lerp(g2, smooth(0.5, 0.85, fbm(x * 0.006, z * 0.006, 2)) * 0.6);
      if (strata && slope > 0.45) tc.copy(strata[Math.floor(h / 6) % 3]);
      else tc.lerp(rock, smooth(0.55, 1.0, slope));
      if (snow) { const sl = th.snowLine * th.mount; tc.lerp(snow, smooth(sl, sl + 20, h + n * 14) * (1 - smooth(0.9, 1.4, slope) * 0.6)); }
      col[k * 3] = tc.r; col[k * 3 + 1] = tc.g; col[k * 3 + 2] = tc.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const detail = canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 3500; i++) { const v = 200 + Math.random() * 55 | 0; g.fillStyle = `rgba(${v},${v},${v},.55)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2 + Math.random() * 3); }
    }, true);
    detail.repeat.set(GS / 14, GS / 14);
    const ground = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, map: detail, polygonOffset: true, polygonOffsetFactor: 6, polygonOffsetUnits: 6 }));
    ground.receiveShadow = true; add(ground);
  }

  // ================= небо =================
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({
    uniforms: { top: { value: new THREE.Color(th.skyTop) }, hor: { value: new THREE.Color(th.skyHor) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 hor; varying vec3 vP; void main(){ float h = normalize(vP).y; vec3 c = mix(hor, top, pow(clamp(h * 1.15, 0.0, 1.0), 0.55)); gl_FragColor = vec4(c, 1.0);\n#include <colorspace_fragment>\n}',
    side: THREE.BackSide, depthWrite: false, fog: false
  }));
  sky.frustumCulled = false; sky.renderOrder = -10; const SKY_R = R * 2 + 850; sky.scale.setScalar(SKY_R); add(sky);
  // облака
  const clouds = new THREE.Group();
  {
    const cg = new THREE.IcosahedronGeometry(1, 1);
    const cm = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.45, flatShading: true, fog: false });
    const NCL = 26, parts = [];
    for (let k = 0; k < NCL; k++) {
      const a = Math.random() * 6.28, r = rnd(0, R + 520), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, y = rnd(140, 210), s = rnd(14, 26);
      const nb = 4 + (Math.random() * 3 | 0);
      for (let b = 0; b < nb; b++) parts.push({ x: x + (b - nb / 2) * s * 0.9 + rnd(-4, 4), y: y + rnd(-3, 5), z: z + rnd(-s * 0.4, s * 0.4), s: s * rnd(0.7, 1.25), sy: s * rnd(0.45, 0.65) });
    }
    const im = new THREE.InstancedMesh(cg, cm, parts.length), m4 = new THREE.Matrix4();
    parts.forEach((p, i) => { m4.makeScale(p.s, p.sy, p.s * 0.8); m4.setPosition(p.x, p.y, p.z); im.setMatrixAt(i, m4); });
    im.frustumCulled = false; clouds.add(im); add(clouds);
  }

  // ================= дорога =================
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
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; return add(m);
  }
  const roadT = canvasTex(256, 512, (g, w, h) => {
    g.fillStyle = '#44474e'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '30,32,36' : '90,92,98'},.08)`; const s = rnd(10, 40); g.fillRect(Math.random() * w, Math.random() * h, s, s * rnd(1, 3)); }
    for (let i = 0; i < 6000; i++) { const v = 55 + Math.random() * 60 | 0; g.fillStyle = `rgba(${v},${v},${v + 5},.6)`; g.fillRect(Math.random() * w, Math.random() * h, 1.6, 1.6); }
    // следы-колеи потемнее
    for (const u of [0.28, 0.72]) { const gr = g.createLinearGradient(w * (u - 0.08), 0, w * (u + 0.08), 0); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, 'rgba(0,0,0,.13)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
    g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(w * 0.035, 0, w * 0.022, h); g.fillRect(w * 0.943, 0, w * 0.022, h);   // сплошные по краям
    g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(w / 2 - 3, 0, 6, h * 0.45);                                       // пунктир
  }, true);
  const shT = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = th.shoulder; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,.12)' : 'rgba(255,255,255,.18)'; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  }, true);
  ribbon(-HALF - 3.5, HALF + 3.5, 0.04, new THREE.MeshLambertMaterial({ map: shT }), 4);
  ribbon(-HALF, HALF, 0.08, new THREE.MeshLambertMaterial({ map: roadT }), 12);
  // бордюры: объёмный профиль со скосом, чёткие полосы из текстуры (2 м красный / 2 м белый)
  const kerbTex = canvasTex(8, 64, (g, w, h) => {
    g.fillStyle = '#f2f0ea'; g.fillRect(0, 0, w, h); g.fillStyle = '#d8322a'; g.fillRect(0, 0, w, h / 2);
    g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, h / 2 - 1, w, 2); g.fillRect(0, h - 1, w, 1); g.fillRect(0, 0, w, 1);   // стыки плит
  }, true);
  kerbTex.magFilter = THREE.NearestFilter; kerbTex.anisotropy = 8;
  const kerbMat = new THREE.MeshLambertMaterial({ map: kerbTex });
  const PERIOD = 4;
  function kerb(side) {
    // поперечный профиль: от края асфальта вверх к гребню и вниз к обочине
    const prof = [[HALF - 0.25, 0.085], [HALF + 0.15, 0.16], [HALF + 0.75, 0.2], [HALF + 1.25, 0.06]];
    const pos = [], uv = [], idx = [], P = prof.length;
    for (let k = 0; k <= T.N; k++) {
      const i = k % T.N;
      prof.forEach(([o, y], j) => { const oo = side * o; pos.push(T.x[i] + T.nx[i] * oo, y, T.z[i] + T.nz[i] * oo); uv.push(j / (P - 1), k * T.step / PERIOD); });
      if (k < T.N) for (let j = 0; j < P - 1; j++) {
        const a = k * P + j, b = a + P;
        if (side > 0) idx.push(a, b, a + 1, a + 1, b, b + 1); else idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, kerbMat); m.receiveShadow = true; add(m);
  }
  kerb(1); kerb(-1);

  // ================= старт =================
  const h0 = Math.atan2(T.tx[0], T.tz[0]);
  const chk = canvasTex(128, 32, (g) => { for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#fff'; g.fillRect(x * 8, y * 8, 8, 8); } });
  const sl = add(new THREE.Mesh(new THREE.PlaneGeometry(W, 2.4), new THREE.MeshLambertMaterial({ map: chk })));
  sl.rotation.order = 'YXZ'; sl.rotation.set(-Math.PI / 2, h0, 0); sl.position.set(T.x[0], 0.13, T.z[0]);
  const archMat = new THREE.MeshLambertMaterial({ color: '#2b2f3a' }), archMat2 = new THREE.MeshLambertMaterial({ color: '#e9ecf1' });
  const arch = new THREE.Group();
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(1.2, 8, 1.2), archMat2); p.position.set(s * (HALF + 2.2), 4, 0); p.castShadow = true; arch.add(p);
    const base = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 2), archMat); base.position.set(s * (HALF + 2.2), 0.5, 0); arch.add(base);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(W + 6, 1.8, 1.0), archMat); beam.position.y = 8.4; beam.castShadow = true; arch.add(beam);
  const bannerTex = canvasTex(512, 48, (g, w) => { g.fillStyle = '#ffcf33'; g.fillRect(0, 0, w, 48); g.fillStyle = '#1b1f2a'; g.font = 'bold 34px Rubik, sans-serif'; g.textAlign = 'center'; g.fillText('СТАРТ  •  ФИНИШ', w / 2, 36); });
  for (const s of [1, -1]) { const b = new THREE.Mesh(new THREE.PlaneGeometry(W + 5, 1.35), new THREE.MeshBasicMaterial({ map: bannerTex })); b.position.set(0, 8.4, 0.51 * s); if (s < 0) b.rotation.y = Math.PI; arch.add(b); }
  const lights = [];
  const lbox = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.5, 0.5), archMat); lbox.position.set(0, 6.75, -0.2); arch.add(lbox);
  for (let k = 0; k < 3; k++) {
    const l = new THREE.Mesh(new THREE.CircleGeometry(0.45, 16), new THREE.MeshBasicMaterial({ color: '#3a1010' }));
    l.position.set(-1.25 + k * 1.25, 6.75, -0.46); l.rotation.y = Math.PI; arch.add(l); lights.push(l);
  }
  arch.position.set(T.x[0], 0, T.z[0]); arch.rotation.y = h0; add(arch);

  // ================= отбойники (Racing Kit) =================
  {
    const sz = propSize('racing-kit/barrierRed'), sc = 1.0 / sz.y, thick = sz.z * sc;
    const reds = [], whites = [];
    for (const side of [-1, 1]) {
      const o = side * (WALL + thick / 2);
      for (let k = 0; k < T.N; k += 2) {
        const i = k % T.N, j = (k + 2) % T.N;
        const x1 = T.x[i] + T.nx[i] * o, z1 = T.z[i] + T.nz[i] * o, x2 = T.x[j] + T.nx[j] * o, z2 = T.z[j] + T.nz[j] * o;
        const len = Math.hypot(x2 - x1, z2 - z1), ang = Math.atan2(-(z2 - z1), x2 - x1);
        const it = { x: (x1 + x2) / 2, z: (z1 + z2) / 2, ry: ang, s: sc, sx: (len + 0.15) / sz.x };
        ((k / 2) % 2 ? reds : whites).push(it);
      }
    }
    add(instanced('racing-kit/barrierRed', reds, { tint: { red: th.barrier.red } }));
    add(instanced('racing-kit/barrierWhite', whites, { tint: { grey: th.barrier.grey } }));
  }

  // ================= площадка у старта =================
  const keep = [];                      // где не сажать деревья
  const keepOut = (x, z, r) => keep.push({ x, z, r });
  const blocked = (x, z, pad = 0) => keep.some(k => (x - k.x) ** 2 + (z - k.z) ** 2 < (k.r + pad) ** 2);
  const at = (s, off) => { const i = ((Math.round(s / T.step) % T.N) + T.N) % T.N; return { x: T.x[i] + T.nx[i] * off, z: T.z[i] + T.nz[i] * off, i, nx: T.nx[i], nz: T.nz[i], tx: T.tx[i], tz: T.tz[i] }; };
  const faceRoad = (p, side) => Math.atan2(-side * p.nx, -side * p.nz);   // повернуть +Z модели к дороге
  const sW = (n, w) => w / propSize(n).x;
  const rk = th.rk;
  // трибуны слева
  {
    const n = 'racing-kit/grandStandCovered', s = sW(n, 12), dep = propSize(n).z * s, items = [];
    for (const d of [-14, -2, 10, 22]) { const p = at(d, -(WALL + 3 + dep / 2)); items.push({ x: p.x, z: p.z, ry: faceRoad(p, -1), s }); keepOut(p.x, p.z, 11); }
    add(instanced(n, items, { tint: rk }));
    // зрители — разноцветные кубики на ступенях: ищем сиденья лучом спереди
    const seats = [], sz = propSize(n);
    for (let yy = 0.05; yy < 0.95; yy += 0.022) for (let xx = -0.42; xx <= 0.42; xx += 0.075) {
      const h = rayProp(n, new THREE.Vector3(xx * sz.x, yy * sz.y, sz.z), new THREE.Vector3(0, 0, -1));
      if (h && h.mat === 'red') {
        const top = rayProp(n, new THREE.Vector3(xx * sz.x, h.point.y + 0.001, h.point.z + 0.03), new THREE.Vector3(0, -1, 0));
        if (top && top.point.y > h.point.y - 0.08) seats.push(new THREE.Vector3(xx * sz.x, top.point.y, h.point.z + 0.035));
      }
    }
    // убрать дубли (один ряд ловится несколько раз)
    const uniq = []; for (const p of seats) if (!uniq.some(q => Math.abs(q.x - p.x) < 1e-4 && Math.abs(q.y - p.y) < 0.01)) uniq.push(p);
    const fanG = new THREE.BoxGeometry(0.75, 1.1, 0.7); fanG.translate(0, 0.55, 0);
    const fans = new THREE.InstancedMesh(fanG, new THREE.MeshLambertMaterial({ color: '#fff' }), Math.max(1, items.length * uniq.length));
    const cols = ['#3d6fd1', '#e8402a', '#f2b705', '#2fb59a', '#ee5f93', '#ffffff', '#8a5cd6'].map(c => new THREE.Color(c)), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    let f = 0;
    for (const it of items) {
      q.setFromAxisAngle(up, it.ry);
      for (const p of uniq) {
        if (Math.random() < 0.18) continue;
        const v = new THREE.Vector3(p.x * it.s + rnd(-0.12, 0.12), p.y * it.s, p.z * it.s).applyQuaternion(q);
        m4.compose(new THREE.Vector3(it.x + v.x, v.y, it.z + v.z), q, new THREE.Vector3(1, rnd(0.85, 1.2), 1)); fans.setMatrixAt(f, m4); fans.setColorAt(f, pick(cols)); f++;
      }
    }
    fans.count = f; add(fans);
  }
  // боксы справа
  {
    const n = 'racing-kit/pitsGarage', s = sW(n, 9), dep = propSize(n).z * s, items = [];
    for (let k = 0; k < 6; k++) { const p = at(-30 + k * 9, WALL + 3 + dep / 2); items.push({ x: p.x, z: p.z, ry: faceRoad(p, 1), s }); keepOut(p.x, p.z, 9); }
    add(instanced(n, items, { tint: rk }));
    const no = 'racing-kit/pitsOffice', so = sW(no, 11), po = at(-30 + 6 * 9 + 1, WALL + 3 + propSize(no).z * so / 2);
    add(instanced(no, [{ x: po.x, z: po.z, ry: faceRoad(po, 1), s: so }], { tint: rk })); keepOut(po.x, po.z, 10);
    const tents = [];
    for (let k = 0; k < 3; k++) { const p = at(-22 + k * 16, WALL + 3 + dep + 7); tents.push({ x: p.x, z: p.z, ry: faceRoad(p, 1), s: sW('racing-kit/tent', 7) }); keepOut(p.x, p.z, 7); }
    add(instanced('racing-kit/tent', tents, { tint: rk }));
  }
  // флаги у старта
  {
    const n = 'racing-kit/flagCheckers', s = 8 / propSize(n).y, items = [];
    for (const side of [-1, 1]) { const p = at(-5, side * (WALL + 2.2)); items.push({ x: p.x, z: p.z, ry: faceRoad(p, side), s }); }
    add(instanced(n, items, { tint: rk }));
  }
  // башни-баннеры в поворотах, фонари вдоль трассы, рекламные щиты на прямых
  {
    const towers = { 'racing-kit/bannerTowerRed': [], 'racing-kit/bannerTowerGreen': [] };
    const used = [];
    const cand = [...Array(T.N).keys()].filter(i => T.curv[i] > 0.6).sort((a, b) => T.curv[b] - T.curv[a]);
    for (const i of cand) {
      if (used.some(u => Math.min(Math.abs(u - i), T.N - Math.abs(u - i)) < 60)) continue;
      used.push(i); if (used.length >= 6) break;
      const j = (i + 15) % T.N, turn = angDiff(Math.atan2(T.tx[j], T.tz[j]), Math.atan2(T.tx[i], T.tz[i]));
      const side = turn > 0 ? 1 : -1, ii = (i + 7) % T.N, o = side * (WALL + 4);
      const p = { x: T.x[ii] + T.nx[ii] * o, z: T.z[ii] + T.nz[ii] * o, nx: T.nx[ii], nz: T.nz[ii] };
      const n = used.length % 2 ? 'racing-kit/bannerTowerRed' : 'racing-kit/bannerTowerGreen';
      towers[n].push({ x: p.x, z: p.z, ry: faceRoad(p, side), s: 10 / propSize(n).y }); keepOut(p.x, p.z, 5);
    }
    for (const n in towers) add(instanced(n, towers[n], { tint: rk }));
    const posts = [], pn = 'racing-kit/lightPostLarge';
    for (let s = 70, k = 0; s < T.L - 50; s += 95, k++) {
      const side = k % 2 ? 1 : -1, p = at(s, side * (WALL + 2.6));
      if (blocked(p.x, p.z, 2)) continue;
      posts.push({ x: p.x, z: p.z, ry: faceRoad(p, side), s: 11 / propSize(pn).y }); keepOut(p.x, p.z, 3);
    }
    add(instanced(pn, posts, { tint: rk }));
    // рекламные щиты (свои картинки)
    const ads = [
      ['#ffcf33', '#1b1f2a', 'КАРТ-ГОНКИ', 'жми газ!'], ['#1f8f4e', '#ffffff', 'КИРКА', 'играй в RuStore'],
      ['#e8402a', '#ffffff', 'ШАУРМА 0.4', 'вкусно и быстро'], ['#2b5fd9', '#ffffff', 'OOBI TYRES', 'шины для картов'],
      ['#1b1f2a', '#ffcf33', 'TURBO-COLA', 'освежает на поворотах']
    ].map(([bg, fg, a, b]) => canvasTex(512, 224, (g, w, h) => {
      g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(0, h - 44, w, 44);
      g.fillStyle = fg; g.textAlign = 'center'; g.font = 'italic 900 84px Rubik, sans-serif'; g.fillText(a, w / 2, 112); g.font = 'bold 34px Rubik, sans-serif'; g.fillText(b, w / 2, h - 12);
      g.strokeStyle = fg; g.globalAlpha = 0.6; g.lineWidth = 8; g.strokeRect(10, 10, w - 20, h - 20);
    }));
    const frameMat = new THREE.MeshLambertMaterial({ color: '#4a4f5c' });
    const legG = new THREE.BoxGeometry(0.5, 7, 0.5), boardG = new THREE.BoxGeometry(12, 5.4, 0.5), faceG = new THREE.PlaneGeometry(11.6, 5.0);
    let adK = 0;
    for (let s = 130, k = 0; s < T.L - 80; s += 150, k++) {
      const i = ((Math.round(s / T.step) % T.N) + T.N) % T.N;
      if (T.curv[i] > 0.25) continue;
      const side = k % 2 ? -1 : 1, p = at(s, side * (WALL + 6));
      if (blocked(p.x, p.z, 6)) continue;
      const bb = new THREE.Group();
      for (const lx of [-4.5, 4.5]) { const l = new THREE.Mesh(legG, frameMat); l.position.set(lx, 3.5, -0.2); l.castShadow = true; bb.add(l); }
      const bd = new THREE.Mesh(boardG, frameMat); bd.position.set(0, 7.2, -0.3); bd.castShadow = true; bb.add(bd);
      const fc = new THREE.Mesh(faceG, new THREE.MeshBasicMaterial({ map: ads[adK++ % ads.length] })); fc.position.set(0, 7.2, -0.04); bb.add(fc);
      bb.position.set(p.x, 0, p.z); bb.rotation.y = faceRoad(p, side); add(bb); keepOut(p.x, p.z, 8);
    }
  }

  // ================= природа =================
  const groups = new Map();  // ключ: модель|near — список расстановок
  const put = (n, it, near) => { const k = n + '|' + (near ? 1 : 0); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(it); };
  // spec: names, n, h:[min,max] (высота в метрах), zone: near|far|mid, lat:[min,max] для near, sink
  function scatter(spec) {
    const names = spec.names.filter(hasProp); if (!names.length) return;
    const total = Math.round(spec.n * dens); let placed = 0, tries = 0;
    while (placed < total && tries < total * 6) {
      tries++;
      let x, z;
      if (spec.zone === 'near') {
        const i = (Math.random() * T.N) | 0, o = (Math.random() < 0.5 ? -1 : 1) * rnd(spec.lat[0], spec.lat[1]);
        x = T.x[i] + T.nx[i] * o; z = T.z[i] + T.nz[i] * o;
      } else {
        const a = Math.random() * 6.283, r = spec.zone === 'far' ? rnd(R * 0.6, R + 470) : Math.sqrt(Math.random()) * (R + 200);
        x = cx + Math.cos(a) * r; z = cz + Math.sin(a) * r;
      }
      const n = pick(names), sz = propSize(n), hh = rnd(spec.h[0], spec.h[1]), s = hh / sz.y, rad = Math.max(sz.x, sz.z) * s * 0.5;
      const nr = nearest(T, x, z, -1);
      if (Math.abs(nr.lat) < WALL + 2.5 + rad) continue;
      if (blocked(x, z, rad)) continue;
      const y = heightAt(x, z) - (spec.sink || 0) * s;
      const near = Math.abs(nr.lat) < WALL + 70;
      put(n, { x, y, z, ry: rnd(0, 6.283), s }, near && spec.shadow !== false);
      placed++;
    }
  }
  const tint = th.tint;
  if (themeId === 'forest') {
    const pines = ['tree_pineTallA_detailed', 'tree_pineTallB_detailed', 'tree_pineTallC_detailed', 'tree_pineTallD_detailed', 'tree_pineRoundA', 'tree_pineRoundC', 'tree_pineRoundE'].map(n => 'nature/' + n);
    const leafy = ['tree_oak', 'tree_default', 'tree_detailed', 'tree_fat', 'tree_tall'].map(n => 'nature/' + n);
    scatter({ names: pines, n: 380, h: [12, 20], zone: 'near', lat: [WALL + 5, WALL + 45] });
    scatter({ names: leafy, n: 220, h: [9, 14], zone: 'near', lat: [WALL + 5, WALL + 40] });
    scatter({ names: [...pines, ...pines, 'nature/tree_oak', 'nature/tree_fat', 'nature/tree_tall'], n: 520, h: [12, 22], zone: 'far' });
    scatter({ names: [...pines, 'nature/tree_oak', 'nature/tree_fat', 'nature/tree_default'], n: 280, h: [11, 18], zone: 'mid' });
    scatter({ names: ['nature/plant_bush', 'nature/plant_bushLarge', 'nature/plant_bushDetailed'], n: 260, h: [1.6, 3.2], zone: 'near', lat: [WALL + 3, WALL + 25] });
    scatter({ names: ['nature/flower_redA', 'nature/flower_yellowA', 'nature/flower_purpleA'], n: 320, h: [1.0, 1.7], zone: 'near', lat: [WALL + 3, WALL + 18], shadow: false });
    scatter({ names: ['nature/grass_large', 'nature/grass_leafsLarge', 'nature/grass_leafsLarge'], n: 320, h: [1.0, 2.0], zone: 'near', lat: [WALL + 2.5, WALL + 30], shadow: false });
    scatter({ names: ['nature/rock_largeA', 'nature/rock_largeB', 'nature/rock_largeC', 'nature/stone_largeA', 'nature/stone_largeC'], n: 90, h: [1.5, 4], zone: 'near', lat: [WALL + 4, WALL + 40] });
    scatter({ names: ['nature/stump_oldTall', 'nature/log_large', 'nature/mushroom_redGroup'], n: 50, h: [1.2, 2.4], zone: 'near', lat: [WALL + 4, WALL + 25] });
  } else if (themeId === 'desert') {
    scatter({ names: ['nature/cactus_tall', 'nature/cactus_short'], n: 260, h: [4, 10], zone: 'near', lat: [WALL + 4, WALL + 45] });
    scatter({ names: ['nature/cactus_tall', 'nature/cactus_short'], n: 300, h: [5, 11], zone: 'mid' });
    scatter({ names: ['nature/rock_tallA', 'nature/rock_tallB', 'nature/rock_tallC', 'nature/rock_tallE', 'nature/rock_tallG'], n: 60, h: [9, 18], zone: 'near', lat: [WALL + 12, WALL + 60], sink: 0.05 });
    scatter({ names: ['nature/rock_tallA', 'nature/rock_tallB', 'nature/rock_tallC', 'nature/rock_tallE', 'nature/rock_tallG', 'nature/stone_tallB'], n: 110, h: [18, 45], zone: 'far', sink: 0.05 });
    scatter({ names: ['nature/rock_largeA', 'nature/rock_largeB', 'nature/rock_largeC', 'nature/rock_largeD'], n: 140, h: [2, 6], zone: 'near', lat: [WALL + 3, WALL + 50] });
    scatter({ names: ['nature/plant_bushSmall', 'nature/plant_bush', 'nature/grass_leafsLarge'], n: 300, h: [1.2, 2.4], zone: 'near', lat: [WALL + 3, WALL + 40], shadow: false });
    scatter({ names: ['nature/tree_palmTall', 'nature/tree_palmBend', 'nature/tree_palmDetailedTall'], n: 45, h: [11, 16], zone: 'near', lat: [WALL + 5, WALL + 30] });
    // оазис с пальмами за боксами
    const o = at(10, WALL + 45);
    for (let k = 0; k < 14; k++) { const a = rnd(0, 6.28), r = rnd(0, 16), x = o.x + Math.cos(a) * r, z = o.z + Math.sin(a) * r; if (Math.abs(nearest(T, x, z, -1).lat) > WALL + 8 && !blocked(x, z, 3)) put(pick(['nature/tree_palmTall', 'nature/tree_palmDetailedTall', 'nature/tree_palmBend']), { x, y: heightAt(x, z), z, ry: rnd(0, 6.28), s: rnd(12, 16) / propSize('nature/tree_palmTall').y }, true); }
  } else {
    const snowT = ['holiday/tree-snow-a', 'holiday/tree-snow-b', 'holiday/tree-snow-c'];
    const pines = ['nature/tree_pineTallA_detailed', 'nature/tree_pineTallC_detailed', 'nature/tree_pineRoundC'];
    scatter({ names: snowT, n: 340, h: [11, 19], zone: 'near', lat: [WALL + 5, WALL + 45] });
    scatter({ names: ['holiday/tree-snow-c', 'holiday/tree-snow-c', 'holiday/tree-snow-a', ...pines], n: 520, h: [12, 22], zone: 'far' });
    scatter({ names: ['holiday/tree-snow-c', 'holiday/tree-snow-b'], n: 200, h: [10, 17], zone: 'mid' });
    scatter({ names: ['holiday/rocks-large', 'holiday/rocks-medium', 'holiday/rocks-small'], n: 130, h: [2.5, 7], zone: 'near', lat: [WALL + 4, WALL + 50] });
    scatter({ names: ['holiday/snow-pile', 'holiday/snow-bunker'], n: 200, h: [1.2, 3], zone: 'near', lat: [WALL + 3, WALL + 30] });
    scatter({ names: ['holiday/snowman'], n: 14, h: [4, 5.5], zone: 'near', lat: [WALL + 4, WALL + 12] });
    // ёлка с подарками за боксами
    const o = at(12, WALL + 34);
    if (!blocked(o.x, o.z, 4)) {
      put('holiday/tree-decorated-snow', { x: o.x, y: 0, z: o.z, ry: 0, s: 17 / propSize('holiday/tree-decorated-snow').y }, true); keepOut(o.x, o.z, 8);
      for (let k = 0; k < 9; k++) { const a = k / 9 * 6.28, r = rnd(5, 7.5); put(pick(['holiday/present-a-cube', 'holiday/present-b-round', 'holiday/present-a-rectangle']), { x: o.x + Math.cos(a) * r, y: 0, z: o.z + Math.sin(a) * r, ry: rnd(0, 6), s: rnd(1.4, 2.4) / propSize('holiday/present-a-cube').y }, true); }
      for (const d of [-1, 1]) { const p = { x: o.x + d * 11, z: o.z + 4 }; put('holiday/reindeer', { x: p.x, y: 0, z: p.z, ry: rnd(0, 6), s: 4.5 / propSize('holiday/reindeer').y }, true); }
      put('holiday/sled', { x: o.x + 4, y: 0, z: o.z - 10, ry: 1, s: 2.2 / propSize('holiday/sled').y }, true);
    }
    // фонари вдоль стартовой прямой
    for (let d = -40; d <= 60; d += 20) for (const side of [-1, 1]) { const p = at(d, side * (WALL + 2.2)); if (!blocked(p.x, p.z, 1)) put('holiday/lantern', { x: p.x, y: 0, z: p.z, ry: 0, s: 5 / propSize('holiday/lantern').y }, true); }
  }
  for (const [k, items] of groups) { const [n, near] = k.split('|'); add(instanced(n, items, { tint, shadow: near === '1' })); }

  // ================= снегопад =================
  let snow = null;
  if (th.snowfall) {
    const NS = quality === 'low' ? 500 : 1400, pos = new Float32Array(NS * 3);
    for (let i = 0; i < NS; i++) { pos[i * 3] = rnd(-60, 60); pos[i * 3 + 1] = rnd(0, 40); pos[i * 3 + 2] = rnd(-60, 60); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const flake = canvasTex(32, 32, (c) => { const gr = c.createRadialGradient(16, 16, 1, 16, 16, 15); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, 32, 32); });
    snow = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.45, map: flake, transparent: true, depthWrite: false, color: '#ffffff' }));
    snow.frustumCulled = false; add(snow);
  }

  function update(dt, cam) {
    sky.position.copy(cam);
    clouds.position.x += dt * 1.5; if (clouds.position.x > 300) clouds.position.x -= 600;
    if (snow) {
      const p = snow.geometry.attributes.position, a = p.array;
      for (let i = 0; i < a.length; i += 3) {
        a[i + 1] -= dt * 3.2; a[i] += Math.sin(a[i + 1] * 0.3 + i) * dt * 0.6;
        const dx = a[i] - cam.x, dz = a[i + 2] - cam.z;
        if (dx > 60) a[i] -= 120; else if (dx < -60) a[i] += 120;
        if (dz > 60) a[i + 2] -= 120; else if (dz < -60) a[i + 2] += 120;
        if (a[i + 1] < cam.y - 20) a[i + 1] += 40; else if (a[i + 1] > cam.y + 20) a[i + 1] -= 40;
      }
      p.needsUpdate = true;
    }
  }
  function setLights(nOn, go) { lights.forEach((l, k) => l.material.color.set(go ? '#3cff6a' : k < nOn ? '#ff3a2a' : '#3a1010')); }
  function dispose() {
    // общие материалы/геометрии моделей (props.js) не трогаем — только своё
    group.traverse(o => {
      if (o.userData.lib) { o.dispose(); return; }
      if (o.geometry) o.geometry.dispose();
      if (o.material) for (const m of [].concat(o.material)) { if (m.map) m.map.dispose(); m.dispose(); }
    });
  }
  return { group, theme: th, update, setLights, dispose, skyRadius: SKY_R, heightAt };
}
