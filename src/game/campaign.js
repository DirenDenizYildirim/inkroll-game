// The campaign: rooms (worlds) of the gallery, their levels in order, unlocking.
// levels/index.json lists them; the single-file build embeds it as globalThis.__INDEX__.

import { compileLevel } from '../level.js';
import { loadLevelFile } from '../levels.js';
import { backdropInfo } from '../render/backdrops/index.js';

export async function loadIndex() {
  if (globalThis.__INDEX__) return structuredClone(globalThis.__INDEX__);
  const res = await fetch('levels/index.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(`levels/index.json: HTTP ${res.status}`);
  return res.json();
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

export class Campaign {
  constructor(index, files) {
    this.index = index;
    this.files = files; // id -> level JSON
    this.rooms = index.worlds.map((w, wi) => ({
      ...w,
      numeral: ROMAN[wi],
      levels: w.levels.map((id, li) => this.entry(id, wi, li)),
    }));
    this.bonus = (index.bonus || []).map((b, bi) => this.entry(b.id || b, -1, bi, b));
    this.bonusRoom = index.bonusRoom || { room: 'Bonus', artist: '', theme: '' };
    this.order = this.rooms.flatMap((r) => r.levels);
  }

  entry(id, wi, li, extra = {}) {
    const L = this.files[id];
    const art = backdropInfo(L.backdrop);
    return {
      id,
      room: wi,
      n: li,
      label: wi >= 0 ? `${ROMAN[wi]}.${li + 1}` : `★${li + 1}`,
      name: L.name,
      par: L.par,
      seeds: (L.pickups || []).length,
      art,
      needSeeds: extra.seeds || 0,
    };
  }

  static async load() {
    const index = await loadIndex();
    const ids = [...index.worlds.flatMap((w) => w.levels), ...(index.bonus || []).map((b) => b.id || b)];
    const files = {};
    await Promise.all(ids.map(async (id) => (files[id] = await loadLevelFile(id))));
    return new Campaign(index, files);
  }

  level(id) {
    return compileLevel(structuredClone(this.files[id]));
  }

  find(id) {
    return this.order.find((e) => e.id === id) || this.bonus.find((e) => e.id === id) || null;
  }

  next(id) {
    const i = this.order.findIndex((e) => e.id === id);
    if (i >= 0) return i + 1 < this.order.length ? this.order[i + 1] : null;
    const b = this.bonus.findIndex((e) => e.id === id);
    return b >= 0 && b + 1 < this.bonus.length ? this.bonus[b + 1] : null;
  }

  // Bonus levels that a seed count of `after` opens and one of `before` did not.
  opened(before, after) {
    return this.bonus.filter((e) => e.needSeeds > before && e.needSeeds <= after);
  }

  // A level is open when the one before it in the room is done; each room opens when the
  // previous room's last level is done.  Bonus levels open with seeds.
  unlocked(id, save) {
    if (save.settings && save.settings.openAll) return true;
    const b = this.bonus.find((e) => e.id === id);
    if (b) return save.totalSeeds() >= b.needSeeds;
    const i = this.order.findIndex((e) => e.id === id);
    if (i <= 0) return true;
    return !!(save.level(this.order[i - 1].id) || {}).done;
  }
}
