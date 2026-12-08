// Split — the moodboard's two-colour diagonal (bagels on plates across an orange/blue split, each throwing its own hard
// shadow), made for menus and meal deals. The brand colour and its moodboard partner meet on one bold diagonal; the
// dishes ride the line under a single key light from the left, so every shadow falls the same way; each dish is named
// and priced under it; the headline sits big in one field and the deal in the other. No word ever crosses the split:
// the layout is worked out first (type, dishes, then the line placed so every text block stays inside its own colour),
// then painted back to front. With data.photo it draws the word-free PRODUCT PHOTO instead (see pack-studio.js): the same
// set, the dish (or the line-up stepping up the diagonal) as big as the frame allows.
import { splitPrice } from './lib.js';
import {
  info, pickSwatch, partnerOf, floorShadow, wallShadow, contactShadow, drawCut, hero, F, tx, tw, fitSize, clip,
  qrBlock, drawPrice, fitPrice, priceW, drawWas, cleanPrice, capH, ensureExtra, devScale, aspect, trimmed, mkCanvas,
} from './sc-kit.js';

const DISPLAY = 'Bricolage Grotesque', MONO = 'DM Mono';
// the default loader only gets Bricolage at 400/700 and DM Mono at 400: pull the real 800 and 500
const SPEC = 'Bricolage+Grotesque:opsz,wght@12..96,200..800&family=DM+Mono:wght@400;500';
const PROBES = ['800 100px "Bricolage Grotesque"', '700 100px "Bricolage Grotesque"', '500 40px "DM Mono"'];
const PRICE = { family: DISPLAY, weight: 800, sym: 0.46, pence: 0.42, gap: 0.02 };
// one key light from the left: every floor shadow falls to the right, and so does the split's paper-edge hairline
const KEY = { dir: 1, length: 0.95, squash: 0.3, shadow: 'rgba(0,0,0,0.36)', contact: 'rgba(0,0,0,0.34)' };
// field A's colour when the owner hasn't picked one (the brand colour, else the first of these that suits the dish)
const PREFER = ['tangerine', 'tomato', 'marigold', 'cobalt', 'mint', 'grass'];
// how much of one dish another may cover (share of the smaller one's silhouette, with a hair of clearance): each dish
// stands on its own, with its own shadow
const COVER = 0.004;

// ───────── the split ─────────
/** The split line at elevation phi (rising to the right) and offset c. d(x, y) > 0 on side A (above / left of it). */
function splitLine(phi, c) {
  const s = Math.sin(phi), co = Math.cos(phi);
  return {
    phi, c,
    d: (x, y) => -x * s - y * co - c,
    aRight: (y, g) => -(g + c + y * co) / s,   // rightmost x at height y that is g inside A
    bLeft: (y, g) => (g - c - y * co) / s,     // leftmost x at height y that is g inside B
  };
}
const cOf = (phi, x, y) => -x * Math.sin(phi) - y * Math.cos(phi);
/** Offsets that keep every A point ≥ g above the line and every B point ≥ g below it. */
function cRange(phi, aPts, bPts, g) {
  let lo = -Infinity, hi = Infinity;
  for (const [x, y] of aPts) hi = Math.min(hi, cOf(phi, x, y) - g);
  for (const [x, y] of bPts) lo = Math.max(lo, cOf(phi, x, y) + g);
  return [lo, hi];
}
/**
 * The line through `pivot` (or as near it as the type allows) at the angle nearest `phi` within [lo, hi] that keeps every
 * A point above it and every B point below it — steeper first. null when no angle in the range works.
 */
function placeLine(phi, lo, hi, pivot, aPts, bPts, g) {
  const at = (p) => {
    const [a, b] = cRange(p, aPts, bPts, g);
    return a <= b ? splitLine(p, Math.min(b, Math.max(a, cOf(p, pivot[0], pivot[1])))) : null;
  };
  const p0 = Math.min(hi, Math.max(lo, phi));
  for (let p = p0; p >= lo - 1e-9; p -= 0.015) { const s = at(p); if (s) return s; }
  for (let p = p0 + 0.015; p <= hi + 1e-9; p += 0.015) { const s = at(p); if (s) return s; }
  return null;
}
/** Last resort only (nothing fitted): the line as near as it can, flatter when it must. */
function resolve(phi, pivot, aPts, bPts, g, minPhi = 0.12) {
  let p = phi;
  for (let k = 0; k < 9; k++) {
    const [lo, hi] = cRange(p, aPts, bPts, g);
    if (lo <= hi) return splitLine(p, Math.min(hi, Math.max(lo, cOf(p, pivot[0], pivot[1]))));
    if (p <= minPhi) break;
    p = Math.max(minPhi, p * 0.88);
  }
  const [lo, hi] = cRange(p, aPts, bPts, g);
  return splitLine(p, (lo + hi) / 2);
}
/** The part of the W × H canvas on side A (sign = 1) or B (sign = -1). */
function halfPoly(W, H, d, sign) {
  const P = [[0, 0], [W, 0], [W, H], [0, H]], out = [];
  for (let i = 0; i < 4; i++) {
    const a = P[i], b = P[(i + 1) % 4], da = d(a[0], a[1]) * sign, db = d(b[0], b[1]) * sign;
    if (da >= 0) out.push(a);
    if ((da >= 0) !== (db >= 0)) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
function poly(ctx, pts) { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); }
const overlapY = (t, b, R) => !!R && b > R.y && t < R.y + R.h;
const hit = (a, b, p) => a.x < b.x + b.w + p && b.x < a.x + a.w + p && a.y < b.y + b.h + p && b.y < a.y + a.h + p;

// ───────── dishes ─────────
/** Box height for a dish (× the box width): a tall glass or cake gets a taller box than a plate, so every dish reads big. */
const boxK = (img) => Math.max(0.72, Math.min(1, 0.9 / (aspect(img) || 1.4)));
const maskCache = new WeakMap();
/** A small alpha mask of the dish's silhouette, for overlap tests. */
function maskOf(img) {
  const t = trimmed(img); if (!t) return null;
  if (maskCache.has(t)) return maskCache.get(t);
  let out = null;
  try {
    const mw = 48, mh = Math.max(4, Math.round((48 * t.height) / t.width));
    const c = mkCanvas(mw, mh), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(t, 0, 0, mw, mh);
    const d = g.getImageData(0, 0, mw, mh).data, a = new Uint8Array(mw * mh);
    let cnt = 0;
    for (let i = 0; i < mw * mh; i++) if (d[i * 4 + 3] > 110) { a[i] = 1; cnt++; }
    out = { a, mw, mh, fill: Math.max(1, cnt) / (mw * mh) };
  } catch (e) { out = null; }
  maskCache.set(t, out);
  return out;
}
/** How much of the smaller dish the other one covers: 0–1 of its silhouette's area (rects drawn at ra / rb), with each
 *  silhouette grown by `grow` (× its size) so two dishes that only touch still count. */
function coverFrac(ra0, ma, rb0, mb, grow = 0.05) {
  const big = (r) => ({ x: r.x - r.w * grow, y: r.y - r.h * grow, w: r.w * (1 + 2 * grow), h: r.h * (1 + 2 * grow) });
  const ra = big(ra0), rb = big(rb0);
  const x0 = Math.max(ra.x, rb.x), x1 = Math.min(ra.x + ra.w, rb.x + rb.w), y0 = Math.max(ra.y, rb.y), y1 = Math.min(ra.y + ra.h, rb.y + rb.h);
  if (x1 <= x0 || y1 <= y0) return 0;
  const area = (r, mk) => r.w * r.h * (mk ? mk.fill : 0.7);
  const small = Math.max(1, Math.min(area(ra, ma), area(rb, mb)));
  if (!ma || !mb) return ((x1 - x0) * (y1 - y0) * 0.5) / small;
  const st = Math.max(0.5, Math.min(ra.w / ma.mw, rb.w / mb.mw));
  let k = 0;
  for (let y = y0 + st / 2; y < y1; y += st) {
    const ya = Math.min(ma.mh - 1, Math.floor(((y - ra.y) / ra.h) * ma.mh)), yb = Math.min(mb.mh - 1, Math.floor(((y - rb.y) / rb.h) * mb.mh));
    for (let x = x0 + st / 2; x < x1; x += st) {
      const xa = Math.min(ma.mw - 1, Math.floor(((x - ra.x) / ra.w) * ma.mw)), xb = Math.min(mb.mw - 1, Math.floor(((x - rb.x) / rb.w) * mb.mw));
      if (ma.a[ya * ma.mw + xa] && mb.a[yb * mb.mw + xb]) k++;
    }
  }
  return (k * st * st) / small;
}

// ───────── type ─────────
/** A '·' list ('Burger · fries · drink'): its items and the separator as typed. null for plain text. */
function listOf(text) {
  const t = String(text || ''), s = /[·•|]/.exec(t);
  if (!s) return null;
  const items = t.split(/\s*[·•|]\s*/).map((x) => x.trim()).filter(Boolean);
  return items.length > 1 ? { items, sep: ` ${s[0] === '|' ? '·' : s[0]} ` } : null;
}
/**
 * Break text into ≤ maxLines (≤ 3) lines no wider than maxW at one font, the lines as even as possible. A '·' list breaks
 * between its items (the separator goes at a break, so no line ends in '·'), and inside an item only when that item alone
 * is wider than a line. Returns the lines, or null when it doesn't fit.
 */
function breakText(ctx, text, maxW, f, em, size, maxLines) {
  const L = listOf(text);
  const items = L ? L.items : [String(text || '').trim()], sep = L ? L.sep : ' ';
  const toks = [];
  items.forEach((it, k) => it.split(/\s+/).filter(Boolean).forEach((w) => toks.push({ w, k })));
  const n = toks.length;
  if (!n) return [];
  const seg = (a, b) => { let s = ''; for (let i = a; i < b; i++) s += (i > a ? (toks[i].k !== toks[i - 1].k ? sep : ' ') : '') + toks[i].w; return s; };
  const memo = new Map();
  const wid = (a, b) => { const k = a * 4096 + b; if (!memo.has(k)) memo.set(k, tw(ctx, seg(a, b), f, em, size)); return memo.get(k); };
  const itemGaps = [], allGaps = [];
  for (let i = 1; i < n; i++) { allGaps.push(i); if (toks[i].k !== toks[i - 1].k) itemGaps.push(i); }
  // a list breaks between items; only an item too long for a line on its own may break between its words
  let longGaps = itemGaps;
  if (L) {
    longGaps = [...itemGaps];
    for (let a = 0; a < n;) {
      let b = a; while (b < n && toks[b].k === toks[a].k) b++;
      if (wid(a, b) > maxW) for (let i = a + 1; i < b; i++) longGaps.push(i);
      a = b;
    }
    longGaps.sort((x, y) => x - y);
  }
  for (const gaps of L ? (longGaps.length > itemGaps.length ? [itemGaps, longGaps] : [itemGaps]) : [allGaps]) {
    for (let k = 1; k <= Math.min(maxLines, 3, gaps.length + 1); k++) {
      let best = null, bw = Infinity;
      const consider = (cuts) => {
        const ends = [...cuts, n]; let mx = 0;
        for (let i = 0; i < ends.length; i++) { const w = wid(i ? ends[i - 1] : 0, ends[i]); if (w > maxW) return; mx = Math.max(mx, w); }
        if (mx < bw - 0.5) { bw = mx; best = ends; }
      };
      if (k === 1) consider([]);
      else if (k === 2) gaps.forEach((a) => consider([a]));
      else for (let i = 0; i < gaps.length; i++) for (let j = i + 1; j < gaps.length; j++) consider([gaps[i], gaps[j]]);
      if (best) return best.map((e, i) => seg(i ? best[i - 1] : 0, e));
    }
  }
  return null;
}
/**
 * Fit text into ≤ maxLines lines of maxW, from size hi down to lo. Still too long at lo: whole trailing items (or words) go
 * and it ends in '…' — a word is never cut in half. Returns { lines, size, cut }.
 */
function fitLines(ctx, text, maxW, fontFn, em, hi, lo, maxLines) {
  const t = String(text || '').trim();
  if (!t) return { lines: [], size: hi, cut: false };
  for (let s = hi; s >= lo * 0.999; s *= 0.95) {
    const lines = breakText(ctx, t, maxW, fontFn(s), em, s, maxLines);
    if (lines) return { lines, size: s, cut: false };
  }
  const L = listOf(t);
  let units = L ? L.items : t.split(/\s+/);
  while (units.length > 1) {
    units = units.slice(0, -1);
    const lines = breakText(ctx, units.join(L ? L.sep : ' ').replace(/[\s,;:·•|–—-]+$/, '') + '…', maxW, fontFn(lo), em, lo, maxLines);
    if (lines) return { lines, size: lo, cut: true };
  }
  return { lines: [clip(ctx, units[0] || t, maxW, fontFn(lo), em, lo)], size: lo, cut: true };
}
const linesW = (ctx, lines, f, em = 0, size = 0) => lines.reduce((w, l) => Math.max(w, tw(ctx, l, f, em, size)), 0);

/**
 * Caps headline: the biggest size ≤ maxSize whose words wrap into ≤ maxLines lines, each inside room(top, bottom) of
 * its own caps (so lines can step in along the split or around a dish), the block no taller than maxH.
 */
function fitHead(ctx, text, y0, maxH, room, { maxSize, minSize, lh = 0.9, em = -0.015, maxLines = 3, cap = 0.7 }) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const out = (lines, size) => {
    const f = F(size, DISPLAY, 800);
    return { lines, size, lh, em, cap, h: lines.length ? size * cap + (lines.length - 1) * size * lh : 0, widths: lines.map((l) => tw(ctx, l, f, em, size)) };
  };
  if (!words.length) return out([], minSize);
  const attempt = (size, force) => {
    const f = F(size, DISPLAY, 800);
    const roomAt = (i) => { const t = y0 + i * size * lh; return Math.max(0, room(t, t + size * cap)); };
    const lines = []; let cur = '';
    for (const w of words) {
      const t = cur ? cur + ' ' + w : w;
      if (tw(ctx, t, f, em, size) <= roomAt(lines.length)) { cur = t; continue; }
      if (!cur && !force) return null;
      if (cur) { lines.push(cur); cur = w; } else cur = t;
      if (!force && tw(ctx, cur, f, em, size) > roomAt(lines.length)) return null;
    }
    lines.push(cur);
    if (force) {
      const keep = lines.slice(0, maxLines);
      if (lines.length > maxLines) keep[maxLines - 1] = lines.slice(maxLines - 1).join(' ');
      return { ...out(keep.map((l, i) => clip(ctx, l, roomAt(i), f, em, size)), size), forced: true };
    }
    const res = out(lines, size);
    return lines.length <= maxLines && res.h <= maxH ? res : null;
  };
  for (let size = maxSize; size >= minSize; size *= 0.96) { const r = attempt(size, false); if (r) return r; }
  // one word too long for the line (or too many words) even at minSize: smaller still before anything is cut
  for (let size = minSize * 0.96; size >= minSize * 0.55; size *= 0.96) { const r = attempt(size, false); if (r) return { ...r, small: true }; }
  return attempt(minSize * 0.55, true);
}
function drawHead(ctx, hf, x, y0, ink) {
  const f = F(hf.size, DISPLAY, 800);
  hf.lines.forEach((l, i) => tx(ctx, l, x - hf.size * 0.02, y0 + hf.size * hf.cap + i * hf.size * hf.lh, f, ink, { em: hf.em, size: hf.size }));
}

