// Entry point: boot the game into #ui over the canvas.
//
// Dev parameters: ?level=<id> plays a level directly (any file in levels/), with
// &bg=<painting> to try another backdrop, &pilot=1 to let the guides play, &at=<s> to
// fast-forward, &still=1 to freeze; ?screen=gallery|settings opens a menu.

import { App } from './game/app.js';

const app = new App(document.getElementById('view'), document.getElementById('ui'));
app
  .boot(new URLSearchParams(location.search))
  .then(() => {
    globalThis.__game = app;
    document.documentElement.dataset.ready = '1';
  })
  .catch((e) => {
    document.body.insertAdjacentHTML('beforeend', `<pre id="boot-error">${String((e && e.stack) || e)}</pre>`);
    throw e;
  });
