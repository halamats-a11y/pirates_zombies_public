// Карт-гонки: рендер, меню, камера, ввод, HUD.
import * as THREE from 'three';
import { MODELS, COLORS, HELMETS, TRACKS, DIFFS, LAPS_OPT, RIVALS_OPT, Save, Records } from './data.js';
import { buildTrack, trackSvgPath, angDiff } from './track.js';
import { buildWorld, THEMES, canvasTex, PROP_LIST } from './world.js';
import { loadProps } from './props.js';
import { loadKarts, kartThumb } from './kart.js';
import { createRace, fmt, MAXV } from './race.js';
import { Sound } from './sound.js';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const IS_TOUCH = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;
if (IS_TOUCH) document.body.classList.add('touch');
const GFX = Save.get('gfx') === 'auto' ? (IS_TOUCH ? 'mid' : 'high') : Save.get('gfx');

// ================== рендер и сцена ==================
const renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: GFX !== 'low', powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, GFX === 'high' ? 2 : GFX === 'mid' ? 1.5 : 1));
renderer.shadowMap.enabled = GFX !== 'low'; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.8, 1600);
const hemi = new THREE.HemisphereLight('#dff1ff', '#5c7a3a', 1.6);
const sun = new THREE.DirectionalLight('#fff3dc', 2.3);
sun.castShadow = GFX !== 'low';
const SM = GFX === 'high' ? 2048 : 1024; sun.shadow.mapSize.set(SM, SM);
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 260 });
sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.04;
scene.add(hemi, sun, sun.target);

// дым и следы шин — общие для всех гонок
const smokeTex = canvasTex(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); });
const SMOKE = [];
for (let i = 0; i < 90; i++) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, color: '#e8e8e8', transparent: true, opacity: 0, depthWrite: false }));
  s.visible = false; scene.add(s); SMOKE.push({ s, life: 0, max: 1, vx: 0, vz: 0, nitro: false });
}
let smokeI = 0;
function puff(x, z, vx, vz, nitro) {
  const p = SMOKE[smokeI = (smokeI + 1) % SMOKE.length];
  p.s.visible = true; p.s.position.set(x, 0.5, z); p.life = p.max = nitro ? 0.35 : rnd(0.6, 1.0); p.vx = vx; p.vz = vz; p.nitro = nitro;
  p.s.material.color.set(nitro ? '#5fc8ff' : (theme && theme.snowfall ? '#ffffff' : '#e8e8e8')); p.s.scale.setScalar(nitro ? 0.9 : 1.2);
}
const SKID_N = 800;
const skidGeo = new THREE.PlaneGeometry(0.35, 0.9); skidGeo.rotateX(-Math.PI / 2);
const skids = new THREE.InstancedMesh(skidGeo, new THREE.MeshBasicMaterial({ color: '#1a1a1a', transparent: true, opacity: 0.35, depthWrite: false }), SKID_N);
skids.count = 0; skids.frustumCulled = false; scene.add(skids);
let skidI = 0; const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), tmpV = new THREE.Vector3();
function skidMark(x, z, h) {
  q.setFromAxisAngle(up, h); tmpV.set(x, 0.1, z); mtx.compose(tmpV, q, one);
  skids.setMatrixAt(skidI, mtx); skidI = (skidI + 1) % SKID_N; skids.count = Math.max(skids.count, skidI === 0 ? SKID_N : skidI); skids.instanceMatrix.needsUpdate = true;
}
function clearFx() { skids.count = 0; skidI = 0; for (const p of SMOKE) { p.life = 0; p.s.visible = false; } }

// ================== трасса и гонка ==================
let track = null, T = null, world = null, theme = null, race = null;
let mode = 'menu';   // 'menu' — экраны поверх 3D, 'race' — заезд
let paused = false, shake = 0;

