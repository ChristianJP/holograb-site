// Spotlight — the moodboard's "stacked burger in front of a big teal disc" shot: a deep wall, a BIG flat disc in the
// brand colour rising behind a table like a sun / a spotlight pool, and the table band across the disc's lower third
// that the dish stands on. The scans are shot from ~35–45° above, so a plate, board or coaster fills the lower part of
// the cut-out: the table's back edge (the horizon) always runs above that footprint, the dish stands wholly on the
// table and only food that rises above its plate (a bun, a glass, a cake slice) crosses in front of the disc. The disc
// is never the plate's width: it frames the food with a clear ring, or the plate breaks out past both its sides.
// One hard key light from the side: the disc's glow sits on the lit side, a plate throws a short crisp shadow along the
// table and tall food a long one. Heavy Funnel Display headline on the wall, the price big on the table (a sticker on
// the disc in the square, which has no height to spare), micro rows (name · when, phone · address) and the QR as in
// Colour Block. Lay out first, then paint back to front.
import { splitPrice } from './lib.js';
import {
  SWATCHES, info, pickSwatch, partnerOf, inkOn, mix, shade, lum, contrast, disc, contactShadow, drawCut, devScale,
  trimmed, mkCanvas, headlineOf, F, tx, tw, wrap, clip, fitSize, drawBlock, microRow, qrBlock, fitPrice, drawPrice,
  drawWas, priceSticker, cleanPrice, capH, ensureExtra,
} from './sc-kit.js';

const DISPLAY = 'Funnel Display', MONO = 'DM Mono', HEAVY = 800, EM = -0.02;
const CREAM = '#FFF6EA', DARK = '#17110B';
const RHO = 0.2;     // food crossing the horizon leaves at least this much of the disc (× R) showing above it
const CLEAR = 0.05;  // the horizon runs this far (× the dish's height) above the point where its plate shows beside the food
const GAP = 0.08;    // … and this far above a flat dish (a pizza, a board, a plate of tacos; at least gapMin px), so some
                     // table shows behind it and the table edge never grazes its far rim

// ───────── colour ─────────
/** c moved toward `up` / `down` until its luminance sits inside [lo, hi]. */
function clampLum(c, lo, hi, { up = '#FFFFFF', down = '#000000' } = {}) {
  const L = lum(c);
  if (L >= lo && L <= hi) return c;
  const want = L < lo ? lo : hi, via = L < lo ? up : down;
  let a = 0, b = 1;
  for (let i = 0; i < 22; i++) { const t = (a + b) / 2, l = lum(mix(c, via, t)); if (L < lo ? l < want : l > want) a = t; else b = t; }
  return mix(c, via, (a + b) / 2);
}
/** The stage's colours: a deep wall, the disc in the brand colour, a lit table, and the partner colour once. */
function colours(sw) {
  const P = partnerOf(sw);
  const lift = { cherry: 'tomato', racing: 'grass' }[sw.key];            // too dark to glow on a dark wall
  const discC = lift ? mix(sw.bg, SWATCHES[lift].bg, 0.45) : sw.bg;
  // the wall: a deep tone, rich rather than black. The table: lit, and always clearly lighter than the wall so its back
  // edge reads. The partner colour comes in once: as the price on the brand's own deep-toned table where it reads there
  // (tomato → marigold numerals), else as the table (marigold / mint → a tomato table) or, when the partner is a cool
  // blue, as the night-sky wall behind the disc (tangerine / bubblegum → deep cobalt; blue under food looks cold).
  // Blue brands keep the moodboard's warm mustard table.
  const wallOf = (s) => clampLum(shade(s.deep, 0.25), 0.03, 0.06, { up: s.bg });
  const tableOf = (key, wall) => clampLum(key ? SWATCHES[key].deep : sw.deep, Math.max(0.06, 1.45 * (lum(wall) + 0.05) - 0.05), 0.15, { up: key ? SWATCHES[key].bg : discC });
  let wallSw = sw, table = { cobalt: 'marigold', sky: 'marigold' }[sw.key] || null;
  if (!table && contrast(P.bg, tableOf(null, wallOf(sw))) < 3) {
    if (P.key === 'cobalt' || P.key === 'sky') wallSw = P; else table = P.key;
  }
  const wall = wallOf(wallSw), band = tableOf(table, wall), inkBand = inkOn(band, DARK, CREAM);
  const priceInk = !table && wallSw === sw && contrast(P.bg, band) >= 3 ? P.bg : inkBand;   // the numerals are huge: 3:1 reads
  return {
    wall, disc: discC, band, ink: CREAM, inkBand, priceInk,
    wasInk: contrast(priceInk, band) >= 4.5 ? priceInk : inkBand,       // the small struck price needs 4.5:1
    pop: wallSw === sw ? P.bg : CREAM, popInk: wallSw === sw ? inkOn(P.bg, DARK, CREAM) : DARK,   // the square's sticker (cream on a partner wall)
    shadow: shade(band, 0.62),
  };
}

// ───────── the dish's footprint ─────────
const GN = 64;
const gridCache = new WeakMap();
/** Coarse alpha grid of the trimmed cut-out (GN × GN cells, 1 = food). An unreadable image counts as solid. */
function alphaGrid(t) {
  let g = gridCache.get(t);
  if (g) return g;
  g = new Uint8Array(GN * GN);
  try {
    const c = mkCanvas(GN, GN), cg = c.getContext('2d', { willReadFrequently: true });
    cg.drawImage(t, 0, 0, GN, GN);
    const d = cg.getImageData(0, 0, GN, GN).data;
    for (let i = 0; i < GN * GN; i++) g[i] = d[i * 4 + 3] > 40 ? 1 : 0;
  } catch (e) { g.fill(1); }
  gridCache.set(t, g);
  return g;
}
const shapeCache = new WeakMap();
/**
 * Read the dish's footprint off its outline. Seen from above, a plate / board / coaster is an ellipse that widens fast
 * from its far rim; food standing on it (a bun, a glass, a cake slice) shows above that as a narrower block with
 * near-straight sides. So, reading the rows from the top: if a run of rows keeps a steady, narrow width before the
 * outline widens again, that run is food rising above the plate and `top` is where the plate first shows beside it;
 * otherwise the dish is flat (pizza, board, tacos) and its footprint reaches the top (top = 0).
 * Returns { asp, top, riser, x0, x1, eq, body }: x0..x1 = the riser's columns (its widest extent), eq = the footprint's
 * widest row (≈ where the riser stands), body = the first row at least 30 % of the widest (where the plate, bowl or
 * board starts below anything narrow standing above its far rim); all 0–1 of the dish's width / height.
 */
