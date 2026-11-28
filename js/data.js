// Данные игры: карты (модели), краски, трассы, сложность.

export const MODELS = [
  { id: 'oobi', name: 'Ооби' },
  { id: 'oodi', name: 'Ооди' },
  { id: 'ooli', name: 'Ооли' },
  { id: 'oopi', name: 'Оопи' },
  { id: 'oozi', name: 'Оози' }
];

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

export const DIFFS = [
  { id: 'easy', name: 'Легко', skill: [0.70, 0.75], err: 0.06 },
  { id: 'normal', name: 'Нормально', skill: [0.785, 0.835], err: 0.035 },
  { id: 'hard', name: 'Сложно', skill: [0.85, 0.895], err: 0.012 }
];
export const LAPS_OPT = [1, 3, 5];
export const RIVALS_OPT = [3, 5, 7];

// настройки и выбор игрока — в localStorage
const DEF = { model: 'oobi', color: 'violet', helmet: 0, track: 'forest', laps: 3, rivals: 7, diff: 'normal', snd: 1, mus: 1, gfx: 'auto', cam: 1 };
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
