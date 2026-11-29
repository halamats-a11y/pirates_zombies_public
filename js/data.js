// Данные игры: карты (модели), краски, трассы, сложность.

// v — максималка, a — разгон, t — поворот (множители к базовой физике). В быстрой гонке все равны.
export const MODELS = [
  { id: 'oobi', name: 'Ооби', price: 0, v: 1.0, a: 1.0, t: 1.0, desc: 'Простой и надёжный' },
  { id: 'oodi', name: 'Ооди', price: 1800, v: 1.006, a: 1.12, t: 1.02, desc: 'Резкий на старте' },
  { id: 'ooli', name: 'Ооли', price: 3200, v: 1.014, a: 1.05, t: 1.1, desc: 'Цепкий в поворотах' },
  { id: 'oopi', name: 'Оопи', price: 5200, v: 1.028, a: 1.03, t: 1.03, desc: 'Ракета на прямых' },
  { id: 'oozi', name: 'Оози', price: 9000, v: 1.042, a: 1.12, t: 1.08, desc: 'Лучший во всём' }
];
// прокачка: 5 уровней в каждой ветке
export const UPGRADES = [
  { id: 'eng', name: 'Двигатель', ic: '⚙️', desc: 'максималка', per: 0.006, key: 'v' },
  { id: 'acc', name: 'Турбина', ic: '🌀', desc: 'разгон', per: 0.025, key: 'a' },
  { id: 'grip', name: 'Шины', ic: '🛞', desc: 'повороты', per: 0.012, key: 't' }
];
export const UP_PRICES = [300, 600, 1000, 1600, 2500];

// краски корпуса — из них же собираются соперники
export const COLORS = [
  { id: 'violet', name: 'Фиолетовый', hex: '#8b62e8' },
  { id: 'pink', name: 'Розовый', hex: '#ee5f93' },
  { id: 'orange', name: 'Оранжевый', hex: '#f2a531' },
  { id: 'teal', name: 'Бирюзовый', hex: '#2fb59a' },
  { id: 'red', name: 'Красный', hex: '#e2392c' },
  { id: 'blue', name: 'Синий', hex: '#3a78e6' },
  { id: 'yellow', name: 'Жёлтый', hex: '#f4d03a' },
  { id: 'lime', name: 'Салатовый', hex: '#86cf3f' },
  { id: 'cyan', name: 'Голубой', hex: '#38c6ea' },
  { id: 'brown', name: 'Шоколадный', hex: '#9b6a4f' },
  { id: 'black', name: 'Графит', hex: '#3b404c' },
  { id: 'white', name: 'Белый', hex: '#f1f1f1' }
];
// цвет шлема (белый — родной)
export const HELMETS = ['#ffffff', '#ffd23a', '#ff6b5a', '#5ab0ff', '#7be07b', '#c79bff', '#ff9ccf', '#3b404c'];

export const RIVAL_NAMES = ['Гайка', 'Молния', 'Бублик', 'Ракета', 'Пончик', 'Шустрик', 'Комета', 'Вжух', 'Торпеда', 'Зигзаг', 'Искра', 'Тайфун'];

export const TRACKS = [
  {
    id: 'forest', name: 'Лесное кольцо', theme: 'forest',
    desc: 'Ёлки, трибуны и пара хитрых шпилек',
    pts: [[0,60],[0,-80],[10,-170],[60,-215],[130,-215],[175,-175],[170,-115],[135,-80],[150,-35],[215,-20],[265,20],[270,95],[235,150],[165,160],[120,120],[75,125],[60,195],[-10,240],[-95,232],[-145,190],[-135,135],[-95,118],[-45,128],[-10,110]]
  },
  {
    id: 'canyon', name: 'Жаркий каньон', theme: 'desert',
    desc: 'Песок, кактусы и быстрые связки',
    pts: [[0,0],[0,-120],[20,-180],[80,-200],[140,-170],[150,-110],[110,-70],[110,-20],[170,10],[220,60],[205,130],[140,155],[85,130],[45,165],[-30,175],[-70,125],[-40,70]]
  },
  {
    id: 'snow', name: 'Снежный перевал', theme: 'snow',
    desc: 'Снег, сугробы и длинная прямая',
    pts: [[0,0],[0,-150],[30,-200],[90,-210],[120,-160],[90,-110],[100,-60],[150,-45],[195,-80],[245,-65],[255,15],[200,60],[140,40],[90,70],[80,140],[20,170],[-40,140],[-30,70]]
  }
];

// обратные трассы: тот же мир, едем навстречу. Старт — посередине стартовой прямой.
for (const t of [...TRACKS]) {
  const p = t.pts, m = [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2];
  TRACKS.push({ id: t.id + '_r', base: t.id, rev: true, name: t.name + ' ⟲', theme: t.theme, desc: 'Обратное направление', pts: [m, p[0], ...p.slice(2).reverse(), p[1]] });
}