function shapeOf(img) {
  const t = trimmed(img); if (!t || !t.width || !t.height) return null;
  if (shapeCache.has(t)) return shapeCache.get(t);
  const g = alphaGrid(t), n = GN, L = [], Rt = [], w = [];
  for (let j = 0; j < n; j++) {
    let l = -1, r = -1;
    for (let i = 0; i < n; i++) if (g[j * n + i]) { if (l < 0) l = i; r = i; }
    L.push(l); Rt.push(r); w.push(l < 0 ? 0 : (r - l + 1) / n);
  }
  const mw = Math.max(...w) || 1, wn = w.map((v) => v / mw);
  let jc = wn.findIndex((v) => v >= 0.985); if (jc < 1) jc = n - 1;
  let end = -1, run = 1;
  for (let j = 1; j < jc; j++) {
    if (wn[j] > 0 && wn[j] < 0.72 && wn[j - 1] < 0.72 && Math.abs(wn[j] - wn[j - 1]) <= 0.025) { run += 1; if (run >= 3) end = j; }
    else run = 1;
  }
  let top = 0, riser = false, x0 = 0, x1 = 1;
  if (end >= 0) {
    let je = end + 1;
    while (je < jc && wn[je] <= wn[end] + 0.04) je += 1;
    top = je / n; riser = true;
    let lo = n, hi = -1;
    for (let j = 0; j < je; j++) if (L[j] >= 0) { lo = Math.min(lo, L[j]); hi = Math.max(hi, Rt[j]); }
    if (hi >= lo) { x0 = lo / n; x1 = (hi + 1) / n; }
  }
  const out = { asp: t.width / t.height, top, riser, x0, x1, eq: Math.max(top + 0.05, jc / n), body: Math.max(0, wn.findIndex((v) => v >= 0.3)) / n };
  shapeCache.set(t, out);
  return out;
}
/** Does the dish drawn at dr cover any part of rect q (coarse alpha grid)? */
function hits(img, dr, q) {
  const t = trimmed(img); if (!t || !dr || !q) return false;
  const g = alphaGrid(t), n = GN, e = 1e-6;   // (a dish standing exactly on a rect's top edge doesn't touch it)
  const i0 = Math.max(0, Math.floor((q.x - dr.x) / dr.w * n + e)), i1 = Math.min(n - 1, Math.floor((q.x + q.w - dr.x) / dr.w * n - e));
  const j0 = Math.max(0, Math.floor((q.y - dr.y) / dr.h * n + e)), j1 = Math.min(n - 1, Math.floor((q.y + q.h - dr.y) / dr.h * n - e));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (g[j * n + i]) return true;
  return false;
}
/** How much of the dish (opaque cells) a circle at (x, y, r) would cover. */
function foodUnder(img, dr, x, y, r) {
  const t = trimmed(img); if (!t || !dr) return 0;
  const g = alphaGrid(t), n = GN;
  let hit = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    if (!g[j * n + i]) continue;
    const px = dr.x + (i + 0.5) / n * dr.w, py = dr.y + (j + 0.5) / n * dr.h;
    if ((px - x) ** 2 + (py - y) ** 2 < r * r) hit++;
  }
  return hit;
}
const grow = (q, gx, gy = gx) => (q ? { x: q.x - gx, y: q.y - gy, w: q.w + 2 * gx, h: q.h + 2 * gy } : null);

// ───────── sizing the disc and the dish ─────────
/**
 * Size the disc (R) and the dish (dh tall) for a stage V tall. The dish's footprint stands below the horizon (a riser
 * may cross it), the disc shows its top 4/3 R above it, so the stack is 4/3 R + below·dh. The dish comes first (as big
 * as wMax / dhMax allow while the disc keeps at least Rmin), then the disc takes what is left. R never lands within
 * −23 %…+18 % of the plate's half-width (the plate ≤ 1.7 R or ≥ 2.6 R wide): either a clear ring of disc frames the
 * dish or the plate clearly breaks out past both its sides, by more than 10 % of its width each. Food crossing the
 * horizon (a bun, a glass) always gets a disc at least 1.3× its own width behind it, so the disc never reads as a halo
 * hugging the food.
 */