/**
 * The top micro row (tracked mono caps): the name left and `when` right on one line when both fit at one size; else the
 * name keeps its own line and `when` drops under it. Cut only as a last resort, and then at a '·' or a word.
 */
function microPlan(ctx, name, when, x0, x1, size) {
  const em = 0.2, fs = (s) => F(s, MONO, 500), full = x1 - x0;
  const L = String(name || '').trim().toUpperCase(), R = String(when || '').trim().toUpperCase();
  const w = (t, s) => (t ? tw(ctx, t, fs(s), em, s) : 0);
  for (let s = size; s >= size * 0.85; s *= 0.97) {
    if (w(L, s) + w(R, s) + (L && R ? size * 2.5 : 0) <= full) return { rows: [[L, R]], s, size, ends: [x0 + (R ? full : w(L, s))] };
  }
  const one = (t) => (t ? fitSize(ctx, t, full, size, size * 0.8, fs, em) : size);
  const s = Math.min(one(L), one(R));
  const fit1 = (t) => (!t || w(t, s) <= full ? t : fitLines(ctx, t, full, fs, em, s, s, 1).lines[0] || '');
  const rows = L && R ? [[fit1(L), ''], [fit1(R), '']] : [[fit1(L), fit1(R)]];
  return { rows, s, size, ends: rows.map(([a, b]) => x0 + (b ? full : w(a, s))) };
}
function microDraw(ctx, mp, x0, x1, y, ink) {
  const f = F(mp.s, MONO, 500);
  mp.rows.forEach(([a, b], i) => {
    const yy = y + i * mp.size * 1.7;
    if (a) tx(ctx, a, x0, yy, f, ink, { em: 0.2, size: mp.s });
    if (b) tx(ctx, b, x1, yy, f, ink, { em: 0.2, size: mp.s, align: 'right' });
  });
}
/** The footer (phone · address): one line when it fits, else the phone with the address under it, cut at a word only if it must. */
function footer(ctx, phone, address, x0, x1, y, size, ink) {
  const em = 0.16, fs = (z) => F(z, MONO, 500), full = Math.max(0, x1 - x0);
  const P = String(phone || '').trim().toUpperCase(), A = String(address || '').trim().toUpperCase();
  const one = [P, A].filter(Boolean).join('  ·  ');
  if (!one || !full) return;
  const s = fitSize(ctx, one, full, size, size * 0.85, fs, em);
  if (tw(ctx, one, fs(s), em, s) <= full) { tx(ctx, one, x0, y, fs(s), ink, { em, size: s }); return; }
  const rows = [P, A].filter(Boolean);
  const s2 = Math.min(...rows.map((t) => fitSize(ctx, t, full, size, size * 0.85, fs, em)));
  rows.forEach((t, i) => tx(ctx, tw(ctx, t, fs(s2), em, s2) <= full ? t : fitLines(ctx, t, full, fs, em, s2, s2, 1).lines[0] || '', x0, y + i * size * 1.7, fs(s2), ink, { em, size: s2 }));
}

/** A dish name in ≤ 2 even lines at size ns (3 when it must; past that cut at a word, never shrunk on its own). */
function nameLines(ctx, name, maxW, ns) {
  if (!name) return { lines: [], cut: false };
  const f = F(ns, DISPLAY, 700);
  const l = breakText(ctx, name, maxW, f, 0, ns, 2) || breakText(ctx, name, maxW, f, 0, ns, 3);
  if (l) return { lines: l, cut: false };
  return { lines: fitLines(ctx, name, maxW, () => f, 0, ns, ns, 3).lines, cut: true };
}
/** The size a name would like: the biggest ≤ nameS (not under 70%) that keeps it to 2 lines of maxW. */
function nameFit(ctx, name, maxW, nameS) {
  if (!name) return nameS;
  for (let s = nameS; s >= nameS * 0.7; s *= 0.95) if (breakText(ctx, name, maxW, F(s, DISPLAY, 700), 0, s, 2)) return s;
  return nameS * 0.7;
}
/** A dish's name over its price, left-aligned at x with its top at y, at the line-up's shared sizes. draw = false measures. */
function dishLabel(ctx, d, x, y, maxW, o, draw) {
  const { nameS: ns, priceS, ink, cap } = o;
  const nf = F(ns, DISPLAY, 700);
  const { lines, cut } = nameLines(ctx, d.name, maxW, ns);
  const ps = d.price ? Math.min(priceS, fitPrice(ctx, d.price, maxW, priceS, PRICE)) : 0;
  const nameH = lines.length ? ns * cap + (lines.length - 1) * ns * 1.14 : 0;
  const gap = lines.length && ps ? Math.max(ns * 0.62, ps * 0.24) : 0;
  const h = nameH + gap + ps * cap;
  if (draw) {
    lines.forEach((l, i) => tx(ctx, l, x, y + ns * cap + i * ns * 1.14, nf, ink, { size: ns }));
    if (ps) drawPrice(ctx, d.price, x - ps * 0.02, y + nameH + gap + ps * cap, ps, { ...PRICE, fill: ink });
  }
  const w = Math.max(0, linesW(ctx, lines, nf, 0, ns), ps ? priceW(ctx, d.price, ps, PRICE) : 0);
  return { w, h, ns, ps, cut, n: lines.length };
}

