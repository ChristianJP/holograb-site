// Checker — the moodboard's diner shot: gingham deli paper lying on a saturated studio floor, the dish sitting on the
// paper under one hard key light (crisp contact + cast shadow), a big warm Shrikhand headline on a gentle rise and the
// price on a white deli ticket with a punched hole. The check takes the brand colour; the backdrop is its partner.
// The layout is solved first (memoised per poster, so a gallery thumbnail and its export share one solve), then the
// poster is painted back to front.
import {
  info, pickSwatch, partnerOf, swatch, SWATCHES, contrast, hueDist, dishTone, sweep, floorShadow, contactShadow, drawCut,
  trimmed, mkCanvas, headlineOf, F, tx, tw, fitSize, clip, microRow, qrBlock, priceW, drawPrice, drawWas, cleanPrice, rgba, hex,
} from './sc-kit.js';

const HEAD = 'Shrikhand', PRICE = 'Archivo Black', MONO = 'DM Mono';
const PAPER = '#FBF7F0', TICKET = '#FFFDF8';
const Q = 0.42;          // the paper's foreshortening: the scans' camera height
const TROT = 0.07;       // the ticket's turn
const INC_EM = 0.02;     // tracking of the includes line (Archivo Black caps run wide)

// ───────── copy ─────────
const LOWER = new Set(['a', 'an', 'the', 'and', 'or', 'nor', 'but', 'of', 'with', 'for', 'to', 'in', 'on', 'at', 'by', 'per', 'from', 'via']);
/** Acronyms with a vowel in them, kept as typed (every vowel-less part is taken as one: BBQ, NYC, KFC, XL, BLT). */
const ACRONYM = new Set(['USA', 'UK', 'EU', 'UAE', 'LA', 'OG', 'IPA', 'VIP', 'BOGO', 'AYCE', 'BYO', 'BYOB', 'OMG', 'ASAP', 'DIY', 'TGIF', 'PBJ', 'NYE']);
/** Ordinary words with no a/e/i/o/u: these are title-cased like any other word. */
const NO_VOWEL = new Set(['BY', 'MY', 'TRY', 'FRY', 'DRY', 'WHY', 'SHY', 'SKY', 'SPY', 'CRY', 'FLY', 'PLY', 'PRY', 'SLY', 'WRY', 'SPRY',
  'GYM', 'GYMS', 'MYTH', 'LYNX', 'SYNC', 'HYMN', 'RHYTHM', 'CRYPT', 'NTH', 'MR', 'MRS', 'MS', 'DR', 'ST', 'JR', 'SR', 'HMM', 'SHH', 'PSST', 'BRR', 'TSK']);
const capWord = (p) => p.toLowerCase().replace(/[a-z]/, (c) => c.toUpperCase());
/** One part of an ALL-CAPS word (split on - / '). inner = not its first part (2-for-1). */
function casePart(p, inner) {
  const letters = p.replace(/[^A-Z]/g, '');
  if (!letters || /\d/.test(p)) return p;                                                         // 2FOR1, 5PM stay as typed
  if (ACRONYM.has(letters) || (!/[AEIOU]/.test(letters) && !NO_VOWEL.has(letters))) return p;   // NYC, BBQ, KFC, USA
  if (/^MC[A-Z]{2}/.test(p)) return 'Mc' + capWord(p.slice(2));                                   // McFlurry
  if (inner && LOWER.has(letters.toLowerCase())) return p.toLowerCase();                          // 2-for-1
  return capWord(p);
}
/** Shrikhand wants a warm Title Case: an ALL-CAPS headline becomes 'Hot Wings' (acronyms kept: 'NYC Slice', 'KFC-Style',
 *  "Cake O'Clock"); mixed case stays as the owner typed it. */
function dinerCase(s) {
  const t = String(s || '').trim();
  if (!t || /[a-z]/.test(t)) return t;
  const parts = t.split(/(\s+)/);
  let last = -1; parts.forEach((w, i) => { if (/\S/.test(w)) last = i; });
  let first = true;
  return parts.map((w, i) => {
    if (!/\S/.test(w)) return w;
    const edge = first || i === last; first = false;
    if (!edge && /^[A-Z]+$/.test(w) && LOWER.has(w.toLowerCase())) return w.toLowerCase();       // Fish and Chips
    const segs = w.split(/([-/'’])/);
    return segs.map((p, j) => {
      if (j % 2) return p;                                                                        // the separator itself
      if (j && /['’]/.test(segs[j - 1])) return /^O$/.test(segs[j - 2] || '') ? capWord(p) : p.toLowerCase();   // O'Clock, Burger's
      return casePart(p, j > 0);
    }).join('');
  }).join('');
}

// ───────── type metrics ─────────
const metCache = new Map();
/** Cap height and descender of a family as fractions of its size. */
function metrics(ctx, family) {
  if (metCache.has(family)) return metCache.get(family);
  ctx.save(); ctx.font = F(100, family, 400);
  const a = ctx.measureText('H'), d = ctx.measureText('gjpqy');
  ctx.restore();
  const v = { cap: (a.actualBoundingBoxAscent || 72) / 100, desc: (d.actualBoundingBoxDescent || 22) / 100 };
  if (typeof document === 'undefined' || document.fonts.check(F(100, family, 400))) metCache.set(family, v);
  return v;
}
const fontsReady = () => typeof document === 'undefined' || !document.fonts || [HEAD, PRICE, MONO].every((f) => document.fonts.check(F(100, f, 400)));

// ───────── colour ─────────
function mixHex(a, b, t) {
  const A = hex(a) || [0, 0, 0], B = hex(b) || [0, 0, 0];
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
/** The check takes the brand colour; the backdrop is its partner (red check → marigold, or cobalt when the dish is golden). */
function colours(data, img) {
  const chk = pickSwatch(data, { prefer: ['tomato', 'cobalt', 'grass', 'tangerine', 'marigold', 'mint'] });
  const tone = img ? dishTone(img) : null;
  const melts = (k) => !!(tone && tone.s > 0.42 && hueDist(SWATCHES[k].hue, tone.h) < 18);
  let bd;
  if (chk.key === 'tomato' || chk.key === 'cherry') bd = swatch(melts('marigold') ? 'cobalt' : 'marigold');
  else { bd = partnerOf(chk); if (melts(bd.key)) bd = partnerOf(chk, { avoid: [bd.key] }); }
  // the check has to read on cream paper: pale swatches print a touch deeper
  const checkCol = contrast(chk.bg, PAPER) < 2.2 ? mixHex(chk.bg, chk.deep, 0.3) : chk.bg;
  // the price prints in the check colour, else the backdrop colour, else a deep tone — whichever reads on white
  const priceInk = [chk.bg, bd.bg, chk.deep].find((c) => contrast(c, TICKET) >= 3) || '#141210';
  return { chk, bd, checkCol, priceInk };
}

// ───────── geometry ─────────
/** True when (x, y) lies inside the convex polygon (either winding). */
function inside(poly, x, y) {
  let sign = 0;
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i], b = poly[(i + 1) % poly.length], c = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
    if (c !== 0) { if (sign && Math.sign(c) !== sign) return false; sign = Math.sign(c); }
  }
  return true;
}
/** Distance from (x, y) to the polygon's outline. */
function distTo(poly, x, y) {
  let best = Infinity;
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i], b = poly[(i + 1) % poly.length], dx = b[0] - a[0], dy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy));
  }
  return best;
}
/** Lowest y of a convex polygon over the columns a…b (−Infinity if it doesn't reach them). */
function lowestOver(poly, a, b) {
  let best = -Infinity;
  for (const p of poly) if (p[0] >= a && p[0] <= b) best = Math.max(best, p[1]);
  for (let i = 0; i < poly.length; i += 1) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    if (p[0] === q[0]) continue;
    for (const X of [a, b]) if ((X - p[0]) * (X - q[0]) <= 0) best = Math.max(best, p[1] + (q[1] - p[1]) * (X - p[0]) / (q[0] - p[0]));
  }
  return best;
}
/** Highest y of a convex polygon over the columns a…b (Infinity if it doesn't reach them). */
function highestOver(poly, a, b) {
  let best = Infinity;
  for (const p of poly) if (p[0] >= a && p[0] <= b) best = Math.min(best, p[1]);
  for (let i = 0; i < poly.length; i += 1) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    if (p[0] === q[0]) continue;
    for (const X of [a, b]) if ((X - p[0]) * (X - q[0]) <= 0) best = Math.min(best, p[1] + (q[1] - p[1]) * (X - p[0]) / (q[0] - p[0]));
  }
  return best;
}
/** Axis-aligned box of a w × h rect centred at (cx, cy) and rotated rot. */
function rotBox(cx, cy, w, h, rot) {
  const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot));
  const bw = w * c + h * s, bh = w * s + h * c;
  return { x0: cx - bw / 2, y0: cy - bh / 2, x1: cx + bw / 2, y1: cy + bh / 2, bw, bh };
}