function solveStage(sh, V, { wMax, dhMax, Rmin, Rmax, gapMin = 0 }) {
  const asp = sh ? sh.asp : 1.5;
  const tall = !!(sh && sh.riser && sh.top - CLEAR >= 0.1);
  // how much of the dish (× dh) rises above the horizon (< 0: a flat dish, the horizon that far above it); K = how far
  // its base (0.94 of its height) stands in front of the horizon; below = its part under the horizon
  const above = (dh) => (tall ? sh.top - CLEAR : -Math.max(GAP, gapMin / dh));
  const K = (dh) => 0.94 - above(dh), below = (dh) => K(dh) + 0.06;
  const rW = tall ? sh.x1 - sh.x0 : 0;                // the risen food's width (× the dish's width)
  const pick = (dh, rmin) => {
    const wd = dh * asp, hf = wd / 2;
    const hi = Math.min(Rmax, (V - below(dh) * dh) * 0.75);
    const lo = tall ? Math.max(rmin, above(dh) * dh / (4 / 3 - RHO), 0.65 * rW * wd) : rmin;
    if (!(hi >= lo)) return null;
    const band = [0.77 * hf, 1.18 * hf];   // (0.77: the scan's soft, shaded rim reads ~2 % inside its cut-out)
    const R = hi > band[0] && hi < band[1] ? band[0] : hi;
    return R >= lo && R > 0 ? R : null;
  };
  const dh0 = Math.max(2, Math.min(dhMax, wMax / asp));
  for (const rmin of [Rmin, Rmin * 0.75, 0]) {
    for (let dh = dh0, i = 0; i < 220 && dh > 2; i++, dh *= 0.985) {
      const R = pick(dh, rmin);
      if (R != null) return { dh, R, K: K(dh), below: below(dh), tall, need: 4 / 3 * R + below(dh) * dh };
    }
  }
  const dh = Math.max(2, V * 0.5 / below(V));
  return { dh, R: Math.max(2, (V - below(dh) * dh) * 0.75), K: K(dh), below: below(dh), tall, need: V };
}
/** Where the dish lands: centred on cx, its base (0.94 of its height) at baseY, dh tall. */
function dishAt(img, cx, baseY, dh) {
  const t = trimmed(img); if (!t) return null;
  const w = dh * (t.width / t.height);
  return { x: cx - w / 2, y: baseY - dh * 0.94, w, h: dh };
}
/** Put a solved stage between y0 and y1 (the spare height split a little more above than below), centred on cx. */
function place(st, y0, y1, cx, img) {
  const spare = Math.max(0, y1 - y0 - st.need);
  const horizon = y1 - spare * 0.45 - st.below * st.dh;
  const baseY = horizon + st.K * st.dh;
  return { ...st, cx, horizon, cy: horizon - st.R / 3, baseY, dr: img ? dishAt(img, cx, baseY, st.dh) : null };
}
/**
 * Lay the stage out between y0 and the lowest floor the dish can reach without touching the table's furniture
 * (obstacles: QR, price). Tries the floors from the lowest (just above the footer) up to the safe one (above all of
 * them) and keeps the first whose dish keeps clear; wMaxes (largest first) let a dish trade width for depth.
 */
function stage(img, sh, y0, floors, obst, cx, opts, wMaxes = [opts.wMax]) {
  let best = null;
  for (const wMax of wMaxes) {
    for (const y1 of floors) {
      const p = place(solveStage(sh, y1 - y0, { ...opts, wMax }), y0, y1, cx, img);
      if (!img || !p.dr || !obst.some((q) => hits(img, p.dr, q))) {
        if (!best || p.dh * (sh ? sh.asp : 1.5) > best.dh * (sh ? sh.asp : 1.5) + 1) best = p;
        break;
      }
    }
  }
  return best || place(solveStage(sh, floors[floors.length - 1] - y0, opts), y0, floors[floors.length - 1], cx, img);
}
const floorsBetween = (lo, hi, n = 6) => (hi >= lo - 2 ? [Math.min(lo, hi)] : Array.from({ length: n + 1 }, (_, i) => lo + (hi - lo) * i / n));

// ───────── the key light ─────────
const riseCache = new WeakMap();
/** The food standing on the plate (its columns, top to where it stands), faded toward its top for a cast shadow — cached. */
function riserSprite(t, sh, w, h, fade) {
  let m = riseCache.get(t); if (!m) { m = new Map(); riseCache.set(t, m); }
  const key = `${w}x${h}:${fade}:${sh.x0}:${sh.x1}:${sh.eq}`;
  if (m.has(key)) return m.get(key);
  const c = mkCanvas(w, h), g = c.getContext('2d');
  g.drawImage(t, t.width * sh.x0, 0, Math.max(1, t.width * (sh.x1 - sh.x0)), Math.max(1, t.height * sh.eq), 0, 0, w, h);
  g.globalCompositeOperation = 'destination-in';
  const gr = g.createLinearGradient(0, h, 0, 0);
  gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, `rgba(0,0,0,${1 - fade})`);
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  if (m.size > 12) m.clear();
  m.set(key, c);
  return c;
}
/**
 * The key light's shadows on the table, drawn as one layer so they never double up where they overlap: the plate,
 * board or coaster throws a short crisp copy of itself away from the light; food rising above it (a bun, a glass)
 * throws a long one from where it stands, flattened onto the table, sheared away from the light and fading with
 * distance. L = −1: light from the left (shadows fall right). Clipped to the table.
 */
function shadows(ctx, img, lay, { W, H, L = -1, reach = 1.9, dy = 0.26, color, alpha = 0.88, sh, cut = 0 }) {
  const t = trimmed(img), dr = lay.dr; if (!t || !dr) return;
  const k = devScale(ctx);
  const ext = dr.h * reach + dr.w * 0.12;
  const x0 = Math.max(0, Math.floor(dr.x - ext)), x1 = Math.min(W, Math.ceil(dr.x + dr.w + ext));
  const y0 = Math.max(Math.ceil(lay.horizon), Math.floor(dr.y)), y1 = Math.min(H, Math.ceil(dr.y + dr.h * 1.5));
  if (x1 <= x0 || y1 <= y0) return;
  const lw = Math.max(1, Math.round((x1 - x0) * k)), lh = Math.max(1, Math.round((y1 - y0) * k));
  const c = mkCanvas(lw, lh), g = c.getContext('2d');
  g.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);
  if (lay.tall && sh) {
    const ax = dr.x + dr.w * (sh.x0 + sh.x1) / 2, ay = dr.y + dr.h * sh.eq;
    const cw = dr.w * (sh.x1 - sh.x0), chh = dr.h * sh.eq;
    const spr = riserSprite(t, sh, Math.max(1, Math.round(cw * k)), Math.max(1, Math.round(chh * k)), 0.45);
    g.save(); g.translate(ax, ay); g.transform(1, 0, L * reach, -dy, 0, 0);
    g.drawImage(spr, -cw / 2, -chh, cw, chh);
    g.restore();
  }
  const off = Math.min(dr.h * 0.05, dr.w * 0.035);
  // (cut > 0: the rows above it — food rising above its plate — throw no crisp copy onto the table behind the plate)
  if (cut > 0) g.drawImage(t, 0, t.height * cut, t.width, t.height * (1 - cut), dr.x - L * off, dr.y + dr.h * cut + off * 0.45, dr.w, dr.h * (1 - cut));
  else g.drawImage(t, dr.x - L * off, dr.y + off * 0.45, dr.w, dr.h);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, lw, lh);
  ctx.save(); ctx.globalAlpha *= alpha;
  ctx.drawImage(c, x0, y0, x1 - x0, y1 - y0);
  ctx.restore();
}
/**
 * Paint the stage: wall, disc, table band, the dish with its shadows. L = −1: light from the left. reach = how far a
 * tall dish's shadow runs per unit of its height (1.9 ≈ a hard key light about 35° up: long enough that a bun's shadow
 * clears its plate as a clean lobe instead of a stub).
 */
