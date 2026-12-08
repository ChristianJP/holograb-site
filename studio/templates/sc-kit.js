// studio-colour kit — the 2026 colour-block look from the owner's moodboard (Dec 2026): saturated seamless backdrops,
// one hard key light with crisp cast shadows, plinths, spotlight discs, two-tone splits, gingham paper and floating
// hero shots. Real food only: every dish is the restaurant's own scan cut-out — the scene is colour, light and shadow,
// never drawn food. Type, prices and QR come from mc-kit.js (re-exported here, so a template imports from one place).
//
// Colour: the owner's brand colour (restaurant.accent) is snapped to the nearest swatch below, so a restaurant's posters
// stay on brand; each template decides which ROLE the brand colour plays (backdrop, plinth, disc, one half of a split…)
// and takes the partner colour for the other role, so the gallery still shows variety.
//
// Performance: templates draw at full export size (a scaled ctx for gallery thumbnails). Every offscreen step here is
// done at the canvas's real device resolution (devScale) and cached per image, so thumbnails stay quick.
import {
  mkCanvas, rng, hex, rgba, hue, trimmed, aspect, dishRect, F, tx, tw, fitSize, clip, wrap, fitBlock, drawBlock, capH,
  sentence, stop, items, listSentence, info, cleanPrice, priceW, fitPrice, drawPrice, drawWas, microRow, sticker, rr, qrBlock, ensureExtra,
} from './mc-kit.js';
export {
  mkCanvas, rng, hex, rgba, hue, trimmed, aspect, dishRect, F, tx, tw, fitSize, clip, wrap, fitBlock, drawBlock, capH,
  sentence, stop, items, listSentence, info, cleanPrice, priceW, fitPrice, drawPrice, drawWas, microRow, sticker, rr, qrBlock, ensureExtra,
};

// ───────── colour ─────────
const toHex = (a) => '#' + a.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
/** Mix two colours (t = 0 → a, 1 → b). */
export function mix(a, b, t) { const A = hex(a) || [0, 0, 0], B = hex(b) || [0, 0, 0]; return toHex(A.map((v, i) => v + (B[i] - v) * t)); }
export const shade = (c, t) => mix(c, '#000000', t);
export const tint = (c, t) => mix(c, '#ffffff', t);
/** Relative luminance (WCAG). */
export function lum(c) {
  const a = (hex(c) || [0, 0, 0]).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
}
export const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** Whichever of dark/light reads better on bg. */
export const inkOn = (bg, dark = '#141210', light = '#FFFFFF') => (contrast(bg, dark) >= contrast(bg, light) ? dark : light);
/** Hue distance in degrees (0–180). */
export const hueDist = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };

/** The moodboard's backdrops. bg = wall, floor = the sweep's floor, ink = text on it, pop = its partner colour,
 *  deep = a dark tone of it (for a table band or a spotlight surround). hue = for matching the brand colour. */
export const SWATCHES = {
  marigold:  { bg: '#FFB81C', floor: '#F4A60C', ink: '#1C1305', pop: '#D7261E', deep: '#8A5A00', hue: 42 },
  tomato:    { bg: '#E8402E', floor: '#D93322', ink: '#FFF8F0', pop: '#FFC21F', deep: '#8E1A10', hue: 6 },
  cherry:    { bg: '#B3141F', floor: '#A10F19', ink: '#FFF1E8', pop: '#FFB81C', deep: '#5E070D', hue: 355 },
  tangerine: { bg: '#FF7A1A', floor: '#F26A0B', ink: '#1C0F05', pop: '#2457D6', deep: '#9A3F00', hue: 25 },
  mint:      { bg: '#86DBAB', floor: '#73CD99', ink: '#0E2A1B', pop: '#E8402E', deep: '#2E7A50', hue: 148 },
  grass:     { bg: '#2FA35A', floor: '#27914F', ink: '#F4FFF6', pop: '#FFC21F', deep: '#145A2E', hue: 142 },
  racing:    { bg: '#0F5B3A', floor: '#0B4C30', ink: '#F6F0E2', pop: '#FF7A1A', deep: '#062C1C', hue: 154 },
  cobalt:    { bg: '#2457D6', floor: '#1E4ABD', ink: '#F5F7FF', pop: '#FFC21F', deep: '#10276E', hue: 224 },
  sky:       { bg: '#8FD0F2', floor: '#7CC3EA', ink: '#0B2236', pop: '#E8402E', deep: '#2F6E99', hue: 200 },
  bubblegum: { bg: '#FF8FB8', floor: '#F57BA6', ink: '#2A0B16', pop: '#2457D6', deep: '#A83A66', hue: 338 },
};
export const swatch = (key) => ({ key, ...(SWATCHES[key] || SWATCHES.tomato) });
const NAMES = { marigold: 'Marigold', tomato: 'Tomato', cherry: 'Cherry', tangerine: 'Tangerine', mint: 'Mint', grass: 'Grass', racing: 'Racing green', cobalt: 'Cobalt', sky: 'Sky', bubblegum: 'Bubblegum' };
/** The colour row the studio shows for this pack (the brand colour comes first, added by the studio). */
export const COLOURS = Object.entries(SWATCHES).map(([key, s]) => ({ key, bg: s.bg, name: NAMES[key] || key }));