// ───────── the paper ─────────
/** Where the corners of a pw × ph sheet, turned rot on the floor and foreshortened by q, land around its centre. */
function paperGeom(pw, ph, rot, q) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const x = a * pw / 2, y = b * ph / 2; return [x * c - y * s, (x * s + y * c) * q]; });
  return { pts, x0: Math.min(...pts.map((p) => p[0])), x1: Math.max(...pts.map((p) => p[0])), y0: Math.min(...pts.map((p) => p[1])), y1: Math.max(...pts.map((p) => p[1])) };
}
/**
 * Gingham deli paper lying on the studio floor: a sheet pw × ph (floor units) turned `rot` on the floor and seen from
 * the camera's height (foreshortened by q), unfolded from quarters. (cx, cy) = its centre on the poster.
 * light = +1 key light from the left.
 */
function deliPaper(ctx, cx, cy, pw, ph, { rot, q, color, S, light = 1, alpha = 0.6 }) {
  const col = hex(color) || [215, 38, 30];
  const cell = Math.max(3, Math.min(pw, ph) / 22);
  // a hair of hard shadow where the paper's edge lifts off the floor (falls away from the key light)
  ctx.save();
  ctx.translate(cx + light * S * 0.007, cy - S * 0.0015); ctx.scale(1, q); ctx.rotate(rot);
  ctx.fillStyle = 'rgba(0,0,0,0.17)'; ctx.fillRect(-pw / 2, -ph / 2, pw, ph);
  ctx.restore();
  ctx.save();
  ctx.translate(cx, cy); ctx.scale(1, q); ctx.rotate(rot);
  ctx.beginPath(); ctx.rect(-pw / 2, -ph / 2, pw, ph); ctx.clip();
  ctx.fillStyle = PAPER; ctx.fillRect(-pw / 2, -ph / 2, pw, ph);
  ctx.fillStyle = rgba(col, alpha);
  const n = Math.ceil(pw / cell / 2) + 1, k = Math.ceil(ph / cell / 2) + 1;
  for (let i = -n; i <= n; i += 1) if ((i & 1) === 0) ctx.fillRect(i * cell - cell / 2, -ph / 2, cell, ph);
  for (let j = -k; j <= k; j += 1) if ((j & 1) === 0) ctx.fillRect(-pw / 2, j * cell - cell / 2, pw, cell);
  // unfolded from quarters: each panel tilts a little toward or away from the key light, creases between them
  const lx = -light, ly = -1 / q, lr = Math.hypot(lx, ly);   // toward the key light (upper-left of the poster), in floor units
  const ldx = (lx * Math.cos(rot) + ly * Math.sin(rot)) / lr, ldy = (-lx * Math.sin(rot) + ly * Math.cos(rot)) / lr;
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const d = (sx * ldx + sy * ldy) / Math.SQRT2;          // −1 … 1: how much this panel faces the light
    ctx.fillStyle = d > 0 ? `rgba(255,255,255,${0.09 * d})` : `rgba(0,0,0,${-0.06 * d})`;
    ctx.fillRect(sx < 0 ? -pw / 2 : 0, sy < 0 ? -ph / 2 : 0, pw / 2, ph / 2);
  }
  const cw = Math.min(pw, ph) * 0.012;
  for (const vert of [true, false]) {
    const g = vert ? ctx.createLinearGradient(-cw, 0, cw, 0) : ctx.createLinearGradient(0, -cw, 0, cw);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.42, 'rgba(255,255,255,0.22)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.10)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    if (vert) ctx.fillRect(-cw, -ph / 2, cw * 2, ph); else ctx.fillRect(-pw / 2, -cw, pw, cw * 2);
  }
  ctx.restore();
}

// ───────── the ticket ─────────
const PO = { family: PRICE, weight: 400, sym: 0.48, pence: 0.44 };
/** Ticket geometry for a price at font size ps (scaled down if the ticket would come out wider than maxW). */
function ticketLayout(ctx, price, was, ps, S, maxW = Infinity) {
  let T = ticketAt(ctx, price, was, ps, S);
  for (let i = 0; i < 3 && T.tw > maxW; i += 1) T = ticketAt(ctx, price, was, T.ps * (maxW / T.tw) * 0.995, S);
  return T;
}
/** The body holds the price (the struck was-price above it) with equal air each side; the stub left of the tear holds the hole. */
function ticketAt(ctx, price, was, ps, S) {
  const pw = priceW(ctx, price, ps, PO);
  const asc = ps * metrics(ctx, PRICE).cap;
  const wasS = was ? Math.max(ps * 0.19, S * 0.024) : 0;
  const ww = was ? tw(ctx, cleanPrice(was), F(wasS, MONO, 400), 0.04, wasS) : 0;
  const padY = asc * 0.4, wasH = was ? wasS * 1.7 : 0;
  const th = padY * 2 + wasH + asc;
  const hz = th * 0.36, pad = asc * 0.4, body = Math.max(pw, ww);
  return { ps, pw, asc, wasS, padY, wasH, th, hz, pad, body, tw: hz + pad * 2 + body };
}
/** Path of the ticket (rounded rect) with its punched hole as a second sub-path — fill with 'evenodd'. */
function ticketPath(ctx, T) {
  const w = T.tw, h = T.th, r = h * 0.11, x = -w / 2, y = -h / 2;
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  const hx = x + T.hz * 0.5, hr = h * 0.075;
  ctx.moveTo(hx + hr, 0); ctx.arc(hx, 0, hr, 0, Math.PI * 2); ctx.closePath();
}
function drawTicket(ctx, T, price, was, cx, cy, rot, { ink, S, light = 1 }) {
  ctx.save(); ctx.translate(cx + light * S * 0.011, cy + S * 0.013); ctx.rotate(rot);
  ticketPath(ctx, T); ctx.fillStyle = 'rgba(0,0,0,0.24)'; ctx.fill('evenodd'); ctx.restore();
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot);
  ticketPath(ctx, T); ctx.fillStyle = TICKET; ctx.fill('evenodd');
  // the stub: a dotted tear line beside the hole
  const sx = -T.tw / 2 + T.hz, dot = T.th * 0.018;
  ctx.fillStyle = rgba(hex(ink) || [0, 0, 0], 0.32);
  for (let y = -T.th / 2 + T.th * 0.14; y <= T.th / 2 - T.th * 0.14; y += dot * 3.2) { ctx.beginPath(); ctx.arc(sx, y, dot, 0, Math.PI * 2); ctx.fill(); }
  // the price (and the was-price over it) centred in the body, the same air from the tear line as from the far edge
  const mid = sx + T.pad + T.body / 2;
  let y = -T.th / 2 + T.padY;
  if (was) { drawWas(ctx, was, mid, y + T.wasS * 0.74, T.wasS, { family: MONO, weight: 400, fill: ink, align: 'center', alpha: 0.85, em: 0.04 }); y += T.wasH; }
  drawPrice(ctx, price, mid, y + T.asc, T.ps, { ...PO, fill: ink, align: 'center' });
  ctx.restore();
}

// ───────── the headline ─────────
/**
 * Fit the headline with balanced line breaks (the widest line as short as possible), as big as fits maxW × maxH in
 * up to maxLines lines. slope = the rise's sideways shift per unit of depth (each lower line reaches further right).
 * Returns { lines, size, lh }.
 */