function scene(ctx, W, H, C, lay, img, sh, { L = -1, reach = 1.9, glow = 0.11, cut = 0 } = {}) {
  const { cx, cy, R, horizon, dr } = lay;
  ctx.save();
  ctx.fillStyle = C.wall; ctx.fillRect(0, 0, W, H);
  // a soft falloff to the corners keeps the deep wall rich
  let g = ctx.createRadialGradient(cx, cy, R * 0.9, cx, cy, Math.hypot(W, H) * 0.62);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.18)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, horizon);
  ctx.restore();
  // the disc: flat, a little glow on the lit side (glow = 0: perfectly flat)
  disc(ctx, cx, cy, R, C.disc, { glow: 0 });
  if (glow > 0) {
    ctx.save();
    g = ctx.createRadialGradient(cx + L * R * 0.3, cy - R * 0.32, 0, cx, cy, R);
    g.addColorStop(0, `rgba(255,255,255,${glow})`); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // the table: flat, a touch lighter at its back edge where the key light grazes it
  ctx.save();
  ctx.fillStyle = C.band; ctx.fillRect(0, horizon, W, H - horizon);
  g = ctx.createLinearGradient(0, horizon, 0, H);
  g.addColorStop(0, 'rgba(255,255,255,0.05)'); g.addColorStop(0.35, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,0.16)');
  ctx.fillStyle = g; ctx.fillRect(0, horizon, W, H - horizon);
  ctx.restore();
  if (img && dr) {
    shadows(ctx, img, lay, { W, H, L, reach, color: C.shadow, sh, cut });
    contactShadow(ctx, dr, { base: 0.95, spread: 0.84, flat: 0.06, color: 'rgba(0,0,0,0.4)' });
    drawCut(ctx, img, dr);
  }
}

// ───────── type ─────────
/** Headline lines at a size; a hyphenated word too long for the line may break after a hyphen ('ALL-YOU-' / 'CAN-EAT'). */
function headLines(ctx, str, maxW, size) {
  const f = F(size, DISPLAY, HEAVY), wd = (s) => tw(ctx, s, f, EM, size);
  const tokens = [];
  for (const word of String(str || '').split(/\s+/).filter(Boolean)) {
    if (word.includes('-') && wd(word) > maxW) {
      const parts = word.split('-');
      parts.forEach((p, i) => tokens.push({ t: i < parts.length - 1 ? p + '-' : p, glue: i < parts.length - 1 }));
    } else tokens.push({ t: word, glue: false });
  }
  const lines = []; let cur = '', glue = false;
  for (const tk of tokens) {
    const next = cur ? cur + (glue ? '' : ' ') + tk.t : tk.t;
    if (!cur || wd(next) <= maxW) cur = next; else { lines.push(cur); cur = tk.t; }
    glue = tk.glue;
  }
  if (cur) lines.push(cur);
  return lines;
}
/** Biggest headline ≤ maxSize on at most `lines` lines inside maxW × maxH (ok = false when even minSize won't fit). */
function fitHead(ctx, str, maxW, maxH, { maxSize, minSize, lines: maxLines = 3, lh = 0.9 }) {
  const mk = (lines, size, ok) => ({ lines, size, lh, family: DISPLAY, weight: HEAVY, style: '', em: EM, ok });
  for (let size = maxSize; size >= minSize; size *= 0.96) {
    const lines = headLines(ctx, str, maxW, size), f = F(size, DISPLAY, HEAVY);
    if (lines.length <= maxLines && lines.every((l) => tw(ctx, l, f, EM, size) <= maxW) && (lines.length - 1) * size * lh + size * 0.8 <= maxH) return mk(lines, size, true);
  }
  return mk(headLines(ctx, str, maxW, minSize), minSize, false);
}
/** The headline: one line while it stays big (≥ one × maxSize), else the biggest fit on up to three lines. */
function headline(ctx, str, maxW, maxH, { maxSize, minSize, one }) {
  const f1 = fitHead(ctx, str, maxW, maxH, { maxSize, minSize: Math.max(minSize, maxSize * one), lines: 1 });
  return f1.ok ? f1 : fitHead(ctx, str, maxW, maxH, { maxSize, minSize, lines: 3 });
}
/**
 * The includes ('Burger · fries · drink'): whole items packed into ≤ maxLines lines, shrinking from size to minSize;
 * if they still don't fit, as many whole items as do (no ellipsis, no dangling dot). One long item wraps by words.
 */