function setTrack(id) {
  const tr = TRACKS.find(t => t.id === id) || TRACKS[0];
  if (track === tr && world) return;
  if (race) { race.dispose(); race = null; }
  if (world) { scene.remove(world.group); world.dispose(); }
  track = tr; T = buildTrack(tr.pts);
  world = buildWorld(T, tr.theme, GFX); scene.add(world.group);
  theme = THEMES[tr.theme];
  scene.background = new THREE.Color(theme.skyHor);
  scene.fog = new THREE.Fog(theme.fog, 220, world.skyRadius * 0.85);
  camera.far = world.skyRadius * 1.1; camera.updateProjectionMatrix();
  renderer.toneMappingExposure = theme.exposure;
  hemi.color.set(theme.hemi[0]); hemi.groundColor.set(theme.hemi[1]); hemi.intensity = theme.hemi[2];
  sun.color.set(theme.sun[0]); sun.intensity = theme.sun[1];
  setupMinimap(); clearFx();
}
function raceOpts() {
  return { laps: Save.get('laps'), rivals: Save.get('rivals'), diff: Save.get('diff'), model: Save.get('model'), color: Save.get('color'), helmet: Save.get('helmet') };
}
const raceUI = {
  big, flash, shake: v => { shake = Math.max(shake, v); },
  hint: k => { if (msgT > 0.3) return; flash(k === 'stuck' ? (IS_TOUCH ? 'Застрял? Жми ТОРМ — задний ход' : 'Застрял? S — задний ход') : 'Не туда! Разворачивайся'); },
  finished: r => showResults(r)
};
// пересобрать стартовую решётку (в меню — как фон)
function newRace() {
  if (race) race.dispose();
  race = createRace(scene, T, world, raceOpts(), raceUI);
  race.sync(0, 0);
}

// ================== ввод ==================
const keys = new Set();
const touchSt = { L: false, R: false, G: false, B: false, D: false };
addEventListener('keydown', e => {
  keys.add(e.code);
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.code === 'Escape' || e.code === 'KeyP') { if (mode === 'race') togglePause(); else if (screenBack) screenBack(); }
  if (e.code === 'KeyM') { Save.set('snd', Save.get('snd') ? 0 : 1); Sound.applyToggles(); muteIcon(); }
  if (e.code === 'KeyR' && mode === 'race' && !resultsShown) { paused = false; startRace(); }
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); for (const k in touchSt) touchSt[k] = false; });
for (const id of ['L', 'R', 'G', 'B', 'D']) {
  const el = $('t' + id), ptrs = new Set();
  const upd = () => { touchSt[id] = ptrs.size > 0; el.classList.toggle('on', touchSt[id]); };
  el.addEventListener('pointerdown', e => { e.preventDefault(); ptrs.add(e.pointerId); try { el.setPointerCapture(e.pointerId); } catch (_) {} upd(); Sound.init(); });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, e => { ptrs.delete(e.pointerId); upd(); });
}
const K = (...c) => c.some(x => keys.has(x));
function playerInput() {
  const left = K('KeyA', 'ArrowLeft') || touchSt.L, right = K('KeyD', 'ArrowRight') || touchSt.R;
  return {
    steer: (left ? 1 : 0) - (right ? 1 : 0),  // c.h растёт = поворот влево
    thr: K('KeyW', 'ArrowUp') || touchSt.G ? 1 : 0,
    brk: K('KeyS', 'ArrowDown') || touchSt.B ? 1 : 0,
    hand: K('Space', 'ShiftLeft', 'ShiftRight') || touchSt.D
  };
}

// ================== HUD ==================
let bigT = 0, msgT = 0;
function big(t, dur = 0.9) { $('big').textContent = t; $('big').classList.add('on'); bigT = dur; }
function flash(t) { $('msg').textContent = t; $('msg').classList.add('on'); msgT = 2.2; }
const muteIcon = () => { $('mute').textContent = Save.get('snd') ? '🔊' : '🔇'; };
muteIcon();
$('mute').onclick = () => { Sound.init(); Save.set('snd', Save.get('snd') ? 0 : 1); Sound.applyToggles(); muteIcon(); };
$('pause').onclick = () => togglePause();