const toneCache = new WeakMap();
/** Dominant colour of a dish cut-out: { h (deg), s (0–1), l (0–1) } from its visible, saturated pixels. */
export function dishTone(img) {
  const t = trimmed(img);
  if (!t) return { h: 30, s: 0.4, l: 0.5 };
  if (toneCache.has(t)) return toneCache.get(t);
  let out = { h: 30, s: 0.4, l: 0.5 };
  try {
    const n = 40, c = mkCanvas(n, n), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(t, 0, 0, n, n);
    const d = g.getImageData(0, 0, n, n).data, bins = new Float32Array(36);
    let sw = 0, ss = 0, sl = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 160) continue;
      const k = hue(toHex([d[i], d[i + 1], d[i + 2]])); if (!k) continue;
      const w = k.s * (1 - Math.abs(k.l - 0.5) * 1.4);
      if (w > 0) bins[Math.floor(k.h / 10) % 36] += w;
      ss += k.s; sl += k.l; sw += 1;
    }
    let best = 0; for (let i = 1; i < 36; i++) if (bins[i] > bins[best]) best = i;
    if (sw) out = { h: best * 10 + 5, s: ss / sw, l: sl / sw };
  } catch (e) { /* tainted or empty: keep the default */ }
  toneCache.set(t, out);
  return out;
}

/** The brand colour snapped to a swatch key (null when the brand colour is grey/black/white). */
export function brandKey(accent) {
  const k = hue(accent || '');
  if (!k || k.s < 0.2) return null;
  if (k.l > 0.78 && (k.h >= 300 || k.h < 20)) return 'bubblegum';
  let best = null, bd = 1e9;
  for (const [key, s] of Object.entries(SWATCHES)) {
    if (key === 'racing' || key === 'cherry' || key === 'sky' || key === 'mint') continue;   // tones: picked by lightness below
    const dd = hueDist(s.hue, k.h); if (dd < bd) { bd = dd; best = key; }
  }
  // dark brand colours → the deep tone of their family; pale ones → the light tone
  if (best === 'tomato' && k.l < 0.38) return 'cherry';
  if (best === 'grass' && k.l < 0.32) return 'racing';
  if (best === 'grass' && k.l > 0.62) return 'mint';
  if (best === 'cobalt' && k.l > 0.62) return 'sky';
  return best;
}

/**
 * Pick the swatch for a role. Order: the colour the owner tapped (data.colour), else the brand colour, then `prefer`. A swatch is skipped when it would
 * swallow the dish (a red pizza on red: same hue and the dish is vivid) or when it's in `avoid` (e.g. the colour
 * already used for the backdrop). Returns { key, bg, floor, ink, pop, deep, hue }.
 */
