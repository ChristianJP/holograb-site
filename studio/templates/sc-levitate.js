// Levitate — the moodboard's "wings and chips caught mid-air" shot. The dish floats high above a saturated seamless
// floor, tilted as if tossed, and its shadow lies small, soft and far below: that gap is the height. Extra dishes float
// smaller at other heights and angles (one cropped by the frame edge, mid-fall), always with clear air between them.
// One hard key light from the upper left: every shadow falls a little right of its dish, further, smaller and fainter
// the higher the dish. Big Instrument Serif italic headline, Inter Tight price, DM Mono micro rows and QR.
// Studio-colour pack (sc-kit.js).
// Lay out first (words → obstacles; each dish is fitted as big as it can float clear of them), then paint back to front.
import { splitPrice } from './lib.js';
import {
  info, pickSwatch, sweep, drawCut, trimmed, mkCanvas, F, tx, tw, fitBlock, drawBlock, fitSize, clip, microRow, qrBlock,
  drawPrice, drawWas, priceW, cleanPrice, ensureExtra, hex, rgba, headlineOf, lum, mix,
} from './sc-kit.js';

const SERIF = 'Instrument Serif', SANS = 'Inter Tight', MONO = 'DM Mono';
const DEG = Math.PI / 180;
const CAP_SERIF = 0.72, ASC_SERIF = 0.76, DESC_SERIF = 0.22, CAP_NUM = 0.737;   // measured: Instrument Serif italic, Inter Tight 800
const PRICE = { family: SANS, weight: 800, sym: 0.5, pence: 0.46, gap: 0.02 };
const LX = 0.12;   // key light high on the left: a shadow lands this share of its dish's height above the floor to the right

const loadFonts = () => Promise.all([
  ensureExtra('Instrument+Serif:ital@0;1', [`italic 400 64px "${SERIF}"`]),
  ensureExtra('Inter+Tight:wght@600;800', [`800 64px "${SANS}"`, `600 64px "${SANS}"`]),
  ensureExtra('DM+Mono:wght@400;500', [`500 64px "${MONO}"`]),
]);