/**
 * The deal: a mono kicker, the includes (wrapped at its items, never cut mid-word), then the price huge with the old
 * price struck beside its numerals. row = true (square line-ups): the includes sit beside the price, when they fit.
 */
function dealBlock(ctx, o) {
  if (o.row && o.line1 && o.price && !o.kick) {
    const r = dealRow(ctx, o);
    if (r) return r;
  }
  return dealStack(ctx, o);
}
function dealRow(ctx, o) {
  const { line1, maxW, incMax, ink, cap } = o;
  const nf = (z) => F(z, DISPLAY, 700);
  // two lines beside the price; a long list may take a third (within the numerals' height), or the price gives a little room
  for (const k of [1, 0.9, 0.8]) {
    const st = dealStack(ctx, { ...o, kick: '', line1: '', wideW: 0, maxW: maxW * 0.6, maxPrice: o.maxPrice * k });
    const gap = st.ps * 0.24, rowW = maxW - st.w - gap, pA = st.ps * cap;
    if (rowW < maxW * 0.25) continue;
    let fl = fitLines(ctx, line1, rowW, nf, 0, incMax, incMax * 0.7, 2);
    if (fl.cut) {
      const f3 = fitLines(ctx, line1, rowW, nf, 0, incMax, incMax * 0.7, 3);
      if (!f3.cut && f3.size * cap + 2 * f3.size * 1.18 <= pA * 1.05) fl = f3;
    }
    if (!fl.cut) return rowOf(ctx, st, fl, gap, ink, cap, nf);
  }
  return null;
}
function rowOf(ctx, st, fl, gap, ink, cap, nf) {
  const s = fl.size, lines = fl.lines, pA = st.ps * cap;
  const w = st.w + gap + linesW(ctx, lines, nf(s), 0, s);
  const draw = (x, yb) => {
    st.draw(x, yb);
    // the includes hang from the top of the numerals, beside the price
    lines.forEach((l, i) => tx(ctx, l, x + st.w + gap, yb - pA + s * cap + i * s * 1.18, nf(s), ink, { size: s }));
  };
  return { h: Math.max(pA, s * cap + (lines.length - 1) * s * 1.18), w, draw, ps: st.ps, cut: false, lines: lines.length };
}
/**
 * maxW = the price column. Includes lines that sit clear above the QR (qrRise = its top, measured up from the price's
 * baseline) may run the full wideW. incLines = how many lines the includes may take.
 */
function dealStack(ctx, { kick, line1, price, was, maxW, wideW = 0, qrRise = 0, maxPrice, incMax, incLines = 2, ink, cap, ms }) {
  const wasT = price && was ? cleanPrice(was) : '';
  const p = splitPrice(cleanPrice(price || ''));
  const headW = (s) => priceW(ctx, (p.symbol || '') + p.main, s, PRICE) + s * PRICE.gap * 0.6;   // where the pence start
  const wasS = (s) => Math.max(ms * 1.4, s * 0.2);
  const wasW = (s) => (wasT ? tw(ctx, wasT, F(wasS(s), DISPLAY, 600), 0, wasS(s)) : 0);
  // the old price tucks under the raised pence, a clear gap after the numerals; with no pence it follows them
  const wasX = (s) => (p.fraction ? headW(s) + s * 0.05 : priceW(ctx, price, s, PRICE) + s * 0.1);
  const clusterW = (s) => Math.max(priceW(ctx, price, s, PRICE), wasT ? wasX(s) + wasW(s) : 0);
  let ps = 0;
  if (price) { ps = maxPrice; while (ps > maxPrice * 0.25 && clusterW(ps) > maxW) ps *= 0.95; }
  const pA = ps * cap;
  const nf = (z) => F(z, DISPLAY, 700);
  let inc = line1 ? fitLines(ctx, line1, maxW, nf, 0, incMax, incMax * 0.7, incLines) : null, topW = maxW;
  if (inc && wideW > maxW + 1) {
    const wide = fitLines(ctx, line1, wideW, nf, 0, incMax, incMax * 0.7, incLines);
    const better = wide.size > inc.size + 0.5 || wide.lines.length < inc.lines.length || (inc.cut && !wide.cut);
    // the includes' last descender, measured up from the price's baseline: it must clear the QR's top
    const clear = pA + (ps ? Math.max(wide.size * 0.7, ps * 0.2) : 0) - wide.size * 0.3 > qrRise + ms * 0.6;
    if (better && clear) { inc = wide; topW = wideW; }
  }
  const incS = inc ? inc.size : 0, lhI = incS * 1.18, incL = inc ? inc.lines : [];
  const gapP = ps && incL.length ? Math.max(incS * 0.7, ps * 0.2) : 0;
  const incH = incL.length ? incS * cap + (incL.length - 1) * lhI : 0;
  // the kicker (the dish's name), the block's top line: the full width when it clears the QR; one line (a touch smaller
  // if it must), else two; cut at a word only as a last resort
  let kickL = [], ks = ms;
  if (kick) {
    const K = kick.toUpperCase(), kfont = (z) => F(z, MONO, 500);
    const kW = wideW > topW && (incL.length ? incH + gapP : 0) + pA + ms * 0.6 > qrRise + ms * 0.6 ? wideW : topW;
    let kf = fitLines(ctx, K, kW, kfont, 0.2, ms, ms * 0.85, 1);
    if (kf.cut) kf = fitLines(ctx, K, kW, kfont, 0.2, ms, ms * 0.85, 2);
    kickL = kf.lines; ks = kf.size;
  }
  const kH = kickL.length ? ms * 0.75 + (kickL.length - 1) * ms * 1.35 : 0;
  const h = (kH ? kH + (incL.length || ps ? ms * 1.35 : 0) : 0) + (incL.length ? incH + gapP : 0) + pA;
  const w = Math.max(linesW(ctx, kickL, F(ks, MONO, 500), 0.2, ks), incL.length ? linesW(ctx, incL, nf(incS), 0, incS) : 0, ps ? clusterW(ps) : 0);
  /** x = the left edge, yb = the bottom of the block (the price's baseline). */
  const draw = (x, yb) => {
    let y = yb - h;
    if (kH) { kickL.forEach((l, i) => tx(ctx, l, x, y + ms * 0.75 + i * ms * 1.35, F(ks, MONO, 500), ink, { em: 0.2, size: ks })); y += kH + ms * 1.35; }
    if (incL.length) {
      incL.forEach((l, i) => tx(ctx, l, x, y + incS * cap + i * lhI, nf(incS), ink, { size: incS }));
      y += incH + gapP;
    }
    if (ps) {
      const px = x - ps * 0.02;
      drawPrice(ctx, price, px, y + pA, ps, { ...PRICE, fill: ink });
      if (wasT) drawWas(ctx, wasT, px + wasX(ps), y + pA, wasS(ps), { family: DISPLAY, weight: 600, fill: ink, alpha: 0.82 });
    }
  };
  return { h, w, draw, ps, priceW: ps ? clusterW(ps) : 0, cut: !!(inc && inc.cut), lines: incL.length };
}

// ───────── the set ─────────
/**
 * Paint the set back to front: the two fields (A laid over B), one key light, the paper edge, then every dish's shadows
 * and the dishes (list[i].img at rects[i]), the highest on the page first. The poster and the product photo share it
 * (photo = true: a flat dish throws its own slab shadow, see floorOf).
 */
function paintSet(ctx, W, H, A, B, sp, rects, list, photo = false) {
  const S = Math.min(W, H);
  const polyA = halfPoly(W, H, sp.d, 1), polyB = halfPoly(W, H, sp.d, -1);
  ctx.save();
  ctx.fillStyle = B.bg; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = A.bg; poly(ctx, polyA); ctx.fill();
  // the key light's pool and a soft falloff to the corners, across both fields
  const R0 = Math.max(W, H);
  let gr = ctx.createRadialGradient(W * 0.2, H * 0.12, 0, W * 0.2, H * 0.12, R0 * 0.95);
  gr.addColorStop(0, 'rgba(255,255,255,0.13)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.04)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
  const RV = Math.hypot(W, H) * 0.62;
  gr = ctx.createRadialGradient(W / 2, H * 0.45, RV * 0.45, W / 2, H * 0.45, RV);
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.15)');
  ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
  // A is a sheet laid over B: its edge throws a hairline onto B, to the right like every other shadow
  const k = devScale(ctx);
  ctx.save(); poly(ctx, polyB); ctx.clip();
  ctx.shadowColor = 'rgba(0,0,0,0.24)'; ctx.shadowBlur = S * 0.005 * k; ctx.shadowOffsetX = S * 0.003 * k; ctx.shadowOffsetY = -S * 0.0005 * k;
  ctx.fillStyle = A.bg; poly(ctx, polyA); ctx.fill();
  ctx.restore();
  ctx.restore();
  // shadows first (back to front), then the dishes back to front: the highest on the page is the furthest away
  const order = rects.map((R, i) => i).filter((i) => rects[i] && list[i]).sort((a, b) => rects[a].y + rects[a].h - (rects[b].y + rects[b].h));
  for (const i of order) {
    floorOf(ctx, list[i].img, rects[i], photo);
    contactShadow(ctx, rects[i], { base: 0.94, color: KEY.contact });
  }
  for (const i of order) drawCut(ctx, list[i].img, rects[i]);
}
// the floor shadow's edge (× the dish's width)
const SOFT = 0.006;
/**
 * A dish's cast shadow: the kit's long floor shadow of an upright cut-out (the poster, and most dishes in the photo).
 * In the photo a flat slab (see SLAB) throws its own instead: its silhouette laid a short way right and back, hard-edged.
 */