// карьера: кубки (серии гонок), очки за места, деньги.
// bot — карты соперников в кубке (прокачка ботов фиксирована для кубка, под игрока не подстраивается)
export const LEAGUES = [
  { id: 1, name: 'Кубок Новичка', loc: 'Кубке Новичка', ic: '🥉', laps: 2, rivals: 5, skill: [0.84, 0.90], err: 0.03, mult: 1, tracks: ['forest', 'canyon', 'snow'] },
  { id: 2, name: 'Кубок Профи', loc: 'Кубке Профи', ic: '🥈', laps: 3, rivals: 7, skill: [0.86, 0.92], err: 0.022, bot: { v: 1.01, a: 1.04, t: 1.02 }, mult: 1.6, tracks: ['canyon', 'forest_r', 'snow', 'canyon_r'] },
  { id: 3, name: 'Кубок Чемпионов', loc: 'Кубке Чемпионов', ic: '🥇', laps: 3, rivals: 7, skill: [0.89, 0.96], err: 0.014, bot: { v: 1.03, a: 1.1, t: 1.06 }, mult: 2.5, tracks: ['snow_r', 'forest', 'canyon_r', 'snow', 'forest_r'] }
];
export const POINTS = [10, 8, 6, 5, 4, 3, 2, 1];
export const PRIZE = [600, 450, 350, 260, 190, 140, 100, 70];   // × mult лиги
export const CUP_PRIZE = [1500, 900, 500];                      // × mult лиги

const CDEF = { money: 0, kart: 'oobi', owned: { oobi: true }, up: {}, unlocked: 1, best: {}, cup: null, races: 0, wins: 0 };
export const Career = {
  d: (() => { try { return { ...CDEF, ...JSON.parse(localStorage.getItem('kart_career') || '{}') }; } catch (e) { return { ...CDEF }; } })(),
  save() { localStorage.setItem('kart_career', JSON.stringify(this.d)); },
  lvl(kart, up) { return ((this.d.up[kart] || {})[up]) || 0; },
  stats(kart = this.d.kart) {
    const m = MODELS.find(x => x.id === kart) || MODELS[0], s = { v: m.v, a: m.a, t: m.t };
    for (const u of UPGRADES) s[u.key] *= 1 + u.per * this.lvl(kart, u.id);
    return s;
  },
  reset() { this.d = JSON.parse(JSON.stringify(CDEF)); this.save(); }
};
// обратные трассы открываются вместе с Кубком Профи
export const trackOpen = t => !t.rev || Career.d.unlocked >= 2;

export const DIFFS = [
  { id: 'easy', name: 'Легко', skill: [0.70, 0.75], err: 0.06 },
  { id: 'normal', name: 'Нормально', skill: [0.785, 0.835], err: 0.035 },
  { id: 'hard', name: 'Сложно', skill: [0.85, 0.895], err: 0.012 }
];
export const LAPS_OPT = [1, 3, 5];
export const RIVALS_OPT = [3, 5, 7];

// настройки и выбор игрока — в localStorage
const DEF = { model: 'oobi', color: 'violet', helmet: 0, track: 'forest', laps: 3, rivals: 7, diff: 'normal', snd: 1, mus: 1, gfx: 'auto', cam: 1, tut: 0 };
export const Save = {
  d: (() => { try { return { ...DEF, ...JSON.parse(localStorage.getItem('kart_save') || '{}') }; } catch (e) { return { ...DEF }; } })(),
  get(k) { return this.d[k]; },
  set(k, v) { this.d[k] = v; localStorage.setItem('kart_save', JSON.stringify(this.d)); }
};
// рекорды: лучшее время гонки (трасса+круги) и лучший круг (трасса)
export const Records = {
  key: (t, l) => 'kart_best_' + t + '_' + l,
  best(t, l) { return +localStorage.getItem(this.key(t, l)) || null; },
  lap(t) { return +localStorage.getItem('kart_lap_' + t) || null; },
  submit(t, l, time, lap) {
    const r = { newBest: false, newLap: false };
    if (time != null && (!this.best(t, l) || time < this.best(t, l))) { localStorage.setItem(this.key(t, l), time.toFixed(2)); r.newBest = true; }
    if (lap != null && (!this.lap(t) || lap < this.lap(t))) { localStorage.setItem('kart_lap_' + t, lap.toFixed(2)); r.newLap = true; }
    return r;
  }
};

// Бесконечная дорога: лучшие результаты
export const EndlessRec = {
  get() { try { return JSON.parse(localStorage.getItem('kart_endless')) || { score: 0, dist: 0, runs: 0, coins: 0 }; } catch (_) { return { score: 0, dist: 0, runs: 0, coins: 0 }; } },
  submit(r) {
    const d = this.get(), out = { newScore: r.score > d.score, newDist: r.dist > d.dist };
    d.score = Math.max(d.score, r.score); d.dist = Math.max(d.dist, r.dist); d.runs++; d.coins += r.coins;
    localStorage.setItem('kart_endless', JSON.stringify(d)); return out;
  }
};