const mm = $('mm'), mg = mm.getContext('2d');
let mmB = null;
function setupMinimap() {
  const B = T.box, s = 220 / Math.max(B.x1 - B.x0, B.z1 - B.z0);
  mmB = { x0: B.x0, z0: B.z0, s, ox: (260 - (B.x1 - B.x0) * s) / 2, oz: (260 - (B.z1 - B.z0) * s) / 2 };
}
const MX = x => mmB.ox + (x - mmB.x0) * mmB.s, MZ = z => mmB.oz + (z - mmB.z0) * mmB.s;
function drawMinimap() {
  mg.clearRect(0, 0, 260, 260);
  mg.lineJoin = 'round'; mg.beginPath();
  for (let i = 0; i <= T.N; i += 2) { const j = i % T.N; i ? mg.lineTo(MX(T.x[j]), MZ(T.z[j])) : mg.moveTo(MX(T.x[j]), MZ(T.z[j])); }
  mg.closePath(); mg.strokeStyle = 'rgba(255,255,255,.85)'; mg.lineWidth = 9; mg.stroke(); mg.strokeStyle = '#4a4d55'; mg.lineWidth = 6; mg.stroke();
  mg.fillStyle = '#fff'; mg.fillRect(MX(T.x[0]) - 6, MZ(T.z[0]) - 2, 12, 4);
  for (const c of [...race.cars].reverse()) { mg.beginPath(); mg.arc(MX(c.x), MZ(c.z), c === race.me ? 9 : 6, 0, 7); mg.fillStyle = c.color; mg.fill(); mg.lineWidth = c === race.me ? 3.5 : 2.5; mg.strokeStyle = c === race.me ? '#ffcf33' : '#fff'; mg.stroke(); }
}
function hud() {
  const me = race.me, order = race.standings(), place = order.indexOf(me) + 1;
  $('pos').innerHTML = place + '<small>/' + race.NC + '</small>';
  $('lap').textContent = clamp(me.lap, 1, race.LAPS) + '/' + race.LAPS;
  $('time').textContent = fmt(race.state === 'done' ? me.finished : race.raceT);
  $('kmh').textContent = Math.round(Math.abs(me.fv || 0) * 3.6);
  $('board').innerHTML = order.map((c, i) => `<div class="${c === me ? 'me' : ''}"><i>${i + 1}</i><span class="dot" style="background:${c.color}"></span>${c.name}</div>`).join('');
  drawMinimap();
}

// ================== камера ==================
const cam = { x: 0, y: 30, z: 0, lx: 0, ly: 0, lz: 0, fov: 60, orbit: 0 };
let viewShift = { x: 0, y: 0 };  // сдвиг картинки, чтобы карт не прятался за меню
function camTarget() {
  const me = race.me, sp = Math.hypot(me.vx, me.vz), cm = [0.82, 1, 1.25][Save.get('cam')] || 1;
  if (mode === 'menu') {
    // качаемся дугой позади карта (спереди стоят соперники и закрывают вид)
    const close = screenName === 'garage', r = close ? 9 : 12, hgt = close ? 3.6 : 5;
    const a = me.h + Math.PI + Math.sin(cam.orbit) * (close ? 1.9 : 1.15);
    return { x: me.x + Math.sin(a) * r, y: hgt, z: me.z + Math.cos(a) * r, lx: me.x, ly: close ? 1.2 : 1.6, lz: me.z, k: 3 };
  }
  const back = (9.0 + sp * 0.03) * cm, hh = 5.2 * cm;
  const vh = sp > 6 ? Math.atan2(me.vx, me.vz) : me.h;
  const hd = me.h + angDiff(vh, me.h) * 0.35;
  return { x: me.x - Math.sin(hd) * back, y: hh, z: me.z - Math.cos(hd) * back, lx: me.x + Math.sin(me.h) * 9, ly: 0.8, lz: me.z + Math.cos(me.h) * 9, k: 7 };
}
function snapCamera() { Object.assign(cam, camTarget()); }
function updateCamera(dt) {
  if (mode === 'menu') cam.orbit += dt * (screenName === 'garage' ? 0.3 : 0.12);
  const t = camTarget(), k = 1 - Math.exp(-t.k * dt);
  cam.x = lerp(cam.x, t.x, k); cam.y = lerp(cam.y, t.y, k); cam.z = lerp(cam.z, t.z, k);
  cam.lx = lerp(cam.lx, t.lx, Math.min(1, k * 1.6)); cam.ly = lerp(cam.ly, t.ly, k); cam.lz = lerp(cam.lz, t.lz, Math.min(1, k * 1.6));
  const s = shake * shake * 0.5;
  camera.position.set(cam.x + rnd(-s, s), cam.y + rnd(-s, s) * 0.5, cam.z + rnd(-s, s));
  camera.lookAt(cam.lx, cam.ly, cam.lz);
  const port = innerWidth < innerHeight, sp = Math.hypot(race.me.vx, race.me.vz);
  const f = mode === 'menu' ? (port ? 70 : 50) : (port ? 80 : 60) + sp * (port ? 0.22 : 0.32);
  cam.fov = lerp(cam.fov, f, 1 - Math.exp(-4 * dt)); camera.fov = cam.fov;
  // сдвиг кадра под меню
  const w = innerWidth, h = innerHeight;
  if (viewShift.x || viewShift.y) camera.setViewOffset(w, h, viewShift.x, viewShift.y, w, h); else camera.clearViewOffset();
  camera.updateProjectionMatrix();
  shake = Math.max(0, shake - dt * 2.5);
  sun.position.set(cam.lx + 50, 90, cam.lz + 30); sun.target.position.set(cam.lx, 0, cam.lz);
}