export function pickSwatch(data, { prefer = ['tomato', 'marigold', 'cobalt', 'mint', 'tangerine', 'grass'], avoid = [], dish = null, brand = true } = {}) {
  const tone = dish ? dishTone(dish) : null;
  const chosen = brand && data && SWATCHES[data.colour] ? data.colour : null;   // the owner tapped a colour in the studio
  const order = [...(brand ? [chosen || brandKey(data?.restaurant?.accent)] : []), ...prefer, ...Object.keys(SWATCHES)].filter(Boolean);
  const clash = (key) => tone && tone.s > 0.42 && hueDist(SWATCHES[key].hue, tone.h) < 16;
  const key = order.find((k) => SWATCHES[k] && !avoid.includes(k) && !clash(k)) || order.find((k) => SWATCHES[k] && !avoid.includes(k)) || 'tomato';
  return swatch(key);
}
/** The partner swatch for a second role (plinth, disc, other half of a split): the swatch whose bg is closest to `of.pop`. */
export function partnerOf(of, { avoid = [] } = {}) {
  const target = hue(of.pop) || { h: 0 };
  let best = 'marigold', bd = 1e9;
  for (const [key, s] of Object.entries(SWATCHES)) {
    if (key === of.key || avoid.includes(key)) continue;
    const dd = hueDist(s.hue, target.h) + Math.abs((hue(s.bg)?.l || 0.5) - (target.l || 0.5)) * 60;
    if (dd < bd) { bd = dd; best = key; }
  }
  return swatch(best);
}

// ───────── device resolution ─────────
/** Pixels per poster unit at the current transform (1 at full export size, ~0.05 for a gallery thumbnail). */
export function devScale(ctx) {
  try { const m = ctx.getTransform(); return Math.max(0.02, Math.hypot(m.a, m.b)); } catch (e) { return 1; }
}

// ───────── backdrops ─────────
/**
 * Seamless studio sweep: the wall colour curving into a slightly darker floor at `horizon` (y), a broad pool of key
 * light (light = { x, y, r } in poster px, amount 0–1) and a gentle falloff to the corners. floor = null → wall only.
 */
