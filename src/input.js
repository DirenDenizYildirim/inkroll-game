// Pointer (mouse, pen, touch) and keyboard input, turned into world-space pen events and
// actions.  Pen events are queued on the World and consumed at the start of the next
// physics frame, so input is read every 60 Hz frame whatever the display rate.

export const DEFAULT_KEYS = {
  dash: ['Space'],
  restart: ['KeyR'],
  back: ['Backspace'],
  pause: ['Escape', 'KeyP'],
};

export class Input {
  constructor(canvas, camera, handlers) {
    this.canvas = canvas;
    this.camera = camera;
    this.h = handlers; // {penDown(x,y), penMove(x,y), penUp(), action(name)}
    this.keys = DEFAULT_KEYS;
    this.enabled = true;
    this.pointerId = null;
    this.touches = new Set();
    canvas.style.touchAction = 'none';
    this.on = [
      [canvas, 'pointerdown', (e) => this.enabled && this.down(e)],
      [canvas, 'pointermove', (e) => this.enabled && this.move(e)],
      [canvas, 'pointerup', (e) => this.up(e)],
      [canvas, 'pointercancel', (e) => this.up(e)],
      [canvas, 'contextmenu', (e) => this.enabled && e.preventDefault()],
      [window, 'keydown', (e) => this.enabled && this.key(e)],
    ];
    for (const [t, type, f] of this.on) t.addEventListener(type, f);
  }

  dispose() {
    for (const [t, type, f] of this.on) t.removeEventListener(type, f);
  }

  // Lift the pen (e.g. when the game pauses mid-stroke).
  release() {
    if (this.pointerId !== null) {
      this.pointerId = null;
      this.h.penUp();
    }
    this.touches.clear();
  }

  world(e) {
    const r = this.canvas.getBoundingClientRect();
    return this.camera.toWorld(e.clientX - r.left, e.clientY - r.top);
  }

  down(e) {
    if (e.pointerType === 'touch') {
      this.touches.add(e.pointerId);
      // a second finger while drawing is a dash
      if (this.touches.size === 2) {
        this.h.action('dash');
        return;
      }
    }
    if (e.button !== undefined && e.button > 0 && e.pointerType === 'mouse') {
      if (e.button === 2) this.h.action('dash');
      return;
    }
    if (this.pointerId !== null) return;
    this.pointerId = e.pointerId;
    this.canvas.setPointerCapture?.(e.pointerId);
    this.h.penDown(...this.world(e));
    e.preventDefault();
  }

  move(e) {
    if (e.pointerId !== this.pointerId) return;
    const list = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
    for (const ev of list && list.length ? list : [e]) this.h.penMove(...this.world(ev));
  }

  up(e) {
    this.touches.delete(e.pointerId);
    if (e.pointerId !== this.pointerId || this.pointerId === null) return;
    this.pointerId = null;
    this.h.penUp();
  }

  key(e) {
    if (e.repeat) return;
    for (const [action, codes] of Object.entries(this.keys)) {
      if (codes.includes(e.code)) {
        this.h.action(action);
        e.preventDefault();
        return;
      }
    }
  }
}