// ================== экраны ==================
const ui = $('ui');
let screenName = '', screenBack = null, resultsShown = false;
function screen(name, html, back, center) {
  screenName = name; screenBack = back || null;
  ui.innerHTML = `<div class="screen${center ? ' center' : ''}">${html}</div>` + (IS_TOUCH && document.fullscreenEnabled && mode === 'menu' ? '<div class="rb" id="fs">⛶</div>' : '');
  ui.querySelectorAll('button,.btn').forEach(b => b.addEventListener('click', () => { Sound.init(); Sound.click(); }));
  if ($('fs')) $('fs').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); };
  layoutShift();
}
function layoutShift() {
  const el = ui.querySelector('.screen');
  if (!el || mode !== 'menu' || el.classList.contains('center')) { viewShift = { x: 0, y: 0 }; return; }
  const port = innerWidth <= innerHeight;
  viewShift = port ? { x: 0, y: Math.round(el.offsetHeight / 2) } : { x: -Math.round(el.offsetWidth / 2), y: 0 };
}
const seg = (key, opts, labels) => `<div class="seg" data-key="${key}">${opts.map((o, i) => `<button data-v="${o}" class="${String(Save.get(key)) === String(o) ? 'on' : ''}">${labels ? labels[i] : o}</button>`).join('')}</div>`;
function bindSeg(onChange) {
  ui.querySelectorAll('.seg').forEach(s => s.querySelectorAll('button').forEach(b => b.onclick = () => {
    const key = s.dataset.key, v = isNaN(+b.dataset.v) ? b.dataset.v : +b.dataset.v;
    Save.set(key, v); s.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    onChange && onChange(key, v);
  }));
}