function fitIncludes(ctx, str, maxW, size, minSize, maxLines = 1) {
  const font = (z) => F(z, DISPLAY, 400);
  const all = String(str || '').split(/\s*[·•|]\s*/).map((s) => s.trim()).filter(Boolean);
  if (!all.length) return null;
  const pack = (z, items) => {
    const lines = []; let cur = '';
    for (const it of items) {
      if (tw(ctx, it, font(z)) > maxW) return null;
      const next = cur ? cur + ' · ' + it : it;
      if (tw(ctx, next, font(z)) <= maxW) cur = next; else { lines.push(cur); cur = it; }
    }
    if (cur) lines.push(cur);
    return lines.length <= maxLines ? lines : null;
  };
  for (let z = size; z >= minSize * 0.999; z *= 0.95) { const l = pack(z, all); if (l) return { size: z, lines: l }; }
  for (let k = all.length - 1; k >= 1; k--) { const l = pack(minSize, all.slice(0, k)); if (l) return { size: minSize, lines: l }; }
  // one item longer than the line: wrap it by words, ellipsis only as a last resort
  const ws = wrap(ctx, all[0], maxW, font(minSize));
  const lines = ws.slice(0, maxLines);
  if (ws.length > maxLines) lines[maxLines - 1] = clip(ctx, ws.slice(maxLines - 1).join(' '), maxW, font(minSize));
  return { size: minSize, lines };
}
function drawIncludes(ctx, inc, x, y, fill) {
  inc.lines.forEach((l, i) => tx(ctx, l, x, y + i * inc.size * 1.3, F(inc.size, DISPLAY, 400), fill, { size: inc.size, alpha: 0.92 }));
  return y + (inc.lines.length - 1) * inc.size * 1.3;
}
/**
 * Where microRow() will set its text (it drops the right-hand text under the left when both don't fit): the boxes it
 * covers (x, y, w, h; y = baseline row), and how many lines it takes.
 */
function microBoxes(ctx, left, right, x0, x1, y, size, family, { weight = 400, em = 0.2 } = {}) {
  const L = String(left || '').toUpperCase(), Rt = String(right || '').toUpperCase();
  const full = x1 - x0, fl = (z) => F(z, family, weight), box = (x, b, w) => ({ x, y: b - size * 0.85, w, h: size * 1.1 });
  const ls = fitSize(ctx, L, full, size, size * 0.7, fl, em);
  const lt = clip(ctx, L, full, fl(ls), em, ls);
  const lw = lt ? tw(ctx, lt, fl(ls), em, ls) : 0;
  const out = lw ? [box(x0, y, lw)] : [];
  if (!Rt) return { boxes: out, lines: 1 };
  const avail = full - (lw ? lw + size * 2.5 : 0);
  const rs = fitSize(ctx, Rt, avail, size, size * 0.8, fl, em), rw = tw(ctx, Rt, fl(rs), em, rs);
  if (rw <= avail) return { boxes: [...out, box(x1 - rw, y, rw)], lines: 1 };
  const r2 = fitSize(ctx, Rt, full, size, size * 0.7, fl, em);
  return { boxes: [...out, box(x0, y + size * 1.7, Math.min(full, tw(ctx, Rt, fl(r2), em, r2)))], lines: 2 };
}
/** Does the circle (cx, cy, r) touch rect q? */
const circleHits = (cx, cy, r, q) => { const dx = Math.max(q.x - cx, 0, cx - q.x - q.w), dy = Math.max(q.y - cy, 0, cy - q.y - q.h); return dx * dx + dy * dy < r * r; };

// ───────── price ─────────
const PO = { family: DISPLAY, weight: HEAVY, sym: 0.48, pence: 0.44 };
/** Widths of £, numerals and pence as drawPrice sets them. */
function priceParts(ctx, label, size) {
  const p = splitPrice(cleanPrice(label));
  const frac = p.fraction ? p.fraction.slice(1) : '';
  const wS = p.symbol ? tw(ctx, p.symbol, F(size * PO.sym, DISPLAY, HEAVY)) + size * 0.03 : 0;
  const wM = tw(ctx, p.main, F(size, DISPLAY, HEAVY));
  const wF = frac ? tw(ctx, frac, F(size * PO.pence, DISPLAY, HEAVY)) + size * 0.018 : 0;
  return { wS, wM, wF, frac, w: wS + wM + wF };
}
const WAS = 0.15, WAS2 = 0.19;   // was-price size (× price size): tucked under the pence / beside whole pounds
/** Extra width the was-price needs beside the price (0 when it tucks under the pence). */
function wasExtra(ctx, price, was, size) {
  if (!was) return 0;
  const P = priceParts(ctx, price, size);
  const ww = tw(ctx, cleanPrice(was), F(size * (P.frac ? WAS : WAS2), MONO, 400)) + size * 0.05;
  return P.frac ? Math.max(0, ww - P.wF) : ww + size * 0.1;
}
const priceRowW = (ctx, price, was, size) => priceParts(ctx, price, size).w + wasExtra(ctx, price, was, size);
/** Biggest price size ≤ max whose price (+ was-price) fits maxW and whose numerals fit maxCap tall. */
function fitPriceRow(ctx, price, was, maxW, max, maxCap = Infinity) {
  let s = fitPrice(ctx, price, maxW, max, PO, maxCap);
  while (was && s > 8 && priceRowW(ctx, price, was, s) > maxW) s *= 0.96;
  return s;
}
/** The price on the table: big numerals, raised £ and pence, the was-price tucked under the pence. Returns its width. */
function priceRow(ctx, price, was, x, base, size, ink, wasInk = ink) {
  if (!price) return 0;
  const P = priceParts(ctx, price, size);
  const p = drawPrice(ctx, price, x, base, size, { ...PO, fill: ink });
  if (was) {
    const wx = P.frac ? x + P.wS + P.wM + size * 0.05 : x + p.w + size * 0.1;
    drawWas(ctx, was, wx, base - size * 0.015, size * (P.frac ? WAS : WAS2), { family: MONO, weight: 400, fill: wasInk, alpha: 0.85 });
  }
  return p.w + (was && !P.frac ? wasExtra(ctx, price, was, size) : 0);
}

// ───────── product photo ─────────
/**
 * The word-free product photo (pack-studio.js adds it as 'spotlight-photo'): the poster's stage and nothing else — the
 * disc rising behind and the dish on the table band, bigger than on any poster and centred together with its shadow.
 * The poster's colours and hard key light from the left in every format, but a clean studio shot: the disc flat (no
 * glow) and one crisp shadow, the plate's, board's or coaster's own. Food rising above its plate (a bun, a glass) throws
 * no long shadow across the table here: painted under the plate, only a detached sliver of it showed.
 */