export function sweep(ctx, W, H, { wall, floor = null, horizon = H * 0.62, soft = H * 0.08, light = null, amount = 0.16, vignette = 0.14 } = {}) {
  ctx.save();
  ctx.fillStyle = wall; ctx.fillRect(0, 0, W, H);
  if (floor) {
    const g = ctx.createLinearGradient(0, horizon - soft, 0, horizon + soft);
    g.addColorStop(0, rgba(hex(floor), 0)); g.addColorStop(1, rgba(hex(floor), 1));
    ctx.fillStyle = g; ctx.fillRect(0, horizon - soft, W, H - horizon + soft);
  }
  if (light && amount > 0) {
    const g = ctx.createRadialGradient(light.x, light.y, 0, light.x, light.y, light.r);
    g.addColorStop(0, `rgba(255,255,255,${amount})`); g.addColorStop(0.6, `rgba(255,255,255,${amount * 0.35})`); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  if (vignette > 0) {
    const R = Math.hypot(W, H) * 0.62;
    const g = ctx.createRadialGradient(W / 2, H * 0.45, R * 0.45, W / 2, H * 0.45, R);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${vignette})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
}

/** Flat disc (spotlight / backing circle) with an optional soft inner glow. */
export function disc(ctx, cx, cy, r, color, { glow = 0.12 } = {}) {
  ctx.save();
  ctx.fillStyle = color; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  if (glow > 0) {
    const g = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.3, 0, cx, cy, r);
    g.addColorStop(0, `rgba(255,255,255,${glow})`); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// ───────── shadows ─────────
const silCache = new WeakMap();
/** The dish's silhouette (flat colour, alpha kept) at a given pixel size, optionally blurred — cached. */
function silhouette(img, w, h, color, blurPx) {
  const t = trimmed(img); if (!t) return null;
  const W = Math.max(1, Math.round(w)), H = Math.max(1, Math.round(h)), b = Math.max(0, Math.round(blurPx));
  let m = silCache.get(t); if (!m) { m = new Map(); silCache.set(t, m); }
  const key = `${W}x${H}:${color}:${b}`;
  if (m.has(key)) return m.get(key);
  const pad = b * 2, c = mkCanvas(W + pad * 2, H + pad * 2), g = c.getContext('2d');
  if (b && 'filter' in g) g.filter = `blur(${b}px)`;
  const s = mkCanvas(W, H), sg = s.getContext('2d');
  sg.drawImage(t, 0, 0, W, H); sg.globalCompositeOperation = 'source-in'; sg.fillStyle = color; sg.fillRect(0, 0, W, H);
  g.drawImage(s, pad, pad);
  const out = { c, pad };
  if (m.size > 24) m.clear();
  m.set(key, out);
  return out;
}

/**
 * Hard key-light shadow thrown onto the FLOOR: the dish's silhouette flattened and pushed away from the light, darkest
 * at the dish and fading with distance. r = the dish's drawn rect. dir = +1 shadow falls right (light from the left),
 * -1 falls left. length = how far it reaches (× dish height), squash = how flat it lies (0.15 low sun … 0.5 high light),
 * base = 0–1 of the rect's height where the dish touches the floor. soft = edge softness (× dish width).
 */
export function floorShadow(ctx, img, r, { dir = 1, length = 0.9, squash = 0.32, color = 'rgba(0,0,0,0.30)', base = 0.94, soft = 0.012, fade = 0.55 } = {}) {
  if (!img || !r) return;
  const k = devScale(ctx);
  const sh = silhouette(img, r.w * k, r.h * k, '#000', r.w * k * soft);
  if (!sh) return;
  const alpha = (/[\d.]+\)\s*$/.exec(color) || [0, '0.3'])[0]; const a = parseFloat(alpha) || 0.3;
  const sw = sh.c.width, shh = sh.c.height;
  // pre-fade: darkest at the base, lighter toward the far end
  const f = mkCanvas(sw, shh), fg = f.getContext('2d');
  fg.drawImage(sh.c, 0, 0);
  fg.globalCompositeOperation = 'destination-in';
  const gr = fg.createLinearGradient(0, shh, 0, 0);
  gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, `rgba(0,0,0,${Math.max(0, 1 - fade)})`);
  fg.fillStyle = gr; fg.fillRect(0, 0, sw, shh);
  const bx = r.x + r.w / 2, by = r.y + r.h * base;
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.translate(bx, by);
  // flatten onto the floor and shear away from the light; length stretches it
  const shear = dir * length / Math.max(0.05, squash) * 0.5;
  ctx.transform(1, 0, -shear * squash, squash * length, 0, 0);
  ctx.scale(1 / k, 1 / k);
  ctx.drawImage(f, -sw / 2, -shh + sh.pad * 0.5);
  ctx.restore();
}

/**
 * Hard shadow thrown onto the WALL behind (the dish close to a backdrop under a front-side light): the silhouette
 * offset sideways and a touch up. dx, dy are fractions of the dish width/height.
 */
export function wallShadow(ctx, img, r, { dx = 0.07, dy = -0.03, color = 'rgba(0,0,0,0.22)', soft = 0.01, scale = 1.0 } = {}) {
  if (!img || !r) return;
  const k = devScale(ctx);
  const w = r.w * scale, h = r.h * scale;
  const sh = silhouette(img, w * k, h * k, '#000', r.w * k * soft);
  if (!sh) return;
  const a = parseFloat((/[\d.]+\)\s*$/.exec(color) || [0, '0.22'])[0]) || 0.22;
  ctx.save(); ctx.globalAlpha *= a;
  ctx.translate(r.x + r.w / 2 + r.w * dx, r.y + r.h / 2 + r.h * dy);
  ctx.scale(1 / k, 1 / k);
  ctx.drawImage(sh.c, -sh.c.width / 2, -sh.c.height / 2);
  ctx.restore();
}

/** Tight contact shadow right under the dish (where it touches the surface). */
export function contactShadow(ctx, r, { base = 0.94, spread = 0.86, flat = 0.07, color = 'rgba(0,0,0,0.35)' } = {}) {
  if (!r) return;
  const cx = r.x + r.w / 2, cy = r.y + r.h * base, rx = r.w * 0.5 * spread, ry = Math.max(1, r.h * flat);
  const a = parseFloat((/[\d.]+\)\s*$/.exec(color) || [0, '0.35'])[0]) || 0.35;
  ctx.save(); ctx.translate(cx, cy); ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(0.5, `rgba(0,0,0,${a * 0.45})`); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill(); ctx.restore();
}

