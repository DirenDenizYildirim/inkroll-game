// Progress and settings, kept in localStorage.  Everything degrades to an in-memory store
// when storage is unavailable (private windows, file:// in some browsers).

const KEY = 'roly-gallery:v1';

export const DEFAULT_SETTINGS = {
  sfx: 0.8,
  music: 0.5,
  relaxed: false, // play at 75 % speed
  hints: false, // always show the designer's hint lines
  reduceMotion: false,
  openAll: false, // every level open, without finishing the one before or gathering seeds
  keys: { dash: ['Space'], restart: ['KeyR'], back: ['Backspace'], pause: ['Escape', 'KeyP'] },
};

// A new save starts with fewer effects if the system asks for reduced motion.
function blank() {
  const settings = structuredClone(DEFAULT_SETTINGS);
  try {
    settings.reduceMotion = !!(globalThis.matchMedia && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch {}
  return { levels: {}, settings };
}

export class Save {
  constructor(storage = globalThis.localStorage) {
    this.storage = storage;
    this.data = blank();
    try {
      const raw = storage && storage.getItem(KEY);
      if (raw) {
        const d = JSON.parse(raw);
        this.data.levels = d.levels || {};
        this.data.settings = { ...structuredClone(DEFAULT_SETTINGS), ...(d.settings || {}) };
        this.data.settings.keys = { ...DEFAULT_SETTINGS.keys, ...(d.settings && d.settings.keys) };
      }
    } catch {
      this.data = blank();
    }
  }

  get settings() {
    return this.data.settings;
  }

  write() {
    try {
      this.storage && this.storage.setItem(KEY, JSON.stringify(this.data));
    } catch {}
  }

  level(id) {
    return this.data.levels[id] || null;
  }

  // Record a finished run.  Returns what is new: {first, bestTime, seeds: [i...], par}.
  record(id, { time, got, par }) {
    const prev = this.data.levels[id] || { done: false, best: null, seeds: [], par: false };
    const seeds = got.map((g, i) => g || !!prev.seeds[i]);
    const news = {
      first: !prev.done,
      bestTime: prev.best === null || time < prev.best,
      seeds: got.map((g, i) => (g && !prev.seeds[i] ? i : -1)).filter((i) => i >= 0),
      par: time <= par && !prev.par,
      allSeeds: seeds.length > 0 && seeds.every(Boolean) && !(prev.seeds.length === seeds.length && prev.seeds.every(Boolean)),
    };
    this.data.levels[id] = {
      done: true,
      best: prev.best === null ? time : Math.min(prev.best, time),
      seeds,
      par: prev.par || time <= par,
    };
    this.write();
    return news;
  }

  seals(id, nSeeds) {
    const s = this.level(id);
    return {
      done: !!(s && s.done),
      seeds: !!(s && (nSeeds === 0 || (s.seeds.length >= nSeeds && s.seeds.slice(0, nSeeds).every(Boolean)))),
      par: !!(s && s.par),
      seedCount: s ? s.seeds.filter(Boolean).length : 0,
      best: s ? s.best : null,
    };
  }

  totalSeeds() {
    return Object.values(this.data.levels).reduce((n, s) => n + s.seeds.filter(Boolean).length, 0);
  }

  reset() {
    const settings = this.data.settings;
    this.data = blank();
    this.data.settings = settings;
    this.write();
  }
}