function photo(ctx, W, H, data) {
  const I = info(data), S = Math.min(W, H), r = H / W;
  const wide = r < 0.8, square = !wide && r < 1.15, story = r > 1.6;
  const img0 = I.dishes[0] && I.dishes[0].image;
  const img = img0 && (img0.width || img0.naturalWidth) && (img0.height || img0.naturalHeight) ? img0 : null;
  const sh = img ? shapeOf(img) : null, asp = sh && sh.asp > 0 ? sh.asp : 1.5;
  const C = colours(pickSwatch(data, { prefer: ['tomato', 'cobalt', 'marigold', 'tangerine', 'mint', 'grass'], dish: img }));
  const wider = Math.max(-0.06, Math.min(0.18, (asp - 1.6) * 0.12));   // flat dishes (a sushi board) may run wider
  // the crisp shadow lies `off` right of the dish (× its width, as shadows() offsets it): in a portrait or square frame
  // the dish and its shadow keep at least 4.5 % of the width clear on each side, so no rim grazes the frame's edge
  const offK = Math.min(0.05 / asp, 0.035), fit = W * (1 - 2 * 0.045) / (1 + offK);
  // the disc's top and the dish's front keep clear of the frame (a little more air above the disc than under the
  // dish); a story keeps Instagram's top bar and reply bar clear
  const top = story ? H * 0.1 : wide ? S * 0.06 : S * 0.085, bot = story ? H * 0.13 : wide ? S * 0.05 : S * 0.06;
  // (a story's dish is as wide as the frame allows; a tall drink may stand half its height)
  const opts = { gapMin: S * 0.025, ...(wide ? { wMax: W * (0.56 + wider * 0.5), dhMax: H * 0.7, Rmin: H * 0.25, Rmax: H * 0.46 }
    : story ? { wMax: fit, dhMax: H * 0.5, Rmin: W * 0.3, Rmax: W * 0.45 }
    : square ? { wMax: Math.min(fit, W * Math.min(0.9, 0.84 + wider)), dhMax: H * 0.62, Rmin: W * 0.24, Rmax: W * 0.4 }
    : { wMax: Math.min(fit, W * Math.min(0.92, 0.86 + wider)), dhMax: H * 0.56, Rmin: W * 0.26, Rmax: W * 0.42 }) };   // last: Instagram post
  // the dish as big as the frame allows while the disc stays big beside it (at least Rmin, or 0.62 of the plate's
  // half-width): the dish shrinks only as far as that needs (solveStage's own Rmin can leap to a much smaller dish
  // framed by a ring when Rmin lands inside the radii it refuses)
  const V = H - top - bot;
  let st = null;
  for (let k = 0; k < 33 && !st; k++) {
    const f = 1 - 0.015 * k, s = solveStage(sh, V, { ...opts, wMax: opts.wMax * f, dhMax: opts.dhMax * f, Rmin: 0 });
    if (s.R >= Math.min(opts.Rmin, 0.62 * s.dh * asp / 2)) st = s;
  }
  st = st || solveStage(sh, V, opts);
  // the dish and its shadow centred as one: the dish moves left by half the shadow's offset. The disc goes between the
  // frame's centre and the centre of what stands in front of it (the food rising off the plate — a bun, a glass, a cake
  // slice that isn't central on its plate — else the whole dish), weighted so both its gaps look even: its margins to
  // the frame's sides and the ring it shows beside that food (or the plate's overhang past it); the narrower stays truer
  const off = Math.min(st.dh * 0.05, st.dh * asp * 0.035), cx = W / 2 - off / 2, dw = st.dh * asp;
  const fx = st.tall ? cx + dw * ((sh.x0 + sh.x1) / 2 - 0.5) : cx, fw = dw * (st.tall ? sh.x1 - sh.x0 : 1) / 2;
  const margin = Math.max(1, W / 2 - st.R), ring = Math.max(1, Math.abs(st.R - fw));
  const lay = { ...place(st, top, H - bot, cx, img), cx: W / 2 + (fx - W / 2) * margin / (margin + ring) };
  // food standing above its plate's far rim (a bun, a cake slice, a nori sheet) throws no crisp copy onto the table
  // behind the plate
  const cut = sh ? Math.max(sh.riser ? sh.top : 0, sh.body || 0) : 0;
  ctx.save();
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';   // the scan scaled up as cleanly as it goes
  scene(ctx, W, H, C, { ...lay, tall: false }, img, sh, { L: -1, glow: 0, cut });
  ctx.restore();
}

