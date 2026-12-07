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
 *   rotate      "on" (default) | "off": a slow turn while nobody is touching it
 *   controls    "turn" (default: drag to turn, the page still scrolls) | "full" (also wheel/pinch zoom) | "off"
 *   background  "transparent" (default) or any CSS colour
 * Gallery only: scans="a,b,c" (pick and order), limit="6", names="off".
 * Events on the element: "holograb:load", "holograb:error". After load, el.viewer is the live viewer.
 * A scan keeps its id when it is re-scanned, so every site using it shows the new version.
 */
(function () {
  'use strict';
  if (window.holograb && window.holograb.version) return;   // the script was included twice

  const script = document.currentScript;
  const BASE = script && script.src ? new URL('./', script.src).href : 'https://holograb.com/library/';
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
    return lib.scans.find((s) => s.id === id || s.itemId === id) || null;
  }
  function viewerClass() {
    if (!viewerPromise) {
      viewerPromise = import(BASE + 'holo-viewer.js')
        .then((m) => m.HoloViewer || m.default)
        .catch((e) => { viewerPromise = null; throw e; });
    }
    return viewerPromise;
  }
  const splatUrl = (s) => BASE + s.file + '?v=' + encodeURIComponent(s.version) +
    (s.angles ? '&el=' + s.angles.lowest + '-' + s.angles.highest : '');
  const isOff = (v) => v === 'off' || v === 'false' || v === '0' || v === 'no';
  const noScan = (id) => new Error('holograb: no scan called "' + id + '" in the library');

  // ------------------------------------------------------------ one scan
  const SPLAT_CSS =
    ':host{display:block;position:relative;width:100%;aspect-ratio:1/1;overflow:hidden;color:inherit}' +
    ':host([hidden]){display:none}' +
    '.poster,.stage{position:absolute;inset:0;width:100%;height:100%;transition:opacity .6s ease}' +
    '.poster{object-fit:contain;pointer-events:none;-webkit-user-drag:none;user-select:none}' +
    '.poster:not([src]){visibility:hidden}' +
    '.stage{opacity:0}' +
    ':host([data-state=ready]) .stage{opacity:1}:host([data-state=ready]) .poster{opacity:0}' +
    '.bar{position:absolute;left:50%;bottom:8%;width:56px;height:2px;margin-left:-28px;border-radius:2px;overflow:hidden;' +
    'background:rgba(128,128,128,.25);opacity:0;transition:opacity .4s;pointer-events:none}' +
    ':host([data-state=loading]) .bar{opacity:1}' +
    '.bar i{display:block;height:100%;width:0;background:currentColor;opacity:.75;transition:width .2s}';

  // Only scans on or near the screen run in 3D: browsers allow a handful of live 3D views per page.
  const watcher = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((entries) => {
        for (const e of entries) { if (e.isIntersecting) e.target._start(); else e.target._stop(); }
      }, { rootMargin: '600px 0px' })
    : null;

  class HolograbSplat extends HTMLElement {
    static get observedAttributes() { return ['scan', 'dish', 'rotate', 'background', 'controls']; }

    connectedCallback() {
      if (!this.shadowRoot) {
        const root = this.attachShadow({ mode: 'open' });
        root.innerHTML = '<style>' + SPLAT_CSS + '</style><img class="poster" alt="" draggable="false">' +
          '<div class="stage" part="stage"></div><div class="bar" aria-hidden="true"><i></i></div>';
        this._poster = root.querySelector('.poster');
        this._stage = root.querySelector('.stage');
        this._bar = root.querySelector('.bar i');
        this._run = 0;
        if (!this.hasAttribute('role')) this.setAttribute('role', 'img');
      }
      this._describe();
      if (watcher) watcher.observe(this); else this._start();
    }
    disconnectedCallback() {
      if (watcher) watcher.unobserve(this);
      this._stop();
    }
    attributeChangedCallback(name, before, now) {
      if (!this.shadowRoot || before === now) return;
      if (name === 'scan' || name === 'dish' || name === 'controls') {
        const wasLive = this._live;
        this._stop();
        this.removeAttribute('data-state');
        this._describe();
        if (wasLive) this._start();
        return;
      }
      if (!this.viewer) return;
      if (name === 'rotate') this.viewer.setAutoRotate(!isOff(now));
      if (name === 'background') this.viewer.setBackground(now || 'transparent');
    }

    get scanId() { return this.getAttribute('scan') || this.getAttribute('dish') || ''; }

    // The still picture (and a name for screen readers) shows before, and instead of, the 3D.
    _describe() {
      const id = this.scanId, run = this._run;
      if (!id) return;
      library().then((lib) => {
        if (run !== this._run && this._live) return;
        const s = findScan(lib, id);
        if (!s) return this._fail(noScan(id));
        if (!this.hasAttribute('aria-label') || this._autoLabel) { this.setAttribute('aria-label', s.name + ', 3D scan'); this._autoLabel = true; }
        if (s.thumb) this._poster.src = BASE + s.thumb + '?v=' + encodeURIComponent(s.version);
      }).catch((e) => this._fail(e));
    }

    _start() {
      if (this._live || !this.scanId || this.getAttribute('data-state') === 'error') return;
      this._live = true;
      const run = ++this._run;
      const current = () => this._live && run === this._run;
      this.setAttribute('data-state', 'loading');
      Promise.all([library(), viewerClass()]).then(([lib, HoloViewer]) => {
        if (!current()) return;
        const s = findScan(lib, this.scanId);
        if (!s) throw noScan(this.scanId);
        const controls = (this.getAttribute('controls') || 'turn').toLowerCase();
        const v = new HoloViewer(this._stage, {
          background: this.getAttribute('background') || 'transparent',
          autoRotate: !isOff(this.getAttribute('rotate')),
          interactive: controls !== 'off',
          onProgress: (f) => { if (current()) this._bar.style.width = Math.round(f * 100) + '%'; },
        });
        this.viewer = v;
        if (controls === 'turn') {
          // Leave scrolling to the page: no zoom, the wheel scrolls the page as usual (and still reaches the site's
          // own scroll scripts), and on touch screens a vertical swipe scrolls while a sideways one turns the scan.
          v.canvas.style.touchAction = 'pan-y';
          v._zoomTo = () => {};
          v.canvas.addEventListener('wheel', (e) => {
            Object.defineProperty(e, 'preventDefault', { value: () => {}, configurable: true });
          }, { capture: true });
        }
        return v.load(splatUrl(s)).then(() => {
          if (!current() || this.viewer !== v) return;
          this.setAttribute('data-state', 'ready');
          this.dispatchEvent(new CustomEvent('holograb:load', { detail: { scan: s }, bubbles: true, composed: true }));
        });
      }).catch((e) => { if (current()) this._fail(e); });
    }

    // Off screen: free the 3D view. The still picture stays.
    _stop() {
      this._live = false;
      this._run++;
      if (this.viewer) { try { this.viewer.destroy(); } catch (e) { /* already gone */ } this.viewer = null; }
      if (this.getAttribute('data-state') !== 'error') this.removeAttribute('data-state');
      if (this._bar) this._bar.style.width = '0';
    }

    _fail(e) {
      this._stop();
      this.setAttribute('data-state', 'error');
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

  class HolograbGallery extends HTMLElement {
    static get observedAttributes() { return ['scans', 'limit', 'rotate', 'controls', 'background']; }
    connectedCallback() {
      if (!this.shadowRoot) {
        this.attachShadow({ mode: 'open' }).innerHTML = '<style>' + GALLERY_CSS + '</style><div class="grid" part="grid"></div>';
      }
      this._render();
    }
    attributeChangedCallback() { if (this.shadowRoot) this._render(); }
    _render() {
      const grid = this.shadowRoot.querySelector('.grid');
      library().then((lib) => {
        const pick = (this.getAttribute('scans') || '').split(',').map((x) => x.trim()).filter(Boolean);
        let list = pick.length ? pick.map((id) => findScan(lib, id)).filter(Boolean) : lib.scans.slice();
        const limit = parseInt(this.getAttribute('limit'), 10);
        if (limit > 0) list = list.slice(0, limit);
        grid.textContent = '';
        for (const s of list) {
          const fig = document.createElement('figure');
          fig.setAttribute('part', 'tile');
          const el = document.createElement('holograb-splat');
          el.setAttribute('scan', s.id);
          for (const a of ['rotate', 'controls', 'background']) if (this.hasAttribute(a)) el.setAttribute(a, this.getAttribute(a));
          const cap = document.createElement('figcaption');
          cap.className = 'name';
          cap.setAttribute('part', 'name');
          cap.textContent = s.name;
          fig.append(el, cap);
          grid.append(fig);
        }
      }).catch((e) => console.warn(e && e.message ? e.message : e));
    }
  }

  if (!customElements.get('holograb-splat')) customElements.define('holograb-splat', HolograbSplat);
  if (!customElements.get('holograb-gallery')) customElements.define('holograb-gallery', HolograbGallery);

  // ------------------------------------------------------------ slots: data-holograb="id" on any element
  function mountSlot(slot) {
    const id = slot.getAttribute('data-holograb');
    let el = slot._holograb;
    if (el && el.parentNode === slot) { if (el.getAttribute('scan') !== id) el.setAttribute('scan', id); return; }
    el = document.createElement('holograb-splat');
    el.setAttribute('scan', id);
    for (const a of ['rotate', 'controls', 'background']) {
      const v = slot.getAttribute('data-holograb-' + a);
      if (v !== null) el.setAttribute(a, v);
    }
    if (slot.clientHeight > 8) {
      // The slot already has a size: fill it exactly.
      if (getComputedStyle(slot).position === 'static') slot.style.position = 'relative';
      el.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;aspect-ratio:auto';
    }
    slot._holograb = el;
    slot.appendChild(el);
  }
  function mountAll(root) {
    if (!root || (root.nodeType !== 1 && root.nodeType !== 9)) return;
    if (root.nodeType === 1 && root.hasAttribute('data-holograb')) mountSlot(root);
    root.querySelectorAll('[data-holograb]').forEach(mountSlot);
  }
  function watchSlots() {
    mountAll(document);
    new MutationObserver((changes) => {
      for (const c of changes) {
        if (c.type === 'attributes') { if (c.target.hasAttribute('data-holograb')) mountSlot(c.target); continue; }
        c.addedNodes.forEach(mountAll);
      }
    }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-holograb'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchSlots); else watchSlots();

  window.holograb = { version: '1', base: BASE, library, mount: mountAll };
})();
