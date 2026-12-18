/* controls.js - keyboard, touch buttons and drag-to-look */
(function (TS) {
  'use strict';
  const HOLD = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' };
  const TAP = { Space: 'emergency', KeyH: 'horn', KeyC: 'camera', KeyR: 'restart', KeyP: 'pause', Escape: 'pause', KeyM: 'sound', KeyX: 'reverse' };

  const Controls = {
    held: { up: false, down: false, left: false, right: false }, handlers: {}, drag: 0, sources: {},
    on(name, fn) { this.handlers[name] = fn; },
    fire(name) { if (this.handlers[name]) this.handlers[name](); },
    release() { this.sources = {}; for (const k in this.held) this.held[k] = false; $('.hold').removeClass('pressed'); },
    press(name, source, on) {
      const set = this.sources[name] = this.sources[name] || new Set();
      if (on) set.add(source); else set.delete(source);
      this.held[name] = set.size > 0;
    },
    /* -1..1 camera look input */
    look() { return (this.held.left ? 1 : 0) - (this.held.right ? 1 : 0); },

    init() {
      $(document).on('keydown', (e) => {
        if ($(e.target).is('input, select')) return;
        const code = e.originalEvent.code;
        if (HOLD[code]) { this.press(HOLD[code], code, true); e.preventDefault(); }
        else if (TAP[code]) { e.preventDefault(); if (!e.originalEvent.repeat) this.fire(TAP[code]); }
      }).on('keyup', (e) => {
        const code = e.originalEvent.code;
        if (HOLD[code]) this.press(HOLD[code], code, false);
        if (code === 'Space') e.preventDefault(); // stop a focused button from re-triggering
      });

      $('.hold').on('pointerdown', (e) => {
        e.preventDefault(); const el = e.currentTarget;
        this.press($(el).data('hold'), 'p' + e.pointerId, true); $(el).addClass('pressed');
        if (el.setPointerCapture) el.setPointerCapture(e.pointerId);
      }).on('pointerup pointercancel lostpointercapture', (e) => {
        this.press($(e.currentTarget).data('hold'), 'p' + e.pointerId, false); $(e.currentTarget).removeClass('pressed');
      }).on('contextmenu', (e) => e.preventDefault());

      $(document).on('click', '[data-action]', (e) => { e.currentTarget.blur(); this.fire($(e.currentTarget).data('action')); });

      let last = null;
      $('#view').on('pointerdown', (e) => { last = e.clientX; })
        .on('pointermove', (e) => { if (last !== null) { this.drag += (e.clientX - last) * 0.005; last = e.clientX; } });
      $(window).on('pointerup pointercancel', () => { last = null; }).on('blur', () => this.release());
    }
  };
  TS.Controls = Controls;
})(window.TS = window.TS || {});