// ───────── copy ─────────
const NAMES = /^((?:mon|tues|wednes|thurs|fri|satur|sun)days?|january|february|april|june|july|august|september|october|november|december|christmas|easter|halloween|valentine['’]?s?)$/i;
const DAY3 = /^(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)$/i;
// acronyms that carry a vowel, kept in capitals (the vowel-free ones — BBQ, BLT, NHS — are kept by rule). US only after
// THE ("join us" is far commoner on a menu), AM / PM only after a number ("I am").
const ACRO = /^(VIP|UK|USA|IPA|BYO|BYOB|NYC|NYE|DIY|OMG|ASAP|BOGO|BOGOF|OG|TV|DJ|XL|XXL|BBQ|OAP|VAT|TGIF|AYCE|UFC|EU)$/;
const capFirst = (s) => s.replace(/^([^A-Za-z0-9]*)([a-z])/, (m0, a, b) => a + b.toUpperCase());
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The headline as the italic serif sets it: typed in ALL CAPS → sentence case (days, I, acronyms, anything with a digit
 *  and the restaurant's / its dishes' own names kept as they're spelt); a short line that ends in a word gets an
 *  editorial full stop. Mixed case is kept as typed. */
function editorial(s, names = []) {
  let t = String(s || '').replace(/\s+/g, ' ').trim();
  if (!t) return t;
  if (!/[a-z]/.test(t) && /[A-Z]{2}/.test(t)) {
    const words = t.split(' ');
    t = words.map((word, wi) => {
      const prev = wi ? words[wi - 1] : '';
      const parts = word.split(/([–—\-/])/), range = parts.length > 1;
      return parts.map((p) => {
        const core = p.replace(/[^A-Za-z'’]/g, '');
        if (!core || /\d/.test(p)) return p;
        const base = core.replace(/['’].*$/, '');   // UK'S → UK
        const keep = () => p.replace(/(['’])([A-Z]+)/, (m0, a, b) => a + b.toLowerCase());   // … and UK's
        if (ACRO.test(base) || (base === 'US' && prev === 'THE') || (/^(AM|PM)$/.test(base) && /\d$/.test(prev))) return keep();
        if (NAMES.test(core) || (range && DAY3.test(core))) return capFirst(p.toLowerCase());
        if (/^I(['’][A-Z]+)?$/.test(core)) return p.replace(/['’][A-Z]+/, (x) => x.toLowerCase());
        if (base.length >= 2 && !/[AEIOUY]/.test(base)) return keep();   // BBQ, XL, BLT's
        return p.toLowerCase();
      }).join('');
    }).join(' ');
    t = capFirst(t);
    for (const n of names) {   // 'EMBER & SALT SPECIAL' → 'Ember & Salt special'
      const nm = String(n || '').replace(/\s+/g, ' ').trim();
      if (nm.length < 2 || !/[a-z]/.test(nm) || !/[A-Z]/.test(nm)) continue;
      t = t.replace(new RegExp(`(^|[^A-Za-z])${esc(nm)}(?=$|[^A-Za-z])`, 'gi'), (m0, a) => a + nm);
    }
  }
  if (/[A-Za-z]$/.test(t) && t.split(' ').length <= 6) t += '.';
  return t;
}
const plain = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const box = (x0, y0, x1, y1) => ({ x0, y0, x1, y1 });

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9&£$€]+/g, '');
/**
 * Re-break a fitted block (same size, same line count, every line within maxW) so its longest line is as short as it
 * can be — a balanced rag, no one-word widow ('Chocolate Layer / Cake.' → 'Chocolate / Layer Cake.') — while avoiding
 * bad breaks where there's a choice: a line starting with a separator or '&' ('Ember / & Salt'), one ending in '&' or
 * an article, a break inside a name in `keep` (the restaurant's, a dish's), a lone word. A list separator left at the
 * end of a line is dropped: the line break does its job.
 */
function balance(ctx, fit, maxW, keep = []) {
  const k = fit.lines.length, words = fit.lines.join(' ').split(' ').filter(Boolean), n = words.length;
  if (k < 2 || k > 4 || n <= k) return fit;
  const f = F(fit.size, fit.family, fit.weight, fit.style), memo = new Map(), SEP = /^[·•|]$/;
  const line = (a, b) => { const s = words.slice(a, b); return (s.length > 1 && SEP.test(s[s.length - 1]) ? s.slice(0, -1) : s).join(' '); };
  const wd = (a, b) => { const key = a * 64 + b; if (!memo.has(key)) memo.set(key, tw(ctx, line(a, b), f, fit.em, fit.size)); return memo.get(key); };
  const nw = words.map(norm), inName = new Set();
  for (const g of keep) {
    const gw = String(g || '').split(/\s+/).map(norm).filter(Boolean);
    if (gw.length < 2) continue;
    for (let i = 0; i + gw.length <= n; i++) if (gw.every((x, t) => nw[i + t] === x)) for (let t = 1; t < gw.length; t++) inName.add(i + t);
  }
  // penalty for a break before word j, and for a line of words a…b
  const cutPen = (j) => (/^([&+·•|–—])$/.test(words[j]) ? 0.3 : 0) + (/^([&+]|a|an|the)$/i.test(words[j - 1]) ? 0.1 : 0) + (inName.has(j) ? 0.12 : 0);
  const linePen = (a, b) => (b - a === 1 && n >= k + 2 ? 0.06 : 0);
  let best = null;
  const go = (i, left, cuts, worst, pen) => {
    if (best && worst * (1 + pen) >= best.s) return;
    if (left === 1) {
      const w = wd(i, n); if (w > maxW) return;
      const s = Math.max(worst, w) * (1 + pen + linePen(i, n));
      if (!best || s < best.s) best = { s, cuts: [...cuts, i] };
      return;
    }
    for (let j = i + 1; j <= n - left + 1; j++) {
      const w = wd(i, j); if (w > maxW) break;   // a longer line only gets wider
      go(j, left - 1, [...cuts, i], Math.max(worst, w), pen + cutPen(j) + linePen(i, j));
    }
  };
  go(0, k, [], 0, 0);
  if (!best) return fit;
  const lines = best.cuts.map((c, i) => line(c, best.cuts[i + 1] ?? words.length));
  return { ...fit, lines };
}

/** Cut a line at a word (with an ellipsis) until it fits — never mid-word. */
function clipWords(ctx, s, maxW, f) {
  const w = String(s || '').split(/\s+/).filter(Boolean);
  while (w.length > 1 && tw(ctx, w.join(' ') + '…', f) > maxW) w.pop();
  const out = w.join(' ');
  return tw(ctx, out, f) <= maxW ? out : out + '…';
}
/**
 * The subline (deal includes, or the dishes' names): one line if it fits (a touch smaller if need be), else two lines
 * broken between its items (·) — or between words — at the biggest size that fits; only past the smallest size are
 * whole items left off the end (never cut mid-word). Returns { s, f, lines }.
 */
function subFit(ctx, txt, maxW, size, min) {
  const fo = (z) => F(z, SANS, 600), wd = (t, z) => tw(ctx, t, fo(z));
  for (let z = size; z >= size * 0.9; z *= 0.97) if (wd(txt, z) <= maxW) return { s: z, f: fo(z), lines: [txt] };
  const sepCh = (/[·•|]/.exec(txt) || ['·'])[0], sep = ` ${sepCh} `;
  const items = txt.split(/\s*[·•|]\s*/).filter(Boolean), words = txt.split(/\s+/).filter(Boolean);
  const two = (z, parts, j) => {   // the most even split into two lines that both fit
    let best = null;
    for (let i = 1; i < parts.length; i++) {
      const a = parts.slice(0, i).join(j), b = parts.slice(i).join(j), m = Math.max(wd(a, z), wd(b, z));
      if (m <= maxW && (!best || m < best.m)) best = { m, lines: [a, b] };
    }
    return best && best.lines;
  };
  for (const [parts, j] of [[items, sep], [words, ' ']]) {
    if (parts.length < 2) continue;
    for (let z = size; z >= min * 0.999; z *= 0.95) { const ls = two(z, parts, j); if (ls) return { s: z, f: fo(z), lines: ls }; }
  }
  // still too long at the smallest size: two lines of whole items, the rest left off
  const z = min, f = fo(z), rest = items.length > 1 ? items.slice() : [txt], lines = [];
  while (lines.length < 2 && rest.length) {
    let cur = '';
    while (rest.length && wd(cur ? cur + sep + rest[0] : rest[0], z) <= maxW) cur = cur ? cur + sep + rest.shift() : rest.shift();
    if (!cur) cur = clipWords(ctx, rest.shift(), maxW, f);   // one item longer than a line: cut at a word
    lines.push(cur);
  }
  return { s: z, f, lines };
}
/** Put a fitted subline under yTop; its lines become obstacles. Returns its bottom. */
function placeSub(ctx, L, sf, x, yTop) {
  const lh = sf.s * 1.3, y = yTop + sf.s * 1.45;
  L.sub = { ...sf, x, y, lh };
  sf.lines.forEach((ln, i) => L.obs.push(box(x, y + i * lh - sf.s * 0.76, x + tw(ctx, ln, sf.f), y + i * lh + sf.s * 0.24)));
  return y + (sf.lines.length - 1) * lh + sf.s * 0.24;
}

/** Where microRow's words will sit (name left, when right — dropped under when both don't fit): their boxes and line count. */
function microBoxes(ctx, left, right, x0, x1, y, size, em) {
  const L = String(left || '').toUpperCase(), R = String(right || '').toUpperCase(), fl = (z) => F(z, MONO, 500);
  const full = x1 - x0, out = [];
  const ls = fitSize(ctx, L, full, size, size * 0.7, fl, em);
  const lw = L ? tw(ctx, clip(ctx, L, full, fl(ls), em, ls), fl(ls), em, ls) : 0;
  if (lw) out.push(box(x0, y - size * 0.8, x0 + lw, y + size * 0.25));
  if (!R) return { boxes: out, lines: 1 };
  const avail = full - lw - (lw ? size * 2.5 : 0), rs = fitSize(ctx, R, avail, size, size * 0.8, fl, em);
  const rw = tw(ctx, R, fl(rs), em, rs);
  if (rw <= avail) { out.push(box(x1 - rw, y - size * 0.8, x1, y + size * 0.25)); return { boxes: out, lines: 1 }; }
  out.push(box(x0, y + size * 0.9, x1, y + size * 1.95));
  return { boxes: out, lines: 2 };
}

// ───────── price ─────────
/** The price, big, with the was-price tucked under the pence (or after the pounds). draw = false only measures. Returns width. */
function priceBlock(ctx, price, was, x, base, P, ink, draw) {
  const sp = splitPrice(cleanPrice(price));
  const wAll = priceW(ctx, price, P, PRICE);
  const wHead = sp.fraction ? priceW(ctx, sp.symbol + sp.main, P, PRICE) : wAll;
  const ws = P * 0.18, wt = cleanPrice(was);
  const wx = x + wHead + P * (sp.fraction ? 0.05 : 0.1);
  const w = wt ? Math.max(wAll, wx - x + tw(ctx, wt, F(ws, SANS, 600))) : wAll;
  if (draw) {
    drawPrice(ctx, price, x, base, P, { ...PRICE, fill: ink });
    if (wt) drawWas(ctx, wt, wx, base, ws, { family: SANS, weight: 600, fill: ink, alpha: 0.88, lw: 0.08 });
  }
  return w;
}
function fitPriceBlock(ctx, price, was, maxW, maxSize, maxCap) {
  let P = maxSize;
  while (P > 8 && (priceBlock(ctx, price, was, 0, 0, P, '', false) > maxW || P * CAP_NUM > maxCap)) P *= 0.95;
  return P;
}

// ───────── floating dishes ─────────
const shapeCache = new WeakMap();
/** The dish's silhouette on a 24² grid of its trimmed picture: opaque cells (for overlap tests) and the outline cells
 *  (for collisions), as u/v in 0…1. Cached per picture; an ellipse stands in if the pixels can't be read. */
function shape(img) {
  const t = trimmed(img); if (!t) return null;
  if (shapeCache.has(t)) return shapeCache.get(t);
  const n = 24, grid = new Uint8Array(n * n), pts = [];
  try {
    const c = mkCanvas(n, n), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(t, 0, 0, n, n);
    const d = g.getImageData(0, 0, n, n).data;
    for (let i = 0; i < n * n; i++) grid[i] = d[i * 4 + 3] > 80 ? 1 : 0;
  } catch (e) { grid.fill(0); }
  if (!grid.some(Boolean)) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) grid[y * n + x] = ((x + 0.5) / n - 0.5) ** 2 + ((y + 0.5) / n - 0.5) ** 2 < 0.24 ? 1 : 0;
  const on = (x, y) => x >= 0 && y >= 0 && x < n && y < n && grid[y * n + x] === 1;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (on(x, y) && !(on(x - 1, y) && on(x + 1, y) && on(x, y - 1) && on(x, y + 1))) pts.push([(x + 0.5) / n, (y + 0.5) / n]);
  }
  const out = { pts, n, at: (u, v) => on(Math.floor(u * n), Math.floor(v * n)) };
  shapeCache.set(t, out);
  return out;
}
/** Width of a dish whose tilted box fits maxW × maxH. */
function widthFor(img, maxW, maxH, rot) {
  const t = trimmed(img); if (!t) return 0;
  const a = t.width / t.height, c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot));
  return Math.max(1, Math.min(maxW / (c + s / a), maxH / (s + c / a)));
}
/** The outline of a w-wide dish tilted by rot, relative to its centre, and its extents. */
function outline(img, w, rot) {
  const sh = shape(img), t = trimmed(img), h = (w * t.height) / t.width, c = Math.cos(rot), s = Math.sin(rot);
  const pts = sh.pts.map(([u, v]) => { const x = (u - 0.5) * w, y = (v - 0.5) * h; return [x * c - y * s, x * s + y * c]; });
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const e = Math.max(w, h) / sh.n / 2;   // outline cells sit half a cell inside the real edge
  return { pts, w, h, x0: x0 - e, x1: x1 + e, y0: y0 - e, y1: y1 + e, e };
}
/** A dish floating at (cx, cy): the rect drawCut wants, its tilt, extents and lowest point. */
function placed(img, ol, cx, cy, rot) {
  return { img, cx, cy, w: ol.w, h: ol.h, rot, ol, low: ol.y1, r: { x: cx - ol.w / 2, y: cy - ol.h / 2, w: ol.w, h: ol.h } };
}
/** Is a poster point inside dish d's silhouette? */
function inside(d, px, py) {
  const dx = px - d.cx, dy = py - d.cy, c = Math.cos(d.rot), s = Math.sin(d.rot);
  const u = 0.5 + (dx * c + dy * s) / d.w, v = 0.5 + (-dx * s + dy * c) / d.h;
  return u >= 0 && v >= 0 && u < 1 && v < 1 && shape(d.img).at(u, v);
}
const meets = (b, x0, y0, x1, y1, e) => x1 > b.x0 - e && x0 < b.x1 + e && y1 > b.y0 - e && y0 < b.y1 + e;
const extent = (d) => box(d.cx + d.ol.x0, d.cy + d.ol.y0, d.cx + d.ol.x1, d.cy + d.ol.y1);
/** Clear air between two floating dishes: no part of their outlines closer than `gap` px (and neither inside the
 *  other) — plates that kiss read as a pile, not a toss. */
function apart(d, q, gap) {
  const A = extent(d), B = extent(q);
  if (!meets(B, A.x0, A.y0, A.x1, A.y1, gap)) return true;
  const lim = gap + d.ol.e + q.ol.e, l2 = lim * lim;
  const near = (p, b) => p.ol.pts.map(([x, y]) => [p.cx + x, p.cy + y]).filter(([x, y]) => x > b.x0 - lim && x < b.x1 + lim && y > b.y0 - lim && y < b.y1 + lim);
  const pa = near(d, B), pb = near(q, A);
  for (const [ax, ay] of pa) for (const [bx, by] of pb) if ((ax - bx) ** 2 + (ay - by) ** 2 < l2) return false;
  const [ux, uy] = d.ol.pts[0] || [0, 0], [vx, vy] = q.ol.pts[0] || [0, 0];
  return !inside(q, d.cx + ux, d.cy + uy) && !inside(d, q.cx + vx, q.cy + vy);
}
/** The shadow a dish floating over the floor at floorY throws: smaller, fainter and softer the higher it floats. */
function shadowOf(d, floorY, S) {
  const lift = Math.max(0, floorY - (d.cy + d.low)), t = Math.min(1, lift / (S * 0.55));
  const rx = d.w * (0.28 - 0.06 * t);
  return { x: d.cx + lift * LX, y: floorY, rx, ry: rx * 0.16, a: 0.6 - 0.36 * t, t };
}
/** Slide a floor shadow sideways onto the nearest stretch of floor where it lies whole: inside the frame and clear of the
 *  words on its line (the price, the QR, the footer). null when no stretch of that line is wide enough. */
function settle(s, obs, W, pad) {
  if (!s) return null;
  const y0 = s.y - s.ry - pad, y1 = s.y + s.ry + pad, r = s.rx * 1.05;
  const cuts = obs.filter((b) => b.y1 > y0 && b.y0 < y1).map((b) => [b.x0 - pad, b.x1 + pad]).sort((a, b) => a[0] - b[0]);
  let x = 0, best = null;
  const gap = (a, b) => {
    if (b - a < 2 * r) return;
    const c = Math.max(a + r, Math.min(b - r, s.x));
    if (best == null || Math.abs(c - s.x) < Math.abs(best - s.x)) best = c;
  };
  for (const [a, b] of cuts) { if (a > x) gap(x, a); x = Math.max(x, b); }
  if (x < W) gap(x, W);
  return best == null ? null : { ...s, x: best };
}
const SLIDE = 0.45;   // a settled shadow may sit this share of its dish's width from where the light throws it, no more

/**
 * Fit a floating dish: the biggest width (maxW → minW) and, at that width, the spot nearest `anchor` where its outline
 * stays inside `area` (`crop` = share of its width allowed past the right edge, for a dish falling out of shot), clear
 * of every word box by `pad`, at least `lift` ([px, share of its tilted height]) above the floor, and `gap` px clear of
 * the dishes already placed (`others`). With shadowCheck its floor shadow must settle on the floor at that spot — if it
 * can't, the dish goes a size smaller rather than moving away from where the layout wants it. `reach` (× S) limits how
 * far from the anchor it may go; `relax` lets a size up to that share smaller win when it sits clearly nearer the
 * anchor. Nothing fits → null when `strict`, else the smallest size at the anchor.
 */
function fitFloat(img, o) {
  const { rot, maxW, maxH, minW, anchor, area, obs, floorY, lift, pad, S, W = Infinity, others = [], gap = S * 0.035,
    shadowY = () => floorY, shadowCheck = true, strict = false, reach = Infinity, crop = 0, relax = 0 } = o;
  if (!trimmed(img)) return null;
  const step = S * 0.018;
  const at = (w) => {
    const ol = outline(img, w, rot), bh = ol.y1 - ol.y0;
    const cx0 = area.x0 - ol.x0, cx1 = area.x1 + crop * w - ol.x1, cy0 = area.y0 - ol.y0, cy1 = floorY - lift[0] - lift[1] * bh - ol.y1;
    if (cx0 > cx1 || cy0 > cy1) return null;
    const nx = Math.min(30, Math.ceil((cx1 - cx0) / step)), ny = Math.min(30, Math.ceil((cy1 - cy0) / step));
    const cands = [];
    for (let ix = 0; ix <= nx; ix++) for (let iy = 0; iy <= ny; iy++) {
      const cx = nx ? cx0 + ((cx1 - cx0) * ix) / nx : (cx0 + cx1) / 2, cy = ny ? cy0 + ((cy1 - cy0) * iy) / ny : (cy0 + cy1) / 2;
      const d2 = ((cx - anchor.x) / S) ** 2 + ((cy - anchor.y) / S) ** 2 * 1.3;
      if (d2 <= reach * reach) cands.push([cx, cy, d2]);
    }
    cands.sort((p, q) => p[2] - q[2]);
    const e = pad + ol.e;
    for (const [cx, cy, d2] of cands) {
      // words: only those near the dish's box need the outline test
      const near = obs.filter((b) => meets(b, cx + ol.x0, cy + ol.y0, cx + ol.x1, cy + ol.y1, e));
      if (near.length && ol.pts.some(([x, y]) => near.some((b) => meets(b, cx + x, cy + y, cx + x, cy + y, e)))) continue;
      const d = placed(img, ol, cx, cy, rot);
      if (others.some((q) => !apart(d, q, gap))) continue;
      if (shadowCheck) {
        const s0 = shadowOf(d, shadowY(w), S), s = settle(s0, obs, W, S * 0.012);
        if (!s || Math.abs(s.x - s0.x) > d.w * SLIDE) return null;
      }
      d.dist = Math.sqrt(d2);
      return d;
    }
    return null;
  };
  let best = null, wBest = 0;
  for (let i = 0, w = widthFor(img, maxW, maxH, rot); i < 40 && w >= minW; i++, w *= 0.955) {
    if (best && w < wBest * (1 - relax)) break;
    const d = at(w);
    if (!d) continue;
    if (!best) { best = d; wBest = w; if (!relax) break; }
    else if (d.dist < best.dist - 0.03) best = d;
  }
  if (best || strict) return best;
  const ol = outline(img, Math.max(1, minW), rot);
  return placed(img, ol, anchor.x, Math.min(anchor.y, floorY - lift[0] - ol.y1), rot);
}

/** Soft floor shadow: a flattened ellipse in a deep tone of the set, multiplied so it stays the backdrop's colour. */
function drawShadow(ctx, s, tone, boost = 1) {
  if (!s || !(s.rx > 0)) return;
  const c = hex(tone) || [0, 0, 0], a = Math.min(0.82, s.a * boost);
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.translate(s.x, s.y); ctx.scale(1, s.ry / s.rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, s.rx);
  g.addColorStop(0, rgba(c, a)); g.addColorStop(Math.max(0.08, 0.5 - 0.4 * s.t), rgba(c, a * 0.85)); g.addColorStop(1, rgba(c, 0));
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, s.rx, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// ───────── layouts (words first; they become obstacles for the dishes) ─────────
function headBoxes(ctx, L, hf) {
  const f = F(hf.size, SERIF, 400, 'italic');
  hf.lines.forEach((ln, i) => {
    const b = L.head.y + hf.size * CAP_SERIF + i * hf.size * hf.lh;
    L.obs.push(box(L.head.x, b - hf.size * ASC_SERIF, L.head.x + tw(ctx, ln, f, hf.em, hf.size) + hf.size * 0.06, b + hf.size * DESC_SERIF));
  });
  return L.head.y + hf.size * CAP_SERIF + (hf.lines.length - 1) * hf.size * hf.lh;
}

/** Portrait, square and story: micro row + headline on top; price bottom left, QR bottom right, footer under them. */
function layoutTall(ctx, W, H, o) {
  const { S, m, ms, story, square, I, head, sub, price, was, foot, qrS } = o;
  const top = story ? H * 0.07 : m, bot = H - (story ? H * 0.06 : m);
  const L = { obs: [], micro: { x0: m, x1: W - m, y: top + ms } };
  const mb = microBoxes(ctx, I.name, I.when, m, W - m, top + ms, ms, 0.2);
  L.obs.push(...mb.boxes);
  const hTop = top + ms + (mb.lines > 1 ? ms * 1.7 : 0) + ms * 1.6;
  // a short headline gets one big line; a long one may take a little more height rather than go small
  const hfit = (k) => fitBlock(ctx, head, W - 2 * m, H * (story ? 0.19 : square ? 0.15 : 0.18) * k, {
    family: SERIF, style: 'italic', weight: 400, maxSize: S * (story ? 0.23 : square ? 0.155 : 0.2), minSize: S * 0.065, lh: 0.94, em: -0.005, maxLines: 3,
  });
  let hf = hfit(1);
  if (hf.size < S * (square ? 0.1 : 0.14)) hf = hfit(story ? 1.25 : 1.15);
  hf = balance(ctx, hf, W - 2 * m, o.keep);
  L.head = { fit: hf, x: m - hf.size * 0.02, y: hTop };
  let textBot = headBoxes(ctx, L, hf) + hf.size * DESC_SERIF;
  if (sub) textBot = placeSub(ctx, L, subFit(ctx, sub, W - 2 * m, S * (square ? 0.032 : 0.036), S * 0.024), m, textBot);
  const footY = bot - ms * 0.2;
  if (foot) {
    L.foot = { x0: m, x1: W - m - (I.qr ? qrS + m * 0.5 : 0), y: footY };
    L.obs.push(box(m, footY - ms * 0.8, L.foot.x1, footY + ms * 0.3));
  }
  if (I.qr) { L.qr = { x: W - m - qrS, y: bot - qrS - ms * 2, s: qrS }; L.obs.push(box(L.qr.x, L.qr.y, L.qr.x + qrS, bot + ms * 0.3)); }
  if (price) {
    const P = fitPriceBlock(ctx, price, was, W - 2 * m - (I.qr ? qrS + m * 0.6 : 0), S * (story ? 0.24 : square ? 0.165 : 0.2), H * 0.13);
    const base = foot ? footY - ms * 2.4 : footY, x = m - P * 0.02;
    L.price = { P, x, base, top: base - P * CAP_NUM, w: priceBlock(ctx, price, was, x, base, P, '', false) };
    L.obs.push(box(x, L.price.top, x + L.price.w, base + P * 0.04));
  }
  // the hero's floor: in the price band (its shadow between the price and the QR) or just above it. With no price the
  // floor runs down to the footer — the QR is then only something the shadows keep clear of.
  const footTop = foot ? footY - ms * 1.2 : bot;
  const bandTop = L.bandTop = L.price ? Math.min(L.price.top, L.qr ? L.qr.y : Infinity, footTop) : footTop;
  L.floors = [L.price ? L.price.base - L.price.P * CAP_NUM * 0.3 : null, bandTop - S * 0.045].filter((v) => v != null);
  L.area = box(m * 0.4, top, W - m * 0.4, H);
  L.textBot = textBot;
  return L;
}

/** Screen 16:9: words in a left column (QR bottom left like the reference), the dishes float over the right. */
function layoutWide(ctx, W, H, o) {
  const { S, m, ms, I, head, sub, price, was, foot, qrS } = o;
  const L = { obs: [], micro: { x0: m, x1: W - m, y: m + ms } };
  L.obs.push(...microBoxes(ctx, I.name, I.when, m, W - m, m + ms, ms, 0.2).boxes);
  const colW = W * 0.4, bot = H - m, footY = bot - ms * 0.2;
  if (I.qr) { L.qr = { x: m, y: bot - qrS - ms * 2, s: qrS }; L.obs.push(box(m, L.qr.y, m + qrS, bot + ms * 0.3)); }
  if (foot) {
    L.foot = { x0: m + (I.qr ? qrS + m * 0.5 : 0), x1: W * 0.5, y: footY };
    L.obs.push(box(L.foot.x0, footY - ms * 0.8, L.foot.x1, footY + ms * 0.3));
  }
  let colBot = L.qr ? L.qr.y - S * 0.065 : foot ? footY - ms * 2.4 : footY;
  if (price) {
    const P = fitPriceBlock(ctx, price, was, colW, H * 0.2, H * 0.15), x = m - P * 0.02;
    L.price = { P, x, base: colBot, top: colBot - P * CAP_NUM, w: priceBlock(ctx, price, was, x, colBot, P, '', false) };
    L.obs.push(box(x, L.price.top, x + L.price.w, colBot + P * 0.04));
    colBot = L.price.top - S * 0.07;
  }
  const hTop = m + ms * 3.2;
  const sf = sub ? subFit(ctx, sub, colW, H * 0.038, H * 0.026) : null;
  const subH = sf ? sf.s * 1.9 + (sf.lines.length - 1) * sf.s * 1.3 : 0;
  const hf = balance(ctx, fitBlock(ctx, head, colW, Math.max(H * 0.12, (colBot - subH - hTop) * 0.86), {
    family: SERIF, style: 'italic', weight: 400, maxSize: H * 0.21, minSize: H * 0.07, lh: 0.94, em: -0.005, maxLines: 3,
  }), colW, o.keep);
  L.head = { fit: hf, x: m - hf.size * 0.02, y: hTop };
  const hBase = headBoxes(ctx, L, hf);
  if (sf) placeSub(ctx, L, sf, m, hBase + hf.size * DESC_SERIF);
  L.floors = [H - m - S * 0.03];
  L.area = box(W * 0.42, m + ms * 1.6, W - m * 0.4, H);
  return L;
}

/** Float the dishes: the hero first (as big as the words allow, on whichever floor centres it best in the room it has),
 *  then up to two smaller ones around it — if they can't float clear of the words, the hero gives up a little room and
 *  they try again. Returns them back → front. */
function floatDishes(list, L, { W, H, S, wide, story, square, photo = false }) {
  const n = list.length, last = L.floors[L.floors.length - 1];
  if (!n) return { D: [], hero: null, floorY: last, backY: () => last };
  const R0 = -10 * DEG, R1 = 9 * DEG, R2 = -17 * DEG;
  const side0 = wide && !photo;   // the screen poster keeps the words in a left column
  const lift = wide ? [S * 0.1, 0.14] : [S * (story ? 0.11 : square ? 0.05 : 0.08), 0.12];
  const cap = wide ? W * (photo ? (n === 1 ? 0.6 : 0.46) : n === 1 ? 0.52 : 0.38)
    : W * (n === 1 ? (story ? 0.88 : photo ? 0.84 : 0.8) : (n === 2 ? (story ? 0.8 : 0.74) : story ? 0.74 : 0.68) + (photo ? 0.04 : 0));
  const maxH = H * (wide ? (photo ? 0.7 : 0.62) : story ? (photo ? 0.42 : 0.36) : photo ? 0.5 : 0.42);
  // a lone dish on the screen sits nearer the middle (it fills the lower centre the words leave)
  const area = side0 && n === 1 ? { ...L.area, x0: Math.min(L.area.x0, W * 0.38) } : L.area;
  const top = side0 ? area.y0 : L.textBot;
  const base = { area, obs: L.obs, pad: S * 0.03, S, W, gap: S * 0.035 };
  let out = null;
  for (const k of n === 1 ? [1] : [1, 0.9, 0.8, 0.7]) {
    const maxW = cap * k;
    // the hero on each floor, then the best composed: nearest the middle of the room it has (size breaks a near tie)
    const tries = [];
    for (const floorY of L.floors) {
      // posters keep the hero off centre to leave the companions room beside the words; the photo has no words
      const anchor = side0 ? { x: W * (n === 1 ? 0.64 : 0.68), y: H * (n === 1 ? 0.5 : 0.46) }
        : { x: W * (n === 1 ? 0.5 : n === 2 ? (photo ? 0.46 : 0.44) : photo ? 0.5 : 0.56), y: (top + floorY - lift[0]) / 2 - S * 0.02 };
      const h = fitFloat(list[0].image, { ...base, rot: R0, maxW, maxH, minW: maxW * 0.3, anchor, floorY, lift, strict: true, relax: 0.05 });
      if (h) tries.push({ hero: h, floorY });
    }
    if (!tries.length) {   // nothing floats clear of the words: the smallest hero at the last floor's anchor
      const anchor = { x: W * (side0 ? 0.66 : 0.5), y: side0 ? H * 0.48 : (top + last - lift[0]) / 2 };
      const h = fitFloat(list[0].image, { ...base, rot: R0, maxW, maxH, minW: maxW * 0.3, anchor, floorY: last, lift });
      if (!h) return { D: [], hero: null, floorY: last, backY: () => last };
      tries.push({ hero: h, floorY: last });
    }
    tries.sort((a, b) => (Math.abs(a.hero.dist - b.hero.dist) > 0.03 ? a.hero.dist - b.hero.dist : b.hero.w * b.hero.h - a.hero.w * a.hero.h));
    const { hero, floorY } = tries[0];
    // the others float further back, so their shadows land higher up the floor — above the price band, clear of the words
    const back = Math.min(floorY - S * 0.03, (L.bandTop ?? floorY) - S * 0.04);
    const backY = (w) => back - Math.max(0, 1 - w / hero.w) * S * 0.02;
    if (n === 1) return { D: [hero], hero, floorY, backY };
    // one on the right edge, cropped by the frame as if falling past; a third fully in frame on the left. Try them
    // high/low and low/high and keep whichever lets them be biggest (the rising diagonal wins a near tie). In the
    // product photo (no words) they stay close to the hero, so the food fills the frame.
    const level = (hi) => (hi ? top : back);
    const side = (img, rot, right, hi, others) => {
      const t = trimmed(img); if (!t) return null;
      // sized from the hero's visual size and the frame (a tall glass hero must not shrink the rest to crumbs)
      const hmax = H * (photo && wide ? 0.38 : 0.3), w0 = Math.max(Math.sqrt(hero.w * hero.h) * 0.75, S * 0.3), wCap = widthFor(img, w0, hmax, rot);
      const minW = Math.min(wCap, Math.max(S * 0.2, Math.min(hero.w * (right ? 0.44 : 0.38), wCap * 0.75)));
      const crop = right && t.width / t.height <= 2.2 ? 0.25 : 0;   // a long slate isn't cropped into a sliver
      const anchor = photo ? { x: hero.cx + (right ? 0.5 : -0.5) * hero.w, y: hero.cy + (hi ? -1 : 1) * hero.h * (story ? 0.75 : 0.5) }
        : { x: right ? W : hero.cx - hero.w * 0.55, y: level(hi) };
      // in frame: clear of the edge by more than a hair (a plate kissing the frame reads as a mistake); cropped: past it
      const zone = crop ? { ...area, x1: W } : { ...area, x0: Math.max(area.x0, S * 0.045), x1: Math.min(area.x1, W - S * 0.045) };
      const o = {
        ...base, rot, maxW: w0, maxH: hmax, minW, anchor, area: zone, crop,
        floorY: back, lift: [S * 0.05, 0.1], pad: S * 0.024, others, shadowCheck: false, strict: true,
      };
      // where it was asked to go first (a little smaller if need be), anywhere clear only after that (not in the photo)
      return photo ? fitFloat(img, { ...o, reach: 0.35 }) : fitFloat(img, { ...o, reach: 0.3 }) || fitFloat(img, o);
    };
    const plans = [true, false].map((hi) => {
      const a = side(list[1].image, R1, true, hi, [hero]);
      const b = n > 2 && a ? side(list[2].image, R2, false, !hi, [hero, a]) : null;
      const ok = !!a && (n < 3 || !!b);
      return { D: [b, a, hero].filter(Boolean), ok, score: (ok ? 1 : 0) + ((a ? a.w * a.h : 0) + (b ? b.w * b.h : 0)) / (hero.w * hero.h) * (hi ? 1.3 : 1) * 0.1 };
    });
    const plan = plans[0].score >= plans[1].score ? plans[0] : plans[1];
    out = { D: plan.D, hero, floorY, backY };
    if (plan.ok) break;
  }
  return out;
}

/** Paint the set: the seamless sweep, every shadow on the floor (the hero's on its floor line, the others further back,
 *  so higher up; each slid to the nearest stretch of floor where it lies whole and clear of the words — one that can't
 *  is left out), then the dishes back to front. */
function scene(ctx, W, H, S, sw, L, { D, hero, floorY, backY }) {
  const shadows = D.map((d) => {
    const s0 = shadowOf(d, d === hero ? floorY : backY(d.w), S);
    for (let i = 0; i < 5; i++) {
      const s = settle({ ...s0, y: s0.y - i * S * 0.01 }, L.obs, W, S * 0.012);
      if (s && Math.abs(s.x - s0.x) <= d.w * SLIDE) return s;
    }
    return null;
  }).filter(Boolean);
  const horizon = Math.min(floorY, ...shadows.map((s) => s.y - s.ry)) - S * 0.07;
  sweep(ctx, W, H, {
    wall: sw.bg, floor: sw.floor, horizon, soft: H * 0.07,
    light: { x: W * 0.3, y: H * 0.26, r: Math.max(W, H) * 0.75 }, amount: 0.16, vignette: 0.15,
  });
  // on a dark set (racing green, cobalt, cherry) the deep tone barely darkens the floor: go darker and denser
  const dark = lum(sw.bg) < 0.15;
  shadows.forEach((s) => drawShadow(ctx, s, dark ? mix(sw.deep, '#000000', 0.5) : sw.deep, dark ? 1.3 : 1));
  D.forEach((d) => drawCut(ctx, d.img, d.r, { rot: d.rot }));
}

export default {
  id: 'levitate',
  name: 'Levitate',
  style: 'Studio',
  description: 'Your dishes float mid-air over a bold studio colour, shadows far below, with a big elegant headline and price',
  formats: ['a4', 'a3', 'ig-post', 'ig-story', 'square', 'screen', 'table-card'],
  dishes: { min: 1, max: 3 },
  fonts: [SERIF, SANS, MONO],
  defaults: { headline: '' },   // no headline typed → the dish's own name, which fits any dish (as Colour Block)
  headlines: ['Up for grabs', 'Just landed', 'Hot right now', 'Light as air'],
  photo: true,   // also draws a word-free product photo when data.photo (see pack-studio.js)
  async render(ctx, W, H, data) {
    const I = info(data), S = Math.min(W, H), ratio = H / W;
    const wide = ratio < 0.8, square = !wide && ratio < 1.15, story = ratio > 1.6;
    const list = I.dishes.slice(0, 3);
    const sw = pickSwatch(data, { prefer: ['marigold', 'tangerine', 'grass'], dish: list[0] ? list[0].image : null });

    if (data.photo) {
      // Product photo: the scene only — no words, price or QR — the dishes floating big over the colour. (A story is
      // so tall that its floor comes up a little, or the shadows would land too far below the food to read as its.)
      const L = { obs: [], floors: [H - (wide ? S * 0.09 : story ? H * 0.13 : S * 0.1)], area: box(S * 0.03, S * 0.05, W - S * 0.03, H), textBot: story ? H * 0.1 : S * 0.06 };
      scene(ctx, W, H, S, sw, L, floatDishes(list, L, { W, H, S, wide, story, square, photo: true }));
      return;
    }

    await loadFonts();
    const ink = sw.ink, m = S * 0.07, ms = S * 0.022;
    const keep = [I.name, ...list.map((d) => d.name)];   // names the headline keeps spelt — and unbroken — as the owner has them
    const head = editorial(headlineOf(I, 'Up for grabs'), keep);
    // no deal price → the big price is the lead dish's own: name that dish under the headline (unless the headline is
    // its name), and give the other dishes on the poster their own prices, so nobody reads one price as covering all
    const typedPrice = !!String((data.deal && data.deal.price) || '').trim();
    let sub = I.includes;
    if (!sub && !typedPrice && list.length) {
      const parts = [];
      if (I.dishName && !plain(head).startsWith(plain(I.dishName))) parts.push(I.dishName);
      list.slice(1).forEach((d) => {
        const nm = String(d.name || '').trim(), pr = cleanPrice(d.priceLabel);
        if (nm) parts.push(pr ? `${nm} ${pr}` : nm);
      });
      sub = parts.join(' · ');
    }
    const price = I.price, was = price ? I.was : '';
    const foot = [I.phone, I.address].filter(Boolean).join('  ·  ');
    const qrS = S * (wide ? 0.14 : 0.13);
    const o = { S, m, ms, story, square, I, head, sub, price, was, foot, qrS, keep };
    const L = wide ? layoutWide(ctx, W, H, o) : layoutTall(ctx, W, H, o);

    // paint, back to front: the set, the shadows on the floor, the dishes, then the words
    scene(ctx, W, H, S, sw, L, floatDishes(list, L, { W, H, S, wide, story, square }));
    microRow(ctx, I.name, I.when, L.micro.x0, L.micro.x1, L.micro.y, ms, MONO, ink, { weight: 500, em: 0.2 });
    drawBlock(ctx, L.head.fit, L.head.x, L.head.y, ink, { cap: CAP_SERIF });
    if (L.sub) L.sub.lines.forEach((ln, i) => tx(ctx, ln, L.sub.x, L.sub.y + i * L.sub.lh, L.sub.f, ink, { size: L.sub.s }));
    if (L.price) priceBlock(ctx, price, was, L.price.x, L.price.base, L.price.P, ink, true);
    if (L.qr) qrBlock(ctx, I.qr, L.qr.x, L.qr.y, L.qr.s, { caption: 'Menu', family: MONO, fill: ink, capSize: ms * 0.9 });
    if (L.foot) microRow(ctx, foot, '', L.foot.x0, L.foot.x1, L.foot.y, ms * 0.9, MONO, ink, { weight: 500, em: 0.16 });
  },
};