/** Draw the trimmed dish into rect r (optionally rotated about its centre). */
export function drawCut(ctx, img, r, { rot = 0, alpha = 1 } = {}) {
  const t = trimmed(img); if (!t || !r) return;
  ctx.save(); ctx.globalAlpha *= alpha;
  if (rot) { ctx.translate(r.x + r.w / 2, r.y + r.h / 2); ctx.rotate(rot); ctx.drawImage(t, -r.w / 2, -r.h / 2, r.w, r.h); }
  else ctx.drawImage(t, r.x, r.y, r.w, r.h);
  ctx.restore();
}

/**
 * The studio hero: floor shadow + contact shadow + the dish, standing with its base at `baseY`, centred on cx, as big as
 * fits maxW × maxH. Returns the drawn rect. ctx = null → only measures (returns the rect it would draw).
 */
export function hero(ctx, img, cx, baseY, maxW, maxH, { dir = 1, length = 0.95, squash = 0.3, shadow = 'rgba(0,0,0,0.40)', contact = 'rgba(0,0,0,0.38)', base = 0.94, soft = 0.006 } = {}) {
  const t = trimmed(img); if (!t) return null;
  const s = Math.min(maxW / t.width, maxH / t.height), w = t.width * s, h = t.height * s;
  const r = { x: cx - w / 2, y: baseY - h * base, w, h };
  if (!ctx) return r;   // size-only probe: where the dish would go
  if (shadow) floorShadow(ctx, img, r, { dir, length, squash, color: shadow, base, soft, fade: 0.45 });   // one clean key-light shadow
  if (contact) contactShadow(ctx, r, { base, color: contact });
  drawCut(ctx, img, r);
  return r;
}

// ───────── studio finish (the "Blender" pass) ─────────
const finCache = new WeakMap();
/**
 * Light the scanned dish like a studio render: a punchy grade, a soft key light from the upper left, ambient occlusion
 * low down, a gentle bloom on the brightest highlights and a rim / bounce light on the far edges (tinted by the
 * backdrop, the way a coloured wall lights the edge of a real dish). Every effect stays inside the dish's own
 * silhouette, so alpha, trims, shadows and layouts don't move. Cached per image and settings. `live` (video frames):
 * the cheap parts only (no bloom). Browsers without canvas filters get the dish unchanged.
 */