function fitHead(ctx, text, maxW, maxH, { maxSize, minSize, lh = 1, maxLines = 3, slope = 0, cap = 0.75 }) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  if (!words.length) return { lines: [''], size: minSize, lh };
  const f100 = F(100, HEAD, 400), ww = words.map((w) => tw(ctx, w, f100, 0, 100) / 100);
  const sp = Math.max(0, (tw(ctx, 'H H', f100, 0, 100) - tw(ctx, 'HH', f100, 0, 100)) / 100);
  const width = (i, j) => { let v = sp * (j - i - 1); for (let k = i; k < j; k += 1) v += ww[k]; return v; };
  const reach = (b) => Math.max(...b.map(([a, z], i) => width(a, z) + slope * (i * lh + cap)));
  const N = words.length, best = [];
  for (let n = 1; n <= Math.min(maxLines, N); n += 1) {
    // every way to cut the words into n lines (n ≤ 3 keeps this tiny); keep the one with the shortest widest line
    let pick = null;
    const cut = (start, left, acc) => {
      if (left === 1) { const b = [...acc, [start, N]], wmax = reach(b); if (!pick || wmax < pick.wmax - 1e-6) pick = { b, wmax }; return; }
      for (let e = start + 1; e <= N - left + 1; e += 1) cut(e, left - 1, [...acc, [start, e]]);
    };
    cut(0, n, []);
    best.push({ lines: pick.b.map(([a, z]) => words.slice(a, z).join(' ')), wmax: pick.wmax, n });
  }
  for (let size = maxSize; size >= minSize; size *= 0.97) {
    for (const p of best) if (p.wmax * size <= maxW && (p.n - 1) * size * lh + size * 0.8 <= maxH) return { lines: p.lines, size, lh };
  }
  const p = best[best.length - 1];
  return { lines: p.lines, size: Math.min(minSize, maxW / Math.max(0.01, p.wmax)), lh };
}
/**
 * The includes line in caps: one line if it fits at ≥ 80% of size; else two lines broken between items (· , + | •),
 * failing that between words; else the leading items that fit. Never cut mid-word. Returns { lines, size }.
 */
function fitIncludes(ctx, text, maxW, size, minSize) {
  const t = String(text || '').toUpperCase().replace(/\s+/g, ' ').trim();
  if (!t || maxW <= 0) return { lines: [], size: 0 };
  const w1 = (s) => tw(ctx, s, F(100, PRICE, 400), INC_EM, 100) / 100;   // width at size 1
  const words = (s) => s.split(' ').filter(Boolean);
  const items = [];
  t.split(/(\s*[·•|+,]\s*)/).forEach((p, i, a) => {
    if (i % 2) return;
    const s = p.trim(); if (!s) return;
    const sep = i ? a[i - 1].trim() : '';
    items.push({ s, sep: sep === ',' ? ', ' : ` ${sep || '·'} ` });
  });
  const join = (L) => L.map((it, i) => (i ? it.sep : '') + it.s).join('');
  /** The best two-line split of tokens (the widest line as short as possible), at the biggest size that fits, or null. */
  const two = (toks, glue) => {
    let pick = null;
    for (let c = 1; c < toks.length; c += 1) {
      const a = glue(toks.slice(0, c)), b = glue(toks.slice(c)), wm = Math.max(w1(a), w1(b));
      if (!pick || wm < pick.wm) pick = { lines: [a, b], wm };
    }
    if (!pick) return null;
    const z = Math.min(size, maxW / pick.wm);
    return z >= minSize ? { lines: pick.lines, size: z } : null;
  };
  const attempt = (L) => {
    const s = join(L), w = w1(s);
    if (w * size * 0.8 <= maxW) return { lines: [s], size: Math.min(size, maxW / w) };
    return (L.length > 1 && two(L, join)) || two(words(s), (ws) => ws.join(' '));
  };
  for (let n = items.length; n >= 1; n -= 1) { const r = attempt(items.slice(0, n)); if (r) return r; }
  // one very long item: two lines of words at the smallest size, the second ending on a whole word
  const out = []; let cur = '';
  for (const w of words(t)) { const nx = cur ? `${cur} ${w}` : w; if (!cur || w1(nx) * minSize <= maxW) cur = nx; else { out.push(cur); cur = w; } }
  if (cur) out.push(cur);
  if (out.length > 2) {
    const l2 = out[1].split(' ');
    while (l2.length > 1 && w1(l2.join(' ') + '…') * minSize > maxW) l2.pop();
    out.splice(1, out.length - 1, l2.join(' ') + '…');
  }
  return { lines: out, size: Math.min(minSize, maxW / Math.max(...out.map(w1))) };
}
/** Height the top micro row will take: one line, or two when the right-hand text has to drop under (as microRow does). */
function microRowH(ctx, left, right, x0, x1, size, em) {
  const L = String(left || '').toUpperCase(), Rt = String(right || '').toUpperCase();
  if (!Rt) return size;
  const fl = (z) => F(z, MONO, 400), full = x1 - x0;
  const ls = fitSize(ctx, L, full, size, size * 0.7, fl, em), lt = clip(ctx, L, full, fl(ls), em, ls);
  const lw = lt ? tw(ctx, lt, fl(ls), em, ls) : 0, avail = full - lw - (lw ? size * 2.5 : 0);
  const rs = fitSize(ctx, Rt, avail, size, size * 0.8, fl, em);
  return tw(ctx, Rt, fl(rs), em, rs) <= avail ? size : size * 2.7;
}
/**
 * The headline (+ the includes lines) fitted to maxW × maxH and set on a gentle rise (ang < 0 rises to the right), its
 * rotated bounds starting at (x, y) and never reaching past x + maxW. maxH2 > maxH lets a 1–2 line headline grow taller
 * (posters). Returns { box, draw(ctx, ink), hitsFood, bottomOver(x0, x1), lineBoxes } — bottomOver follows each line's
 * own extent, so a ticket can tuck in under the end of a short line. Holds no ctx (the layout is memoised).
 */