export default {
  id: 'spotlight',
  name: 'Spotlight',
  style: 'Studio',
  description: 'Your dish on a table in front of a big circle of your brand colour, like a rising sun, with a bold headline and the price',
  formats: ['a4', 'a3', 'ig-post', 'ig-story', 'square', 'screen', 'table-card'],
  dishes: { min: 1, max: 1 },
  fonts: [DISPLAY, MONO],
  defaults: { headline: '' },   // no headline typed → the dish's own name, which fits any dish
  headlines: ['THE MAIN EVENT', 'STAR OF THE SHOW', 'NEW IN', 'TONIGHT ONLY'],
  photo: true,   // also draws a word-free product photo when data.photo (see pack-studio.js)
  async render(ctx, W, H, data) {
    if (data.photo) { photo(ctx, W, H, data); return; }   // the scene only: no words, price or QR
    await Promise.all([
      ensureExtra('Funnel+Display:wght@400;800', [`800 64px "${DISPLAY}"`, `400 64px "${DISPLAY}"`]),
      ensureExtra('DM+Mono:wght@400;500', [`500 64px "${MONO}"`, `400 64px "${MONO}"`]),
    ]);
    const I = info(data), S = Math.min(W, H), r = H / W;
    const wide = r < 0.8, square = !wide && r < 1.15, story = r > 1.6, print = r > 1.35 && r < 1.6;   // print: A4 / A3 / table card
    const img0 = I.dishes[0] && I.dishes[0].image;
    const img = img0 && (img0.width || img0.naturalWidth) && (img0.height || img0.naturalHeight) ? img0 : null;   // (not loaded: no dish)
    const sh = img ? shapeOf(img) : null, asp = sh && sh.asp > 0 ? sh.asp : 1.5;
    const sw = pickSwatch(data, { prefer: ['tomato', 'cobalt', 'marigold', 'tangerine', 'mint', 'grass'], dish: img });
    const C = colours(sw);
    const m = S * 0.07, ms = S * 0.022;
    const head = headlineOf(I, 'The main event').toUpperCase();
    const price = I.price, was = I.was;
    const qrS = S * (wide ? 0.14 : 0.13);
    const cap = capH(ctx, DISPLAY, HEAVY);
    const foot = [I.phone, I.address].filter(Boolean).join('  ·  ');
    const micro = microBoxes(ctx, I.name, I.when, m, W - m, (wide ? m : story ? H * 0.07 : m) + ms, ms, MONO, { weight: 500, em: 0.2 });
    const microL = micro.lines;
    const wider = Math.max(-0.06, Math.min(0.18, (asp - 1.6) * 0.12));   // flat dishes (a sushi board) may run wider

    if (!wide) {
      // ── layout ──
      const top = story ? H * 0.07 : m;
      const bot = story ? H * 0.12 : m;   // a story keeps its bottom 12 % clear for Instagram's reply bar
      const stick = square;               // a square has no height for a price row: the price becomes a sticker on the disc
      const hTop = top + ms * (microL > 1 ? 4.3 : 2.6);
      const inc = I.includes ? fitIncludes(ctx, I.includes, W - 2 * m, S * 0.038, S * 0.026, 1) : null;
      // the table's furniture, bottom up: footer row, the QR in the corner, the price above the footer
      const footY = H - bot;
      const qrTop = I.qr ? footY - qrS - ms * 2 : footY;
      const footTop = foot ? footY - ms * 1.9 : footY;
      let ps = 0, pBase = 0, pw = 0;
      if (price && !stick) {
        const pAvail = W - 2 * m - (I.qr ? qrS + m * 0.9 : 0);
        pBase = footY - (foot ? ms * 2.6 : ms * 0.4);
        ps = fitPriceRow(ctx, price, was, pAvail, S * (story ? 0.2 : 0.19));
        pw = priceRowW(ctx, price, was, ps);
      }
      const obst = [];
      if (I.qr) obst.push(grow({ x: W - m - qrS, y: qrTop, w: qrS, h: footY - qrTop }, S * 0.06, S * 0.04));
      if (ps) obst.push(grow({ x: m, y: pBase - ps * cap, w: pw, h: ps * cap }, S * 0.05, S * 0.04));
      // the disc + the dish fill the space between the words and the table's furniture; the dish comes down as far as
      // it can without touching the price or the QR (no price: it may stand beside the QR, just above the footer)
      const lowest = footTop - S * (foot ? 0.035 : 0.02);
      const safe = Math.min(lowest, I.qr ? qrTop - S * 0.04 : Infinity, ps ? pBase - ps * cap - S * 0.04 : Infinity) - 1;
      const opts = { gapMin: S * 0.025, ...(story ? { wMax: W * Math.min(0.94, 0.88 + wider), dhMax: S * 0.66, Rmin: W * 0.22, Rmax: W * 0.45, target: 0.84 }
        : square ? { wMax: W * Math.min(0.78, 0.68 + wider), dhMax: S * 0.52, Rmin: W * 0.17, Rmax: W * 0.34, target: 0.6 }
        : print ? { wMax: W * Math.min(0.9, 0.8 + wider), dhMax: S * 0.62, Rmin: W * 0.2, Rmax: W * 0.44, target: 0.76 }
        : { wMax: W * Math.min(0.88, 0.78 + wider), dhMax: S * 0.58, Rmin: W * 0.18, Rmax: W * 0.42, target: 0.72 }) };   // last: Instagram post
      const plan = (hf) => {
        const y0 = hTop + hf.size * cap + (hf.lines.length - 1) * hf.size * hf.lh + (inc ? inc.size * 1.8 : 0) + S * 0.04;
        return { hf, y0, lay: stage(img, sh, y0, floorsBetween(lowest, safe), obst, W / 2, opts, [opts.wMax, opts.wMax * 0.9, opts.wMax * 0.8]) };
      };
      // the headline: as big as it fits on up to three lines; a short one that would starve the stage goes on one
      // line instead, as long as that line stays big (≥ 0.55 × the full size) and the dish gains at least 10 %
      const hMax = S * (story ? 0.19 : square ? 0.13 : 0.17), hBox = H * (story ? 0.2 : square ? 0.13 : 0.18);
      let P = plan(fitHead(ctx, head, W - 2 * m, hBox, { maxSize: hMax, minSize: S * 0.06, lines: 3 }));
      if (P.hf.lines.length > 1 && P.lay.dh * asp < W * opts.target) {
        const one = fitHead(ctx, head, W - 2 * m, hBox, { maxSize: hMax, minSize: Math.max(S * 0.06, hMax * 0.55), lines: 1 });
        if (one.ok) { const P1 = plan(one); if (P1.lay.dh > P.lay.dh * 1.1) P = P1; }
      }
      const { hf, y0, lay } = P;
      // ── paint, back to front ──
      // the key light comes from the left (shadows fall right); in the square the dish may come down beside the QR,
      // so the light comes from the right and the shadow falls across the empty left of the table
      scene(ctx, W, H, C, lay, img, sh, { L: stick ? 1 : -1 });
      microRow(ctx, I.name, I.when, m, W - m, top + ms, ms, MONO, C.ink, { weight: 500, em: 0.2 });
      const y = drawBlock(ctx, hf, m - hf.size * 0.03, hTop, C.ink, { cap });
      if (inc) drawIncludes(ctx, inc, m, y + inc.size * 1.8, C.ink);
      if (ps) priceRow(ctx, price, was, m, pBase, ps, C.priceInk, C.wasInk);
      if (price && stick) {
        // on the disc's rim, upper right, at the first spot that covers no food, keeps clear of the words and the QR,
        // and never just grazes the table's edge (its rim either clears the horizon or clearly overlaps it)
        const pr = S * 0.1, q = I.qr ? grow({ x: W - m - qrS, y: qrTop, w: qrS, h: footY - qrTop }, S * 0.02) : null;
        let best = null;
        for (const d of [1.0, 1.1, 1.2]) for (const a of [-0.62, -0.48, -0.76, -0.34, -0.9, -0.2, -1.05]) {
          const px = Math.min(W - m - pr, lay.cx + Math.cos(a) * lay.R * d), py = Math.max(y0 + pr * 0.85, lay.cy + Math.sin(a) * lay.R * d);
          const inQ = q && px + pr > q.x && py + pr > q.y;
          const graze = Math.abs(py + pr - lay.horizon) < pr * 0.2;
          const hit = foodUnder(img, lay.dr, px, py, pr * 1.18) + (inQ ? 1e4 : 0) + (graze ? 50 : 0);
          if (!best || hit < best.hit) best = { px, py, hit };
          if (!hit) break;
        }
        priceSticker(ctx, best.px, best.py, pr, { price, was, fill: C.pop, ink: C.popInk, family: DISPLAY, weight: HEAVY, labelFamily: MONO, rot: -0.1 });
      }
      if (I.qr) qrBlock(ctx, I.qr, W - m - qrS, qrTop, qrS, { caption: 'Menu', family: MONO, fill: C.inkBand, capSize: ms * 0.9 });
      if (foot) microRow(ctx, foot, '', m, W - m - (I.qr ? qrS + m * 0.5 : 0), footY - ms * 0.2, ms * 0.9, MONO, C.inkBand, { weight: 500, em: 0.16 });
      return;
    }

    // ── screen 16:9: the words on the left (headline on the wall, price on the table under it), the disc + dish right
    // of centre. The QR takes the bottom-right corner, so the key light comes from the right and the shadow falls left. ──
    const footY = H - m;
    const qrX = W - m - qrS, qrTop = footY - qrS - ms * 2;
    const textTop = m + ms * (microL > 1 ? 4.9 : 3.2);   // under the micro row
    const cx = W * (price ? 0.645 : 0.62);
    const obst = I.qr ? [grow({ x: qrX, y: qrTop, w: qrS, h: qrS + ms * 2 }, S * 0.05, S * 0.04)] : [];
    const opts = { wMax: W * (price ? 0.5 : 0.56), dhMax: H * 0.64, Rmin: H * 0.23, Rmax: H * 0.46, gapMin: S * 0.025 };
    const lowest = footY - S * 0.015, safe = I.qr ? Math.min(lowest, qrTop - S * 0.04) - 1 : lowest;
    const solveFrom = (y0) => stage(img, sh, y0, floorsBetween(lowest, safe), obst, cx, opts, [opts.wMax, opts.wMax * 0.9, opts.wMax * 0.8]);
    // the disc may rise to the top margin where the micro row's words leave room for it; otherwise it starts under them
    let lay = solveFrom(m * 1.1);
    if (micro.boxes.some((q) => circleHits(lay.cx, lay.cy, lay.R, grow(q, ms * 1.2)))) lay = solveFrom(textTop);
    const leftEdge = Math.min(lay.cx - lay.R, lay.dr ? lay.dr.x : lay.cx - lay.R);
    // the words: headline + includes on the wall, centred between the micro row and the horizon
    const colW = lay.cx - lay.R - m - W * 0.035;
    const zoneH = lay.horizon - textTop - S * 0.05;
    const hf = headline(ctx, head, colW, zoneH * 0.78, { maxSize: H * 0.2, minSize: H * 0.07, one: 0.55 });
    const inc = I.includes ? fitIncludes(ctx, I.includes, colW, H * 0.042, H * 0.028, 2) : null;
    const blockH = hf.size * cap + (hf.lines.length - 1) * hf.size * hf.lh + (inc ? inc.size * 1.8 + (inc.lines.length - 1) * inc.size * 1.3 : 0);
    const hTop = textTop + Math.max(0, (zoneH - blockH) * 0.45);
    // the price on the table under the words; a tall dish's shadow (falling left) stops short of it
    const pBase = footY - (foot ? ms * 2.6 : ms * 0.4);
    const ps = price ? fitPriceRow(ctx, price, was, Math.min(W * 0.32, leftEdge - m - W * 0.05), H * 0.2, (pBase - lay.horizon - H * 0.06) / cap) : 0;
    const pRight = price ? m + priceRowW(ctx, price, was, ps) : m;
    let reach = 1.9;
    if (lay.tall && lay.dr && sh) {
      const baseX = lay.dr.x + lay.dr.w * (sh.x0 + sh.x1) / 2, half = lay.dr.w * (sh.x1 - sh.x0) / 2;
      reach = Math.max(0.9, Math.min(1.9, (baseX - half - pRight - S * 0.06) / (0.9 * sh.eq * lay.dh)));
    }
    scene(ctx, W, H, C, lay, img, sh, { L: 1, reach });
    microRow(ctx, I.name, I.when, m, W - m, m + ms, ms, MONO, C.ink, { weight: 500, em: 0.2 });
    const y = drawBlock(ctx, hf, m - hf.size * 0.03, hTop, C.ink, { cap });
    if (inc) drawIncludes(ctx, inc, m, y + inc.size * 1.8, C.ink);
    if (price) priceRow(ctx, price, was, m, pBase, ps, C.priceInk, C.wasInk);
    if (I.qr) qrBlock(ctx, I.qr, qrX, qrTop, qrS, { caption: 'Menu', family: MONO, fill: C.inkBand, capSize: ms * 0.9 });
    if (foot) microRow(ctx, foot, '', m, Math.max(W * 0.3, leftEdge - W * 0.03), footY - ms * 0.2, ms * 0.9, MONO, C.inkBand, { weight: 500, em: 0.16 });
  },
};