// OFF by default (pack-studio.js FX = false): the owner prefers the clean scan to added lighting.
export function studioFinish(img, { rim = '#FFF1DC', rimAmt = 0.75, bloom = 0.22, grade = 'contrast(1.08) saturate(1.16) brightness(1.02)', key = 0.35, ao = 0.3, live = false } = {}) {
  if (!img) return img;
  const iw = img.width || img.naturalWidth || 0, ih = img.height || img.naturalHeight || 0;
  if (!iw || !ih) return img;
  const keyStr = `${rim}|${rimAmt}|${bloom}|${grade}|${key}|${ao}|${live}`;
  let memo = finCache.get(img);
  if (memo && memo.has(keyStr)) return memo.get(keyStr);
  let out = img;
  try {
    const c = mkCanvas(iw, ih), g = c.getContext('2d');
    if (!('filter' in g)) throw new Error('no canvas filters');
    const S = Math.max(iw, ih);
    /** A full-size layer, painted by fn, cut to the dish's silhouette. */
    const layer = (fn) => { const L = mkCanvas(iw, ih), lg = L.getContext('2d'); fn(lg); lg.filter = 'none'; lg.globalCompositeOperation = 'destination-in'; lg.drawImage(img, 0, 0); return L; };
    // grade
    g.filter = grade || 'none'; g.drawImage(img, 0, 0); g.filter = 'none';
    if (live) throw Object.assign(new Error('live'), { keep: c });   // video frames: the grade only, cheap enough for 30 fps
    // key light (soft-light from the upper left) and ambient occlusion (multiply, low down)
    if (key > 0) {
      const L = layer((lg) => { const gr = lg.createRadialGradient(iw * 0.22, ih * 0.1, 0, iw * 0.22, ih * 0.1, S * 0.95); gr.addColorStop(0, `rgba(255,248,236,${key})`); gr.addColorStop(0.55, `rgba(255,248,236,${key * 0.35})`); gr.addColorStop(1, 'rgba(0,0,0,0)'); lg.fillStyle = gr; lg.fillRect(0, 0, iw, ih); });
      g.globalCompositeOperation = 'soft-light'; g.drawImage(L, 0, 0);
    }
    if (ao > 0) {
      const L = layer((lg) => { const gr = lg.createLinearGradient(0, ih * 0.45, 0, ih); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, `rgba(20,12,6,${ao})`); lg.fillStyle = gr; lg.fillRect(0, 0, iw, ih); });
      g.globalCompositeOperation = 'multiply'; g.drawImage(L, 0, 0);
    }
    g.globalCompositeOperation = 'source-over';
    // bloom: a bright-pass of the lit dish, blurred, screened back on
    if (bloom > 0 && !live) {
      const base = mkCanvas(iw, ih); base.getContext('2d').drawImage(c, 0, 0);
      const L = layer((lg) => { lg.filter = `brightness(1.04) contrast(3.4) saturate(1.2) blur(${Math.max(1, S * 0.009)}px)`; lg.drawImage(base, 0, 0); });
      g.globalCompositeOperation = 'screen'; g.globalAlpha = bloom; g.drawImage(L, 0, 0); g.globalAlpha = 1;
    }
    // rim / bounce light: the silhouette minus itself nudged toward the key light = a crescent on the far edges
    if (rimAmt > 0) {
      const d = Math.max(1, S * 0.016);
      const M = mkCanvas(iw, ih), mg = M.getContext('2d');
      mg.drawImage(img, 0, 0); mg.globalCompositeOperation = 'source-in'; mg.fillStyle = rim; mg.fillRect(0, 0, iw, ih);
      mg.globalCompositeOperation = 'destination-out'; mg.drawImage(img, -d * 1.1, d * 0.8);
      const L = layer((lg) => { lg.filter = `blur(${Math.max(0.5, d * 0.6)}px)`; lg.drawImage(M, 0, 0); });
      g.globalCompositeOperation = 'screen'; g.globalAlpha = rimAmt; g.drawImage(L, 0, 0); g.globalAlpha = 1;
    }
    g.globalCompositeOperation = 'source-over';
    out = c;
  } catch (e) { out = e && e.keep ? e.keep : img; }
  if (live) return out;   // a fresh image every frame: nothing worth caching
  if (!memo) { memo = new Map(); finCache.set(img, memo); }
  if (memo.size > 8) memo.clear();
  memo.set(keyStr, out);
  return out;
}

// ───────── props ─────────
/**
 * Plinth the dish stands on (one-point perspective, seen from a little above). kind 'box' | 'drum'.
 * (x, y) = front-top-left corner, w × h = the front face, depth = how much of the top shows. Returns the top surface's
 * centre line y (where a dish's base should sit) and its width.
 */
export function plinth(ctx, x, y, w, h, { face, top = null, kind = 'box', depth = w * 0.16, light = 'left' } = {}) {
  const topC = top || tint(face, 0.16), dark = shade(face, 0.12);
  ctx.save();
  if (kind === 'drum') {
    const rx = w / 2, ry = depth / 2, cx = x + rx;
    // body with a soft round shading
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    const lt = light === 'left';
    g.addColorStop(0, lt ? tint(face, 0.05) : shade(face, 0.16)); g.addColorStop(0.45, face); g.addColorStop(1, lt ? shade(face, 0.18) : tint(face, 0.04));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + h); ctx.ellipse(cx, y + h, rx, ry, 0, Math.PI, 0, true); ctx.lineTo(x + w, y); ctx.closePath(); ctx.fill();
    ctx.fillStyle = topC; ctx.beginPath(); ctx.ellipse(cx, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    return { topY: y, width: w * 0.92, cx };
  }
  // box: the front face, a lit top (back edge drawn in for depth) and a thin shade line where they meet
  const inset = w * 0.06;
  ctx.fillStyle = topC;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + inset, y - depth); ctx.lineTo(x + w - inset, y - depth); ctx.lineTo(x + w, y); ctx.closePath(); ctx.fill();
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, face); g.addColorStop(1, shade(face, 0.1));
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = dark; ctx.fillRect(x, y, w, Math.max(1, h * 0.006));
  ctx.restore();
  return { topY: y - depth * 0.5, width: w - inset * 2, cx: x + w / 2 };
}