function headBlock(ctx, head, inc, x, y, maxW, maxH, { ang = -0.05, maxSize, minSize, incSize, maxLines = 3, maxH2 = 0 }) {
  const sinA = Math.sin(ang), cosA = Math.cos(ang), slope = Math.abs(sinA), M = metrics(ctx, HEAD);
  const incFont = (z) => F(z, PRICE, 400);
  /** A line's ink from its origin: Shrikhand leans, so its last letter overhangs the advance width. */
  const inkX = (l, fnt, em, size) => {
    ctx.save(); ctx.font = fnt; const mm = ctx.measureText(l); ctx.restore();
    return [-Math.max(0, mm.actualBoundingBoxLeft || 0), Math.max(tw(ctx, l, fnt, em, size), mm.actualBoundingBoxRight || 0)];
  };
  const rotP = ([px, py]) => [px * cosA - py * sinA, px * sinA + py * cosA];
  const build = (budget) => {
    const rise = budget * slope, o = { maxSize, minSize, lh: 1.02, slope, cap: M.cap };
    let hf = fitHead(ctx, head, budget * 0.98, Math.max(minSize, maxH - rise), { ...o, maxLines });
    if (maxH2 > maxH) {
      const h2 = fitHead(ctx, head, budget * 0.98, Math.max(minSize, maxH2 - rise), { ...o, maxLines: Math.min(2, maxLines) });
      if (h2.size > hf.size * 1.01) hf = h2;
    }
    const hfont = F(hf.size, HEAD, 400);
    const rects = hf.lines.map((l, i) => {
      const b = i * hf.size * hf.lh, d = /[gjpqy,]/.test(l) ? M.desc * hf.size : hf.size * 0.04, [x0, x1] = inkX(l, hfont, 0, hf.size);
      return [x0, b - M.cap * hf.size * 1.04, x1, b + d];
    });
    const nH = rects.length, lastB = (hf.lines.length - 1) * hf.size * hf.lh, lastD = rects[nH - 1][3] - lastB;
    let fi = { lines: [], size: 0 }, incY = 0, incLH = 0;
    if (inc) {
      // the rise pushes the lower lines right: fit the includes to the width left at their depth
      const y0 = lastB + Math.max(lastD, hf.size * 0.12);
      const room = budget - slope * (y0 + incSize * 2.9 + M.cap * hf.size) - hf.size * 0.03;
      fi = fitIncludes(ctx, inc, room, incSize, incSize * 0.62);
      incY = y0 + fi.size * 1.45; incLH = fi.size * 1.32;
      fi.lines.forEach((l, j) => {
        const [i0, i1] = inkX(l, incFont(fi.size), INC_EM, fi.size), b = incY + j * incLH;
        rects.push([hf.size * 0.03 + i0, b - fi.size * 0.8, hf.size * 0.03 + i1, b + fi.size * 0.1]);
      });
    }
    const polys = rects.map(([a, b, c, d]) => [[a, b], [c, b], [c, d], [a, d]].map(rotP));
    const xs = polys.flat().map((p) => p[0]), ys = polys.flat().map((p) => p[1]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys);
    return { hf, hfont, rects, polys, fi, incY, incLH, x0, y0, w: Math.max(...xs) - x0, h: Math.max(...ys) - y0 };
  };
  let budget = maxW, B = build(budget);
  for (let i = 0; i < 4 && B.w > maxW + 0.5; i += 1) { budget -= B.w - maxW + 0.5; B = build(budget); }
  const { hf, hfont, rects, polys, fi, incY, incLH } = B;
  const ox = x - B.x0, oy = y - B.y0;
  polys.forEach((P) => P.forEach((p) => { p[0] += ox; p[1] += oy; }));
  const box = { x0: x, y0: y, x1: x + B.w, y1: y + B.h };
  return {
    hf, box, size: hf.size, inc: fi,
    /** True when any food in mask M comes within pad of a line of the headline block. */
    hitsFood(M, pad) {
      if (!M.raw) return false;
      for (let i = 0; i < rects.length; i += 1) {
        const P = polys[i], [a, b, c, d] = rects[i];
        const X0 = Math.max(0, Math.floor((Math.min(...P.map((p) => p[0])) - pad) * M.k)), X1 = Math.min(M.mw - 1, Math.ceil((Math.max(...P.map((p) => p[0])) + pad) * M.k));
        const Y0 = Math.max(0, Math.floor((Math.min(...P.map((p) => p[1])) - pad) * M.k)), Y1 = Math.min(M.mh - 1, Math.ceil((Math.max(...P.map((p) => p[1])) + pad) * M.k));
        for (let yy = Y0; yy <= Y1; yy += 1) for (let xx = X0; xx <= X1; xx += 1) {
          if (!M.raw[yy * M.mw + xx]) continue;
          const px = (xx + 0.5) / M.k - ox, py = (yy + 0.5) / M.k - oy;
          const lx = px * cosA + py * sinA, ly = -px * sinA + py * cosA;
          if (lx >= a - pad && lx <= c + pad && ly >= b - pad && ly <= d + pad) return true;
        }
      }
      return false;
    },
    bottomOver(a, b) { let best = -Infinity; for (const P of polys) best = Math.max(best, lowestOver(P, a, b)); return best === -Infinity ? y - hf.size * 0.2 : best; },
    /** Each line's columns and its lowest point (the paper must stay below them). */
    lineBoxes: () => polys.map((P) => ({ x0: Math.min(...P.map((p) => p[0])), x1: Math.max(...P.map((p) => p[0])), y1: Math.max(...P.map((p) => p[1])) })),
    draw(g, ink) {
      g.save(); g.translate(ox, oy); g.rotate(ang);
      hf.lines.forEach((l, i) => tx(g, l, 0, i * hf.size * hf.lh, hfont, ink, { size: hf.size }));
      fi.lines.forEach((l, j) => tx(g, l, hf.size * 0.03, incY + j * incLH, incFont(fi.size), ink, { em: INC_EM, size: fi.size, alpha: 0.9 }));
      g.restore();
    },
  };
}

// ───────── dishes ─────────
/** Rect of a dish standing with its base at (cx, baseY), as big as fits maxW × maxH. */
function dishAt(img, cx, baseY, maxW, maxH, base = 0.94) {
  const t = trimmed(img); if (!t) return null;
  const s = Math.min(maxW / t.width, maxH / t.height), w = t.width * s, h = t.height * s;
  return { x: cx - w / 2, y: baseY - h * base, w, h };
}
/**
 * One or two dishes standing on the paper, the pair centred on cx with the hero's base at baseY. Two: the second
 * stands a step further back (depth) and to one side (side −1 left, +1 right), smaller, the hero overlapping it a
 * little. Returns the list back to front (hero last).
 */
function arrange(imgs, cx, baseY, maxW, maxH, depth = 0.2, side = -1) {
  if (!imgs.length) return [];
  if (imgs.length < 2) return [{ img: imgs[0], r: dishAt(imgs[0], cx, baseY, maxW, maxH) }];
  const r1 = dishAt(imgs[0], 0, baseY, maxW, maxH);
  const t2 = trimmed(imgs[1]), a2 = t2.width / t2.height;
  const w2 = Math.min(r1.w * 0.86, Math.sqrt(0.44 * r1.w * r1.h * a2)), h2 = w2 / a2;
  const b2 = baseY - Math.min(r1.h, r1.w * 0.6) * depth;
  const span = r1.w + w2 * 0.74;                 // the pair, overlapping
  const x1 = cx - side * (span / 2 - r1.w / 2), x2 = x1 + side * (r1.w / 2 + w2 * 0.24);
  return [{ img: imgs[1], r: dishAt(imgs[1], x2, b2, w2, h2) }, { img: imgs[0], r: dishAt(imgs[0], x1, baseY, maxW, maxH) }];
}
const bounds = (list) => ({ x0: Math.min(...list.map((d) => d.r.x)), y0: Math.min(...list.map((d) => d.r.y)), x1: Math.max(...list.map((d) => d.r.x + d.r.w)), y1: Math.max(...list.map((d) => d.r.y + d.r.h)) });
/** Shadows first (all of them, on the paper), then the dishes back to front. */
function drawDishes(ctx, list, light) {
  for (const d of list) floorShadow(ctx, d.img, d.r, { dir: light, length: 0.9, squash: 0.3, color: 'rgba(0,0,0,0.36)', base: 0.94, soft: 0.006, fade: 0.45 });
  for (const d of list) contactShadow(ctx, d.r, { base: 0.94, spread: 0.88, flat: 0.075, color: 'rgba(0,0,0,0.42)' });
  for (const d of list) drawCut(ctx, d.img, d.r);
}
const gridCache = new WeakMap();
/** A dish's silhouette as a small 0/1 grid (≤ 128 cells on its long side), read once per cut-out (null if unreadable). */
function alphaGrid(img) {
  const t = trimmed(img); if (!t) return null;
  if (gridCache.has(t)) return gridCache.get(t);
  let g = null;
  try {
    const s = 128 / Math.max(t.width, t.height), w = Math.max(1, Math.round(t.width * s)), h = Math.max(1, Math.round(t.height * s));
    const c = mkCanvas(w, h), x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(t, 0, 0, w, h);
    const a = x.getImageData(0, 0, w, h).data, d = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i += 1) d[i] = a[i * 4 + 3] > 40 ? 1 : 0;
    // the widest points of its lower half (a plate's or board's rim, a glass's coaster), as fractions of its box
    let lx = w, ly = 0, rx = -1, ry = 0;
    for (let y = Math.floor(h * 0.45); y < h; y += 1) {
      for (let x = 0; x < w; x += 1) if (d[y * w + x]) { if (x < lx) { lx = x; ly = y; } break; }
      for (let x = w - 1; x >= 0; x -= 1) if (d[y * w + x]) { if (x > rx) { rx = x; ry = y; } break; }
    }
    g = { w, h, d, side: rx >= lx ? { l: [(lx + 0.5) / w, (ly + 0.5) / h], r: [(rx + 0.5) / w, (ry + 0.5) / h] } : null };
  } catch (e) { g = null; }   // tainted or empty: the layout just can't see this dish's shape
  gridCache.set(t, g);
  return g;
}
/**
 * Low-res mask of where the food is (110 cells on the short side, stamped from each dish's cached grid — no canvas work
 * per candidate): solid = the dishes, raw = grown two cells each way (~2% of the short side, so the ticket keeps some
 * air; a separable max filter), sat = raw as a summed-area table, so the share of any box over the food costs four lookups.
 */