function mainMenu() {
  Sound.music('menu');
  screen('main', `
    <div class="logo">КАРТ-<span>ГОНКИ</span></div>
    <div class="sub">Гонки на картах · ${TRACKS.length} трассы · до 7 соперников</div>
    <div class="grow"></div>
    <button class="btn big" id="b_quick"><span class="ic">🏁</span>Быстрая гонка</button>
    <button class="btn alt" id="b_kart"><span class="ic">🎨</span>Мой карт</button>
    <button class="btn alt off" id="b_career"><span class="ic">🏆</span>Карьера<span class="soon">скоро</span></button>
    <button class="btn alt off" id="b_endless"><span class="ic">🛣️</span>Бесконечная дорога<span class="soon">скоро</span></button>
    <button class="btn alt" id="b_set"><span class="ic">⚙️</span>Настройки</button>
    <div class="tiny">Модели: Kenney.nl (CC0)</div>`);
  $('b_quick').onclick = quickMenu;
  $('b_kart').onclick = () => garage(mainMenu);
  $('b_set').onclick = () => settings(mainMenu);
  $('b_career').onclick = $('b_endless').onclick = () => toast('Этот режим появится в следующих обновлениях');
}
function toast(t) {
  const d = document.createElement('div'); d.textContent = t;
  d.style.cssText = 'position:fixed;left:50%;bottom:calc(24px + env(safe-area-inset-bottom));transform:translateX(-50%);background:#ffcf33;color:#1b1f2a;font-weight:800;padding:10px 16px;border-radius:12px;z-index:60;box-shadow:0 8px 20px rgba(0,0,0,.35);max-width:90%;text-align:center';
  document.body.appendChild(d); setTimeout(() => d.remove(), 2200);
}
function trackCard(t) {
  const p = trackSvgPath(t.pts, 100, 12), th = THEMES[t.theme];
  const rec = Records.best(t.id, Save.get('laps'));
  return `<button class="trk ${t.id === Save.get('track') ? 'on' : ''}" data-t="${t.id}">
    <svg viewBox="0 0 100 100" style="background:${th.ground[0]}"><path d="${p.d}" fill="none" stroke="#fff" stroke-width="9" stroke-linejoin="round"/><path d="${p.d}" fill="none" stroke="#4a4d55" stroke-width="5.5" stroke-linejoin="round"/><circle cx="${p.sx}" cy="${p.sz}" r="5" fill="#ffcf33" stroke="#1b1f2a" stroke-width="1.5"/></svg>
    <span><b>${t.name}</b><small>${t.desc}</small><small class="rec">${rec ? '🏆 Рекорд: ' + fmt(rec) : ''}</small></span></button>`;
}
function quickMenu() {
  Sound.music('menu');
  screen('quick', `
    <h1>Быстрая гонка</h1><h2>Выбери трассу и правила заезда</h2>
    <div class="lbl">Трасса</div><div class="tracks">${TRACKS.map(trackCard).join('')}</div>
    <div class="lbl">Круги</div>${seg('laps', LAPS_OPT)}
    <div class="lbl">Соперники</div>${seg('rivals', RIVALS_OPT)}
    <div class="lbl">Сложность</div>${seg('diff', DIFFS.map(d => d.id), DIFFS.map(d => d.name))}
    <div class="keys">${IS_TOUCH ? 'Слева — руль ◀ ▶. Справа — ГАЗ, ТОРМ и ДРИФТ: зажми ДРИФТ и поверни на скорости.' : '<b>W A S D</b> / стрелки — езда · <b>Пробел</b> + поворот — дрифт · <b>R</b> — заново · <b>Esc</b> — пауза'}</div>
    <div class="grow"></div>
    <button class="btn big" id="b_go">Поехали!</button>
    <div class="row2"><button class="btn alt" id="b_kart">🎨 Мой карт</button><button class="btn alt" id="b_back">Назад</button></div>`, mainMenu);
  ui.querySelectorAll('.trk').forEach(b => b.onclick = () => {
    if (b.dataset.t === Save.get('track')) return;
    Save.set('track', b.dataset.t); ui.querySelectorAll('.trk').forEach(x => x.classList.toggle('on', x === b));
    setTrack(b.dataset.t); newRace(); snapCamera();
  });
  bindSeg((k) => { newRace(); if (k === 'laps') { const sc = ui.querySelector('.screen').scrollTop; quickMenu(); ui.querySelector('.screen').scrollTop = sc; } });
  $('b_go').onclick = () => startRace();
  $('b_back').onclick = mainMenu;
  $('b_kart').onclick = () => garage(quickMenu);
}
function garage(back) {
  const col = () => (COLORS.find(c => c.id === Save.get('color')) || COLORS[0]);
  const render = () => {
    screen('garage', `
      <h1>Мой карт</h1><h2>Модель, краска и шлем — меняй сколько хочешь</h2>
      <div class="lbl">Модель</div>
      <div class="kp">${MODELS.map(m => `<button data-m="${m.id}" class="${m.id === Save.get('model') ? 'on' : ''}"><img src="${kartThumb(m.id, col().hex, HELMETS[Save.get('helmet')])}" alt=""><span>${m.name}</span></button>`).join('')}</div>
      <div class="lbl">Краска · <span style="opacity:1;color:#fff">${col().name}</span></div>
      <div class="sw">${COLORS.map(c => `<button data-c="${c.id}" class="${c.id === col().id ? 'on' : ''}" style="background:${c.hex}" title="${c.name}"></button>`).join('')}</div>
      <div class="lbl">Шлем</div>
      <div class="sw sm">${HELMETS.map((h, i) => `<button data-h="${i}" class="${i === Save.get('helmet') ? 'on' : ''}" style="background:${h}"></button>`).join('')}</div>
      <div class="grow"></div>
      <button class="btn big" id="b_done">Готово</button>`, back);
    ui.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { Save.set('model', b.dataset.m); newRace(); render(); });
    ui.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { Save.set('color', b.dataset.c); newRace(); render(); });
    ui.querySelectorAll('[data-h]').forEach(b => b.onclick = () => { Save.set('helmet', +b.dataset.h); newRace(); render(); });
    $('b_done').onclick = back;
  };
  render();
}
function settings(back) {
  screen('settings', `
    <h1>Настройки</h1><h2>Сохраняются на этом устройстве</h2>
    <div class="opt"><span>Звуки</span>${seg('snd', [1, 0], ['Вкл', 'Выкл'])}</div>
    <div class="opt"><span>Музыка</span>${seg('mus', [1, 0], ['Вкл', 'Выкл'])}</div>
    <div class="opt"><span>Камера</span>${seg('cam', [0, 1, 2], ['Близко', 'Обычно', 'Далеко'])}</div>
    <div class="lbl">Графика</div>${seg('gfx', ['auto', 'low', 'mid', 'high'], ['Авто', 'Низкая', 'Средняя', 'Высокая'])}
    <div class="tiny" style="text-align:left;margin-top:8px">Если игра тормозит на телефоне — поставь «Низкая». Сейчас: ${({ low: 'низкая', mid: 'средняя', high: 'высокая' })[GFX]}.</div>
    <div class="grow"></div>
    <button class="btn big" id="b_done">Готово</button>
    <div class="tiny"><a href="proto.html">Старые тестовые заезды</a></div>`, back);
  bindSeg((k) => { if (k === 'snd' || k === 'mus') { Sound.init(); Sound.applyToggles(); muteIcon(); } if (k === 'gfx') { sessionStorage.setItem('kart_reopen', 'settings'); location.reload(); } });
  $('b_done').onclick = back;
}

