/* holograb® library: drop real 3D scans into any website.
 *
 *   <script src="https://holograb.com/library/holograb.js" defer></script>
 *
 *   <holograb-splat scan="coffee-2"></holograb-splat>         one scan; fills its box (a full-width square unless sized)
 *   <div data-holograb="coffee-2" style="height:420px"></div>  …or make any element a 3D slot
 *   <holograb-gallery></holograb-gallery>                      every scan in the library; new scans appear by themselves
 *
 * Options (attributes on <holograb-splat> / <holograb-gallery>, or data-holograb-<name> on a slot):
 *   scan        a scan id from https://holograb.com/library/library.json
 *   rotate      "on" | "off". Unset: turns slowly, unless the visitor's system asks for reduced motion
 *   controls    "turn" (default: drag to turn, the page still scrolls) | "full" (also wheel/pinch zoom) |
 *               "off" (also "none", "false", "no", "0"). Any other value counts as "turn"; case doesn't matter
 *   background  any CSS colour (default transparent); it also shows behind the still picture
 * Gallery only: scans="a,b,c" (pick and order), limit="6", names="off".
 * Events on the element: "holograb:load" (each time a live 3D view starts) and "holograb:error". el.viewer is the
 * viewer while one exists (null otherwise), el.state is "idle" | "loading" | "ready" | "error", el.error is the last
 * error, el.showsPicture says whether the still picture is showing. At most 8 scans are live at once (the ones
 * nearest the middle of the screen); the rest show their still picture. <holograb-splat> never adds attributes to
 * itself; a data-holograb slot gets a <holograb-splat> inside it, plus position:relative if it has a size and was
 * position:static. A scan keeps its id when it is re-scanned, so every site using it shows the new version.
 * Guide for people: https://holograb.com/library/ · for AI assistants: https://holograb.com/library/llms.txt
 */