function foodMask(list, W, H) {
  const k = 110 / Math.min(W, H), mw = Math.max(1, Math.round(W * k)), mh = Math.max(1, Math.round(H * k));
  let sat = null, raw = null, solid = null;
  try {
    const grids = list.map((d) => (d.r ? alphaGrid(d.img) : null));
    if (grids.some(Boolean)) {
      const n = mw * mh;
      solid = new Uint8Array(n);
      list.forEach((d, i) => {
        const g = grids[i]; if (!g) return;
        const X0 = Math.max(0, Math.floor(d.r.x * k)), X1 = Math.min(mw, Math.ceil((d.r.x + d.r.w) * k));
        const Y0 = Math.max(0, Math.floor(d.r.y * k)), Y1 = Math.min(mh, Math.ceil((d.r.y + d.r.h) * k));
        const sx = g.w / (d.r.w * k), sy = g.h / (d.r.h * k), ox = d.r.x * k, oy = d.r.y * k;
        for (let y = Y0; y < Y1; y += 1) {
          const gy = Math.floor((y + 0.5 - oy) * sy); if (gy < 0 || gy >= g.h) continue;
          const gr = gy * g.w, o = y * mw;
          for (let x = X0; x < X1; x += 1) {
            const gx = Math.floor((x + 0.5 - ox) * sx);
            if (gx >= 0 && gx < g.w && g.d[gr + gx]) solid[o + x] = 1;
          }
        }
      });
      const row = new Uint8Array(n);
      for (let y = 0; y < mh; y += 1) {
        const o = y * mw;
        for (let x = 0; x < mw; x += 1) row[o + x] = solid[o + Math.max(0, x - 2)] | solid[o + Math.max(0, x - 1)] | solid[o + x] | solid[o + Math.min(mw - 1, x + 1)] | solid[o + Math.min(mw - 1, x + 2)];
      }
      raw = new Uint8Array(n); sat = new Float64Array((mw + 1) * (mh + 1));
      for (let y = 0; y < mh; y += 1) {
        const y0 = Math.max(0, y - 2) * mw, y1 = Math.max(0, y - 1) * mw, y3 = Math.min(mh - 1, y + 1) * mw, y4 = Math.min(mh - 1, y + 2) * mw, o = y * mw;
        let acc = 0;
        for (let x = 0; x < mw; x += 1) {
          const v = row[y0 + x] | row[y1 + x] | row[o + x] | row[y3 + x] | row[y4 + x];
          raw[o + x] = v; acc += v;
          sat[(y + 1) * (mw + 1) + x + 1] = sat[y * (mw + 1) + x + 1] + acc;
        }
      }
    }
  } catch (e) { sat = null; raw = null; solid = null; }
  return { k, mw, mh, sat, raw, solid };
}
/** Share of the (axis-aligned bounds of the) rotated rect centred at cx, cy that lies over food. */
function overFood(M, cx, cy, w, h, rot) {
  if (!M.sat) return 0;
  const B = rotBox(cx, cy, w, h, rot);
  const x0 = Math.max(0, Math.min(M.mw, Math.round(B.x0 * M.k))), x1 = Math.max(0, Math.min(M.mw, Math.round(B.x1 * M.k)));
  const y0 = Math.max(0, Math.min(M.mh, Math.round(B.y0 * M.k))), y1 = Math.max(0, Math.min(M.mh, Math.round(B.y1 * M.k)));
  const area = (B.x1 - B.x0) * (B.y1 - B.y0) * M.k * M.k;
  if (x1 <= x0 || y1 <= y0 || area <= 0) return 0;
  const R = M.mw + 1, hit = M.sat[y1 * R + x1] - M.sat[y0 * R + x1] - M.sat[y1 * R + x0] + M.sat[y0 * R + x0];
  return Math.min(1, hit / area);
}
/**
 * Where the ticket goes: inside `area`, clear of the headline and the `keep` boxes, the spot nearest the anchor that
 * keeps (almost) off the food. Returns { cx, cy, f } (f = share of the ticket over food) or null when nothing fits.
 */
function placeTicket(M, T, rot, area, anchor, HB, S, keep = [], sv = null) {
  const B = rotBox(0, 0, T.tw, T.th, rot), step = S * 0.016, pad = S * 0.03;
  let best = null;
  for (let cx = area.x1 - B.bw / 2; cx >= area.x0 + B.bw / 2 - 0.01; cx -= step) {
    const under = HB ? HB.bottomOver(cx - B.bw / 2 - pad, cx + B.bw / 2 + pad) + pad : -Infinity;   // air all round the words
    for (let cy = Math.max(area.y0, under) + B.bh / 2; cy <= area.y1 - B.bh / 2 + 0.01; cy += step) {
      if (keep.some((k) => cx + B.bw / 2 > k.x0 && cx - B.bw / 2 < k.x1 && cy + B.bh / 2 > k.y0 && cy - B.bh / 2 < k.y1)) continue;
      const f = overFood(M, cx, cy, T.tw, T.th, rot);
      const score = Math.max(0, f - 0.002) * 60 + Math.hypot(cx - anchor.x, cy - anchor.y) / S;
      if (best && score >= best.score) continue;
      if (sv && kisses(ticketPoly(T, cx, cy, rot), sv, S * 0.025)) continue;
      best = { cx, cy, f, score };
    }
  }
  return best;
}

// ───────── the scene ─────────
/** How far down the paper's centre can sit (centred at pcx) before the sheet runs into one of the zones. */
function paperRoom(G, pcx, zones) {
  const poly = G.pts.map(([x, y]) => [x + pcx, y]);
  let lim = Infinity;
  for (const z of zones) { const lo = lowestOver(poly, z.x0, z.x1); if (lo > -Infinity) lim = Math.min(lim, z.yMax - lo); }
  return lim;
}
// The sheet sits under the whole group: centred (dx, −lift) from the hero's base on the midpoint of the dishes' bases,
// a touch in front of it (6% of its depth); where the room is tight the dishes stand further forward on it (u = 1: the
// sheet's centre 16% of its depth behind their bases), so less of it has to fit between the dish and the footer.
const depthOf = (G, u = 0) => (G.y1 - G.y0) * (0.06 - 0.22 * u);
/** Base y of the hero when a sheet of side pw just reaches the zones. */
const baseFor = (pw, px, zones, rot, lift = 0, u = 0) => { const G = paperGeom(pw, pw, rot, Q); return paperRoom(G, px, zones) - depthOf(G, u) + lift; };
/** True when the sheet keeps its far corners below every headline line (by pad). */
function clearOfWords(pw, px, baseY, rot, lines, pad, lift = 0, u = 0) {
  if (!lines || !lines.length) return true;
  const G = paperGeom(pw, pw, rot, Q), pcy = baseY - lift + depthOf(G, u), poly = G.pts.map(([x, y]) => [x + px, y + pcy]);
  return lines.every((L) => { const hi = highestOver(poly, L.x0 - pad, L.x1 + pad); return hi === Infinity || hi >= L.y1 + pad; });
}
/** The biggest sheet ≤ pwMax that still clears the footer zones and the words with the hero's base at baseY (0 if none). */
function fitPaper(baseY, px, zones, pwMin, pwMax, rot, lines = null, pad = 0, lift = 0, u = 0) {
  const ok = (pw) => baseFor(pw, px, zones, rot, lift, u) >= baseY && clearOfWords(pw, px, baseY, rot, lines, pad, lift, u);
  if (ok(pwMax)) return pwMax;
  if (!ok(pwMin)) return 0;
  let a = pwMin, b = pwMax;
  for (let i = 0; i < 14; i += 1) { const c = (a + b) / 2; if (ok(c)) a = c; else b = c; }
  return a;
}
/** Where a dish stands: the middle of its base. */
const baseOf = (d) => [d.r.x + d.r.w / 2, d.r.y + d.r.h * 0.94];
/** The midpoint of the dishes' bases relative to the hero's base (cx, baseY): { dx, lift }. */
function anchorOf(list, cx, baseY) {
  if (list.length < 2) return { dx: 0, lift: 0 };
  const b = list.map(baseOf), mx = b.reduce((a, p) => a + p[0], 0) / b.length, my = b.reduce((a, p) => a + p[1], 0) / b.length;
  return { dx: mx - cx, lift: baseY - my };
}
const RING = [0, 1, 2, 3, 4].map((i) => [Math.cos(i * Math.PI / 4), Math.sin(i * Math.PI / 4)]);
/**
 * Every dish stands on the sheet: the middle and both sides of its base line (15% in from each edge), the front of its
 * footprint (a plate seen from the scans' camera height: an ellipse q times as deep as it is wide, no deeper than the
 * dish is tall, whose front touches the base line) and its widest points — the rim of the plate or board, measured from
 * the cut-out; a rim may overhang the paper's edge by a few percent, as a real plate's does — inside the outline. The
 * back of the footprint hides behind the food: the sheet's edge may pass under it there.
 */