/**
 * Gingham deli paper: a sheet (cx, cy, w × h, rotated rot) with woven checks of `color` on white, a soft fold and
 * a shadow under it. cell = check size in poster px.
 */
export function gingham(ctx, cx, cy, w, h, { color = '#D7261E', cell = 60, rot = -0.08, shadow = 'rgba(0,0,0,0.22)' } = {}) {
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot);
  if (shadow) { ctx.save(); ctx.fillStyle = shadow; ctx.translate(w * 0.015, h * 0.02); ctx.fillRect(-w / 2, -h / 2, w, h); ctx.restore(); }
  ctx.beginPath(); ctx.rect(-w / 2, -h / 2, w, h); ctx.clip();
  ctx.fillStyle = '#FBF7F0'; ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.fillStyle = rgba(hex(color) || [215, 38, 30], 0.5);
  const n0 = Math.ceil(w / cell / 2) + 1, m0 = Math.ceil(h / cell / 2) + 1;
  for (let i = -n0; i <= n0; i += 1) if ((i & 1) === 0) ctx.fillRect(i * cell - cell / 2, -h / 2, cell, h);
  for (let j = -m0; j <= m0; j += 1) if ((j & 1) === 0) ctx.fillRect(-w / 2, j * cell - cell / 2, w, cell);
  // paper light: a fold across and a soft sheen
  const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
  g.addColorStop(0, 'rgba(255,255,255,0.10)'); g.addColorStop(0.48, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(0,0,0,0.05)'); g.addColorStop(1, 'rgba(0,0,0,0.02)');
  ctx.fillStyle = g; ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.restore();
}

// ───────── type helpers for this pack ─────────
/** ALL CAPS display headline fallback: the owner's headline, else the first dish's name, else `fallback`. */
export function headlineOf(I, fallback = 'Made fresh') { return (I.headline || I.dishName || fallback).trim(); }

/**
 * Round price sticker: filled circle, price centred (raised £ and pence), optional was-price and a tiny label.
 * Returns its rect. family/weight = the price font.
 */
export function priceSticker(ctx, cx, cy, R, { price, was = '', label = '', fill, ink, family, weight = 900, rot = -0.14, labelFamily = null } = {}) {
  if (!price) return null;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot);
  ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
  const o = { family, weight, sym: 0.42, pence: 0.4 };
  const ps = fitPrice(ctx, price, R * 1.45, R * 0.82, o, R * 0.62);
  const hasExtra = !!(was || label);
  const by = hasExtra ? R * (label && !was ? 0.26 : 0.18) : R * 0.27;
  drawPrice(ctx, price, 0, by, ps, { ...o, fill: ink, align: 'center' });
  const ls = R * 0.15, lf = labelFamily || family;
  if (label) tx(ctx, label.toUpperCase(), 0, by - ps * 0.86 - ls * 0.2, F(ls, lf, 700), ink, { align: 'center', em: 0.12, size: ls });
  if (was) drawWas(ctx, was, 0, by + R * 0.34, R * 0.17, { family: lf, weight: 700, fill: ink, align: 'center', alpha: 0.85 });
  ctx.restore();
  return { x: cx - R, y: cy - R, w: R * 2, h: R * 2 };
}

/** Sample data for when a template is drawn with no dish (never in practice, but must not throw). */
export const hasDish = (I) => I.dishes.length > 0;