// ================== заезд ==================
function startRace() {
  Sound.init(); Sound.music('race');
  mode = 'race'; paused = false; resultsShown = false; ui.innerHTML = ''; screenName = ''; screenBack = null; viewShift = { x: 0, y: 0 };
  document.body.classList.add('racing');
  if (!race || race.state !== 'grid') newRace();
  clearFx(); race.start(); snapCamera(); hud();
}
function togglePause() {
  if (mode !== 'race' || resultsShown) return;
  paused = !paused;
  if (paused) {
    Sound.silence();
    screen('pause', `<h1>Пауза</h1><h2>${track.name} · круг ${clamp(race.me.lap, 1, race.LAPS)} из ${race.LAPS}</h2>
      <button class="btn" id="b_res">Продолжить</button><button class="btn alt" id="b_rst">Заново</button><button class="btn alt" id="b_set">Настройки</button><button class="btn alt" id="b_menu">Выйти в меню</button>`, togglePause, true);
    $('b_res').onclick = togglePause; $('b_rst').onclick = () => { paused = false; newRace(); startRace(); };
    $('b_set').onclick = () => settings(() => { paused = false; togglePause(); });
    $('b_menu').onclick = toMenu;
  } else { ui.innerHTML = ''; screenName = ''; screenBack = null; last = performance.now(); }
}
function toMenu() {
  mode = 'menu'; paused = false; resultsShown = false;
  document.body.classList.remove('racing'); Sound.silence();
  $('big').classList.remove('on'); $('msg').classList.remove('on');
  clearFx(); newRace(); cam.orbit = 0;
  mainMenu();
}
function showResults(r) {
  if (mode !== 'race') return;
  resultsShown = true;
  const rec = Records.submit(track.id, r.laps, r.time, r.bestLap);
  const best = Records.best(track.id, r.laps), bestLap = Records.lap(track.id);
  const winner = r.rows[0];
  const rows = r.rows.map((x, i) => `<tr class="${x.me ? 'me' : ''}"><td>${i + 1}.</td><td><span class="dot" style="background:${x.color}"></span>${x.name}</td><td class="${x.time == null ? 'est' : ''}">${x.time != null ? (i === 0 ? fmt(x.time) : '+' + (x.time - winner.time).toFixed(1) + ' с') : '≈ ' + fmt(x.est)}</td></tr>`).join('');
  const nextT = TRACKS[(TRACKS.indexOf(track) + 1) % TRACKS.length];
  screen('results', `
    <div class="place">${r.place}<small>/${r.rows.length}</small></div>
    <h1>${r.place === 1 ? 'Победа!' : r.place <= 3 ? 'На подиуме!' : r.place + ' место'}</h1><h2>${track.name} · ${r.laps} ${r.laps === 1 ? 'круг' : r.laps < 5 ? 'круга' : 'кругов'}</h2>
    <div class="stat"><div><span class="lb">Время</span><b>${fmt(r.time)}</b>${rec.newBest ? '<span class="new">новый рекорд!</span>' : ''}</div><div><span class="lb">Лучший круг</span><b>${fmt(r.bestLap)}</b>${rec.newLap ? '<span class="new">рекорд трассы!</span>' : ''}</div><div><span class="lb">Рекорд</span><b>${fmt(best)}</b></div></div>
    <table class="res">${rows}</table>
    <button class="btn" id="b_again">Ещё раз</button>
    <div class="row2"><button class="btn alt" id="b_next">→ ${nextT.name}</button><button class="btn alt" id="b_menu">В меню</button></div>`, null, true);
  $('b_again').onclick = () => { newRace(); startRace(); };
  $('b_next').onclick = () => { Save.set('track', nextT.id); setTrack(nextT.id); newRace(); startRace(); };
  $('b_menu').onclick = toMenu;
}