function onPaper(list, G, px, pcy) {
  const poly = G.pts.map(([x, y]) => [px + x, pcy + y]);
  return list.every((d) => {
    const r = d.r, by = r.y + r.h * 0.94, cx = r.x + r.w / 2, a = r.w * 0.45, b = Math.min(a * Q, r.h * 0.42), cy = by - b;
    const pts = [[cx, by], [r.x + r.w * 0.15, by], [r.x + r.w * 0.85, by], ...RING.map(([c, s]) => [cx + a * c, cy + b * s])];
    const side = (alphaGrid(d.img) || {}).side;
    if (side) pts.push([r.x + (side.l[0] + 0.07) * r.w, r.y + side.l[1] * r.h], [r.x + (side.r[0] - 0.07) * r.w, r.y + side.r[1] * r.h]);
    return pts.every(([x, y]) => inside(poly, x, y));
  });
}
/** A corner of the sheet landing right on the poster's side edge reads as a mistake: it should clearly run off or sit inside. */
function grazes(G, px, pcy, W, H) {
  return G.pts.some(([x, y]) => {
    const X = px + x, Y = pcy + y;
    return Y >= 0 && Y <= H && ((X > -0.06 * W && X < 0.035 * W) || (X > W - 0.035 * W && X < W + 0.06 * W));
  });
}
/** Product photo frame: the sheet covers each bottom corner or clears it well (never a sliver of floor), no grazing corner. */
function frameOk(G, px, pcy, W, H) {
  const poly = G.pts.map(([x, y]) => [px + x, pcy + y]);
  for (const [cx, cy] of [[0, H], [W, H]]) if (!inside(poly, cx, cy) && distTo(poly, cx, cy) < 0.12 * W) return false;
  return !grazes(G, px, pcy, W, H);
}
/**
 * The sheet under the dishes with the hero's base at baseY: the biggest that clears the footer and the words, nudged
 * sideways when a dish would hang off it, then slid until no corner grazes the poster's edge. { pw, px, pcy, G } or null.
 */
function settle(list, baseY, px0, lift, o, M0) {
  const { W, H, S } = M0, lines = o.HB ? o.HB.lineBoxes() : null, pad = S * 0.03;
  const at = (px, u) => {
    const pw = fitPaper(baseY, px, o.zones, o.pwMin, o.pwMax, o.rot, lines, pad, lift, u);
    if (!pw) return null;
    const G = paperGeom(pw, pw, o.rot, Q), pcy = baseY - lift + depthOf(G, u);
    return onPaper(list, G, px, pcy) ? { pw, px, pcy, G, u } : null;
  };
  let s = null;
  find: for (const u of [0, 0.5, 1]) for (const f of [0, -0.04, 0.04, -0.08, 0.08, -0.12, 0.12]) if ((s = at(px0 + f * W, u))) break find;
  if (!s || !grazes(s.G, s.px, s.pcy, W, H)) return s;
  for (const f of [-0.03, 0.03, -0.06, 0.06, -0.09, 0.09, -0.12, 0.12]) {
    const px = s.px + f * W;
    if (!grazes(s.G, px, s.pcy, W, H) && paperRoom(s.G, px, o.zones) >= s.pcy - 0.5 && onPaper(list, s.G, px, s.pcy)
      && clearOfWords(s.pw, px, baseY, o.rot, lines, pad, lift, s.u)) return { ...s, px };
  }
  return s;
}
/** The sheet as the ticket sees it: its outline, and the corners that show (on the poster, not behind a dish). */
function sheetView(sh, M, W, H) {
  const poly = sh.G.pts.map(([x, y]) => [sh.px + x, sh.pcy + y]);
  const corners = poly.filter(([x, y]) => {
    if (x < 0 || y < 0 || x > W || y > H) return false;
    if (!M.solid) return true;
    const X = Math.floor(x * M.k), Y = Math.floor(y * M.k);
    return !(X >= 0 && Y >= 0 && X < M.mw && Y < M.mh && M.solid[Y * M.mw + X]);
  });
  return { poly, corners };
}
/** Corners of the ticket turned rot about (cx, cy). */
function ticketPoly(T, cx, cy, rot) {
  const c = Math.cos(rot), s = Math.sin(rot);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const x = a * T.tw / 2, y = b * T.th / 2; return [cx + x * c - y * s, cy + x * s + y * c]; });
}
/** The ticket and the sheet only just touching reads as a mistake: a corner of the sheet near the ticket's edge (pad),
 *  or a corner of the ticket landing on the sheet's edge (a third of pad). Lying across the edge, or clear of it, is fine. */
function kisses(tp, sv, pad) {
  for (const p of sv.corners) if (distTo(tp, p[0], p[1]) < pad) return true;
  for (const p of tp) if (distTo(sv.poly, p[0], p[1]) < pad / 3) return true;
  return false;
}
const KS = [1, 0.94, 0.88, 0.82, 0.76, 0.7, 0.64, 0.58, 0.52, 0.46, 0.4];
const FMAX = 0.1;   // the ticket may lie over the dish's top-right shoulder by up to this share of its area
/**
 * Solve the scene, ranked by dish size first: for each size step k (biggest first) and each depth of stagger, the hero's
 * base tries the middle of its room first (from right under the words down to where the smallest sheet still clears the
 * footer); the paper fills the room down to the footer zones; the ticket (tickets = the price ticket at the sizes
 * allowed, biggest first) takes the clear spot nearest the hero's top-right — beside the words, or lying on the paper in
 * front of the dish — overlapping the food by at most FMAX. Score = k − 1.5·overlap, less a little for a smaller ticket
 * and for distance from the dish's shoulder. Below k = 0.82 only when nothing fits at 0.82 or above. o = { sTop, zones,
 * pcx(probe) (an x, or [preferred x, fallbacks…] — a slid group costs a little), maxW, maxH, depths, side, pwMin, pwMax,
 * rot, HB, area(), anchor(hero), keep, fits(probe, pcx) }.
 * The result carries kFit: the biggest k whose arrangement fits the width at all.
 */
function solveScene(imgs, tickets, M0, o) {
  const { W, H, S } = M0;
  let best = null, loose = null, kFit = 0;
  const done = (r) => (r ? { ...r, kFit } : r);   // kFit: the biggest size whose arrangement fits the width at all
  for (const k of KS) {
    if (best && (k < 0.82 - 1e-6 || best.score >= k - 1e-9)) break;
    for (const depth of o.depths) {
      const maxW = o.maxW * k, maxH = o.maxH * k;
      const probe = arrange(imgs, 0, 0, maxW, maxH, depth, o.side);
      const pb = probe.length ? bounds(probe) : { x0: -maxW / 2, x1: maxW / 2, y0: -maxH * 0.5, y1: 0 };
      const cxs = [].concat(o.pcx(pb));                                     // where the group stands: preferred first
      for (const pcx of cxs) {
        if (o.fits && !o.fits(pb, pcx)) continue;
        kFit = Math.max(kFit, k);
        const { dx, lift } = anchorOf(probe, 0, 0), px0 = pcx + dx, slide = 0.3 * Math.abs(pcx - cxs[0]) / W;
        const yTop = o.sTop - pb.y0;                                        // dish top right under the words
        const yHigh = Math.max(yTop, baseFor(o.pwMax, px0, o.zones, o.rot, lift));
        const yLow = baseFor(o.pwMin, px0, o.zones, o.rot, lift, 1);
        if (yHigh > yLow + 0.5) continue;                                   // too big for the room: smaller dish
        for (const d of [0.5, 0.25, 0.75, 0, 1]) {                       // the middle of the room first, then outwards
          const baseY = yHigh + (yLow - yHigh) * d;
          const list = arrange(imgs, pcx, baseY, maxW, maxH, depth, o.side);
          const M = foodMask(list, W, H);
          if (o.HB && o.HB.hitsFood(M, S * 0.035)) continue;              // the dishes never touch the words
          const sh = settle(list, baseY, px0, lift, o, M0);
          if (!sh) continue;                                                // no sheet fits under both dishes here
          const cand = { k, depth, baseY, pcx, lift, list, ...sh, P: null, T: null, score: k - slide };
          if (!tickets.length) return done(cand);
          const hero = list.length ? list[list.length - 1].r : { x: pcx - maxW * 0.3, y: baseY - maxH * 0.5, w: maxW * 0.6, h: maxH * 0.5 };
          const sv = sheetView(sh, M, W, H), A = o.anchor(hero);
          let clear = false;
          for (const T of tickets) {
            const P = placeTicket(M, T, TROT, o.area(baseY), A, o.HB, S, o.keep || [], sv);
            if (!P) continue;
            // the dish's size rules; then the overlap, a smaller ticket, a slid dish and (least) the ticket's distance
            // from the dish's shoulder
            const score = k - slide - 1.5 * Math.max(0, P.f - 0.002) - 0.1 * (1 - T.scale) - 0.05 * Math.hypot(P.cx - A.x, P.cy - A.y) / S;
            if (P.f <= FMAX && (!best || score > best.score + 1e-9)) best = { ...cand, P, T, score };
            if (!loose || P.f < loose.P.f - 0.004) loose = { ...cand, P, T, score };
            if (P.f <= 0.002) { clear = true; break; }
          }
          if (clear && best && best.k === k && best.score >= k - 0.012) break;   // near-perfect at this size: enough
        }
      }
    }
  }
  return done(best || loose);
}

