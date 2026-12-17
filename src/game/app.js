// The game: title (with a level playing itself behind it), the gallery of levels, play
// with its HUD and pause menu, the completion label, settings.  One fixed-step loop runs
// whichever session is on screen.

import { installChrome } from './chrome.js';
import { P } from '../../engine/params.js';
import { compileLevel } from '../level.js';
import { loadLevelFile } from '../levels.js';
import { Run } from '../run.js';
import { Camera } from '../camera.js';
import { Input } from '../input.js';
import { Loop } from '../loop.js';
import { SceneRenderer } from '../render/scene.js';
import { backdropInfo } from '../render/backdrops/index.js';
import { pilot } from '../pilot.js';
import { Save, DEFAULT_SETTINGS } from './save.js';
import { Sound } from './audio.js';
import { Campaign } from './campaign.js';
import { h, fmtTime, seal, thumbnail, keyName } from './ui.js';

// The name is "Roly: Artist's Proof" (DECISIONS 26): the logo sets "Roly" large and
// "Artist's Proof" under it, as a printmaker pencils A/P under a trial print.
export const TITLE = 'Roly';
export const SUBTITLE = 'Artist\u2019s Proof';
export const NAME = `${TITLE}: ${SUBTITLE}`;
const READY_S = 1.4; // the level's title card, before the hero sets off
const LABEL_DELAY_S = 1.1; // from touching the goal to the label
const STUCK_R = 1.5; // m: a hero that stays this close to one spot ...
const STUCK_S = 3; // s: ... for this long is stuck, and the HUD names the way back

// One attempt at a level (or the title screen's demo).
class Session {
  constructor(app, entry, level, { tape = null, demo = false } = {}) {
    this.app = app;
    this.entry = entry;
    this.level = level;
    this.tape = tape;
    this.demo = demo;
    this.pen = { x: 0, y: 0, down: false, dry: false };
    this.restart();
  }

  restart() {
    this.run = new Run(this.level);
    this.tapeAt = 0;
    this.started = this.demo;
    this.ready = 0;
    this.snapCam = true;
    this.finishedAt = null;
    this.labelled = false;
    this.anchor = null; // where the hero was when it last moved far (for the stuck hint)
    this.stuck = 0;
    this.pen.down = false;
    this.app.scene.resetRun();
  }

  start() {
    if (this.started) return;
    this.started = true;
    this.app.hideCard();
  }

  input(ev) {
    if (this.run.finished || this.tape) return;
    if (!this.started) this.start();
    this.run.input(ev);
  }

  step() {
    if (!this.started) return;
    const run = this.run;
    if (this.tape) while (this.tapeAt < this.tape.length && this.tape[this.tapeAt][0] === run.frame) run.input(this.tape[this.tapeAt++].slice(1));
    run.step();
    for (const ev of run.events) {
      this.app.scene.onEvent(ev, run.world);
      if (!this.demo) this.app.sound.event(ev);
      if (ev.type === 'respawn') this.snapCam = true;
    }
    run.events.length = 0;
    const b = run.world.ball;
    if (!this.anchor || Math.hypot(b.x - this.anchor.x, b.y - this.anchor.y) > STUCK_R) {
      this.anchor = { x: b.x, y: b.y };
      this.stuck = 0;
    } else this.stuck += 1 / 60;
  }

  draw(alpha, dt) {
    const { app, run } = this;
    const w = run.world;
    if (!this.started) {
      this.ready += dt;
      if (this.ready > READY_S) this.start();
    }
    const x = w.prevBall.x + (w.ball.x - w.prevBall.x) * alpha;
    const y = w.prevBall.y + (w.ball.y - w.prevBall.y) * alpha;
    app.cam.follow(x, y, this.started ? w.ball.vx : 0, this.level.bounds, dt, this.snapCam);
    this.snapCam = false;
    this.pen.dry = w.ink < 0.05;
    const hints = app.save.settings.hints;
    const falls = run.fallsAt.get(w.cp) || 0;
    const guides = [];
    this.level.guides.forEach((g, i) => {
      if (g.show === 'always' || (g.show === 'falls' && (hints || falls >= 3))) guides.push(i);
    });
    app.scene.draw(run, alpha, app.cam, { dt, pen: this.pen, guides });
    if (run.finished && this.finishedAt === null) this.finishedAt = 0;
    if (this.finishedAt !== null) {
      this.finishedAt += dt;
      if (this.finishedAt >= LABEL_DELAY_S && !this.labelled) {
        this.labelled = true;
        if (this.demo) setTimeout(() => this.app.mode === 'title' && this.restart(), 1200);
        else app.complete(this);
      }
    }
  }
}