// ================== цикл ==================
let last = performance.now(), hudT = 0;
function effects(dt) {
  for (const c of race.cars) {
    const back = -1.4, sh = Math.sin(c.h), ch = Math.cos(c.h);
    if (c.skid && Math.random() < 0.6) {
      for (const s of [-0.95, 0.95]) {
        const x = c.x + sh * back + ch * s, z = c.z + ch * back - sh * s;
        skidMark(x, z, c.h); if (Math.random() < 0.35) puff(x, z, rnd(-1, 1), rnd(-1, 1), false);
      }
    }
    if (c.off && Math.abs(c.fv) > 10 && Math.random() < 0.25) puff(c.x - sh * 1.8, c.z - ch * 1.8, 0, 0, false);
  }
  for (const p of SMOKE) {
    if (p.life <= 0) continue;
    p.life -= dt; const a = p.life / p.max;
    p.s.position.x += p.vx * dt; p.s.position.z += p.vz * dt; p.s.position.y += dt * 0.8;
    p.s.material.opacity = a * (p.nitro ? 0.8 : 0.45); p.s.scale.setScalar((p.nitro ? 0.6 : 1.2) + (1 - a) * (p.nitro ? 0.6 : 2.6));
    if (p.life <= 0) p.s.visible = false;
  }
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!race) return;
  if (!paused) {
    if (mode === 'race') {
      const steps = Math.ceil(dt / (1 / 120)), h = dt / steps, tb = window.RACE_TURBO || 1;
      for (let i = 0; i < steps * tb; i++) race.update(h, playerInput);
      effects(dt);
      const me = race.me, sp01 = clamp(Math.abs(me.fv || 0) / MAXV, 0, 1.3);
      Sound.engine(sp01, me.inp ? me.inp.thr : 0, me.skid ? clamp(Math.hypot(me.vx, me.vz) / 25, 0.4, 1) : 0);
      hudT -= dt; if (hudT <= 0) { hudT = 0.1; hud(); }
    }
    if (bigT > 0) { bigT -= dt; if (bigT <= 0) $('big').classList.remove('on'); }
    if (msgT > 0) { msgT -= dt; if (msgT <= 0) $('msg').classList.remove('on'); }
    race.sync(dt, now);
    updateCamera(dt);
    world.update(dt, camera.position);
  }
  renderer.render(scene, camera);
}
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  layoutShift();
}
addEventListener('resize', resize);
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (mode === 'race' && !paused && !resultsShown) togglePause(); Sound.silence(); } });
// первый звук — после первого касания (требование браузеров)
addEventListener('pointerdown', () => Sound.init(), { once: true });
addEventListener('keydown', () => Sound.init(), { once: true });

// ================== запуск ==================
(async () => {
  try {
    await loadKarts(p => { $('lbar').style.width = (p * 30) + '%'; });
    $('ltxt').textContent = 'Загружаем трассы…';
    await loadProps(PROP_LIST, p => { $('lbar').style.width = (30 + p * 50) + '%'; });
  } catch (e) { $('ltxt').textContent = 'Не загрузились модели. Обнови страницу.'; console.error(e); return; }
  $('ltxt').textContent = 'Строим трассу…'; $('lbar').style.width = '90%';
  await new Promise(r => setTimeout(r, 30));
  setTrack(Save.get('track')); newRace();
  resize(); cam.orbit = 0.6; snapCamera();
  $('lbar').style.width = '100%';
  const reopen = sessionStorage.getItem('kart_reopen'); sessionStorage.removeItem('kart_reopen');
  if (reopen === 'settings') settings(mainMenu); else mainMenu();
  requestAnimationFrame(frame);
  $('loading').style.opacity = 0; setTimeout(() => $('loading').remove(), 450);
  window.GAME = { renderer, snapCamera, get race() { return race; }, get mode() { return mode; }, keys, touchSt, startRace, toMenu, setTrack, newRace, get screen() { return screenName; } };
})();