// ───────── layout (memoised) ─────────
const imgIds = new WeakMap(); let imgSeq = 0;
const idOf = (im) => { if (!im) return 0; if (!imgIds.has(im)) imgIds.set(im, ++imgSeq); return imgIds.get(im); };
const MEMO = new Map();
/** Lay the poster out: the words, the ticket, the dishes, the sheet and the horizon. Holds no ctx. */
function layout(ctx, W, H, I, imgs, head, price, was, foot) {
  const S = Math.min(W, H), r = H / W, wide = r < 0.8, square = !wide && r < 1.15, story = r > 1.6;
  const m = S * 0.07, ms = S * 0.022, gap = S * 0.03, qrS = S * (wide ? 0.15 : 0.13), two = imgs.length > 1;
  const print = S >= 2000, poster = !wide && !square && !story && r > 1.3;
  const t0 = imgs[0] ? trimmed(imgs[0]) : null, flat = !!t0 && t0.height / t0.width < 0.4;
  // the price ticket, biggest first: print and TV screens keep it big (read across the road / the shop)
  const ps = wide ? H * 0.15 : S * (square ? 0.1 : 0.13);
  const tickets = price ? (print || wide ? [1, 0.86] : [1, 0.86, 0.74]).map((f) => ({ ...ticketLayout(ctx, price, was, ps * f, S, wide ? W * 0.34 : W * 0.52), scale: f })) : [];
  const footW = foot ? tw(ctx, foot.toUpperCase(), F(ms * 0.9, MONO, 400), 0.16, ms * 0.9) : 0;
  let HB, top, bot, rot, sc, zones;
  if (!wide) {
    // words on top, the scene under them; the sheet's front corner points down-left, clear of the QR
    top = story ? H * 0.07 : m; bot = story ? H * 0.06 : m;
    rot = square ? -0.62 : -0.46;
    const rowH = microRowH(ctx, I.name, I.when, m, W - m, ms, 0.2);
    const by = H - bot, qrTop = by - qrS - ms * 2;
    const textR = Math.min(W - m - (I.qr ? qrS + m * 0.5 : 0), m + footW);
    zones = [{ x0: -W, x1: 2 * W, yMax: H - bot * 0.55 }];
    if (foot) zones.push({ x0: m - gap, x1: textR + gap, yMax: by - ms * 0.7 - gap * 1.2 });
    if (I.qr) zones.push({ x0: W - m - qrS - gap, x1: 2 * W, yMax: qrTop - gap });
    const keep = [], air = S * 0.05;   // the ticket keeps clear of the QR and the footer row
    if (I.qr) keep.push({ x0: W - m - qrS - air, y0: qrTop - air, x1: W, y1: H });
    if (foot) keep.push({ x0: 0, y0: by - ms * 1.2 - air * 0.8, x1: textR + air, y1: H });
    const solve = (maxH2) => {
      const hb = headBlock(ctx, head, I.includes, m - S * 0.004, top + (rowH > ms ? ms * 4.4 : ms * 2.7), W - 2 * m, H * (story ? 0.25 : square ? 0.17 : 0.21),
        { ang: -0.05, maxSize: S * (story ? 0.27 : square ? 0.15 : 0.2), minSize: S * 0.07, incSize: S * (square ? 0.03 : 0.036), maxH2 });
      return { hb, sc: solveScene(imgs, tickets, { W, H, S }, {
        sTop: hb.box.y1 + gap * (square ? 0.6 : 1), zones, rot, HB: hb, keep,
        maxW: W * (two ? (story ? 0.7 : 0.66) : square ? 0.7 : story ? 0.92 : 0.86), maxH: H * 0.5,
        depths: square ? [0.16] : story ? [0.42, 0.3] : [0.4, 0.24],
        pwMin: W * (square ? 0.5 : 0.78), pwMax: W * (flat ? 1.6 : square ? 0.98 : story ? 1.45 : 1.2),
        pcx: (pb) => { const c = square ? Math.min(W * 0.5, Math.max(W * 0.41, m * 0.45 - pb.x0)) : W * 0.5; return two ? [c] : [c, Math.max(m * 0.45 - pb.x0, c - W * 0.06)]; },
        fits: (pb, pcx) => pcx + pb.x0 >= m * 0.45 - 0.5 && pcx + pb.x1 <= W - m * 0.45 + 0.5,
        area: () => ({ x0: m, y0: hb.box.y0, x1: W - m, y1: H - bot }),
        anchor: (h) => ({ x: h.x + h.w * 0.92, y: h.y + h.h * 0.08 }),
      }) };
    };
    // posters: a 1–2 line headline may grow taller (read across the road), unless that costs the dish its size
    let pick = solve(poster ? H * 0.24 : 0);
    if (poster && pick.hb.hf.lines.length <= 2 && !(pick.sc && pick.sc.k >= pick.sc.kFit - 1e-6)) {
      const alt = solve(0);
      if (alt.sc && (!pick.sc || alt.sc.k > pick.sc.k + 1e-6)) pick = alt;
    }
    HB = pick.hb; sc = pick.sc;
  } else {
    // screen: words left, the scene right, the sheet running off the bottom-right; a second dish stands behind-right,
    // where this turn of the sheet reaches back
    top = m; bot = m;
    HB = headBlock(ctx, head, I.includes, m - S * 0.004, m + ms * 2.9, W * (two ? 0.38 : 0.42), H * 0.44,
      { ang: -0.05, maxSize: H * (two ? 0.21 : 0.24), minSize: H * 0.08, incSize: H * 0.04 });
    rot = 0.46;
    const qrTop = H - m - qrS - ms * 2;
    const textX = m + (I.qr ? qrS + m * 0.5 : 0), textR = Math.min(W * 0.46, textX + footW);
    zones = [];
    if (I.qr) zones.push({ x0: -W, x1: m + qrS + gap, yMax: qrTop - gap });
    if (foot) zones.push({ x0: textX - gap, x1: textR + gap, yMax: H - m - ms * 0.7 - gap * 1.2 });
    zones.push({ x0: -W, x1: 2 * W, yMax: H * 1.3 });
    const keep = [], air = S * 0.05;
    if (I.qr) keep.push({ x0: 0, y0: qrTop - air, x1: m + qrS + air, y1: H });
    if (foot) keep.push({ x0: textX - air, y0: H - m - ms * 1.2 - air, x1: textR + air, y1: H });
    sc = solveScene(imgs, tickets, { W, H, S }, {
      sTop: m + ms * 3, zones, rot, HB, keep,
      maxW: W * (two ? 0.56 : 0.46), maxH: H * 0.66, depths: two ? [0.36, 0.2] : [0.2], side: 1,
      pwMin: W * 0.5, pwMax: W * (flat ? 1.1 : 0.85),
      pcx: (pb) => Math.min(W * 0.68, W - m * 0.6 - pb.x1),
      fits: (pb, pcx) => pcx + pb.x0 >= m,
      area: () => ({ x0: m, y0: m + ms * 2.5, x1: W - m, y1: H - m }),
      anchor: (h) => ({ x: h.x + h.w * 0.92, y: h.y + h.h * 0.05 }),
    });
  }
  if (!sc) {   // nothing fitted (never expected): a modest scene, no ticket overlap check
    const baseY = wide ? H * 0.78 : H * 0.72, pcx = wide ? W * 0.7 : W * 0.5, pw = W * (wide ? 0.5 : 0.8);
    const T = tickets[tickets.length - 1], G = paperGeom(pw, pw, rot, Q);
    sc = { k: 0, baseY, pcx, px: pcx, lift: 0, pw, G, pcy: baseY + depthOf(G), list: arrange(imgs, pcx, baseY, W * 0.4, H * 0.3), T, P: T ? { cx: W - m - T.tw / 2, cy: wide ? H * 0.3 : H * 0.4, f: 0 } : null };
  }
  const dTop = sc.list.length ? bounds(sc.list).y0 : sc.baseY - S * 0.3;
  const horizon = Math.min(sc.pcy + sc.G.y0 * 0.8, dTop + (sc.baseY - dTop) * 0.45);
  return { HB, top, bot, rot, wide, horizon, ...sc };
}