(function () {
  'use strict';
  if (typeof window === 'undefined' || !window.customElements) return;
  if (window.holograb && window.holograb.version) return;   // the script was included twice

  const script = document.currentScript;
  const NONCE = (script && script.nonce) || '';
  const BASE = script && script.src ? new URL('./', script.src).href : 'https://holograb.com/library/';
  const MAX_LIVE = 8;   // live 3D views at once; browsers keep only about 16 WebGL contexts per page
  let libraryPromise = null;
  let viewerPromise = null;

  function library() {
    if (!libraryPromise) {
      libraryPromise = fetch(BASE + 'library.json', { cache: 'no-cache' })
        .then((r) => { if (!r.ok) throw new Error('holograb: library.json ' + r.status); return r.json(); })
        .catch((e) => { libraryPromise = null; throw e; });
    }
    return libraryPromise;
  }
  function findScan(lib, id) {
    id = String(id || '').trim();
    return lib.scans.find((s) => s.id === id) || null;
  }

  // The viewer sorts splats in a worker made from a blob: URL. If the page forbids that (a Content-Security-Policy
  // without worker-src blob:, or Trusted Types enforcement; some browsers throw, others just fire "error"), find out
  // once, before any 3D view and its WebGL context is created.
  let workerProbe = null, workerProblem = '';
  function blobWorkerAllowed() {
    if (!workerProbe) {
      workerProbe = new Promise((resolve) => {
        let u = null;
        try {
          u = URL.createObjectURL(new Blob(['postMessage(1)'], { type: 'text/javascript' }));
          const w = new Worker(u);
          const done = (ok) => { try { w.terminate(); } catch (e) { /* gone */ } URL.revokeObjectURL(u); resolve(ok); };
          w.onmessage = () => done(true);
          w.onerror = () => { workerProblem = 'the worker was refused'; done(false); };
          setTimeout(() => done(true), 4000);   // no answer either way: let the viewer try
        } catch (e) {
          workerProblem = (e && e.message) || String(e);
          if (u) URL.revokeObjectURL(u);
          resolve(false);
        }
      });
    }
    return workerProbe;
  }
  const workerBlocked = () => new Error('holograb: the 3D view needs a worker from a blob: URL, which this page doesn\'t allow' +
    (workerProblem ? ' (' + workerProblem + ')' : '') + '. With a Content-Security-Policy, add blob: to worker-src. Pages that enforce Trusted Types aren\'t supported.');
  function viewerClass() {
    return blobWorkerAllowed().then((ok) => {
      if (!ok) throw workerBlocked();
      if (!viewerPromise) {
        viewerPromise = import(BASE + 'holo-viewer.js')
          .then((m) => m.HoloViewer || m.default)
          .catch((e) => { viewerPromise = null; throw e; });
      }
      return viewerPromise;
    });
  }
  const splatUrl = (s) => BASE + s.file + '?v=' + encodeURIComponent(s.version) +
    (s.angles ? '&el=' + s.angles.lowest + '-' + s.angles.highest : '');
  const word = (v) => String(v == null ? '' : v).trim().toLowerCase();
  const isOff = (v) => ['off', 'false', '0', 'no', 'none'].includes(word(v));
  const controlsOf = (v) => (word(v) === 'full' ? 'full' : isOff(v) ? 'off' : 'turn');
  const motion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const wantsRotate = (x) => {
    const r = x.getAttribute('rotate');
    return r === null ? !(motion && motion.matches) : !isOff(r);
  };
  class MissingScan extends Error {   // the library has no such id: the element stays empty, and retrying won't help
    constructor(m) { super(m); this.name = 'MissingScanError'; }
  }
  const noScan = (id) => new MissingScan('holograb: no scan called "' + id + '" in the library');

  // Styles are adopted as constructed style sheets where the browser can, so a strict Content-Security-Policy
  // (style-src without 'unsafe-inline') doesn't block them; older browsers get a <style> with the script's nonce.
  function styleRoot(root, css, cache) {
    if ('adoptedStyleSheets' in root && typeof CSSStyleSheet === 'function') {
      try {
        if (!cache.sheet) { cache.sheet = new CSSStyleSheet(); cache.sheet.replaceSync(css); }
        root.adoptedStyleSheets = [cache.sheet];
        return;
      } catch (e) { /* fall back to a <style> element */ }
    }
    const st = document.createElement('style');
    if (NONCE) st.nonce = NONCE;
    st.textContent = css;
    root.prepend(st);
  }
  const el = (tag, cls, attrs) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    for (const k in attrs || {}) n.setAttribute(k, attrs[k]);
    return n;
  };

  // ------------------------------------------------------------ one scan
  const SPLAT_CSS =
    ':host{display:block;position:relative;width:100%;aspect-ratio:1/1;overflow:hidden;color:inherit}' +
    ':host([hidden]){display:none}' +
    '.box{position:absolute;inset:0}' +
    '.poster,.stage{position:absolute;inset:0;width:100%;height:100%;transition:opacity .6s ease}' +
    '.poster{object-fit:contain;pointer-events:none;-webkit-user-drag:none;user-select:none}' +
    '.poster:not([src]){visibility:hidden}' +
    '.stage{opacity:0}' +
    '.box[data-state=ready] .stage{opacity:1}.box[data-state=ready] .poster{opacity:0}' +
    '.bar{position:absolute;left:50%;bottom:8%;width:56px;height:2px;margin-left:-28px;border-radius:2px;overflow:hidden;' +
    'background:rgba(128,128,128,.25);opacity:0;transition:opacity .4s;pointer-events:none}' +
    '.box[data-state=loading] .bar{opacity:1}' +
    '.bar i{display:block;height:100%;width:0;background:currentColor;opacity:.75;transition:width .2s}' +
    '@media (prefers-reduced-motion:reduce){.poster,.stage,.bar,.bar i{transition:none}}';
  const splatSheet = {};

  // At most MAX_LIVE live 3D views, given to the scans nearest the middle of the screen. A view counts from the moment
  // it starts (before its download), so a full page never builds viewers it will throw away.
  const live = new Set();     // a live 3D view, or one starting
  const parked = new Set();   // near the screen, waiting for a slot (it shows its still picture)
  const dist = (x, mid) => { const r = x.getBoundingClientRect(); return Math.abs((r.top + r.bottom) / 2 - mid); };
  const farthestLive = (mid, offScreenOnly) => {
    let far = null, farD = -1;
    for (const y of live) { if (offScreenOnly && y._onScreen) continue; const d = dist(y, mid); if (d > farD) { farD = d; far = y; } }
    return far;
  };
  let rebalanceQueued = false;
  const queueRebalance = () => { if (!rebalanceQueued) { rebalanceQueued = true; queueMicrotask(rebalance); } };
  function rebalance() {
    rebalanceQueued = false;
    const mid = innerHeight / 2;
    const waiting = [...parked].filter((x) => x.isConnected && x._inView && !x._permanent)
      .sort((a, b) => (b._onScreen ? 1 : 0) - (a._onScreen ? 1 : 0) || dist(a, mid) - dist(b, mid));
    for (const x of waiting) {
      if (live.size >= MAX_LIVE) {
        if (!x._onScreen) break;
        const far = farthestLive(mid, true);   // only a live view that's off screen gives up its slot
        if (!far) break;
        far._stop(); parked.add(far);
      }
      x._start();
    }
  }

  // Scans within 600px of the screen (above or below) run in 3D; the second observer knows which are on screen.
  const IO = typeof IntersectionObserver === 'function' ? IntersectionObserver : null;
  const watcher = IO
    ? new IO((entries) => {
        for (const e of entries) {
          const x = e.target;
          x._inView = e.isIntersecting;
          if (!x.isConnected) continue;   // removed after this entry was queued
          if (e.isIntersecting) x._start(); else { parked.delete(x); x._stop(); }
        }
      }, { rootMargin: '600px 0px' })
    : null;
  const screenWatch = IO
    ? new IO((entries) => {
        for (const e of entries) e.target._onScreen = e.isIntersecting;
        if (parked.size) queueRebalance();
      })
    : null;
  if (motion && motion.addEventListener) {
    motion.addEventListener('change', () => live.forEach((x) => x.viewer && x.viewer.setAutoRotate(wantsRotate(x))));
  }

  class HolograbSplat extends HTMLElement {
    static get observedAttributes() { return ['scan', 'dish', 'rotate', 'background', 'controls', 'aria-label']; }
    constructor() { super(); this.viewer = null; this.error = null; }

    connectedCallback() {
      if (!this.shadowRoot) {
        const root = this.attachShadow({ mode: 'open' });
        styleRoot(root, SPLAT_CSS, splatSheet);
        this._box = el('div', 'box', { role: 'img' });
        this._poster = el('img', 'poster', { alt: '', draggable: 'false' });
        this._stage = el('div', 'stage', { part: 'stage' });
        const bar = el('div', 'bar', { 'aria-hidden': 'true' });
        this._bar = el('i');
        bar.append(this._bar);
        this._box.append(this._poster, this._stage, bar);
        root.append(this._box);
        this._run = 0;
      }
      if (this._live) return;   // moved within the page while live: keep the 3D view
      this._paint();
      this._describe();
      if (screenWatch) screenWatch.observe(this);
      if (watcher) watcher.observe(this); else this._start();
    }
    disconnectedCallback() {
      // A move within the page (a list reorder, a carousel) reconnects straight away: wait a moment before stopping.
      queueMicrotask(() => {
        if (this.isConnected) return;
        if (watcher) watcher.unobserve(this);
        if (screenWatch) screenWatch.unobserve(this);
        this._inView = false;
        this._onScreen = false;
        parked.delete(this);
        this._stop();
      });
    }
    attributeChangedCallback(name, before, now) {
      if (!this.shadowRoot || before === now) return;
      if (name === 'background') return this._paint();
      if (name === 'aria-label') return this._label();
      if (name === 'rotate') { if (this.viewer) this.viewer.setAutoRotate(wantsRotate(this)); return; }
      // scan, dish or controls: start over with the new settings
      const wasLive = this._live;
      this._stop();
      this._clearError();
      this._describe();
      if (wasLive || this._inView || !watcher) this._start();   // on screen: show it in 3D right away
    }

    get scanId() { return this.getAttribute('scan') || this.getAttribute('dish') || ''; }
    /** "idle" (still picture), "loading", "ready" (live 3D) or "error". */
    get state() { return (this._box && this._box.dataset.state) || 'idle'; }
    /** Whether the still picture is showing (false while the element is empty). */
    get showsPicture() { const p = this._poster; return !!(p && p.getAttribute('src') && p.complete && p.naturalWidth > 0); }
    _setState(v) { if (!this._box) return; if (v) this._box.dataset.state = v; else delete this._box.dataset.state; }
    _clearError() { this._permanent = false; this._retries = 0; this._lost = 0; this.error = null; if (this.state === 'error') this._setState(null); }

    // The background is painted behind both the still picture and the 3D view; any CSS colour works.
    _paint() { this._box.style.background = this.getAttribute('background') || ''; }
    _label() {
      const l = this.getAttribute('aria-label') || (this._scan ? this._scan.name + ', 3D scan' : '');
      if (l) this._box.setAttribute('aria-label', l); else this._box.removeAttribute('aria-label');
    }

    // The still picture (and a name for screen readers) shows before, and instead of, the 3D.
    // Only a newer scan id makes an answer stale: the 3D view starting or stopping meanwhile doesn't.
    _describe() {
      const id = this.scanId;
      this._scan = null;
      this._poster.removeAttribute('src');
      this._label();
      if (!id) return;
      library().then((lib) => {
        if (id !== this.scanId) return;
        const s = findScan(lib, id);
        if (!s) return this._fail(noScan(id));
        this._scan = s;
        this._label();
        if (s.thumb) this._poster.src = BASE + s.thumb + '?v=' + encodeURIComponent(s.version);
      }).catch((e) => { if (id === this.scanId) this._fail(e); });
    }

    _start() {
      if (this._live || !this.scanId || !this.isConnected || this._permanent) return;
      if (live.size >= MAX_LIVE) {   // full: the view farthest from the middle of the screen waits, this one included
        const mid = innerHeight / 2, far = farthestLive(mid, false);
        if (!far || dist(far, mid) <= dist(this, mid)) { parked.add(this); return; }
        far._stop(); parked.add(far);
      }
      if (this.state === 'error') { this._setState(null); this.error = null; if (!this._scan) this._describe(); }   // a one-off failure: try again
      this._live = true;
      live.add(this);
      parked.delete(this);
      const run = ++this._run;
      const current = () => this._live && run === this._run;
      this._setState('loading');
      Promise.all([library(), viewerClass()]).then(([lib, HoloViewer]) => {
        if (!current()) return;
        const s = findScan(lib, this.scanId);
        if (!s) throw noScan(this.scanId);
        const controls = controlsOf(this.getAttribute('controls'));
        const v = new HoloViewer(this._stage, {
          background: 'transparent',   // painted on the box instead, so any CSS colour works
          autoRotate: wantsRotate(this),
          interactive: controls !== 'off',
          onProgress: (f) => { if (current()) this._bar.style.width = Math.round(f * 100) + '%'; },
        });
        this.viewer = v;
        if (v._worker && typeof v._worker.addEventListener === 'function') {
          v._worker.addEventListener('error', () => {
            if (this.viewer === v) this._fail(new Error('holograb: the 3D view stopped (its worker failed); it will try again'));
          });
        }
        v.canvas.addEventListener('webglcontextlost', () => {
          if (this.viewer !== v) return;
          this._stop();
          if ((this._lost = (this._lost || 0) + 1) <= 3) { parked.add(this); queueRebalance(); }   // start again with a fresh context
        });
        if (controls === 'turn') {
          // Leave scrolling to the page: no zoom, and on touch screens a vertical swipe scrolls while a sideways one
          // turns the scan. The viewer's wheel handler calls preventDefault (to zoom) and pauses the slow turn, so for
          // that one handler preventDefault is a no-op and the pause is undone: the capture listener runs first, then
          // the viewer's, then the cleanup (added after the viewer's), so the page and its own scroll scripts get the
          // real preventDefault.
          v.canvas.style.touchAction = 'pan-y';
          v._zoomTo = () => {};
          const noop = () => {};
          let saved = null;
          v.canvas.addEventListener('wheel', (e) => {
            saved = [v._lastInteract, v._autoBlend];
            Object.defineProperty(e, 'preventDefault', { value: noop, configurable: true });
          }, { capture: true });
          v.canvas.addEventListener('wheel', (e) => {
            if (e.preventDefault === noop) delete e.preventDefault;
            if (saved) { v._lastInteract = saved[0]; v._autoBlend = saved[1]; saved = null; }
          });
        }
        return v.load(splatUrl(s)).then(() => {
          if (!current() || this.viewer !== v) return;
          this._retries = 0;
          this._setState('ready');
          this.dispatchEvent(new CustomEvent('holograb:load', { detail: { scan: s, viewer: v }, bubbles: true, composed: true }));
        });
      }).catch((e) => { if (current()) this._fail(e); });
    }

    // Off screen (or waiting for a slot): free the 3D view. The still picture stays.
    _stop() {
      const wasLive = live.delete(this);
      this._live = false;
      this._run++;
      if (this.viewer) { try { this.viewer.destroy(); } catch (e) { /* already gone */ } this.viewer = null; }
      // a viewer whose constructor failed can leave its canvas (and context) behind
      if (this._stage) {
        for (const c of this._stage.querySelectorAll('canvas')) {
          try { const gl = c.getContext('webgl2'); const x = gl && gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } catch (e) { /* none */ }
          c.remove();
        }
      }
      if (this.state !== 'error') this._setState(null);
      if (this._bar) this._bar.style.width = '0';
      if (wasLive && parked.size) queueRebalance();
    }

    _fail(e) {
      const permanent = e instanceof MissingScan || /WebGL2 not available|blob: URL/.test(String(e && e.message));
      this._stop();
      if (permanent) this._permanent = true;
      else if ((this._retries = (this._retries || 0) + 1) <= 3) {
        // a one-off failure (network, a lost worker): try again in a while if it's still near the screen
        const id = this.scanId;
        setTimeout(() => { if (this._inView && this.isConnected && this.state === 'error' && this.scanId === id) this._start(); }, 5000 * this._retries);
      }
      if (this.state === 'error') return;   // already reported (the picture and the 3D view can both fail on a bad id)
      this.error = e;   // kept, for code that checks el.state after the event has gone
      this._setState('error');
      console.warn(e && e.message ? e.message : e);
      this.dispatchEvent(new CustomEvent('holograb:error', { detail: { error: e }, bubbles: true, composed: true }));
    }
  }

  // ------------------------------------------------------------ every scan
  const GALLERY_CSS =
    ':host{display:block}:host([hidden]){display:none}' +
    '.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,var(--holograb-tile,220px)),1fr));gap:var(--holograb-gap,28px)}' +
    'figure{margin:0;min-width:0}' +
    '.name{margin-top:10px;text-align:center;font:inherit;font-size:.92em;opacity:.72;overflow-wrap:anywhere}' +
    ':host([names=off]) .name{display:none}';
  const gallerySheet = {};

  class HolograbGallery extends HTMLElement {
    static get observedAttributes() { return ['scans', 'limit', 'rotate', 'controls', 'background']; }
    connectedCallback() {
      if (!this.shadowRoot) {
        const root = this.attachShadow({ mode: 'open' });
        styleRoot(root, GALLERY_CSS, gallerySheet);
        this._grid = el('div', 'grid', { part: 'grid' });
        root.append(this._grid);
        this._render();
      }
    }
    attributeChangedCallback() { if (this.shadowRoot) { this._tries = 0; this._render(); } }
    _render() {
      const grid = this._grid, ticket = (this._ticket = (this._ticket || 0) + 1);
      library().then((lib) => {
        if (ticket !== this._ticket) return;
        this._tries = 0;
        const pick = (this.getAttribute('scans') || '').split(',').map((x) => x.trim()).filter(Boolean);
        let list = pick.length ? pick.map((id) => findScan(lib, id)).filter(Boolean) : lib.scans.slice();
        const limit = parseInt(this.getAttribute('limit'), 10);
        if (limit > 0) list = list.slice(0, limit);
        grid.replaceChildren();
        for (const s of list) {
          const fig = el('figure', '', { part: 'tile' });
          const tile = el('holograb-splat', '', { scan: s.id });
          for (const a of ['rotate', 'controls', 'background']) if (this.hasAttribute(a)) tile.setAttribute(a, this.getAttribute(a));
          const cap = el('figcaption', 'name', { part: 'name' });
          cap.textContent = s.name;
          fig.append(tile, cap);
          grid.append(fig);
        }
      }).catch((e) => {
        if (ticket !== this._ticket) return;
        this._tries = (this._tries || 0) + 1;
        if (this._tries <= 3) {   // a one-off failure: try again in a while
          setTimeout(() => { if (ticket === this._ticket && this.isConnected) this._render(); }, 5000 * this._tries);
          return;
        }
        console.warn(e && e.message ? e.message : e);
        this.dispatchEvent(new CustomEvent('holograb:error', { detail: { error: e }, bubbles: true, composed: true }));
      });
    }
  }

  if (!customElements.get('holograb-splat')) customElements.define('holograb-splat', HolograbSplat);
  if (!customElements.get('holograb-gallery')) customElements.define('holograb-gallery', HolograbGallery);

  // ------------------------------------------------------------ slots: data-holograb="id" on any element
  // A slot that is hidden when it's found (a closed tab, <details> or modal) is set up when it first shows.
  const slotWatch = IO
    ? new IO((entries) => {
        for (const e of entries) {
          const slot = e.target;
          if (!slot.hasAttribute('data-holograb')) { slotWatch.unobserve(slot); continue; }
          if (!slot.isConnected || !slot.getClientRects().length) continue;
          slotWatch.unobserve(slot);
          mountSlot(slot);
        }
      }, { rootMargin: '600px 0px' })
    : null;
  function mountSlot(slot) {
    const id = slot.getAttribute('data-holograb');
    if (id === null) return;
    let tag = slot._holograb && slot._holograb.parentNode === slot ? slot._holograb : slot.querySelector(':scope > holograb-splat');
    if (tag) {   // already set up (also when the slot was cloned with its scan inside)
      slot._holograb = tag;
      if (tag.getAttribute('scan') !== id) tag.setAttribute('scan', id);
      return;
    }
    if (!slot.getClientRects().length && slotWatch) { slotWatch.observe(slot); return; }
    tag = document.createElement('holograb-splat');
    tag.setAttribute('scan', id);
    for (const a of ['rotate', 'controls', 'background']) {
      const v = slot.getAttribute('data-holograb-' + a);
      if (v !== null) tag.setAttribute(a, v);
    }
    // A slot with a height (padding counts, so a padding-ratio box does too) is filled exactly.
    if (slot.clientHeight > 8) {
      if (getComputedStyle(slot).position === 'static') slot.style.position = 'relative';
      tag.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;aspect-ratio:auto';
    }
    slot._holograb = tag;
    slot.appendChild(tag);
  }
  function mountAll(root) {
    if (!root || ![1, 9, 11].includes(root.nodeType)) return;
    if (root.nodeType === 1 && root.hasAttribute('data-holograb')) mountSlot(root);
    root.querySelectorAll('[data-holograb]').forEach(mountSlot);
  }
  const watchedRoots = new WeakSet();
  function watch(root) {
    if (watchedRoots.has(root)) return;
    watchedRoots.add(root);
    new MutationObserver((changes) => {
      for (const c of changes) {
        if (c.type === 'attributes') {
          if (c.target.hasAttribute('data-holograb')) mountSlot(c.target);
          else if (slotWatch) slotWatch.unobserve(c.target);
          continue;
        }
        c.addedNodes.forEach(mountAll);
      }
    }).observe(root.nodeType === 9 ? root.documentElement : root,
      { childList: true, subtree: true, attributes: true, attributeFilter: ['data-holograb'] });
  }
  /** Set up slots under root. Only needed for slots inside a shadow root: pass the shadow root itself. */
  function mount(root) {
    mountAll(root);
    if (root && root.nodeType === 11) watch(root);
  }
  function watchSlots() { mountAll(document); watch(document); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchSlots); else watchSlots();

  window.holograb = { version: '1.3', base: BASE, library, mount };
})();