function floorOf(ctx, img, r, photo) {
  if (photo && isSlab(img)) {
    const o = slabShift(r);
    wallShadow(ctx, img, r, { dx: o.dx / r.w, dy: o.dy / r.h, color: SLAB_INK, soft: SOFT * 0.5 });
    return;
  }
  floorShadow(ctx, img, r, { dir: KEY.dir, length: KEY.length, squash: KEY.squash, color: KEY.shadow, base: 0.94, soft: SOFT, fade: 0.45 });
}

// ───────── product photo ─────────
// neighbours in the photo's line-up stand at least this far apart (× the frame's short side): the clear gap between
// their silhouettes at the size they are drawn (measured on fattened masks, so it comes out nearer 5%), the same between
// every pair, so each dish reads on its own even as a thumbnail
const PHOTO_GAP = 0.042;
// a dish this much wider than it is tall is a flat slab seen from above (a sushi board, a platter): in the photo it
// throws the slab's own short hard shadow along its right and back edges, not the long one of an upright cut-out
const SLAB = 2.5, SLAB_INK = 'rgba(0,0,0,0.4)';
const isSlab = (img) => aspect(img) > SLAB;
// under KEY a point of a dish's silhouette (u, v: 0–1 across and down its box) falls on the floor SX × (1 − v) × the
// dish's height right of it and SY × (1 − v) × its height up (back): floorShadow's shear and squash
const SX = KEY.dir * KEY.length * 0.5, SY = KEY.squash * KEY.length;
/** How far a slab drawn at r throws its shadow ({ dx, dy } px): its thickness (the front edge, ~8% of its drawn height)
 *  lit by KEY, drawn twice as long so it reads as a crisp edge at thumbnail size too. */
const slabShift = (r) => { const t = r.h * 0.16; return { dx: SX * t, dy: -SY * t }; };

/** Squared Euclidean distance transform in place (Felzenszwalb–Huttenlocher): f = 0 on the shape, huge elsewhere (w × h). */
function edt(f, w, h) {
  const n = Math.max(w, h), g = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  const run = (len) => {
    let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let q = 1; q < len; q++) {
      let s = (g[q] + q * q - g[v[k]] - v[k] * v[k]) / (2 * (q - v[k]));
      while (s <= z[k]) { k--; s = (g[q] + q * q - g[v[k]] - v[k] * v[k]) / (2 * (q - v[k])); }
      k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
    }
    for (let q = 0, j = 0; q < len; q++) { while (z[j + 1] < q) j++; d[q] = (q - v[j]) * (q - v[j]) + g[v[j]]; }
  };
  for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) g[y] = f[y * w + x]; run(h); for (let y = 0; y < h; y++) f[y * w + x] = d[y]; }
  for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) g[x] = f[y * w + x]; run(w); for (let x = 0; x < w; x++) f[y * w + x] = d[x]; }
}
const fineCache = new WeakMap();
/**
 * The photo's silhouette of a dish, 256 cells across: alpha > 24, max-pooled from 2× so a straw, a glass rim or the edge
 * of a nori sheet still counts. With its edge cells, its distance field (cells, padded by P all round) and the reach of
 * its floor shadow (shares of the dish's box, from each cell's outer corners). Cached per image; null when it can't be read.
 */
function fineOf(img) {
  const t = trimmed(img); if (!t) return null;
  if (fineCache.has(t)) return fineCache.get(t);
  let out = null;
  try {
    const mw = 256, mh = Math.max(8, Math.round((mw * t.height) / t.width)), up = 2, P = 64, cw = mw * up, ch = mh * up;
    const c = mkCanvas(cw, ch), g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high';
    g.drawImage(t, 0, 0, cw, ch);
    const px = g.getImageData(0, 0, cw, ch).data, a = new Uint8Array(mw * mh);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) if (px[(y * cw + x) * 4 + 3] > 24) a[((y / up) | 0) * mw + ((x / up) | 0)] = 1;
    const on = (x, y) => x >= 0 && y >= 0 && x < mw && y < mh && a[y * mw + x] === 1;
    const gw = mw + 2 * P, gh = mh + 2 * P, f = new Float64Array(gw * gh).fill(1e12), edge = [], rho = t.height / t.width;
    const reach = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) {
      if (!a[y * mw + x]) continue;
      f[(y + P) * gw + x + P] = 0;
      if (!on(x - 1, y) || !on(x + 1, y) || !on(x, y - 1) || !on(x, y + 1)) edge.push(x, y);
      const vt = y / mh, vb = (y + 1) / mh;   // a cell's top lands furthest right and back, its bottom nearest
      reach.x1 = Math.max(reach.x1, (x + 1) / mw + SX * (1 - vt) * rho);
      reach.x0 = Math.min(reach.x0, x / mw + SX * (1 - vb) * rho);
      reach.y0 = Math.min(reach.y0, 0.94 - SY * (1 - vt));
      reach.y1 = Math.max(reach.y1, 0.94 - SY * (1 - vb));
    }
    if (edge.length) {
      edt(f, gw, gh);
      const dist = new Float32Array(gw * gh);
      for (let i = 0; i < dist.length; i++) dist[i] = Math.sqrt(f[i]);
      out = { mw, mh, P, gw, gh, edge, dist, reach };
    }
  } catch (e) { out = null; }
  fineCache.set(t, out);
  return out;
}
/** Does dish i's silhouette (fine mask fi drawn at ri) come within `gap` of dish j's (fj at rj)? Layout units; from i's
 *  edge cells into j's distance field (half a cell of each taken off, so the cells' own size doesn't count as gap). */
function within(fi, ri, fj, rj, gap) {
  if (ri.x > rj.x + rj.w + gap || rj.x > ri.x + ri.w + gap || ri.y > rj.y + rj.h + gap || rj.y > ri.y + ri.h + gap) return false;
  const sxi = ri.w / fi.mw, syi = ri.h / fi.mh, sxj = rj.w / fj.mw, syj = rj.h / fj.mh, sj = Math.min(sxj, syj);
  const lim = gap + 0.5 * (Math.max(sxi, syi) + Math.max(sxj, syj)), far = fj.P * sj >= lim, e = fi.edge;
  for (let k = 0; k < e.length; k += 2) {
    const x = ri.x + (e[k] + 0.5) * sxi, y = ri.y + (e[k + 1] + 0.5) * syi;
    const u = Math.round((x - rj.x) / sxj - 0.5) + fj.P, v = Math.round((y - rj.y) / syj - 0.5) + fj.P;
    if (u >= 0 && v >= 0 && u < fj.gw && v < fj.gh) { if (fj.dist[v * fj.gw + u] * sj < lim) return true; }
    else if (!far && Math.hypot(Math.max(rj.x - x, 0, x - rj.x - rj.w), Math.max(rj.y - y, 0, y - rj.y - rj.h)) < lim) return true;
  }
  return false;
}
/** The box ({ x, y, w, h }) a dish drawn at r darkens with its cast shadow in the photo (soft edge included), as floorOf
 *  lays it: the upright silhouette stood on the dish's base point, then laid flat behind it and away from the light. */