export class App {
  constructor(canvas, root) {
    this.canvas = canvas;
    this.root = root;
    this.cam = new Camera();
    this.scene = new SceneRenderer(canvas);
    this.save = new Save();
    this.sound = new Sound();
    this.session = null;
    this.mode = 'boot';
    this.sound.setVolumes(this.save.settings);
    this.loop = new Loop({
      step: () => this.session && this.session.step(),
      draw: (alpha, dt) => this.draw(alpha, dt),
      speed: 1,
    });
    this.input = new Input(canvas, this.cam, {
      penDown: (x, y) => this.pen('d', x, y),
      penMove: (x, y) => this.pen('m', x, y),
      penUp: () => this.pen('u'),
      action: (name) => this.action(name),
    });
    this.input.enabled = false;
    this.applySettings();
    installChrome(document);
    this.buildShell();
    const unlock = () => this.sound.unlock();
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.mode === 'play') this.pause();
    });
    window.addEventListener('keydown', (e) => this.menuKey(e));
    this.resize();
  }

  // ---- setup ------------------------------------------------------------------------

  buildShell() {
    this.hud = h('div', { class: 'hud', hidden: true });
    this.card = h('div', { class: 'card-intro', hidden: true });
    this.screen = h('div', { class: 'screen-host' });
    this.root.append(this.hud, this.card, this.screen);
    // HUD parts
    this.hudInk = h('div', { class: 'ink-fill' });
    this.hudDash = h('div', { class: 'dash-pip' });
    this.hudTime = h('div', { class: 'time' });
    this.hudPar = h('div', { class: 'par' });
    this.hudSeeds = h('div', { class: 'seeds' });
    this.hudLabel = h('div', { class: 'hud-label' });
    this.hudStuck = h('div', { class: 'hud-stuck', role: 'status', hidden: true });
    const dashBtn = h('button', {
      class: 'dash-button',
      'aria-label': 'Dash',
      onpointerdown: (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.action('dash');
      },
    }, 'DASH');
    this.hud.append(
      h('div', { class: 'hud-left' },
        h('div', { class: 'meter' }, h('span', { class: 'meter-name' }, 'INK'), h('div', { class: 'ink-bar' }, this.hudInk)),
        h('div', { class: 'meter' }, h('span', { class: 'meter-name' }, 'DASH'), this.hudDash)),
      h('div', { class: 'hud-right' },
        h('div', { class: 'clock' }, this.hudTime, this.hudPar),
        this.hudSeeds,
        h('button', { class: 'pause-button', 'aria-label': 'Pause', onclick: () => this.pause() }, h('span'), h('span'))),
      this.hudLabel,
      this.hudStuck,
      dashBtn,
    );
    const coarse = globalThis.matchMedia && matchMedia('(pointer: coarse)').matches;
    if (coarse) document.body.classList.add('touch');
    window.addEventListener('pointerdown', (e) => e.pointerType === 'touch' && document.body.classList.add('touch'), true);
  }

  applySettings() {
    const s = this.save.settings;
    this.loop.speed = s.relaxed ? 0.75 : 1;
    this.sound.setVolumes(s);
    this.input.keys = { ...DEFAULT_SETTINGS.keys, ...s.keys, pause: [...new Set([...(s.keys.pause || []), 'Escape'])] };
    document.body.classList.toggle('reduce-motion', !!s.reduceMotion);
    this.scene.fx.reduced = !!s.reduceMotion;
  }

  resize() {
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    this.scene.resize(window.innerWidth, window.innerHeight, dpr);
    this.cam.resize(window.innerWidth, window.innerHeight);
  }

  async boot(params) {
    this.campaign = await Campaign.load();
    this.loop.start();
    const id = params.get('level');
    if (id) return this.devPlay(id, params);
    if (params.get('screen') === 'gallery') return this.showGallery();
    if (params.get('screen') === 'settings') return this.showSettings(() => this.showTitle());
    if (params.get('screen') === 'about') return this.showAbout();
    this.showTitle();
  }

  // ?level=<id>[&bg=<painting>][&pilot=1][&at=<s>][&still=1]: straight into a level.
  async devPlay(id, params) {
    const file = this.campaign.files[id] || (await loadLevelFile(id));
    if (params.get('bg')) file.backdrop = params.get('bg');
    const level = compileLevel(file);
    const entry = this.campaign.find(id) || { id, label: 'dev', name: file.name, par: file.par, seeds: (file.pickups || []).length, art: backdropInfo(file.backdrop), room: 0 };
    const tape = params.get('pilot') ? pilot(level).inputs : null;
    this.play(entry, { level, tape, card: !params.get('still') });
    const at = Number(params.get('at') || 0);
    if (at > 0 || params.get('still')) this.session.start();
    for (let f = 0; f < at * 60; f++) this.session.step();
    if (params.get('still')) this.loop.paused = true;
    if (params.get('screen') === 'complete') {
      this.session.start();
      while (!this.session.run.finished && this.session.run.frame < 60 * 120) this.session.step();
      this.loop.paused = false;
    }
  }

  // ---- drawing ------------------------------------------------------------------------

  draw(alpha, dt) {
    this.sound.update(dt);
    if (!this.session || this.mode === 'gallery' || this.mode === 'settings-only') return;
    this.session.draw(alpha, dt);
    if (this.mode === 'play' || this.mode === 'paused' || this.mode === 'complete') this.updateHud();
  }

  updateHud() {
    const { run, level } = this.session;
    const w = run.world;
    this.hudInk.style.width = `${(100 * w.ink) / w.inkMax}%`;
    this.hudInk.parentElement.classList.toggle('dry', w.ink < 0.3);
    const dashReady = w.dashCooldown <= 0;
    this.hudDash.style.setProperty('--p', `${Math.round(100 * (1 - Math.max(0, w.dashCooldown) / P.DASH_COOLDOWN))}%`);
    this.hudDash.classList.toggle('ready', dashReady);
    this.hudTime.textContent = run.time.toFixed(1);
    this.hudPar.textContent = `par ${level.par}`;
    this.hudPar.classList.toggle('over', run.time > level.par);
    const stuck = this.mode === 'play' && !run.finished && !this.session.demo && this.session.stuck > STUCK_S;
    if (stuck !== !this.hudStuck.hidden) {
      const touch = document.body.classList.contains('touch');
      this.hudStuck.replaceChildren(...(touch
        ? ['Stuck? Pause, then ', h('b', {}, 'Last checkpoint'), '.']
        : ['Stuck? ', h('kbd', {}, keyName(this.save.settings.keys.back[0])), ' goes back to the last checkpoint.']));
      this.hudStuck.hidden = !stuck;
    }
    const got = run.got.map((g) => (g ? 1 : 0)).join('');
    if (this.hudSeeds.dataset.got !== got) {
      this.hudSeeds.dataset.got = got;
      this.hudSeeds.replaceChildren(...run.got.map((g) => h('span', { class: `seed${g ? ' got' : ''}` })));
    }
  }

  // ---- input --------------------------------------------------------------------------

  pen(kind, x, y) {
    const s = this.session;
    if (this.mode !== 'play' || !s) return;
    if (kind === 'd') Object.assign(s.pen, { x, y, down: true });
    if (kind === 'm') Object.assign(s.pen, { x, y });
    if (kind === 'u') s.pen.down = false;
    s.input(kind === 'u' ? ['u'] : [kind, x, y]);
  }

  action(name) {
    if (this.mode !== 'play') return;
    if (name === 'dash') this.session.input(['dash']);
    if (name === 'restart') this.restart();
    if (name === 'back') this.session.input(['back']);
    if (name === 'pause') this.pause();
  }

  // Keys while a menu is up (in play, Input has them and marks them handled).
  menuKey(e) {
    if (e.defaultPrevented || this.rebinding || e.repeat) return;
    const keys = this.input.keys;
    if (this.mode === 'paused' && !this.back && keys.pause.includes(e.code)) {
      e.preventDefault();
      this.resume();
    } else if (this.mode === 'complete' && keys.restart.includes(e.code)) {
      e.preventDefault();
      this.restart();
    } else if (e.code === 'Escape') {
      if (this.back) this.back();
      else if (this.mode === 'gallery') this.showTitle();
      else if (this.mode === 'complete') this.showGallery(this.session && this.session.entry.id);
    }
  }

  // ---- screens ------------------------------------------------------------------------

  setScreen(el, mode) {
    this.screen.replaceChildren(...(el ? [el] : []));
    this.mode = mode;
    this.back = null;
    this.input.enabled = mode === 'play';
    if (mode !== 'play') this.input.release();
    this.hud.hidden = !(mode === 'play' || mode === 'paused');
    document.body.dataset.mode = mode;
    const first = el && el.querySelector('[autofocus], button');
    if (first) setTimeout(() => first.focus({ preventScroll: true }), 30);
  }

  btn(label, onclick, cls = '') {
    return h('button', {
      class: `btn ${cls}`,
      onclick: (e) => {
        this.sound.ui(cls.includes('back') ? 'back' : 'click');
        onclick(e);
      },
    }, label);
  }

  showTitle() {
    this.hideCard();
    this.loop.paused = false;
    const first = this.campaign.order[0];
    if (!this.session || !this.session.demo) {
      const level = this.campaign.level(first.id);
      this.scene.setLevel(level);
      this.session = new Session(this, first, level, { tape: pilot(level).inputs, demo: true });
    }
    const totalSeeds = this.save.totalSeeds();
    const el = h('div', { class: 'screen title' },
      h('div', { class: 'title-block' },
        h('h1', { class: 'logo' }, TITLE),
        h('p', { class: 'subtitle' }, SUBTITLE),
        h('nav', { class: 'menu' },
          this.btn(this.save.level(first.id) ? 'Continue' : 'Play', () => this.showGallery(), 'primary'),
          this.btn('Settings', () => this.showSettings(() => this.showTitle())),
          this.btn('About', () => this.showAbout())),
        totalSeeds ? h('p', { class: 'title-seeds' }, `${totalSeeds} seeds gathered`) : null),
      h('p', { class: 'title-help' }, 'Draw with mouse, pen or finger · ', h('kbd', {}, keyName(this.save.settings.keys.dash[0])), ' or right-click to dash'));
    this.setScreen(el, 'title');
    this.sound.playMusic('title');
  }

  showGallery(focusId = null) {
    this.hideCard();
    this.session = null;
    const save = this.save;
    const card = (e) => {
      const open = this.campaign.unlocked(e.id, save);
      const s = save.seals(e.id, e.seeds);
      const level = this.campaign.level(e.id);
      const frame = h('div', { class: 'frame' });
      if (open) {
        // paintings print lazily so the wall appears at once
        requestAnimationFrame(() => setTimeout(() => frame.append(thumbnail(e, level)), 0));
      } else if (e.room < 0) {
        frame.append(h('div', { class: 'veil' }, h('span', {}, 'Gather ', h('b', {}, String(e.needSeeds)), ' seeds to hang this one')));
      } else frame.append(h('div', { class: 'veil' }, h('span', {}, 'Finish ', h('b', {}, this.campaign.order[this.campaign.order.indexOf(e) - 1].label), ' to hang this one')));
      return h('button', {
        class: `card${open ? '' : ' locked'}`,
        disabled: !open,
        'data-id': e.id,
        onclick: () => {
          this.sound.ui('click');
          this.play(e);
        },
      },
      frame,
      h('div', { class: 'label' },
        h('div', { class: 'label-title' }, h('span', { class: 'num' }, e.label), ' ', e.name),
        h('div', { class: 'label-art' }, e.art ? `${e.art.artist}, ${e.art.year}` : ''),
        h('div', { class: 'label-seals' },
          seal('done', s.done, 'Finished'),
          seal('seeds', s.seeds, `Every seed (${s.seedCount}/${e.seeds})`),
          seal('par', s.par, `Under par (${e.par} s)`),
          h('span', { class: 'best' }, s.best !== null ? fmtTime(s.best) : ''))));
    };
    const rooms = this.campaign.rooms.map((room) =>
      h('section', { class: 'room' },
        h('header', { class: 'room-head' },
          h('h2', {}, `Room ${room.numeral}`, h('span', { class: 'room-artist' }, room.artist)),
          h('p', { class: 'room-theme' }, room.theme)),
        h('div', { class: 'wall' }, room.levels.map(card))));
    if (this.campaign.bonus.length) {
      const b = this.campaign.bonusRoom;
      rooms.push(h('section', { class: 'room bonus' },
        h('header', { class: 'room-head' },
          h('h2', {}, b.room, h('span', { class: 'room-artist' }, b.artist)),
          h('p', { class: 'room-theme' }, b.theme)),
        h('div', { class: 'wall' }, this.campaign.bonus.map(card))));
    }
    const el = h('div', { class: 'screen gallery' },
      h('div', { class: 'gallery-top' },
        this.btn('‹ Title', () => this.showTitle(), 'back small'),
        h('h1', {}, 'The Gallery'),
        h('div', { class: 'gallery-seeds' }, h('span', { class: 'seed got' }), ` ${save.totalSeeds()}`)),
      rooms);
    this.setScreen(el, 'gallery');
    this.sound.playMusic('title');
    if (focusId) setTimeout(() => el.querySelector(`[data-id="${focusId}"]`)?.focus(), 40);
  }

  play(entry, { level = null, tape = null, card = true } = {}) {
    level = level || this.campaign.level(entry.id);
    this.scene.setLevel(level);
    this.session = new Session(this, entry, level, { tape });
    this.setScreen(null, 'play');
    this.loop.paused = false;
    this.hudLabel.textContent = `${entry.label} · ${entry.name}`;
    this.hudSeeds.dataset.got = '';
    if (card) this.showCard(entry);
    else this.session.start();
    this.sound.playMusic(entry.room >= 0 ? `w${entry.room + 1}` : 'prints');
  }

  showCard(entry) {
    const art = entry.art;
    this.card.replaceChildren(
      h('div', { class: 'card-num' }, entry.label),
      h('div', { class: 'card-name' }, entry.name),
      art ? h('div', { class: 'card-art' }, `after ${art.artist}, ${art.year}`) : null);
    this.card.hidden = false;
    this.card.classList.remove('out');
  }

  hideCard() {
    if (this.card.hidden) return;
    this.card.classList.add('out');
    clearTimeout(this.cardTimer);
    this.cardTimer = setTimeout(() => (this.card.hidden = true), 600);
  }

  restart() {
    if (!this.session || this.session.demo) return;
    this.session.restart();
    this.setScreen(null, 'play');
    this.loop.paused = false;
    this.session.start();
  }

  pause() {
    if (this.mode !== 'play') return;
    this.loop.paused = true;
    this.showPause();
  }

  showPause() {
    const el = h('div', { class: 'screen overlay' },
      h('div', { class: 'panel' },
        h('h2', {}, 'Paused'),
        h('p', { class: 'panel-sub' }, `${this.session.entry.label} · ${this.session.entry.name}`),
        h('nav', { class: 'menu' },
          this.btn('Resume', () => this.resume(), 'primary'),
          this.btn('Last checkpoint', () => {
            this.resume();
            this.session.input(['back']);
          }),
          this.btn('Restart', () => this.restart()),
          this.btn('Settings', () => this.showSettings(() => this.showPause())),
          this.btn('Gallery', () => this.showGallery(this.session.entry.id), 'back'))));
    this.setScreen(el, 'paused');
  }

  resume() {
    this.setScreen(null, 'play');
    this.loop.paused = false;
  }

  complete(session) {
    const { run, entry, level } = session;
    const isCampaign = !!this.campaign.find(entry.id);
    const seedsBefore = this.save.totalSeeds();
    const news = isCampaign ? this.save.record(entry.id, { time: run.time, got: run.got, par: level.par }) : {};
    const s = isCampaign ? this.save.seals(entry.id, entry.seeds) : { done: true, seeds: run.got.every(Boolean), par: run.time <= level.par, best: run.time };
    const art = entry.art;
    const next = isCampaign ? this.campaign.next(entry.id) : null;
    const hung = isCampaign ? this.campaign.opened(seedsBefore, this.save.totalSeeds()) : [];
    const seals = [
      ['done', s.done, 'Finished', news.first],
      ['seeds', s.seeds, `Every seed`, news.allSeeds],
      ['par', s.par, `Under par`, news.par],
    ];
    const el = h('div', { class: 'screen overlay complete' },
      h('div', { class: 'museum-label' },
        h('div', { class: 'ml-num' }, entry.label),
        h('h2', { class: 'ml-title' }, entry.name),
        art ? h('p', { class: 'ml-artist' }, `${art.artist}, ${art.year}`) : null,
        art && art.note ? h('p', { class: 'ml-note' }, art.note) : null,
        h('p', { class: 'ml-medium' }, `Woodcut after the ${art && art.after === 'print' ? 'print' : 'painting'}, two blocks and key, with one red line by you.`),
        // pencilled as under a trial print: the proof mark at the left, the signature at the right
        h('p', { class: 'ml-proof', 'aria-label': 'Artist’s proof, signed Roly' }, h('span', {}, 'A/P'), h('span', {}, TITLE)),
        h('dl', { class: 'ml-stats' },
          h('dt', {}, 'Time'), h('dd', {}, fmtTime(run.time), news.bestTime && !news.first ? h('span', { class: 'new' }, ' new best') : null),
          h('dt', {}, 'Par'), h('dd', {}, fmtTime(level.par)),
          h('dt', {}, 'Seeds'), h('dd', {}, `${run.pickupCount} of ${level.pickups.length}`),
          h('dt', {}, 'Falls'), h('dd', {}, String(run.falls))),
        h('div', { class: 'ml-seals' }, seals.map(([k, on, name, isNew], i) =>
          h('div', { class: `ml-seal${isNew ? ' new' : ''}`, style: { '--i': i } }, seal(k, on), h('span', {}, name)))),
        hung.length ? h('p', { class: 'ml-hung' }, `Newly hung in ${this.campaign.bonusRoom.room}: `,
          hung.flatMap((e, i) => [i ? ', ' : '', h('b', {}, `${e.label} ${e.name}`)])) : null,
        h('nav', { class: 'menu row' },
          next && this.campaign.unlocked(next.id, this.save) ? this.btn('Next ›', () => this.play(next), 'primary') : this.btn('Gallery', () => this.showGallery(entry.id), 'primary'),
          this.btn('Again', () => this.restart()),
          next ? this.btn('Gallery', () => this.showGallery(entry.id), 'back') : null)));
    this.setScreen(el, 'complete');
    this.hud.hidden = true;
    seals.forEach(([, on, , isNew], i) => {
      if (on && isNew) setTimeout(() => this.sound.ui('seal'), 350 + i * 260);
    });
    if (news.bestTime && !news.first) setTimeout(() => this.sound.ui('best'), 200);
  }

  showSettings(back) {
    const s = this.save.settings;
    const commit = () => {
      this.save.write();
      this.applySettings();
    };
    const range = (key, label) =>
      h('label', { class: 'row-setting' }, h('span', {}, label),
        h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: s[key], oninput: (e) => { s[key] = Number(e.target.value); commit(); }, onchange: () => this.sound.ui('click') }));
    const check = (key, label, hint) =>
      h('label', { class: 'row-setting check' }, h('span', {}, label, hint ? h('small', {}, hint) : null),
        h('input', { type: 'checkbox', checked: !!s[key], onchange: (e) => { s[key] = e.target.checked; commit(); } }));
    const keyRow = (action, label) => {
      const b = h('button', { class: 'btn small key' }, keyName(s.keys[action][0]));
      b.onclick = () => {
        b.textContent = 'press a key…';
        this.rebinding = true;
        const on = (e) => {
          e.preventDefault();
          e.stopPropagation();
          window.removeEventListener('keydown', on, true);
          setTimeout(() => (this.rebinding = false), 0);
          if (e.code !== 'Escape') {
            s.keys[action] = action === 'pause' ? [e.code, 'Escape'] : [e.code];
            commit();
          }
          b.textContent = keyName(s.keys[action][0]);
        };
        window.addEventListener('keydown', on, true);
      };
      return h('div', { class: 'row-setting' }, h('span', {}, label), b);
    };
    const el = h('div', { class: 'screen overlay' },
      h('div', { class: 'panel settings' },
        h('h2', {}, 'Settings'),
        h('h3', {}, 'Sound'),
        range('sfx', 'Effects'),
        range('music', 'Music'),
        h('h3', {}, 'Play'),
        check('relaxed', 'Relaxed speed', 'Everything runs at 75 %. Times still count in game seconds.'),
        check('hints', 'Always show hint lines', 'Otherwise a hint appears after three falls in a row.'),
        check('reduceMotion', 'Fewer effects', 'No wood chips or bursts.'),
        h('h3', {}, 'Keys'),
        keyRow('dash', 'Dash'),
        keyRow('back', 'Last checkpoint'),
        keyRow('restart', 'Restart'),
        keyRow('pause', 'Pause'),
        h('p', { class: 'hint' }, 'Right-click also dashes; on touch screens, a second finger or the DASH button.'),
        h('h3', {}, 'Progress'),
        check('openAll', 'Open every level', 'Every room and every Print Room plate, without finishing the one before or gathering seeds.'),
        h('div', { class: 'row-setting' }, h('span', {}, 'Forget every seal and time'),
          this.btn('Reset', () => {
            if (confirm('Erase all progress? Settings are kept.')) this.save.reset();
          }, 'small danger')),
        h('nav', { class: 'menu' }, this.btn('Done', () => back(), 'primary'))));
    const wasMode = this.mode;
    this.setScreen(el, wasMode === 'paused' || wasMode === 'play' ? 'paused' : 'settings');
    this.back = back;
  }

  showAbout() {
    const el = h('div', { class: 'screen overlay' },
      h('div', { class: 'panel about' },
        h('h2', {}, NAME),
        h('p', {}, 'A pill bug rolls through a gallery of woodcuts. You cannot steer it: you can only lay short-lived lines of red ink in its way, and give it a push.'),
        h('p', {}, 'An artist’s proof is the trial print a printmaker pulls before the edition. Here every print waits for one last block, the red one, and you carve it.'),
        h('p', {}, `Every picture, sound and level is made in code for this game. The backdrops are woodcut re-compositions after paintings and prints in the public domain: ${[...this.campaign.rooms, ...(this.campaign.bonus.length ? [this.campaign.bonusRoom] : [])].map((r) => `${r.room} after ${r.artist}${r.years ? ` (${r.years})` : ''}`).join('; ')}.`),
        h('p', {}, 'The rolling physics is a port of the inkroll research environment, kept identical to it and checked by its tests.'),
        h('nav', { class: 'menu' }, this.btn('Back', () => this.showTitle(), 'primary back'))));
    this.setScreen(el, 'title');
    this.back = () => this.showTitle();
  }
}
