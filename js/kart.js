// Карты из Kenney Car Kit: загрузка, перекраска, превью.
import * as THREE from 'three';
import { GLTFLoader } from '../lib/addons/loaders/GLTFLoader.js';
import { MODELS } from './data.js';

export const KART_SCALE = 3.1;
const SRC = {};

export async function loadKarts(onProgress) {
  const L = new GLTFLoader();
  let done = 0;
  await Promise.all(MODELS.map(m => L.loadAsync('models/car-kit/kart-' + m.id + '.glb').then(g => { SRC[m.id] = g.scene; onProgress && onProgress(++done / MODELS.length); })));
}

// model — id модели, color — цвет корпуса, helmet — цвет шлема/пилота
export function makeKart(model, color, helmet = '#ffffff', opts = {}) {
  const g = new THREE.Group();
  const m = SRC[model].clone(true);
  m.scale.setScalar(KART_SCALE);
  const wheels = [], front = [];
  let driver = null;
  const col = new THREE.Color(color), hcol = new THREE.Color(helmet);
  m.traverse(o => {
    if (o.isMesh) { o.castShadow = !opts.noShadow; o.receiveShadow = false; }
    if (o.isMesh && o.name.startsWith('kart-')) { o.material = o.material.clone(); o.material.userData.own = true; o.material.color = new THREE.Color('#ffffff').lerp(col, 0.85); }
    if (o.isMesh && o.name === 'character' && helmet.toLowerCase() !== '#ffffff') { o.material = o.material.clone(); o.material.userData.own = true; o.material.color = new THREE.Color('#ffffff').lerp(hcol, 0.7); }
    if (o.name && o.name.startsWith('wheel-')) { o.rotation.order = 'YXZ'; wheels.push(o); if (o.name.includes('front')) front.push(o); }
    if (o.name === 'character') driver = o;
  });
  g.add(m);
  // антенна с шариком цвета карта — видно издалека, кто есть кто
  if (!opts.noAntenna) {
    const ant = new THREE.Group(); ant.position.set(0.62, 0.75, -1.15); g.add(ant);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.9, 5), new THREE.MeshLambertMaterial({ color: '#2a2d36' }));
    pole.position.y = 0.95; ant.add(pole);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), new THREE.MeshLambertMaterial({ color: col, emissive: col, emissiveIntensity: 0.25 }));
    ball.position.y = 1.95; ball.castShadow = !opts.noShadow; ant.add(ball);
    g.userData.flag = ant;
  }
  if (!opts.noShadow) {
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 3.4), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.25, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.14; g.add(sh);
  }
  // помечаем своё (клоны материалов, антенна, тень) — чтобы потом освободить
  g.traverse(o => { if (o.isMesh && !m.getObjectById(o.id)) { o.material.userData.own = true; o.geometry.userData.own = true; } });
  Object.assign(g.userData, { wheels, front, driver, driverY: driver ? driver.position.y : 0 });
  return g;
}

export function disposeKart(g) {
  g.traverse(o => {
    if (!o.isMesh) return;
    if (o.material && o.material.userData.own) o.material.dispose();
    if (o.geometry && o.geometry.userData.own) o.geometry.dispose();
  });
}

// превью карта картинкой (для кнопок)
let TR = null, TS = null, TC = null;
const CACHE = {};
export function kartThumb(model, color, helmet = '#ffffff') {
  const key = model + color + helmet;
  if (CACHE[key]) return CACHE[key];
  if (!TR) {
    TR = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    TR.setSize(128, 128); TR.outputColorSpace = THREE.SRGBColorSpace;
    TS = new THREE.Scene(); TS.add(new THREE.HemisphereLight('#ffffff', '#667788', 2.2)); const d = new THREE.DirectionalLight('#fff', 1.6); d.position.set(3, 5, 4); TS.add(d);
    TC = new THREE.PerspectiveCamera(30, 1, 0.1, 50); TC.position.set(5.5, 4.2, 7.5); TC.lookAt(0, 0.9, 0);
  }
  const m = makeKart(model, color, helmet, { noAntenna: true, noShadow: true }); m.rotation.y = 0.5; TS.add(m);
  TR.render(TS, TC); CACHE[key] = TR.domElement.toDataURL(); TS.remove(m);
  return CACHE[key];
}