/** Product photo: the scene only (no words, price or QR) — the dish(es) big on the gingham sheet, the sheet running off
 *  the edges like a close tabletop shot. */
function photoScene(ctx, W, H, imgs, C, light) {
  const S = Math.min(W, H), r = H / W, wide = r < 0.8, square = !wide && r < 1.15, story = r > 1.6, two = imgs.length > 1;
  const rotP = wide ? 0.46 : -0.46, side = wide ? 1 : -1, depth = two ? 0.32 : 0.2;
  const gW = W * (wide ? (two ? 0.7 : 0.56) : story ? 0.9 : 0.84), gH = H * (wide ? 0.66 : story ? 0.44 : square ? 0.6 : 0.54);
  const p0 = imgs.length ? bounds(arrange(imgs, 0, 0, W, H, depth, side)) : null;
  const f = p0 ? Math.min(gW / (p0.x1 - p0.x0), gH / (p0.y1 - p0.y0)) : 1;   // scale the group to the box
  const pb = imgs.length ? bounds(arrange(imgs, 0, 0, W * f, H * f, depth, side)) : { x0: -gW / 2, x1: gW / 2, y0: -gH * 0.6, y1: 0 };
  const cx = W / 2 - (pb.x0 + pb.x1) / 2, baseY = H * (story ? 0.56 : wide ? 0.55 : 0.56) - (pb.y0 + pb.y1) / 2;
  const list = arrange(imgs, cx, baseY, W * f, H * f, depth, side);
  const pw0 = Math.max(W * (wide ? 0.78 : story ? 1.5 : 1.2), (pb.x1 - pb.x0) * 1.2);
  const A = anchorOf(list, cx, baseY);
  const sheet = (pw, px) => { const G = paperGeom(pw, pw, rotP, Q); return { pw, px, G, pcy: baseY - A.lift + depthOf(G) }; };
  let s = sheet(pw0, cx + A.dx);
  // the sheet covers each bottom corner of the frame or clears it well (no thin sliver of floor), and no corner grazes
  // the frame's side edges: grow it a little and slide it sideways until it does (dishes still on the paper)
  if (!frameOk(s.G, s.px, s.pcy, W, H)) {
    find: for (const grow of [1, 1.1, 1.22, 1.36]) {
      for (const dx of [0, -0.04, 0.04, -0.08, 0.08, -0.12, 0.12, -0.16, 0.16, -0.2, 0.2]) {
        const t = sheet(pw0 * grow, cx + A.dx + dx * W);
        if (frameOk(t.G, t.px, t.pcy, W, H) && onPaper(list, t.G, t.px, t.pcy)) { s = t; break find; }
      }
    }
  }
  const dTop = baseY + pb.y0;
  sweep(ctx, W, H, { wall: C.bd.bg, floor: C.bd.floor, horizon: Math.min(s.pcy + s.G.y0 * 0.8, dTop + (baseY - dTop) * 0.45), soft: H * 0.08, light: { x: W * 0.28, y: H * 0.26, r: Math.max(W, H) * 0.8 }, amount: 0.14, vignette: 0.18 });
  deliPaper(ctx, s.px, s.pcy, s.pw, s.pw, { rot: rotP, q: Q, color: C.checkCol, S, light });
  drawDishes(ctx, list, light);
}

export default {
  id: 'checker',
  name: 'Checker',
  style: 'Studio',
  description: 'Diner classic: your dish on gingham deli paper over a bold colour, hard light, a retro headline and a deli-ticket price',
  formats: ['a4', 'a3', 'ig-post', 'ig-story', 'square', 'screen', 'table-card'],
  dishes: { min: 1, max: 2 },
  fonts: [HEAD, PRICE, MONO],
  defaults: { headline: '' },   // no headline typed → the dish's own name, which fits any dish
  headlines: ['GET STUCK IN', 'HOT & CRISPY', 'BASKET DEAL', 'DINER CLASSICS'],
  photo: true,   // also draws a word-free product photo when data.photo (see pack-studio.js)
  render(ctx, W, H, data) {
    const I = info(data), S = Math.min(W, H);
    const imgs = I.dishes.slice(0, 2).map((d) => d.image).filter((im) => trimmed(im));
    const C = colours(data, imgs[0]);
    const ink = C.bd.ink, m = S * 0.07, ms = S * 0.022, light = 1;
    if (data.photo) { photoScene(ctx, W, H, imgs, C, light); return; }

    const head = dinerCase(headlineOf(I, 'GET STUCK IN'));
    const price = I.price, was = I.was && I.was !== price ? I.was : '';
    const foot = [I.phone, I.address].filter(Boolean).join('  ·  ');
    // ── lay out first (once per poster: the gallery thumbnail and the export share it) ──
    const key = [W, H, imgs.map(idOf).join(','), head, price, was, I.includes, I.name, I.when, foot, I.qr ? 1 : 0].join('|');
    let L = MEMO.get(key);
    if (!L) {
      L = layout(ctx, W, H, I, imgs, head, price, was, foot);
      if (fontsReady()) { MEMO.set(key, L); if (MEMO.size > 48) MEMO.delete(MEMO.keys().next().value); }
    }
    const qrS = S * (L.wide ? 0.15 : 0.13);

    // ── paint back to front ──
    sweep(ctx, W, H, { wall: C.bd.bg, floor: C.bd.floor, horizon: L.horizon, soft: H * 0.08, light: { x: W * (L.wide ? 0.34 : 0.26), y: H * 0.26, r: Math.max(W, H) * 0.75 }, amount: 0.14, vignette: 0.16 });
    deliPaper(ctx, L.px, L.pcy, L.pw, L.pw, { rot: L.rot, q: Q, color: C.checkCol, S, light });
    drawDishes(ctx, L.list, light);
    microRow(ctx, I.name, I.when, m, W - m, L.top + ms, ms, MONO, ink, { weight: 400, em: 0.2 });
    L.HB.draw(ctx, ink);
    if (L.T && L.P) drawTicket(ctx, L.T, price, was, L.P.cx, L.P.cy, TROT, { ink: C.priceInk, S, light });
    if (!L.wide) {
      const by = H - L.bot;
      if (I.qr) qrBlock(ctx, I.qr, W - m - qrS, by - qrS - ms * 2, qrS, { caption: 'Menu', family: MONO, fill: ink, capSize: ms * 0.9 });
      if (foot) microRow(ctx, foot, '', m, W - m - (I.qr ? qrS + m * 0.5 : 0), by - ms * 0.2, ms * 0.9, MONO, ink, { weight: 400, em: 0.16 });
    } else {
      if (I.qr) qrBlock(ctx, I.qr, m, H - m - qrS - ms * 2, qrS, { caption: 'Menu', family: MONO, fill: ink, capSize: ms * 0.9 });
      if (foot) microRow(ctx, foot, '', m + (I.qr ? qrS + m * 0.5 : 0), W * 0.46, H - m - ms * 0.2, ms * 0.9, MONO, ink, { weight: 400, em: 0.16 });
    }
  },
};
