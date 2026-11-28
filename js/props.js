// Модели окружения (Kenney Racing / Nature / Holiday Kit): загрузка, перекраска, расстановка инстансами.
import * as THREE from 'three';
import { GLTFLoader } from '../lib/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from '../lib/addons/utils/BufferGeometryUtils.js';

const LIB = {};

// после загрузки: всё в одну систему координат, по центру XZ, низ — на y=0
function prepare(root) {
  root.updateMatrixWorld(true);
  const byMat = new Map();
  root.traverse(m => {
    if (!m.isMesh) return;
    const g = m.geometry.clone(); g.applyMatrix4(m.matrixWorld);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    const key = m.material.name + '|' + (m.material.map ? m.material.map.uuid : '');
    if (!byMat.has(key)) byMat.set(key, { mat: m.material, geos: [] });
    byMat.get(key).geos.push(g);
  });
  const box = new THREE.Box3();
  const parts = [];
  for (const { mat, geos } of byMat.values()) {
    // у всех частей должны быть одинаковые атрибуты
    const hasUv = geos.every(g => g.attributes.uv);
    for (const g of geos) if (!hasUv && g.attributes.uv) g.deleteAttribute('uv');
    const allIdx = geos.every(g => g.index);
    const list = allIdx ? geos : geos.map(g => g.index ? g.toNonIndexed() : g);
    const geo = list.length > 1 ? mergeGeometries(list, false) : list[0];
    geo.computeBoundingBox(); box.union(geo.boundingBox);
    parts.push({ geo, name: mat.name, color: mat.color.clone(), map: mat.map || null, transparent: mat.transparent, alphaTest: mat.alphaTest });
  }
  const c = box.getCenter(new THREE.Vector3());
  for (const p of parts) { p.geo.translate(-c.x, -box.min.y, -c.z); p.geo.computeBoundingSphere(); }
  const size = box.getSize(new THREE.Vector3());
  return { parts, size };
}

export async function loadProps(names, onProgress) {
  const L = new GLTFLoader();
  let done = 0;
  await Promise.all(names.filter(n => !LIB[n]).map(n => L.loadAsync('models/' + n + '.glb').then(g => {
    LIB[n] = prepare(g.scene); onProgress && onProgress(++done / names.length);
  }).catch(e => { console.warn('prop', n, e); })));
}
export const propSize = n => LIB[n] ? LIB[n].size : new THREE.Vector3(1, 1, 1);
export const hasProp = n => !!LIB[n];

// материалы: Lambert (дешевле и без «металла» из Nature Kit), с перекраской по имени материала
const MATS = new Map();
function material(p, tint) {
  const col = tint && tint[p.name] ? tint[p.name] : null;
  const key = p.name + '|' + (p.map ? p.map.uuid : '') + '|' + (col || p.color.getHexString());
  if (!MATS.has(key)) {
    const m = new THREE.MeshLambertMaterial({ color: col ? new THREE.Color(col) : p.color, map: p.map, transparent: !!p.transparent, alphaTest: p.alphaTest || 0 });
    MATS.set(key, m);
  }
  return MATS.get(key);
}

// расставить модель много раз: items = [{x,y,z,ry,s, sx?, sy?, sz?}]
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
export function instanced(name, items, opts = {}) {
  const lib = LIB[name];
  if (!lib || !items.length) return [];
  return lib.parts.map(p => {
    const im = new THREE.InstancedMesh(p.geo, material(p, opts.tint), items.length);
    items.forEach((it, i) => {
      _q.setFromAxisAngle(_up, it.ry || 0); _p.set(it.x, it.y || 0, it.z);
      _s.set(it.sx ?? it.s, it.sy ?? it.s, it.sz ?? it.s);
      _m.compose(_p, _q, _s); im.setMatrixAt(i, _m);
    });
    im.userData.lib = true;
    im.castShadow = opts.shadow !== false; im.receiveShadow = !!opts.receive;
    im.computeBoundingSphere();
    return im;
  });
}

// луч по геометрии модели (в её единицах): вернёт {point, mat} первого попадания
const RAYM = {};
export function rayProp(name, origin, dir) {
  const lib = LIB[name]; if (!lib) return null;
  if (!RAYM[name]) RAYM[name] = lib.parts.map(p => { const m = new THREE.Mesh(p.geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); m.userData.mat = p.name; m.updateMatrixWorld(); return m; });
  const rc = new THREE.Raycaster(origin, dir.clone().normalize());
  const h = rc.intersectObjects(RAYM[name], false)[0];
  return h ? { point: h.point, mat: h.object.userData.mat } : null;
}