function shadowBox(img, r) {
  const b = r.w * SOFT * 2;   // the blurred edge
  if (isSlab(img)) { const o = slabShift(r); return { x: r.x + o.dx - b, y: r.y + o.dy - b, w: r.w + 2 * b, h: r.h + 2 * b }; }
  const fm = fineOf(img), q = fm ? fm.reach : { x0: 0, x1: 1 + SX * (r.h / r.w), y0: 0.94 - SY, y1: 0.94 };
  // floorShadow lifts the silhouette by its blur before laying it down: a touch more reach to the right
  const x0 = r.x + r.w * q.x0 - b, x1 = r.x + r.w * q.x1 + b * 1.25, y0 = r.y + r.h * q.y0 - b * SY, y1 = r.y + r.h * q.y1 + b * SY;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
const boxOf = (rs) => rs.reduce((b, q) => ({ x0: Math.min(b.x0, q.x), y0: Math.min(b.y0, q.y), x1: Math.max(b.x1, q.x + q.w), y1: Math.max(b.y1, q.y + q.h) }),
  { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
/**
 * Frame a group of dishes (rects R laid out anywhere, list[i].img at R[i]): scaled by the biggest k ≤ kMax at which every
 * dish (and a slab's shadow, at the top) keeps mx / my off the frame's edges, then centred with their middle at H × cy:
 * a lone dish dead centre, a line-up drawn a little toward its shadows. A shadow that just reaches the frame's edge reads
 * as a slip: each tip ends clearly inside the frame (≥ 5% of its short side) or runs clearly past it. For that the group
 * moves only a hair sideways (a lone dish keeps its centre within 1% of the middle); past that it steps down in size —
 * or, a lone dish, up toward its margins until its shadow runs off — whichever is nearer. Returns { k, rects }.
 */
function frameUp(list, R, W, H, { mx, my, kMax = Infinity, cy = 0.5 }) {
  const S = Math.min(W, H), n = R.length, gIn = S * 0.05, gOut = S * 0.06, safe = S * 0.004;
  const D = boxOf(R), U = boxOf([...R, ...R.map((q, i) => shadowBox(list[i].img, q))]), top = U.y0;   // a slab's shadow rises above it
  const mid = (D.x0 + D.x1) / 2 + (n > 1 ? 0.4 * ((U.x0 + U.x1 - D.x0 - D.x1) / 2) : 0);
  const slack = W * (n > 1 ? 0.015 : 0.008);
  /** where the group goes across at scale k (null: no place near its centre keeps every shadow tip clear of the edge) */
  const across = (k) => {
    const lo = mx - k * D.x0, hi = W - mx - k * D.x1;
    if (lo > hi + 0.5) return null;
    const t = Math.min(hi, Math.max(lo, W / 2 - k * mid)), end = k * U.x1 + t;
    // (a dish that itself runs off the edge — a bled slab — takes its shadow with it)
    if (end <= W - gIn - safe || end >= W + gOut + safe || k * D.x1 + t >= W) return t;
    const ok = [W - gIn - safe - k * U.x1, W + gOut + safe - k * U.x1].filter((x) => x >= Math.max(lo, t - slack) - 0.5 && x <= Math.min(hi, t + slack) + 0.5);
    return ok.length ? ok.sort((a, b) => Math.abs(a - t) - Math.abs(b - t))[0] : null;
  };
  const fit = (q) => Math.min(q, (W - 2 * mx) / (D.x1 - D.x0), (H - 2 * my) / (D.y1 - top));
  let k = fit(kMax), tx = across(k);
  if (tx === null) {
    const k0 = k, kUp = n === 1 ? fit(kMax * 1.08) : k0;
    let dn = k0, up = k0, tDn = null, tUp = null;
    for (let i = 0; i < 40 && tDn === null; i++) { dn *= 0.985; tDn = across(dn); }
    for (let i = 0; i < 12 && tUp === null && up * 1.01 <= kUp; i++) { up *= 1.01; tUp = across(up); }
    if (tUp !== null && (tDn === null || up / k0 <= k0 / dn)) { k = up; tx = tUp; } else if (tDn !== null) { k = dn; tx = tDn; }
  }
  if (tx === null) tx = Math.min(W - mx - k * D.x1, Math.max(mx - k * D.x0, W / 2 - k * mid));
  const ty = Math.min(H - my - k * D.y1, Math.max(my - k * top, H * cy - (k * (top + D.y1)) / 2));
  return { k, rects: R.map((q) => ({ x: q.x * k + tx, y: q.y * k + ty, w: q.w * k, h: q.h * k })) };
}
/**
 * The product photo: no words, price or QR — the dish, or the line-up stepping up the diagonal, as big as the frame
 * allows, each riding the line with its own hard shadow, on the poster's set.
 */
function photoShot(ctx, W, H, data) {
  const S = Math.min(W, H), r = H / W, wide = r < 0.8, square = !wide && r < 1.15, story = r > 1.6;
  const list = info(data).dishes.slice(0, 3).map((d) => ({ img: d.image })).filter((d) => trimmed(d.img));
  const n = list.length;
  // the poster's colours: the brand colour (or the one the owner tapped) → field A, its moodboard partner → field B
  const A = pickSwatch(data, { prefer: PREFER, dish: n ? list[0].img : null }), B = partnerOf(A);
  const o = { mx: S * 0.05, my: S * 0.06 };
  let rects = [], sp;
  if (n === 1) {
    // one dish: big and centred, the line through its middle. A slab in a story runs a little off both sides: inside the
    // margins a long board would be a thin strip across all that height
    const bleed = story && isSlab(list[0].img);
    const maxW = W * (wide ? 0.7 : story ? (bleed ? 1.05 : 0.9) : square ? 0.82 : 0.86), maxH = H * (wide ? 0.76 : story ? 0.5 : square ? 0.66 : 0.6);
    rects = frameUp(list, [hero(null, list[0].img, 0, 0, maxW, maxH)], W, H, { ...o, mx: bleed ? -W * 0.025 : o.mx, kMax: 1, cy: 0.52 }).rects;
    const R = rects[0], phi = wide ? 1.05 : story ? 1.0 : square ? 0.62 : 0.72;
    sp = splitLine(phi, cOf(phi, R.x + R.w / 2, R.y + R.h * 0.6));
  } else if (n > 1) {
    // a line-up: each dish a step up and right of the one before along the line through their feet, a clear gap (the
    // same for every pair, at the size they are drawn) from every dish already standing; of the angles near the frame's
    // own diagonal, the one that lets the dishes be biggest wins
    const fine = list.map((d) => fineOf(d.img));
    /** dish i with its feet (where the line meets it, as the poster's) at (x, y), laid out at a width of 100 */
    const box = (i, x, y) => {
      const h = hero(null, list[i].img, 0, 0, 100, 100 * boxK(list[i].img)).h;
      return hero(null, list[i].img, x, y + h * (0.94 - 0.62), 100, 100 * boxK(list[i].img));
    };
    const near = (i, ri, j, rj, gap) => (fine[i] && fine[j] ? within(fine[i], ri, fine[j], rj, gap) || within(fine[j], rj, fine[i], ri, gap) : hit(ri, rj, gap));
    /** the line-up at angle phi with `gap` (layout units) between neighbours: each dish at the nearest step that keeps it */
    const lineUp = (phi, gap) => {
      const c = Math.cos(phi), sn = Math.sin(phi), R = [box(0, 0, 0)];
      for (let i = 1; i < n; i++) {
        const p = R[i - 1], fx = p.x + p.w / 2, fy = p.y + p.h * 0.62;
        const at = (s) => box(i, fx + s * c, fy - s * sn);
        const close = (q) => R.some((e, j) => near(j, e, i, q, gap));
        let a = 0, b = 8;
        while (b < 600 && close(at(b))) { a = b; b += 8; }
        for (let it = 0; it < 7; it++) { const m = (a + b) / 2; if (close(at(m))) a = m; else b = m; }
        R.push(at(b));
      }
      return R;
    };
    // the gap is set at the size the dishes are drawn: lay out, frame, and again at the scale that framing gave, until
    // the two agree (k: the guess carried over from the last angle)
    const G = S * PHOTO_GAP;
    let k = 4;
    const shoot = (phi) => {
      let f = null;
      for (let it = 0; it < 6; it++) {
        f = frameUp(list, lineUp(phi, G / k), W, H, o);
        const ok = f.k > k * 0.99 && f.k < k * 1.02;
        k = f.k;
        if (ok) break;
      }
      return f;
    };
    // a story of wide dishes (a board, low plates) steps along a real diagonal, not stacked like shelves
    const flat = list.some((d) => isSlab(d.img)) || list.reduce((s, d) => s + aspect(d.img), 0) / n > 1.9;
    const [lo, hi, aim] = wide ? [0.3, 0.6, 0.45] : story ? (flat ? [0.75, 1.0, 0.9] : [0.8, 1.2, 1.05]) : square ? [0.55, 1.0, 0.8] : [0.6, 1.05, 0.88];
    let best = null;
    for (let phi = lo; phi <= hi + 1e-9; phi += 0.025) {
      const f = shoot(phi);
      const score = Math.log(f.k) - 0.5 * Math.abs(phi - aim);
      if (!best || score > best.score) best = { ...f, score };
    }
    rects = best.rects;
    const fp = rects.map((q) => [q.x + q.w / 2, q.y + q.h * 0.62]);
    const phi = Math.atan2(fp[0][1] - fp[n - 1][1], fp[n - 1][0] - fp[0][0]);
    sp = splitLine(phi, cOf(phi, (fp[0][0] + fp[n - 1][0]) / 2, (fp[0][1] + fp[n - 1][1]) / 2));
  } else {
    const phi = wide ? 0.5 : 0.62;
    sp = splitLine(phi, cOf(phi, W / 2, H / 2));
  }
  paintSet(ctx, W, H, A, B, sp, rects, list, true);
}

export default {
  id: 'split',
  name: 'Split',
  style: 'Studio',
  description: 'Two bold colours split on a diagonal, your dishes along the line with hard shadows, each with its name and price beside it',
  formats: ['a4', 'a3', 'ig-post', 'ig-story', 'square', 'screen', 'table-card'],
  dishes: { min: 1, max: 3 },
  fonts: [DISPLAY, MONO],
  defaults: { headline: '' },   // nothing typed → one dish: its own name; a line-up: MEAL DEAL with a deal price, else THE LINE-UP
  headlines: ['MEAL DEAL', 'THE LINE-UP', 'LUNCH, SORTED', 'NEW IN'],
  photo: true,   // also draws a word-free product photo when data.photo (see pack-studio.js)
  async render(ctx, W, H, data) {
    if (data.photo) { photoShot(ctx, W, H, data); return; }
    await ensureExtra(SPEC, PROBES);
    const I = info(data), S = Math.min(W, H), r = H / W;
    const wide = r < 0.8, square = !wide && r < 1.15, story = r > 1.6;
    const list = I.dishes.slice(0, 3).map((d) => ({ img: d.image, name: String(d.name || '').trim(), price: cleanPrice(String(d.priceLabel || '').trim()) }));
    const n = list.length;
    // brand colour → field A (the headline's), its moodboard partner → field B (the deal's)
    const A = pickSwatch(data, { prefer: PREFER, dish: n ? list[0].img : null });
    const B = partnerOf(A);
    const inkA = A.ink, inkB = B.ink;
    const m = S * 0.07, ms = S * 0.022, g = S * 0.026, lg = S * 0.018;
    const cap = capH(ctx, DISPLAY, 800) || 0.7;
    const dealP = cleanPrice(String((data && data.deal && data.deal.price) || '').trim());
    // no headline typed: one dish → its own name; a line-up → MEAL DEAL only when there is a deal price to back it
    const head = (I.headline || (n > 1 ? (dealP ? 'MEAL DEAL' : 'THE LINE-UP') : (n ? list[0].name : I.dishName)) || 'MADE FRESH').toUpperCase();
    const big = n <= 1 ? I.price : dealP;   // one dish: its price (or the deal's) is the big one; a line-up: only a deal price
    const was = big ? I.was : '';
    const nm = n ? list[0].name : '';
    const nameFree = n === 1 && nm && nm.toUpperCase() !== head;
    const line1 = I.includes || (nameFree ? nm : '');
    const kick = I.includes && nameFree ? nm : '';
    const foot = [I.phone, I.address].filter(Boolean).join('  ·  ');
    const footF = F(ms * 0.9, MONO, 500), footW = foot ? tw(ctx, foot.toUpperCase(), footF, 0.16, ms * 0.9) : 0;
    const masks = list.map((d) => maskOf(d.img));

    // label measurements only depend on the dish, the width and the sizes: the layout search asks for the same ones a lot
    const memo = new Map();
    const measure = (d, maxW, o) => {
      const k = `m${list.indexOf(d)}|${Math.round(maxW)}|${Math.round(o.nameS * 10)}|${Math.round(o.priceS * 10)}`;
      let v = memo.get(k);
      if (!v) { v = dishLabel(ctx, d, 0, 0, maxW, o, false); memo.set(k, v); }
      return v;
    };
    const fitMemo = (k, fn) => { if (!memo.has(k)) memo.set(k, fn()); return memo.get(k); };
    const nameFitM = (d, maxW, s) => fitMemo(`n${list.indexOf(d)}|${Math.round(maxW)}|${Math.round(s * 10)}`, () => nameFit(ctx, d.name, maxW, s));
    const priceFitM = (d, maxW, s) => fitMemo(`p${list.indexOf(d)}|${Math.round(maxW)}|${Math.round(s * 10)}`, () => fitPrice(ctx, d.price, maxW, s, PRICE));

    /**
     * The line-up at dish width dw: each dish boxed by its own shape, stepping hstep right and vstep up (the steepest
     * step that fits first); each label under its own dish — never left of it, clear of the dish below-left, at one type
     * size for the whole line-up. ceil = the highest a dish may reach; floorAt(x0, x1) = the lowest a label may reach
     * over that span. align: where a pair sits when it doesn't need the whole width (0 left … 1 right). Each layout that
     * fits goes to accept(st), which returns what to keep (or null to keep looking). null = nothing accepted.
     */
    const stair = (dw, x0, x1, ceil, floorAt, lo, kMin, { align = 0.5, kMax = 0.84, places = [0.5, 1, 0, 0.75, 0.25] } = {}, accept = (st) => st) => {
      const avail = x1 - x0;
      let hstep = (avail - dw) / (n - 1);
      if (n === 2) hstep = Math.min(hstep, dw * 1.15);   // a pair sits together on the line, not in opposite corners
      if (hstep < dw * 0.5) return null;
      const gx = x0 + (avail - dw - (n - 1) * hstep) * align;
      const rel = list.map((d, i) => hero(null, d.img, gx + dw / 2 + i * hstep, 0, dw, dw * boxK(d.img)) || { x: gx + i * hstep, y: -dw * 0.56, w: dw, h: dw * 0.6 });
      const pad = lg * 1.4;
      const labelsFor = (vstep) => {
        const L = rel.map((R, i) => ({ d: list[i], R: { x: R.x, y: -i * vstep - R.h * 0.94, w: R.w, h: R.h }, top: -i * vstep + R.h * 0.06 + lg, h: 0, w: 0, x: 0, maxW: 0 }));
        for (let pass = 0; pass < 3; pass++) {
          L.forEach((l, i) => {
            const hh = pass ? l.h : lo.est;
            l.x = l.R.x + l.R.w * 0.04;   // under its own dish …
            for (let j = 0; j < i; j++) if (overlapY(l.top - pad, l.top + hh + pad, L[j].R)) l.x = Math.max(l.x, L[j].R.x + L[j].R.w + lg);   // … clear of the dish below-left
          });
          L.forEach((l, i) => {
            const nx = L[i + 1], hh = pass ? l.h : lo.est, nh = nx ? (pass ? nx.h : lo.est) : 0;
            // side-by-side labels get a real gutter, so no name reads on with its neighbour's price
            const clash = nx && nx.top < l.top + hh + pad && nx.top + nh + pad > l.top;
            l.maxW = Math.max(S * 0.12, (clash ? nx.x - lg * 2.6 : x1) - l.x);
          });
          // one type size for the whole line-up: what the tightest name needs (not under 70%), no label shrunk on its own
          const ns = Math.max(lo.nameS * 0.7, Math.min(...L.map((l) => nameFitM(l.d, l.maxW, lo.nameS))));
          const pss = L.filter((l) => l.d.price).map((l) => priceFitM(l.d, l.maxW, lo.priceS));
          const o2 = { ...lo, nameS: ns, priceS: pss.length ? Math.max(lo.priceS * 0.8, Math.min(...pss)) : lo.priceS };
          L.forEach((l) => { const mm = measure(l.d, l.maxW, o2); l.h = mm.h; l.w = mm.w; l.o = o2; l.cut = mm.cut; l.nl = mm.n; });
        }
        return L;
      };
      /** every label reads with its own dish and touches no other label or dish */
      const clean = (L) => L.every((l, i) => {
        if (l.x > l.R.x + l.R.w * 0.5 + 0.5 || l.x + l.w > x1 + 1) return false;
        const a = { x: l.x, y: l.top, w: l.w, h: l.h };
        return L.every((o, j) => j === i || !hit(a, { x: o.x, y: o.top, w: o.w, h: o.h }, lg * 0.8)) && L.every((o) => !hit(a, o.R, lg * 0.3));
      });
      /** no dish hides much of another */
      const covered = (L) => {
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (coverFrac(L[i].R, masks[i], L[j].R, masks[j]) > COVER) return true;
        return false;
      };
      const vMin = Math.max(S * 0.035, hstep * kMin), vCap = Math.max(vMin, hstep * kMax);
      for (let k = 0; k <= 16; k++) {
        const vstep = vCap - ((vCap - vMin) * k) / 16;
        const L = labelsFor(vstep);
        if (!clean(L) || covered(L)) continue;
        // base0 bounds: every dish below the ceiling, every label (and dish) above its floor
        let lowB = -Infinity, highB = Infinity;
        L.forEach((l) => {
          lowB = Math.max(lowB, ceil - l.R.y);
          highB = Math.min(highB, floorAt(l.x, l.x + l.w) - (l.top + l.h), floorAt(l.R.x, l.R.x + l.R.w) + g - (l.R.y + l.R.h));
        });
        if (lowB > highB) continue;
        // centred in its room first; then low, high and in between — the first the caller accepts (the split, the type) wins
        for (const pl of places) {
          const base0 = lowB + (highB - lowB) * pl;
          const Ls = L.map((l) => ({ ...l, top: l.top + base0, R: { ...l.R, y: l.R.y + base0 } }));
          const res = accept({ vstep, hstep, dw, labels: Ls, rects: Ls.map((l) => l.R) });
          if (res) return res;
          if (highB - lowB < S * 0.01) break;
        }
      }
      return null;
    };
    /** The split for a line-up: along the dishes' feet, kept clear of every word (null when it can't keep phi ≥ lo). */
    const lineFor = (st, aPts, bPts0, lo, hi) => {
      const R = st.rects, L = st.labels;
      const fp = R.map((q) => [q.x + q.w / 2, q.y + q.h * 0.62]);
      const phi = Math.atan2(fp[0][1] - fp[n - 1][1], fp[n - 1][0] - fp[0][0]);
      const pivot = [(fp[0][0] + fp[n - 1][0]) / 2, (fp[0][1] + fp[n - 1][1]) / 2];
      const bPts = [...bPts0, ...L.flatMap((l) => [[l.x, l.top], [l.x + l.w, l.top], [l.x, l.top + l.h]])];
      return { sp: placeLine(phi, lo, hi, pivot, aPts, bPts, g), phi, pivot, bPts };
    };
    /** Where the line still runs close (the last-resort line only), nudge a label right of it. */
    const nudge = (L, sp, x1) => L.forEach((l) => {
      const x = Math.max(l.x, sp.bLeft(l.top, g * 0.8), sp.bLeft(l.top + l.h, g * 0.8));
      if (x > l.x + 0.5) { l.maxW = Math.max(S * 0.1, Math.min(l.maxW, x1 - x)); l.x = x; const mm = measure(l.d, l.maxW, l.o); l.w = mm.w; l.h = mm.h; }
    });
    const snapFirst = (L) => { if (L[0] && L[0].x - m < S * 0.05) { L[0].maxW += L[0].x - m; L[0].x = m; } };
    /** what a line-up's labels cost a layout: a name cut short is a real loss, a third line a small one */
    const labelCost = (L) => L.reduce((c, l) => c + (l.cut ? 0.5 : 0) + (l.nl > 2 ? 0.08 : 0), 0);

    let sp, rects = [];
    const texts = [];   // draw callbacks, run after the dishes
    if (!wide) {
      // ── portrait, square, story: headline across the top (A), deal bottom-left (B), dishes on the line between ──
      const top = story ? H * 0.07 : m, botM = story ? H * 0.06 : m;
      const yMicro = top + ms, yFoot = H - botM;
      const mp = microPlan(ctx, I.name, I.when, m, W - m, ms);
      const qrS = I.qr ? S * (story ? 0.15 : square ? 0.12 : 0.13) : 0;
      const qrTop = yFoot - qrS - ms * 2;
      const hTop = top + ms * 2.7 + (mp.rows.length - 1) * ms * 1.7;
      const tight = square && n > 1;   // a square line-up: every pixel of height is dish size, so the gaps run tighter
      const yDeal = yFoot - ms * (tight ? 2.7 : 3);
      const dealW = W - 2 * m - (qrS ? qrS + m * 0.6 : 0);
      /** The type at a scale (hk: the headline, pk: the deal's price) and the room it leaves the dishes. */
      const frame = (hk, pk) => {
        const hOpt = { maxSize: hk * S * (story ? (n > 1 ? 0.21 : 0.25) : square ? (n > 1 ? 0.14 : 0.17) : 0.2), minSize: S * 0.06, cap, maxLines: story ? 4 : 3 };
        const hMaxH = hk * H * (story ? 0.24 : square ? (n > 1 ? 0.16 : 0.19) : 0.21);
        let hf = fitHead(ctx, head, hTop, hMaxH, () => W - 2 * m, hOpt);
        // a line-up needs the height: one line wins when it is nearly as big as the stacked headline
        if (n > 1 && hf.lines.length > 1) {
          const one = fitHead(ctx, head, hTop, hMaxH, () => W - 2 * m, { ...hOpt, maxLines: 1 });
          if (!one.forced && one.size >= hf.size * 0.88) hf = one;
        }
        const hBot = hTop + hf.h;
        const dl = dealBlock(ctx, { kick, line1, price: big, was, maxW: dealW, wideW: W - 2 * m, qrRise: qrS ? yDeal - qrTop : 0, cap, ms, ink: inkB, row: square && n > 1,
          incLines: story ? 3 : 2, maxPrice: pk * S * (n <= 1 ? (story ? 0.3 : square ? 0.19 : 0.26) : (square ? 0.15 : 0.19)), incMax: S * (story ? 0.046 : square && n > 1 ? 0.036 : 0.042) });
        const dealTop = dl.h ? yDeal - dl.h : Infinity;
        const b0 = hBot + g * (tight ? 1.1 : 1.5);
        const aPts = [...mp.ends.map((x, i) => [x, yMicro + i * ms * 1.7 + ms * 0.4]), ...hf.widths.map((w, i) => [m + w, hTop + hf.size * cap + i * hf.size * hf.lh])];
        const bPts = [[m, yFoot - ms], [W - m, yFoot - ms]];
        if (dl.h) bPts.push([m, dealTop], [m + dl.w, dealTop]);
        if (qrS) bPts.push([W - m - qrS, qrTop], [W - m, qrTop]);
        // what sits under the dishes: the deal (bottom left), the QR (bottom right), the footer
        // (a dish label keeps a clear gap above the deal, so the two never read as one stack)
        const below = [];
        if (dl.h) below.push([m, m + dl.w, dealTop - g * (tight ? 0.3 : 1.6)]);
        if (qrS) below.push([W - m - qrS, W - m, qrTop]);
        if (foot) below.push([m, m + footW, yFoot - ms * 0.9]);
        const fg = g * (tight ? 1.2 : 1.5);
        const floorAt = (x0, x1) => below.reduce((f, [a, b, t]) => (x1 > a - g && x0 < b + g ? Math.min(f, t - fg) : f), yFoot - g);
        return { hf, dl, dealTop, b0, aPts, bPts, floorAt };
      };
      const f0 = frame(1, 1);
      let fr = f0;

      if (n <= 1) {
        const { dl, dealTop, b0, aPts, bPts } = fr;
        const b1 = Math.min(dl.h ? dealTop - g * 1.5 : Infinity, qrS ? qrTop - g * 1.5 : Infinity, foot ? yFoot - ms * 0.9 - g * 1.5 : yFoot - g);
        const band = Math.max(S * 0.2, b1 - b0);
        const maxW = W * (story ? 0.9 : square ? 0.66 : 0.82);
        const p = n ? hero(null, list[0].img, W / 2, 0, maxW, band) : null;
        const dh = p ? p.h : 0;
        const baseY = b0 + (band - dh) / 2 + dh * 0.94;
        if (n) rects = [hero(null, list[0].img, W / 2, baseY, maxW, band)];
        const R = rects[0];
        const pivot = R ? [R.x + R.w / 2, R.y + R.h * 0.6] : [W / 2, (b0 + b1) / 2];
        const phi = Math.min(0.72, Math.max(0.34, Math.atan2(band * 0.95, W)));
        sp = placeLine(phi, 0.3, 0.9, pivot, aPts, bPts, g) || resolve(phi, pivot, aPts, bPts, g);
      } else {
        const nameS = S * (story ? 0.04 : square ? 0.03 : 0.034);
        const lpS = S * (big ? (story ? 0.062 : square ? 0.05 : 0.056) : (story ? 0.08 : square ? 0.06 : 0.07));
        const lo = { nameS, priceS: lpS, ink: inkB, cap, est: nameS * cap + nameS * 1.14 + Math.max(nameS * 0.62, lpS * 0.24) + lpS * cap };
        const avail = W - 2 * m;
        const open = !f0.dl.h;   // no deal block: the line-up may grow into its room
        const dwMax = avail * (n === 2 ? (square ? 0.52 : open ? 0.6 : 0.56) : (square ? 0.46 : open ? 0.52 : 0.5));
        const kMax = story ? 1.1 : square ? 0.75 : 0.95;
        const phiMin = 0.3, phiMax = story ? 1.05 : 0.9;
        const target = W * (square ? 0.3 : 0.35);   // the biggest dish should be at least this wide
        // every dish size is tried; the winner balances big food (first), a bold split, a real step between dishes and
        // full-size labels. Hard rules: the split never under ~17°, no dish hiding another, every label under its own dish.
        const search = (F1) => {
          let best = null;
          for (let dw = dwMax; dw >= dwMax * 0.28; dw *= 0.95) {
            const c = stair(dw, m, W - m, F1.b0, F1.floorAt, lo, 0.2, { kMax }, (st) => {
              snapFirst(st.labels);
              const ln = lineFor(st, F1.aPts, F1.bPts, phiMin, phiMax);
              return ln.sp ? { st, sp: ln.sp } : null;
            });
            if (!c) continue;
            const { st, sp: line } = c;
            const bigW = Math.max(...st.rects.map((q) => q.w));
            const score = Math.log(dw / W) + 0.6 * Math.min(line.phi, 0.6) + 0.4 * Math.min(st.vstep / st.hstep, 0.45) + 0.6 * Math.log(st.labels[0].o.nameS / nameS) - labelCost(st.labels)
              - (3 * Math.max(0, target - bigW)) / W + 0.9 * Math.log(F1.hf.size / f0.hf.size) + (f0.dl.ps ? 0.4 * Math.log(F1.dl.ps / f0.dl.ps) : 0);
            if (!best || score > best.score) best = { st, sp: line, score, bigW, fr: F1 };
          }
          return best;
        };
        let best = search(f0);
        // small food with the type at full size: give a little of the headline (and the deal's price) back to the dishes
        if (!best || best.bigW < target) {
          for (const [hk, pk] of [[0.85, 1], [0.85, 0.85], [0.72, 0.85]]) {
            const b = search(frame(hk, pk));
            if (b && (!best || b.score > best.score)) best = b;
          }
        }
        let L = [];
        if (best) { rects = best.st.rects; L = best.st.labels; sp = best.sp; fr = best.fr; }
        else {
          // nothing kept a real diagonal: the smallest line-up, and the line as near as it can
          const { b0, floorAt, aPts, bPts } = fr;
          const st = stair(dwMax * 0.25, m, W - m, b0, floorAt, lo, 0.1, { kMax }) || { rects: [], labels: [] };
          rects = st.rects; L = st.labels; snapFirst(L);
          if (rects.length) { const ln = lineFor(st, aPts, bPts, 0.12, phiMax); sp = ln.sp || resolve(Math.max(0.12, ln.phi), ln.pivot, aPts, ln.bPts, g); nudge(L, sp, W - m); }
          else sp = resolve(0.5, [W / 2, H / 2], aPts, bPts, g);
        }
        texts.push(() => L.forEach((l) => dishLabel(ctx, l.d, l.x, l.top, l.maxW, l.o || lo, true)));
      }
      const { hf, dl } = fr;
      texts.push(() => {
        microDraw(ctx, mp, m, W - m, yMicro, inkA);
        drawHead(ctx, hf, m, hTop, inkA);
        if (dl.h) dl.draw(m, yDeal);
        if (qrS) qrBlock(ctx, I.qr, W - m - qrS, qrTop, qrS, { caption: 'Menu', family: MONO, fill: inkB, capSize: ms * 0.9 });
        if (foot) footer(ctx, I.phone, I.address, m, W - m - (qrS ? qrS + m * 0.5 : 0), yFoot - ms * 0.2, ms * 0.9, inkB);
      });
    } else {
      // ── screen 16:9 ──
      const yMicro = m + ms, yFoot = H - m;
      const qrS = I.qr ? S * 0.15 : 0;
      const hTop0 = m + ms * 2.7;
      if (n <= 1) {
        // near-vertical split: headline left (A), the deal top right (B), the dish big and low across the line.
        // The deal is laid out first (a big price), then the dish sized so its top stays below the deal.
        const phi = 1.22, img = n ? list[0].img : null;
        const baseY = H - m * 0.85;
        /** the layout with the dish centred at cx: the line through the dish, `when`, the deal, the dish under it, the headline */
        const plan = (cx, pmax) => {
          let R = img ? hero(null, img, cx, baseY, W * 0.47, H * 0.62) : null;
          let line, wl = [], ws = ms, dTop = hTop0, dl = null;
          for (let it = 0; it < 3; it++) {
            const pivot = R ? [R.x + R.w / 2, R.y + R.h * 0.6] : [W * 0.56, H * 0.6];
            line = splitLine(phi, cOf(phi, pivot[0], pivot[1]));
            // `when` in B's top corner: one line when it fits, else two (broken at a '·' or a word)
            wl = []; ws = ms;
            if (I.when) {
              const W1 = W - m - line.bLeft(yMicro - ms, g), fs = (z) => F(z, MONO, 500), T = I.when.toUpperCase();
              const s1 = fitSize(ctx, T, W1, ms, ms * 0.85, fs, 0.2);
              if (tw(ctx, T, fs(s1), 0.2, s1) <= W1) { wl = [T]; ws = s1; }
              else { const fl = fitLines(ctx, T, W1, fs, 0.2, ms, ms * 0.8, 2); wl = fl.lines; ws = fl.size; }
            }
            dTop = hTop0 + (wl.length > 1 ? ms * 1.7 : 0);
            const dLeft = line.bLeft(dTop, g);
            for (let mpz = pmax; mpz >= H * 0.12; mpz *= 0.94) {
              dl = dealBlock(ctx, { kick, line1, price: big, was, maxW: W - m - dLeft, cap, ms, ink: inkB, maxPrice: mpz, incMax: H * 0.046, incLines: 3 });
              if (dTop + dl.h <= H * 0.6) break;
            }
            if (!img) break;
            // the dish: its top stays below the deal wherever the two share a column
            let R2 = hero(null, img, cx, baseY, W * 0.47, H * 0.62);
            if (dl.h && R2.x + R2.w > W - m - dl.w - g) {
              const lim = (baseY - (dTop + dl.h + g * 1.5)) / 0.94;
              R2 = hero(null, img, cx, baseY, W * 0.47, Math.max(H * 0.3, Math.min(H * 0.62, lim)));
            }
            R = R2;
          }
          const roomA = (t, b) => Math.min(line.aRight(t, g), line.aRight(b, g), R && b > R.y - g ? R.x - g : Infinity) - m;
          const hf = fitHead(ctx, head, hTop0, H * 0.66, roomA, { maxSize: H * 0.3, minSize: H * 0.07, cap, maxLines: 3 });
          const score = (R ? Math.log(R.h / H) : 0) + 0.9 * Math.log(hf.size / H) + (dl.ps ? 0.5 * Math.log(dl.ps / H) : 0) - (dl.cut ? 0.6 : 0) - (hf.forced ? 1 : 0);
          return { R, line, wl, ws, dTop, dl, hf, score };
        };
        // the dish a little right of centre; further into A when that gives the deal (or the headline) the room it needs;
        // a slightly smaller price when that buys the dish real height
        const xs = !img ? [0.555] : aspect(img) < 1.1 ? [0.53, 0.5, 0.47] : [0.555, 0.53, 0.5];
        let P = null;
        xs.forEach((k, i) => [0.3, 0.25].forEach((pk, j) => {
          const c = plan(W * k, H * pk); c.score += i || j ? 0 : 0.04;
          if (!P || c.score > P.score) P = c;
        }));
        const { R, wl, ws, dTop, dl, hf } = P;
        sp = P.line;
        if (R) rects = [R];
        const yDeal = dTop + dl.h;
        texts.push(() => {
          const nameW = Math.max(0, sp.aRight(yMicro, g) - m);
          if (I.name) {
            const T = I.name.toUpperCase(), fs = (s) => F(s, MONO, 500), s = fitSize(ctx, T, nameW, ms, ms * 0.8, fs, 0.2);
            tx(ctx, tw(ctx, T, fs(s), 0.2, s) <= nameW ? T : fitLines(ctx, T, nameW, fs, 0.2, s, s, 1).lines[0] || '', m, yMicro, fs(s), inkA, { em: 0.2, size: s });
          }
          wl.forEach((l, i) => tx(ctx, l, W - m, yMicro + i * ms * 1.7, F(ws, MONO, 500), inkB, { em: 0.2, size: ws, align: 'right' }));
          drawHead(ctx, hf, m, hTop0, inkA);
          if (dl.h) dl.draw(W - m - dl.w, yDeal);
          if (qrS) qrBlock(ctx, I.qr, W - m - qrS, yFoot - qrS - ms * 2, qrS, { caption: 'Menu', family: MONO, fill: inkB, capSize: ms * 0.9 });
          // the footer stays in A: left of the dish and of the line
          const footX = Math.min(R ? R.x - g : W * 0.4, sp.aRight(yFoot - ms * 1.2, g), sp.aRight(yFoot + ms * 1.6, g));
          footer(ctx, I.phone, I.address, m, footX, yFoot - ms * 0.2, ms * 0.9, inkA);
        });
      } else {
        // the line-up across the screen: a staircase rising to the right, headline in the top-left pocket (A), the deal in
        // the bottom-right pocket (B), the footer under the first dish
        const mp = microPlan(ctx, I.name, I.when, m, W - m, ms);
        const hTop = hTop0 + (mp.rows.length - 1) * ms * 1.7;
        const nameS = S * 0.036, lpS = S * (big ? 0.056 : 0.07);
        const lo = { nameS, priceS: lpS, ink: inkB, cap, est: nameS * cap + nameS * 1.14 + Math.max(nameS * 0.62, lpS * 0.24) + lpS * cap };
        // the footer keeps to the left 40% (a long address goes under the phone), so it never crowds the deal
        const footR0 = foot ? Math.min(m + footW, W * 0.4) : m;
        const floorAt = (x0) => (foot && x0 < footR0 + g ? yFoot - ms * 0.9 - g * 1.4 : yFoot - g);
        const aPts = mp.ends.map((x, i) => [x, yMicro + i * ms * 1.7 + ms * 0.4]);
        const hasDeal = !!(big || I.includes);
        const dRight = W - m - (qrS ? qrS + m * 0.5 : 0);
        // a short headline keeps at least H × 0.14 (one or two big lines); a long one may go to H × 0.1 so the food stays big
        const hMin = tw(ctx, head, F(H * 0.14, DISPLAY, 800), -0.015, H * 0.14) <= W * 0.9 ? H * 0.14 : H * 0.1;
        /** one candidate layout at dish width dw; strict = a bold diagonal, a big headline and a real deal, or nothing */
        const dealMemo = new Map();
        const attempt = (dw, align, strict) => stair(dw, m, W - m, hTop, floorAt, lo, 0.2, { align, kMax: 0.84, places: [0.5, 1, 0] }, (st) => {
          const L = st.labels, R = st.rects;
          snapFirst(L);
          const ln = lineFor(st, aPts, [[m, yFoot - ms]], strict ? 0.22 : 0.12, 0.75);
          const line = ln.sp || (strict ? null : resolve(Math.max(0.12, ln.phi), ln.pivot, aPts, ln.bPts, g));
          if (!line) return null;
          if (!ln.sp) nudge(L, line, W - m);
          // headline: top-left pocket, above the dishes it shares a height with, above the line
          const roomA = (t, b) => {
            let x = Math.min(line.aRight(t, g), line.aRight(b, g));
            R.forEach((q) => { if (b > q.y - g && t < q.y + q.h) x = Math.min(x, q.x - g); });
            return x - m;
          };
          const hf = fitHead(ctx, head, hTop, H * 0.5, roomA, { maxSize: H * 0.2, minSize: strict ? hMin : H * 0.06, cap, maxLines: 3 });
          if (strict && (hf.forced || hf.size < hMin * 0.999)) return null;
          // deal: the bottom-right pocket, right-aligned, the QR at the far right; never over a label or a dish, always in B
          let dl = { h: 0, w: 0, ps: 0, draw() {} };
          if (hasDeal) {
            const dLeft = Math.max(L.length ? L[0].x + L[0].w + g * 3 : m, foot ? footR0 + g * 2 : m, W * 0.42);
            const boxes = [...R, ...L.map((l) => ({ x: l.x, y: l.top, w: l.w, h: l.h }))];
            const ceilAt = (x0, x1) => Math.max(m, ...boxes.filter((q) => q.x < x1 + g && q.x + q.w > x0 - g).map((q) => q.y + q.h + g * 1.4));
            let ok = null;
            const dW = Math.floor((dRight - dLeft) / 8) * 8;
            for (let mpz = H * 0.2; mpz >= (strict ? H * 0.11 : H * 0.06); mpz *= 0.93) {
              const key = `${dW}|${Math.round(mpz)}`;
              if (!dealMemo.has(key)) dealMemo.set(key, dealBlock(ctx, { kick: '', line1: I.includes, price: big, was, maxW: dW, cap, ms, ink: inkB, maxPrice: mpz, incMax: H * 0.04, incLines: 2 }));
              const d = dealMemo.get(key);
              const y = yFoot - ms * 0.2 - d.h;
              if (y >= ceilAt(dRight - d.w, dRight) && line.d(dRight - d.w, y) < -g * 0.5 && line.d(dRight, y) < -g * 0.5) { ok = d; break; }
              if (!strict) ok = d;
            }
            if (!ok || (strict && ok.cut)) return null;
            dl = ok;
          }
          // big empty patches: under the headline left of the first dish, and right of the last dish above the deal
          const hBot = hTop + hf.h, dealTop = dl.h ? yFoot - ms * 0.2 - dl.h : yFoot - qrS - ms * 2;
          const x0 = Math.min(R[0].x, L[0] ? L[0].x : R[0].x), lastR = R[n - 1].x + R[n - 1].w;
          const dead = (Math.max(0, x0 - g - m) * Math.max(0, yFoot - ms * 1.5 - hBot - g) + Math.max(0, W - m - lastR - g) * Math.max(0, dealTop - g - hTop)) / (W * H);
          // the food first, then the headline, the angle, the deal price and full-size labels; no big holes; includes on one line
          const score = Math.log(dw / W) + 0.9 * Math.log(hf.size / H) + Math.min(line.phi, 0.6) + (dl.ps ? 0.4 * Math.log(dl.ps / H) : 0) + 0.6 * Math.log((L[0] ? L[0].o.nameS : nameS) / nameS) - labelCost(L)
            - 1.2 * dead - 0.12 * Math.max(0, (dl.lines || 1) - 1);
          return { st, L, R, line, hf, dl, score };
        });
        const dwHi = W * (n === 2 ? (hasDeal ? 0.31 : 0.35) : (hasDeal ? 0.26 : 0.3));
        let best = null;
        // the most a dish width can still score (the biggest headline, angle and price): no need to look below the best
        const bound = (dw) => Math.log(dw / W) + 0.9 * Math.log(0.2) + 0.6 + (hasDeal ? 0.4 * Math.log(0.2) : 0);
        for (const align of n === 2 ? [0.5, 0, 1] : [0.5]) {
          for (let dw = dwHi; dw >= W * 0.1; dw *= 0.95) {
            if (best && bound(dw) <= best.score) break;
            const c = attempt(dw, align, true);
            if (c && (!best || c.score > best.score)) best = c;
          }
        }
        for (let dw = W * 0.2; dw >= W * 0.1 && !best; dw *= 0.9) best = attempt(dw, 0.5, false);
        let L = [], hf = fitHead(ctx, head, hTop, H * 0.5, () => W * 0.5, { maxSize: H * 0.2, minSize: H * 0.06, cap, maxLines: 3 }), dl = { h: 0, w: 0, draw() {} };
        if (best) { rects = best.R; L = best.L; sp = best.line; hf = best.hf; dl = best.dl; }
        else sp = resolve(0.3, [W / 2, H / 2], aPts, [[m, yFoot - ms]], g);
        texts.push(() => {
          microDraw(ctx, mp, m, W - m, yMicro, inkA);
          drawHead(ctx, hf, m, hTop, inkA);
          L.forEach((l) => dishLabel(ctx, l.d, l.x, l.top, l.maxW, l.o || lo, true));
          if (dl.h) dl.draw(dRight - dl.w, yFoot - ms * 0.2);
          if (qrS) qrBlock(ctx, I.qr, W - m - qrS, yFoot - qrS - ms * 2, qrS, { caption: 'Menu', family: MONO, fill: inkB, capSize: ms * 0.9 });
          if (foot) footer(ctx, I.phone, I.address, m, footR0, yFoot - ms * 0.2, ms * 0.9, inkB);
        });
      }
    }

    // ── paint: the two fields, one key light, the paper edge, shadows, dishes, then the type ──
    paintSet(ctx, W, H, A, B, sp, rects, list);
    texts.forEach((f) => f());
  },
};
