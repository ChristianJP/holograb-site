// Plinth — the moodboard's "taco on a lime-green cube against a mint wall". The dish stands on a solid block in the
// brand colour, against a wall in its moodboard partner colour. One hard key light from the upper left: the block's top
// face is lit and block + dish throw one crisp shadow to the right, across the floor and up the wall (projected from a
// tiny 3D model, so every edge of it agrees with the light). The price is printed huge on the block's front face like a
// label; the headline sits above in Anton caps. 2–3 dishes: a row of blocks of different heights (hero tallest, in the
// middle), each with its dish name and its own menu price; a typed deal price is printed once, on the hero block under
// 'THE DEAL', never under one dish's name. Studio pack (sc-kit.js).
import {
  info, pickSwatch, swatch, SWATCHES, mix, hueDist, dishTone, sweep, contactShadow, drawCut, plinth, hex,
  headlineOf, devScale, mkCanvas, trimmed, aspect, F, tx, tw, fitBlock, drawBlock, fitSize, clip, wrap, microRow, qrBlock,
  fitPrice, drawPrice, priceW, drawWas, cleanPrice, ensureExtra,
} from './sc-kit.js';

const DISPLAY = 'Anton', MONO = 'DM Mono';
const CAP = 0.86;                                   // Anton's cap height (em)
const PRICE = { family: DISPLAY, weight: 400, sym: 0.5, pence: 0.46 };

// The block wears the brand colour; the wall is its moodboard partner (the second choice when the hero dish's own
// colour would sink into the first).
const WALLS = {
  grass: ['mint', 'marigold'], racing: ['mint', 'marigold'], mint: ['grass', 'cobalt'],
  tomato: ['marigold', 'sky'], cherry: ['bubblegum', 'marigold'], marigold: ['tomato', 'cobalt'],
  tangerine: ['sky', 'mint'], cobalt: ['sky', 'marigold'], sky: ['cobalt', 'marigold'], bubblegum: ['cherry', 'cobalt'],
};
function pickWall(block, img) {
  const opts = WALLS[block.key] || ['marigold', 'sky'];
  const t = img ? dishTone(img) : null;
  const clash = (k) => t && t.s > 0.42 && hueDist(SWATCHES[k].hue, t.h) < 16;
  return swatch(opts.find((k) => !clash(k)) || opts[0]);
}

// ───────── colour ─────────
function toHsl(c) {
  const [r, g, b] = (hex(c) || [0, 0, 0]).map((v) => v / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;
  if (!d) return { h: 0, s: 0, l };
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: d / (1 - Math.abs(2 * l - 1)), l };
}
function fromHsl({ h, s, l }) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), o = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(1, v + o)) * 255).toString(16).padStart(2, '0')).join('');
}
/** The lit top face: the block colour lighter but just as saturated (mixing in white would grey a dark green out). */
function litTop(c) {
  const k = toHsl(c);
  return fromHsl({ h: k.h, s: k.s, l: Math.min(0.9, k.l + Math.max(0.08, Math.min(0.16, (0.95 - k.l) * 0.24))) });
}

// ───────── the light ─────────
// Oblique studio view: a point (X, Y up, Z back from the blocks' front plane) lands on the poster at (X, fy − Y − Z·K).
// The key light travels LA to the right and LC toward the wall for every unit it drops, so a point at height Y casts
// onto the floor at (X + Y·LA, Z + Y·LC) — or, when that is past the wall (depth Zw), onto the wall. Both landings are
// affine maps of this "virtual floor", so a shadow is drawn once per surface, clipped at the horizon.
// K matches the blocks' top faces (40% of their width deep) to the 3/4 camera of the scanned dishes; the light comes from
// the front-left, high enough to light the tops and low enough that each dish's silhouette lands on the wall beside it.
// G = the wall's distance behind the blocks (× hero width; far enough that the floor line hides behind the hero's top),
// DR = top-face depth.
const LIGHT = { K: 0.4, LA: 0.8, LC: 1.9, G: 0.9, DR: 0.4 };
// A dish's size on its block: area = its visual mass (block-width² units), over = widest it may be (× block width),
// overWide = the same for long slates (aspect > 2.5). One dish fills its top face; in a line-up the plates may overhang
// their blocks so the food stays large.
const ONE = { area: 0.6, over: 0.95, overWide: 0.95 };
const MANY = { area: 0.75, over: 1.1, overWide: 1.3 };

/** Virtual floor (X, Z) → poster, on the floor (below the horizon) and on the wall (above it). */
const floorMap = (sc) => [1, 0, 0, -sc.K, 0, sc.fy];
const wallMap = (sc) => [1, 0, -sc.LA / sc.LC, -1 / sc.LC, (sc.LA / sc.LC) * sc.Zw, sc.hy + sc.Zw / sc.LC];
/**
 * A dish (a flat cut-out standing on the middle line of its block's top, topY) → its shadow on the virtual floor. Only
 * the part above that line casts (the front of the plate lies on the block); its heights are scaled by b.stand, so a
 * flat plate throws a thin rim and a burger or a glass its full silhouette.
 */
function dishToFloor(sc, b) {
  const v = b.stand, e = b.h + v * b.topY;
  return [1, 0, -sc.LA * v, -sc.LC * v, sc.LA * e, b.Zd + sc.LC * e];
}

const standCache = new WeakMap();
/**
 * How much a dish stands up off its plate: 0.25 = flat (a pizza on a board, sushi on a slate, tacos on a plate) …
 * 1 = upright (a burger, a cake slice, a glass). Measured from the cut-out: how far its tallest column rises above the
 * ellipse a flat plate as wide as the dish makes in the scans' 3/4 view (about half as deep as wide, plus its rim).
 */
function standOf(img) {
  const t = trimmed(img); if (!t) return 1;
  if (standCache.has(t)) return standCache.get(t);
  let v = 1;
  try {
    const w = 96, h = Math.max(8, Math.min(400, Math.round(w * t.height / t.width)));
    const c = mkCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(t, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, op = (x, y) => d[(y * w + x) * 4 + 3] > 60;
    let widest = 0, ext = 0;
    for (let y = 0; y < h; y++) { let a = -1, z = -1; for (let x = 0; x < w; x++) if (op(x, y)) { if (a < 0) a = x; z = x; } if (a >= 0) widest = Math.max(widest, z - a + 1); }
    for (let x = 0; x < w; x++) { let a = -1, z = -1; for (let y = 0; y < h; y++) if (op(x, y)) { if (a < 0) a = y; z = y; } if (a >= 0) ext = Math.max(ext, z - a + 1); }
    if (widest > 0) v = 0.25 + 0.75 * Math.max(0, Math.min(1, ((ext - widest * 0.54) / widest - 0.02) / 0.08));
  } catch (e) { v = 1; }
  standCache.set(t, v);
  return v;
}

const hardCache = new WeakMap();
/**
 * (photo) The cut-out as one hard silhouette, for shadows only: blurred a touch, then cut at about a quarter alpha, and
 * any pinhole left inside it filled — so a glass (half see-through in the scan) or a speckled rim throws one clean
 * shape instead of grain.
 */
function hardCut(img) {
  const t = trimmed(img); if (!t) return null;
  if (hardCache.has(t)) return hardCache.get(t);
  let out = t;
  try {
    const k = Math.min(1, 1024 / Math.max(t.width, t.height));   // a shadow needs no more detail than this
    const w = Math.max(1, Math.round(t.width * k)), h = Math.max(1, Math.round(t.height * k));
    const c = mkCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
    if ('filter' in g) g.filter = `blur(${Math.max(1, Math.round(Math.max(w, h) * 0.008))}px)`;
    g.drawImage(t, 0, 0, w, h); g.filter = 'none';
    const d = g.getImageData(0, 0, w, h), p = d.data, n = w * h;
    const solid = new Uint8Array(n);
    for (let i = 0; i < n; i++) { solid[i] = p[i * 4 + 3] > 64 ? 1 : 0; p[i * 4 + 3] = solid[i] ? 255 : 0; }
    // clear pixels the outside can't reach are holes: fill the small ones (a real ring or handle keeps its hole)
    const seen = new Uint8Array(n), stack = [], comp = [];
    const visit = (j) => { if (!seen[j] && !solid[j]) { seen[j] = 1; stack.push(j); } };
    for (let i0 = 0; i0 < n; i0++) {
      if (solid[i0] || seen[i0]) continue;
      comp.length = 0; seen[i0] = 1; stack.push(i0);
      let edge = false;
      while (stack.length) {
        const i = stack.pop(), x = i % w, y = (i - x) / w;
        comp.push(i);
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge = true;
        if (x > 0) visit(i - 1);
        if (x < w - 1) visit(i + 1);
        if (y > 0) visit(i - w);
        if (y < h - 1) visit(i + w);
      }
      if (!edge && comp.length < n * 0.004) for (const j of comp) p[j * 4 + 3] = 255;
    }
    g.putImageData(d, 0, 0);
    out = c;
  } catch (e) { out = t; }
  hardCache.set(t, out);
  return out;
}

// (photo) The scans' 3/4 camera: a round plate (rim included) shows about half as deep as it is wide.
const SCAN_K = 0.52;
/**
 * (photo) A dish's shadow on the virtual floor (drawn through the current transform, filled black). An upright dish
 * (a burger, a glass) casts its silhouette standing on its block, as in the poster (dishToFloor). A flat one (a pizza
 * on a board, a slate, tacos) lies on its block: its footprint — the cut-out laid flat on the block's top — is swept
 * through the little height it stands, so a plate that overhangs its block throws a clean band, never a thin spike.
 */
function castDish(g, b, sc) {
  const hard = hardCut(b.img), r = b.r;
  if (!hard || !r) return;
  if (b.stand < 0.5) {
    const yc = r.y + r.h / 2, rise = r.w * 0.035, n = 8;
    for (let i = 0; i <= n; i++) {
      const Y = b.h + (rise * i) / n;
      g.save(); g.transform(1, 0, 0, -1 / SCAN_K, sc.LA * Y, b.Zd + yc / SCAN_K + sc.LC * Y);
      g.drawImage(hard, r.x, r.y, r.w, r.h); g.restore();
    }
    return;
  }
  if (b.topY <= r.y) return;
  g.save(); g.transform(...dishToFloor(sc, b));
  g.beginPath(); g.rect(r.x - 2, r.y - 2, r.w + 4, b.topY - r.y + 2); g.clip();   // the part above its standing line
  g.drawImage(hard, r.x, r.y, r.w, r.h); g.restore();
}

/**
 * A block's footprint (virtual floor X, Z) swept along the light through a height s, filled: a box → a hexagon, a
 * drum → two ellipses and the band between them. Its shadow on any horizontal plane s below the block's top. In a
 * photo a box's footprint has its back-left corner drawn in like its top's (topPath, 6%), so a block lower than its top
 * is deep never shows its own shadow beside that top, on the lit side.
 */
function sweep3d(g, b, s, sc) {
  const ha = s * sc.LA, hc = s * sc.LC, z = b.z0 || 0;   // z0: a block set back from the front (a photo's stage)
  g.beginPath();
  if (b.kind === 'drum') {
    const ex = b.x + b.w / 2, ez = z + b.D / 2, ra = b.w / 2, rb = b.D / 2;
    const t1 = Math.atan2(-rb * ha, ra * hc), p = (t) => [ex + ra * Math.cos(t), ez + rb * Math.sin(t)];
    const [x1, z1] = p(t1), [x2, z2] = p(t1 + Math.PI);
    g.ellipse(ex, ez, ra, rb, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(ex + ha, ez + hc, ra, rb, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(x1, z1); g.lineTo(x2, z2); g.lineTo(x2 + ha, z2 + hc); g.lineTo(x1 + ha, z1 + hc); g.closePath(); g.fill();
    return;
  }
  const i = sc.photo ? b.w * 0.06 : 0;
  g.moveTo(b.x, z); g.lineTo(b.x + b.w, z); g.lineTo(b.x + b.w + ha, z + hc); g.lineTo(b.x + b.w + ha, z + b.D + hc);
  g.lineTo(b.x + i + ha, z + b.D + hc); g.lineTo(b.x + i, z + b.D); g.closePath(); g.fill();
}

/**
 * Every block's and dish's cast shadow, as ONE layer (so overlaps never double up), multiplied onto the backdrop in a
 * deeper tone of the wall — shadows on a colour-block set are that colour, darker and richer, not grey.
 */
function castShadows(ctx, W, H, sc, tone, S) {
  const dev = devScale(ctx);
  const ms = Math.max(0.02, Math.min(dev, Math.sqrt(9e6 / (W * H))));   // cap the layer's pixel count (A3 on a phone)
  const cw = Math.max(1, Math.round(W * ms)), ch = Math.max(1, Math.round(H * ms));
  const c = mkCanvas(cw, ch), g = c.getContext('2d');
  for (const [clipY0, clipY1, map] of [[sc.hy, H, floorMap(sc)], [0, sc.hy, wallMap(sc)]]) {
    if (clipY1 <= clipY0) continue;
    g.save();
    g.setTransform(ms, 0, 0, ms, 0, 0);
    g.beginPath(); g.rect(-W, clipY0, W * 3, clipY1 - clipY0); g.clip();
    g.transform(...map);
    g.fillStyle = '#000';
    for (const b of sc.blocks) {
      sweep3d(g, b, b.h, sc);
      if (sc.photo && b.img) castDish(g, b, sc);
      else if (b.img && b.r && b.topY > b.r.y) {
        g.save();
        g.transform(...dishToFloor(sc, b));
        g.beginPath(); g.rect(b.r.x - 2, b.r.y - 2, b.r.w + 4, b.topY - b.r.y + 2); g.clip();   // the part above its standing line
        drawCut(g, b.img, b.r);
        g.restore();
      }
    }
    g.restore();
  }
  g.globalCompositeOperation = 'source-in'; g.fillStyle = tone; g.fillRect(0, 0, cw, ch);
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  const blur = S * 0.0011 * dev;
  if (blur >= 0.6 && 'filter' in ctx) ctx.filter = `blur(${blur.toFixed(2)}px)`;
  ctx.drawImage(c, 0, 0, W, H);
  ctx.restore();
}

/** The lit top surface of a block as a clip path: a trapezoid for a box, an ellipse for a drum. */
function topPath(ctx, b) {
  ctx.beginPath();
  if (b.kind === 'drum') { ctx.ellipse(b.x + b.w / 2, b.topY, b.w / 2, b.depth / 2, 0, 0, Math.PI * 2); return; }
  const inset = b.w * 0.06;
  ctx.moveTo(b.x, b.y); ctx.lineTo(b.x + inset, b.y - b.depth); ctx.lineTo(b.x + b.w - inset, b.y - b.depth); ctx.lineTo(b.x + b.w, b.y);
  ctx.closePath();
}

/**
 * Shadows on a block's lit top face, as one layer (so they never double up): its own dish's (thrown right and back;
 * only the part of the cut-out above its standing line casts — the front of the plate lies on the block, so nothing
 * falls toward the light) and, on a lower block, the taller block to its left and that block's dish.
 */
function topShadows(ctx, b, tone, sc) {
  const casters = sc.blocks.filter((o) => o !== b && o.h > b.h + 0.5 && o.x < b.x);
  const own = b.img && b.r && b.topY > b.r.y;
  if (!own && !casters.length) return;
  const k = devScale(ctx), x0 = b.x, y0 = b.y - b.depth;
  const cw = Math.max(1, Math.ceil(b.w * k)), ch = Math.max(1, Math.ceil(b.depth * k));
  const c = mkCanvas(cw, ch), g = c.getContext('2d');
  const cut = (o, a, d, e, f) => {   // o's cut-out above its standing line, through the map (x, y) → (x + a·y + e, d·y + f)
    g.save(); g.setTransform(k, 0, 0, k, -x0 * k, -y0 * k); g.transform(1, 0, a, d, e, f);
    g.beginPath(); g.rect(o.r.x - 2, o.r.y - 2, o.r.w + 4, o.topY - o.r.y + 2); g.clip();
    const hard = sc.photo && hardCut(o.img);   // (photo) one clean silhouette
    if (hard) g.drawImage(hard, o.r.x, o.r.y, o.r.w, o.r.h); else drawCut(g, o.img, o.r);
    g.restore();
  };
  const { LA, LC, K } = sc;
  if (own) { const v = b.stand, t = b.topY; cut(b, -LA * v, K * LC * v, LA * v * t, t * (1 - K * LC * v)); }
  for (const o of casters) {
    // this top's plane: virtual floor (X, Z) → poster (X, fy − h − Z·K); the caster stands s above it
    const s = o.h - b.h;
    g.save(); g.setTransform(k, 0, 0, k, -x0 * k, -y0 * k); g.transform(1, 0, 0, -K, 0, sc.fy - b.h);
    g.fillStyle = '#000'; sweep3d(g, o, s, sc); g.restore();
    if (o.img && o.r && o.topY > o.r.y) {
      const v = o.stand, e = s + v * o.topY;
      cut(o, -LA * v, K * LC * v, LA * e, sc.fy - b.h - K * o.Zd - K * LC * e);
    }
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'source-in'; g.fillStyle = tone; g.fillRect(0, 0, cw, ch);
  ctx.save();
  topPath(ctx, b); ctx.clip();
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(c, x0, y0, b.w, b.depth);
  ctx.restore();
}

/**
 * Shadows on a box's front face from the blocks standing in front of it (a photo's stage: the drums before the hero box)
 * and their dishes — the wall's projection with the wall moved up to this face, clipped to it, multiplied on in a deeper
 * tone of the block's own colour. A row has none.
 */
function faceShadows(ctx, b, tone, sc) {
  const z = b.z0 || 0;
  const casters = b.kind === 'box' ? sc.blocks.filter((o) => o !== b && (o.z0 || 0) + o.D <= z) : [];
  if (!casters.length) return;
  const k = devScale(ctx), cw = Math.max(1, Math.ceil(b.w * k)), ch = Math.max(1, Math.ceil(b.h * k));
  const c = mkCanvas(cw, ch), g = c.getContext('2d');
  g.setTransform(k, 0, 0, k, -b.x * k, -b.y * k);
  g.transform(...wallMap({ ...sc, Zw: z, hy: sc.fy - z * sc.K }));
  g.fillStyle = '#000';
  for (const o of casters) {
    sweep3d(g, o, o.h, sc);
    if (sc.photo && o.img) castDish(g, o, sc);
    else if (o.img && o.r && o.topY > o.r.y) {
      g.save(); g.transform(...dishToFloor(sc, o));
      g.beginPath(); g.rect(o.r.x - 2, o.r.y - 2, o.r.w + 4, o.topY - o.r.y + 2); g.clip();   // the part above its standing line
      drawCut(g, o.img, o.r); g.restore();
    }
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'source-in'; g.fillStyle = tone; g.fillRect(0, 0, cw, ch);
  ctx.save();
  ctx.beginPath(); ctx.rect(b.x, b.y, b.w, b.h); ctx.clip();
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(c, b.x, b.y, b.w, b.h);
  ctx.restore();
}

/** The key light grazes the top: brightest at the front-left corner, a touch darker toward the back-right. */
function topLight(ctx, b) {
  const y = b.y;
  ctx.save();
  topPath(ctx, b); ctx.clip();
  const g = ctx.createLinearGradient(b.x, y, b.x + b.w, y - b.depth);
  g.addColorStop(0, 'rgba(255,255,255,0.10)'); g.addColorStop(0.55, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,0.06)');
  ctx.fillStyle = g; ctx.fillRect(b.x, y - b.depth, b.w, b.depth);
  ctx.restore();
}

/** Soft occlusion where a block meets the floor (the lit side needs it to sit down). */
function baseShadow(ctx, b, tone) {
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  const cx = b.x + b.w / 2, ry = Math.max(2, b.w * 0.035);
  ctx.translate(cx, b.y + b.h); ctx.scale(1, ry / (b.w * 0.56));
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, b.w * 0.56);
  g.addColorStop(0, tone); g.addColorStop(0.7, mix(tone, '#ffffff', 0.55)); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, b.w * 0.56, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// ───────── layout ─────────
// The row of blocks, left to right. d = which dish (0 = hero), wr / hr = width / height relative to the hero block.
// The hero stands on a box; supporting dishes on drums, so a row reads as one designed set of studio props.
function rowSpec(n) {
  if (n <= 1) return [{ d: 0, wr: 1, hr: 1, kind: 'box' }];
  if (n === 2) return [{ d: 0, wr: 1, hr: 1, kind: 'box' }, { d: 1, wr: 0.86, hr: 0.68, kind: 'drum' }];
  return [{ d: 1, wr: 0.8, hr: 0.62, kind: 'drum' }, { d: 0, wr: 1, hr: 1, kind: 'box' }, { d: 2, wr: 0.8, hr: 0.8, kind: 'drum' }];
}

/**
 * Size and place the row inside the scene: blocks stand on the floor line fy, centred on cx within x0..x1, dishes on
 * top, nothing above `top`. The hero block is as wide as fits (≤ maxU); spare height goes into a taller hero block
 * (more room for the price), its height ratio between q0 and q1 of its width.
 */
function layoutRow(spec, imgs, { x0, x1, top, fy, cx, maxU, q0 = 0.42, q1 = 0.62, gapMin = 0.05, area = ONE.area, over = ONE.over, overWide = ONE.overWide, dr = LIGHT.DR }) {
  // every dish gets about the same visual mass on its block (a tall glass is narrower than a wide plate), never wider
  // than `over` × its block (a long slate a little more, most on the hero) and never taller than the block is wide
  const dims = spec.map((s) => {
    const im = imgs[s.d];
    if (!im) return [0, 0];
    const a = Math.max(0.3, Math.min(6, aspect(im)));
    const ov = a > 2.5 ? (s.d === 0 ? overWide : Math.min(overWide, 1.2)) : over;
    let dh = Math.sqrt(area / a), dw = dh * a;
    if (dw > ov) { dw = ov; dh = dw / a; }
    if (dh > 1) { dh = 1; dw = a; }
    return [dw, dh];
  });
  const dwr = dims.map((d) => d[0]), dhr = dims.map((d) => d[1]);
  // a plate wider than its block overhangs it: neighbouring plates keep clear of each other (and of the next block)
  const over1 = (i) => (Math.max(0, dwr[i] - 1) / 2) * spec[i].wr;
  const gaps = spec.slice(1).map((s, i) => Math.max(gapMin, over1(i) + over1(i + 1) + 0.025));
  // the end blocks line up with the margins; a plate may overhang past them by a normal rim, a long slate no further
  const offL = Math.max(0, over1(0) - 0.04), offR = Math.max(0, over1(spec.length - 1) - 0.04);
  const sumW = spec.reduce((t, s) => t + s.wr, 0) + gaps.reduce((t, g) => t + g, 0) + offL + offR;
  const avail = Math.max(1, fy - top);
  const lift = dr * 0.06;                                               // the plate's front rim sits just behind the top's front edge
  // height above the floor per unit of U: the block, then whichever reaches higher — the dish or the back of the top face
  const need = (q) => Math.max(...spec.map((s, i) => s.hr * q + s.wr * Math.max(lift + dhr[i], dr)));
  const U = Math.max(1, Math.min(maxU, (x1 - x0) / sumW, avail / need(q0)));
  let q = q0;
  while (q < q1 && need(q + 0.01) * U <= avail) q += 0.01;
  const totalW = sumW * U;
  let x = Math.max(x0, Math.min(x1 - totalW, cx - totalW / 2)) + offL * U;
  const blocks = spec.map((s, i) => {
    const w = s.wr * U, h = s.hr * q * U, depth = w * dr;
    const b = { x, w, h, y: fy - h, depth, D: depth / LIGHT.K, Zd: depth / LIGHT.K / 2, topY: fy - h - depth / 2, d: s.d, kind: s.kind, img: imgs[s.d] || null, stand: 1 };
    if (b.img) {
      // the plate's front rim just behind the top's front edge; a thin dish (a slate) centred on the top instead
      const dw = dwr[i] * w, dh = dhr[i] * w;
      b.r = { x: x + w / 2 - dw / 2, y: Math.min(b.y - lift * w, b.topY + dh / 2) - dh, w: dw, h: dh };
      b.stand = standOf(b.img);
    }
    x += w + (gaps[i] || 0) * U;
    return b;
  });
  return { blocks, U, q, fy, top: Math.min(...blocks.map((b) => (b.r ? b.r.y : b.y - b.depth))), ...LIGHT };
}

// ───────── the set ─────────
/** The set's colours: the block in the brand colour, the wall its moodboard partner, and the multiply tones for the
 *  shadows — on the wall and the floor a deeper tone of the wall, on a block a deeper tone of the block (a shadow on the
 *  hero box is that box's colour, darker; never the wall's, which would read as a hole). A poster's block tops keep the
 *  wall's tone. */
function setColours(data, img) {
  const block = pickSwatch(data, { prefer: ['grass', 'tomato', 'cobalt', 'marigold', 'cherry', 'tangerine'] });
  const wall = pickWall(block, img);
  return { block, wall, tone: mix(wall.bg, wall.deep, 0.35), faceTone: mix(block.bg, block.deep, 0.35) };
}

/** The wall stands behind the deepest block; the floor line it makes must not run along a block's top edge. */
function standWall(scene) {
  const Dmax = Math.max(...scene.blocks.map((b) => (b.z0 || 0) + b.D));
  let Zw = Dmax + scene.U * scene.G;
  for (let i = 0; i < 4; i++) {
    const hy = scene.fy - Zw * scene.K;
    if (!scene.blocks.some((b) => Math.abs(hy - b.y) < scene.U * 0.08 || Math.abs(hy - (b.y - b.depth)) < scene.U * 0.08)) break;
    Zw += scene.U * 0.3;
  }
  scene.Zw = Zw;
  scene.hy = scene.fy - Zw * scene.K;
  return scene;
}

/** Paint the set, back to front: the sweep, every cast shadow, the blocks (the back one first) and their lit tops, then
 *  the dishes (the hero last, on top). A poster prints its labels and type over it. */
function paintSet(ctx, W, H, S, scene, { block, wall, tone, faceTone }) {
  sweep(ctx, W, H, { wall: wall.bg, floor: wall.floor, horizon: scene.hy, soft: S * 0.04, light: { x: W * 0.2, y: H * 0.16, r: Math.max(W, H) * 0.8 }, amount: 0.16, vignette: 0.16 });
  castShadows(ctx, W, H, scene, tone, S);
  for (const b of scene.blocks) baseShadow(ctx, b, tone);
  const topC = litTop(block.bg);
  for (const b of scene.blocks) {
    // a drum's kit body hangs from its top ellipse's centre; a box's from its front-top edge
    const y = b.kind === 'drum' ? b.topY : b.y;
    plinth(ctx, b.x, y, b.w, b.h, { face: block.bg, top: topC, kind: b.kind, depth: b.depth, light: 'left' });
    faceShadows(ctx, b, faceTone, scene);   // (a photo's stage) — before the drums in front of it are painted
  }
  // a photo shades the blocks' tops in the block's own deeper tone too (a poster keeps the wall's)
  for (const b of scene.blocks) { topLight(ctx, b); topShadows(ctx, b, scene.photo ? faceTone : tone, scene); }
  const order = [...scene.blocks].sort((a, b) => (a.d === 0) - (b.d === 0));   // hero dish last (on top)
  for (const b of order) {
    if (!b.r) continue;
    ctx.save(); topPath(ctx, b); ctx.clip();                                    // only where the plate touches the block
    contactShadow(ctx, b.r, { base: 0.96, spread: 0.86, flat: 0.05, color: 'rgba(0,0,0,0.34)' });
    ctx.restore();
    drawCut(ctx, b.img, b.r);
  }
}

// ───────── product photo ─────────
// The set alone, no words: no headline, price, QR or labels — the blocks are plain props, lower than a poster's (they
// carry no price), and the dishes take the room the words had. Per frame (fractions of W across, H down): top = the
// room above the tallest dish, bot = under the blocks; then for one dish / a line-up: side = the margin each side of
// the set, cx = where one block stands (left of centre, so its shadow has room to fall right across the floor and up
// the wall), hero = the widest the hero block may be, q = its height range (× its width; spare height makes it taller,
// up to q[1]; what is still spare goes a little more above the set than under it), mates = the other blocks' width
// against the poster's. A flat dish alone (a pizza, tacos: little height to fill the frame with) grows past `hero`
// until it is `flat` of the frame wide; a long slate until it is slate[0] wide, on a block at least as wide as itself
// that grows up to slate[1] tall. A line-up in a square or tall frame is staged instead of stood in a row (stage, see
// stageSet).
const PHOTO = {
  square: { top: 0.08, bot: 0.08, one: { side: 0.05, cx: 0.45, hero: 0.64, q: [0.36, 0.46], flat: 0.8, slate: [0.8, 0.52] }, many: { side: 0.04, hero: 0.55, stage: true } },
  post: { top: 0.08, bot: 0.08, one: { side: 0.05, cx: 0.45, hero: 0.68, q: [0.4, 0.56], flat: 0.82, slate: [0.82, 0.7] }, many: { side: 0.04, hero: 0.62, stage: true } },
  story: { top: 0.12, bot: 0.1, one: { side: 0.05, cx: 0.45, hero: 0.74, q: [0.55, 0.8], flat: 0.86, slate: [0.86, 0.95] }, many: { side: 0.04, hero: 0.66, stage: true } },
  wide: { top: 0.07, bot: 0.08, one: { side: 0.05, cx: 0.42, hero: 0.46, q: [0.32, 0.42], flat: 0.58, slate: [0.6, 0.5] }, many: { side: 0.045, hero: 0.34, q: [0.45, 0.8], mates: 1 } },
};
// one dish in the photo: as big on its block as a line-up's (a round plate may overhang the block a little, like a
// pedestal; a long slate never — it lies on a block at least as wide, whose top is only as deep as the slate needs);
// a line-up's slates overhang their blocks no more than its plates do (further, a slate reads as a lid on its block)
const PHOTO_ONE = { area: MANY.area, over: MANY.over, overWide: 0.95 };
const PHOTO_MANY = { ...MANY, overWide: MANY.over };
const SLATE_DR = 0.26;

// The stage — a line-up in a square or tall frame. Three blocks side by side across a portrait frame leave every dish
// small; on the stage the hero box stands further back and the other dishes on drums in front of its lower corners, like
// a podium, so the set is narrower and every dish bigger. The key light comes from the front left, so a drum throws its
// shadow back onto the hero box's face (faceShadows). × the hero box's width: mate = a drum's width, gap = the floor
// between the drums and the box, over = how far a drum reaches in front of the box, pair = the same for the one drum of
// a pair (at the front-left corner, further in — its shadow falls across the hero box's face and the hero's own shadow
// fills the floor on the right, so neither front corner is left empty), rise = a drum's height (× its width), clear =
// the hero top's margin over every front dish (in the picture and in the light, so none shades it), tall = the tallest
// the hero box grows into spare height (× its width).
const STAGE = { mate: 0.62, gap: 0.08, over: 0.36, pair: 0.42, rise: 0.7, clear: 0.06, tall: 1 };

/**
 * The stage inside x0..x1 × top..fy (fy = the floor line in front): the hero box set back by the drums' depth, its dish
 * on top, and the drums in front of its corners (one more dish: the front-left one; two: left and right). Each piece is
 * a one-block row (layoutRow at an exact size), so every dish sits on its block exactly as in the poster.
 */
function stageSet(imgs, { x0, x1, top, fy, maxU }) {
  const { mate, gap, rise, clear, tall } = STAGE;
  const pair = imgs.length <= 2, over = pair ? STAGE.pair : STAGE.over, sides = pair ? [-1] : [-1, 1];
  const one = (d, kind, w, q, cx, base) => layoutRow([{ d, wr: 1, hr: 1, kind }], imgs, { ...PHOTO_MANY, x0: cx - w * 9, x1: cx + w * 9, top: base - w * 99, fy: base, cx, maxU: w, q0: q, q1: q }).blocks[0];
  // the set at hero width U, centred on cx, in front of floor line f; hq = the least height of the hero box (× U)
  const set = (U, cx, f, hq) => {
    const wm = U * mate, zh = (wm * LIGHT.DR) / LIGHT.K + U * gap, fh = f - zh * LIGHT.K;
    const ms = sides.map((s, i) => one(i + 1, 'drum', wm, rise, cx + s * (U / 2 - U * over + wm / 2), f));
    // the hero's top stands clear of every front dish: above it in the picture, and higher in the light (none shades it)
    const h = Math.max(hq * U, ...ms.map((b) => Math.max(fh - (b.r ? b.r.y : b.y - b.depth), b.h + (b.r ? b.stand * (b.topY - b.r.y) : 0)) + U * clear));
    const hero = one(0, 'box', U, h / U, cx, fh);
    hero.z0 = zh; hero.Zd = zh + hero.D / 2;
    return [hero, ...ms];
  };
  const ext = (bs) => ({
    a: Math.min(...bs.map((b) => (b.r ? Math.min(b.x, b.r.x) : b.x))),
    z: Math.max(...bs.map((b) => (b.r ? Math.max(b.x + b.w, b.r.x + b.r.w) : b.x + b.w))),
    t: Math.min(...bs.map((b) => (b.r ? Math.min(b.r.y, b.y - b.depth) : b.y - b.depth))),
  });
  const U0 = 1000, s0 = set(U0, 0, 0, 0), e0 = ext(s0), hq0 = s0[0].h / U0;
  const U = Math.max(1, Math.min(maxU, (U0 * (x1 - x0)) / (e0.z - e0.a), (U0 * (fy - top)) / -e0.t));
  // spare height: most of it makes the hero box taller (up to `tall`), the rest goes a little more above the set than under it
  const spare = fy - top + (e0.t * U) / U0;
  const hq = hq0 + Math.max(0, Math.min(tall - hq0, (spare * 0.6) / U));
  const e = ext(set(U, 0, 0, hq)), rest = fy - top + e.t;
  const f = rest > 0 ? fy - rest * 0.45 : fy;
  const blocks = set(U, (x0 + x1) / 2 - (e.a + e.z) / 2, f, hq);
  return { blocks, U, q: blocks[0].h / U, fy: f, top: f + e.t, ...LIGHT };
}

function photoSet(ctx, W, H, data) {
  const I = info(data), S = Math.min(W, H), ar = H / W;
  const P = PHOTO[ar < 0.8 ? 'wide' : ar < 1.15 ? 'square' : ar > 1.6 ? 'story' : 'post'];
  const imgs = I.dishes.slice(0, 3).map((d) => d.image);
  const n = Math.max(1, imgs.length), multi = n > 1, R = multi ? P.many : P.one;
  const top = H * P.top, fy = H * (1 - P.bot);
  let row;
  if (multi && R.stage) row = stageSet(imgs, { x0: W * R.side, x1: W * (1 - R.side), top, fy, maxU: W * R.hero });
  else {
    const spec = rowSpec(n).map((s) => (s.d && R.mates ? { ...s, wr: s.wr * R.mates } : s));
    let maxU = W * R.hero, q1 = R.q[1], dr = LIGHT.DR;
    if (!multi && imgs[0]) {
      // a flat dish or a long slate alone: the set grows until the dish is R.flat (a slate R.slate[0]) of the frame wide
      const a = Math.max(0.3, Math.min(6, aspect(imgs[0]))), slate = a > 2.5;
      if (slate || standOf(imgs[0]) < 0.5) {
        const dw = Math.min(slate ? PHOTO_ONE.overWide : PHOTO_ONE.over, Math.sqrt(PHOTO_ONE.area * a));   // its width (× its block's)
        maxU = Math.max(maxU, (W * (slate ? R.slate[0] : R.flat)) / dw);
        if (slate) { q1 = Math.max(q1, R.slate[1]); dr = SLATE_DR; }
      }
    }
    const o = { ...(multi ? PHOTO_MANY : PHOTO_ONE), x0: W * R.side, x1: W * (1 - R.side), top, fy, cx: W * (R.cx || 0.5), maxU, q0: R.q[0], q1, dr };
    row = layoutRow(spec, imgs, o);
    const slack = row.top - top;
    if (slack > H * 0.02) row = layoutRow(spec, imgs, { ...o, fy: fy - slack * 0.45 });
  }
  row.photo = true;   // the photo's own shadow rules (sweep3d, castDish, topShadows, paintSet)
  paintSet(ctx, W, H, S, standWall(row), setColours(data, imgs[0]));
}

// ───────── type ─────────
/** How many lines microRow() will take (it drops the right-hand text under the left when both don't fit). */
function microLines(ctx, left, right, x0, x1, size, family, { weight = 400, em = 0.2 } = {}) {
  const L = String(left || '').toUpperCase(), Rt = String(right || '').toUpperCase();
  if (!Rt) return 1;
  const full = x1 - x0, fl = (z) => F(z, family, weight);
  const ls = fitSize(ctx, L, full, size, size * 0.7, fl, em);
  const lt = clip(ctx, L, full, fl(ls), em, ls);
  const avail = full - (lt ? tw(ctx, lt, fl(ls), em, ls) + size * 2.5 : 0);
  const rs = fitSize(ctx, Rt, avail, size, size * 0.8, fl, em);
  return tw(ctx, Rt, fl(rs), em, rs) <= avail ? 1 : 2;
}

/**
 * The includes line in tracked mono caps: one line when it fits at a readable size, else two (broken between whole
 * items 'a · b · c', never inside a word); what still doesn't fit is dropped item by item, marked with '…'.
 */
function incLayout(ctx, text, w, max, min, em) {
  const f = (z) => F(z, MONO, 500), fits = (t, z) => tw(ctx, t, f(z), em, z) <= w;
  const s1 = fitSize(ctx, text, w, max, min, f, em);
  if (fits(text, s1)) return { size: s1, lines: [text] };
  const segs = text.split(/\s+[·•|+]\s+/).filter(Boolean);
  const pack = (z) => {
    if (segs.length < 2) return wrap(ctx, text, w, f(z), em, z);
    const out = []; let cur = '';
    for (const s of segs) { const t = cur ? `${cur} · ${s}` : s; if (!cur || fits(t, z)) cur = t; else { out.push(cur); cur = s; } }
    if (cur) out.push(cur);
    return out;
  };
  let s = max, lines = pack(s);
  while (lines.length > 2 && s > min) { s = Math.max(min, s * 0.95); lines = pack(s); }
  if (lines.length > 2) {
    let l2 = lines[1];
    while (l2.includes(' · ') && !fits(`${l2} · …`, s)) l2 = l2.slice(0, l2.lastIndexOf(' · '));
    lines = [lines[0], fits(`${l2} · …`, s) ? `${l2} · …` : l2];
  }
  return { size: s, lines: lines.map((l) => (fits(l, s) ? l : clip(ctx, l, w, f(s), em, s))) };
}

/**
 * The label printed on a block's front face: an optional small mono line (the dish name, or 'THE DEAL'), the price huge,
 * an optional was-price. No price: the dish name alone in Anton. Centred; on a tall column it sits in the top part,
 * like a label at eye level.
 */
function faceLabel(ctx, b, { price = '', was = '', name = '', label = '', ink, S }) {
  const small = label || name;
  if (!price && !name) return;
  const padX = b.w * 0.08, innerW = b.w - padX * 2;
  const boxH = Math.min(b.h, b.w * 1.02);
  const padT = boxH * 0.1, padB = boxH * 0.12, innerH = Math.max(1, boxH - padT - padB);
  const cx = b.x + b.w / 2;
  if (!price) {
    // no price: the dish name alone, set larger (a long name may take a third line on a tall enough face)
    const N = name.toUpperCase(), o = { family: DISPLAY, weight: 400, maxSize: Math.min(boxH * 0.3, S * 0.1), minSize: S * 0.024, lh: 0.96 };
    let big = fitBlock(ctx, N, innerW, innerH * 0.8, { ...o, maxLines: 2 });
    if (big.lines.length > 2) big = fitBlock(ctx, N, innerW, innerH * 0.9, { ...o, maxLines: 3 });
    const fs = F(big.size, DISPLAY, 400), maxL = big.size * (CAP + 2 * 0.96) <= innerH ? 3 : 2;
    if (big.lines.length > maxL) big.lines = [...big.lines.slice(0, maxL - 1), big.lines.slice(maxL - 1).join(' ')];
    big.lines = big.lines.map((l) => clip(ctx, l, innerW, fs));
    const hh = big.size * CAP + (big.lines.length - 1) * big.size * big.lh;
    drawBlock(ctx, big, cx, b.y + padT + (innerH - hh) / 2, ink, { align: 'center', cap: CAP });
    return;
  }
  // the small line: S·0.024 and up, one line or two, never more than 45% of the face (the price keeps the rest); a long
  // name steps down to S·0.02 and tighter tracking (a third line on a tall face) before anything is cut
  const nameF = (z) => F(z, MONO, 500);
  const linesH = (k, z) => (k ? z * 0.72 + (k - 1) * z * 1.45 + z * 1.2 : 0);
  let nameLines = [], ns = 0, em = 0.14;
  if (small) {
    const N = small.toUpperCase(), ss = Math.max(S * 0.024, Math.min(S * 0.032, b.w * 0.065)), lim = innerH * 0.45;
    // the name in at most k lines at size z, tracking e — or null if it doesn't fit the face or its 45%
    const fitN = (z, e, k, cap = lim) => {
      const ls = wrap(ctx, N, innerW, nameF(z), e, z);
      return ls.length <= k && !ls.some((l) => tw(ctx, l, nameF(z), e, z) > innerW) && linesH(ls.length, z) <= cap ? ls : null;
    };
    const sizes = []; for (let z = ss; z > S * 0.02; z *= 0.96) sizes.push(z); sizes.push(S * 0.02);
    const fl = S * 0.02;
    let pick = null;
    for (const z of sizes) { if (pick || z < ss * 0.86) break; const l = fitN(z, 0.14, 1); if (l) pick = [z, 0.14, l]; }   // one line, barely smaller
    for (const z of sizes) { if (pick) break; const l = fitN(z, 0.14, 2); if (l) pick = [z, 0.14, l]; }
    for (const [e, k, cap] of [[0.08, 2, lim], [0.03, 2, lim], [0.08, 3, innerH * 0.5]]) { if (pick) break; const l = fitN(fl, e, k, cap); if (l) pick = [fl, e, l]; }
    if (!pick) pick = [fl, 0.03, [clip(ctx, N, innerW, nameF(fl), 0.03, fl)]];
    [ns, em, nameLines] = pick;
    if (linesH(nameLines.length, ns) > innerH * 0.6) nameLines = [];   // no room at all: the price alone
  }
  const nameH = linesH(nameLines.length, ns);
  const ws = Math.max(S * 0.022, Math.min(S * 0.033, b.w * 0.066)), wasH = was ? ws * 0.95 + ws * 0.72 : 0;
  // was-price under the price, or (short face) beside it — whichever lets the price be bigger
  const room = (extra) => Math.max(S * 0.02, innerH - nameH - extra);
  let ps = fitPrice(ctx, price, innerW, boxH * 1.2, PRICE, room(wasH)), inline = false;
  const wasW = was ? tw(ctx, cleanPrice(was), F(ws, MONO, 500), 0.04, ws) + ws * 0.9 : 0;
  if (was) {
    const pi = fitPrice(ctx, price, innerW - wasW, boxH * 1.2, PRICE, room(0));
    if (pi > ps * 1.22) { ps = pi; inline = true; }
  }
  const asc = ps * 0.87, total = nameH + asc + (was && !inline ? wasH : 0);
  let y = b.y + padT + (innerH - total) / 2;
  nameLines.forEach((l, i) => tx(ctx, l, cx, y + ns * 0.72 + i * ns * 1.45, nameF(ns), ink, { align: 'center', em, size: ns }));
  y += nameH;
  if (inline) {
    const pw = priceW(ctx, price, ps, PRICE), x0 = cx - (pw + wasW) / 2;
    drawPrice(ctx, price, x0, y + asc, ps, { ...PRICE, fill: ink, align: 'left' });
    drawWas(ctx, was, x0 + pw + ws * 0.9, y + asc, ws, { family: MONO, weight: 500, fill: ink, align: 'left', alpha: 0.9, em: 0.04 });
    return;
  }
  drawPrice(ctx, price, cx, y + asc, ps, { ...PRICE, fill: ink, align: 'center' });
  y += asc;
  if (was) drawWas(ctx, was, cx, y + ws * 0.95 + ws * 0.72, ws, { family: MONO, weight: 500, fill: ink, align: 'center', alpha: 0.9, em: 0.04 });
}

export default {
  id: 'plinth',
  name: 'Plinth',
  style: 'Studio',
  description: 'Your dish up on a bold block in your brand colour, hard studio light and shadow, the price printed big on the front',
  formats: ['a4', 'a3', 'ig-post', 'ig-story', 'square', 'screen', 'table-card'],
  dishes: { min: 1, max: 3 },
  fonts: [DISPLAY, MONO],
  defaults: { headline: 'TOP PICK' },
  headlines: ['TOP PICK', 'NEW ON THE BLOCK', 'BEST SELLER', 'TODAY ONLY'],
  photo: true,   // also draws a word-free product photo when data.photo (see pack-studio.js)
  async render(ctx, W, H, data) {
    if (data.photo) { photoSet(ctx, W, H, data); return; }
    await ensureExtra('DM+Mono:wght@400;500', ['500 64px "DM Mono"']).catch(() => {});
    const I = info(data), S = Math.min(W, H), ar = H / W;
    const wide = ar < 0.8, square = !wide && ar < 1.15, story = ar > 1.6;
    const list = I.dishes.slice(0, 3);
    const imgs = list.map((d) => d.image);
    const n = Math.max(1, imgs.length), multi = n > 1;
    const colours = setColours(data, imgs[0]);
    const ink = colours.wall.ink, faceInk = colours.block.ink;
    const m = S * 0.07, ms = S * 0.022;
    const names = list.map((d) => String(d.name || '').trim());
    // no headline typed: one dish → its own name; a line-up → 'Top picks' (never one dish's name over three)
    const head = (multi ? I.headline || 'Top picks' : headlineOf(I, 'Top pick')).toUpperCase();
    const qrS = S * (wide ? 0.15 : 0.13);
    const top = story ? H * 0.07 : m, bot = story ? H * 0.06 : m;
    const by = H - bot;                                  // footer baseline
    const foot = [I.phone, I.address].filter(Boolean).join('  ·  ');
    const spec = rowSpec(n);

    // What each block says. One dish: its price (the deal's, else the menu's) and the was-price. A line-up: every dish
    // its own menu price under its name; a typed deal price is printed once, on the hero block under 'THE DEAL' (with
    // the was-price), and the drums then carry their names only — a deal price never sits under one dish's name.
    const dealP = cleanPrice(String((data && data.deal && data.deal.price) || '').trim());
    const faceOf = (d) => {
      let f;
      if (!multi) f = I.price ? { price: I.price, was: I.was } : { name: names[0] || '' };
      else if (dealP) f = d === 0 ? { price: dealP, was: I.was, label: 'The deal' } : { name: names[d] };
      else f = { price: cleanPrice((list[d] && list[d].priceLabel) || ''), name: names[d] };
      if (!f.price && f.name && f.name.toUpperCase() === head) f.name = '';   // never the headline twice
      return f;
    };
    const blank = !multi && !faceOf(0).price && !faceOf(0).name;   // nothing to print on it: a plain, lower plinth

    // ── lay out first ──
    const incF = (z) => F(z, MONO, 500);
    const inc = I.includes ? I.includes.toUpperCase() : '';
    // a long name + 'when' make the top micro row two lines: everything under it moves down
    const microH = microLines(ctx, I.name, I.when, m, W - m, ms, MONO, { weight: 500, em: 0.2 }) > 1 ? ms * 1.7 : 0;
    const headFit = (w, h, max, min, lines = 3) => {
      const f = fitBlock(ctx, head, w, h, { family: DISPLAY, weight: 400, maxSize: max, minSize: min, lh: 0.96, maxLines: lines });
      const fs = F(f.size, DISPLAY, 400);
      f.cut = f.lines.length > lines || f.lines.some((l) => tw(ctx, l, fs) > w + 0.5);
      if (f.lines.length > lines) f.lines = [...f.lines.slice(0, lines - 1), f.lines.slice(lines - 1).join(' ')];
      f.lines = f.lines.map((l) => clip(ctx, l, w, fs));
      return f;
    };
    let hf, hY, colW, incL = null, incY = 0, row, footX0, footX1;
    const incLines = (incMax, incMin) => (inc ? incLayout(ctx, inc, colW, incMax, incMin, 0.12) : null);
    const textBlock = (gap) => {
      let b = hY + hf.size * CAP + (hf.lines.length - 1) * hf.size * hf.lh;
      if (incL) { incY = b + incL.size * gap; b = incY + (incL.lines.length - 1) * incL.size * 1.5; }
      return b;
    };
    if (!wide) {
      // headline across the top, the row of blocks on the floor below, QR + phone/address in front
      colW = W - 2 * m; hY = top + ms * 2.4 + microH;
      const tall = ar > 1.3;               // a4, a3, table-card, story: a line-up there is bound by the width, not the height
      const hBox0 = H * (story ? 0.19 : square ? 0.12 : 0.16) * (multi && !tall ? 0.85 : 1), hMax = S * (story ? 0.3 : square ? 0.19 : 0.24);
      incL = incLines(S * 0.03, S * 0.019);
      const fyLow = by - ms * 3.4, qrTop = by - qrS - ms * 2, fyB = qrTop - S * 0.04;
      const base = {
        ...(multi ? MANY : ONE), x1: W - m, cx: W * (multi ? 0.5 : 0.47),
        maxU: multi ? W * 0.4 : W * (story ? 0.74 : square ? 0.56 : tall ? 0.66 : 0.6),
        q0: square ? 0.38 : 0.42, q1: multi ? (story ? 1.1 : 0.9) : blank ? 0.42 : 0.62,
      };
      const lay = (hBox) => {
        hf = headFit(colW, hBox, hMax, S * 0.06);
        if (hf.cut) hf = headFit(colW, hBox * 1.35, hMax, S * 0.045, 4);
        const sceneTop = textBlock(2.1) + S * (story ? 0.06 : square ? 0.03 : 0.04);
        let o = { ...base, top: sceneTop, x0: m, fy: fyLow }, r = layoutRow(spec, imgs, o);
        if (I.qr && r.blocks[0].x < m + qrS + m * 0.4) {
          // the QR is in the way: either keep the row low and clear of it, or lift the row above it — whichever is
          // bigger; lifting leaves a floor band that holds only the QR, so that counts against it
          const oA = { ...o, x0: m + qrS + m * 0.5 }, oB = { ...o, fy: fyB };
          const A = layoutRow(spec, imgs, oA), B = layoutRow(spec, imgs, oB);
          const score = (L) => L.U * L.U * (L.q + 0.6);                      // ≈ block + dish area
          if (score(A) > score(B) * (1 - (fyLow - fyB) / H) * 1.12) { r = A; o = oA; } else { r = B; o = oB; }
        }
        return { r, o, slack: r.top - sceneTop };
      };
      let L = lay(hBox0);
      // a line-up in a tall format leaves spare height: part of it goes to a bigger headline
      if (multi && tall && L.slack > H * 0.08 && hf.size < hMax * 0.97) L = lay(hBox0 + (L.slack - H * 0.04) * 0.5);
      // what is left: split above and below the row, never one empty band under the words
      row = L.r;
      if (L.slack > H * 0.06) row = layoutRow(spec, imgs, { ...L.o, fy: L.o.fy - (L.slack - H * 0.04) * 0.5 });
      footX0 = I.qr ? m + qrS + m * 0.5 : m; footX1 = W - m;
    } else if (n <= 2) {
      // TV, one or two dishes: headline column left, the block(s) on the right at full height
      colW = W * 0.4; hY = m + ms * 3 + microH;
      incL = incLines(H * 0.034, H * 0.022);
      // the column's real height: from under the micro row down to the QR (or the footer), less the includes
      const floor = I.qr ? H - m - qrS - ms * 2 : H - m - ms * 2.5;
      const room = floor - hY - (incL ? incL.size * (2.2 + (incL.lines.length - 1) * 1.5) : 0) - H * 0.04;
      hf = headFit(colW, Math.min(H * 0.46, room), H * 0.3, H * 0.08);
      if (hf.cut) hf = headFit(colW, room, H * 0.3, H * 0.055, 5);   // a long headline: more, smaller lines before cutting
      textBlock(2.2);
      const fy0 = H - m * 1.1;
      row = layoutRow(spec, imgs, { ...(multi ? MANY : ONE), x0: W * (multi ? 0.475 : 0.46), x1: W - m * (multi ? 1 : 0.4), top: m + ms * 2 + microH, fy: fy0, cx: W * (multi ? 0.71 : 0.69), maxU: W * (multi ? 0.3 : 0.34), q0: multi ? 0.5 : 0.42, q1: multi ? 0.9 : blank ? 0.42 : 0.62 });
      footX0 = I.qr ? m + qrS + m * 0.5 : m; footX1 = W * 0.44;
    } else {
      // TV, three dishes: headline across the top left, the row of blocks along the floor
      colW = W * 0.6; hY = m + ms * 3 + microH;
      hf = headFit(colW, H * 0.18, H * 0.19, H * 0.07, 2);
      if (hf.cut) hf = headFit(colW, H * 0.27, H * 0.19, H * 0.055, 3);
      incL = incLines(H * 0.034, H * 0.022);
      const sceneTop = textBlock(2.2) + H * 0.05;
      const fy0 = H - m - ms * 3.4;
      const x0 = I.qr ? m + qrS + m * 0.5 : m, x1 = W - m;
      row = layoutRow(spec, imgs, { ...MANY, x0, x1, top: sceneTop, fy: fy0, cx: (x0 + x1) / 2, maxU: W * 0.3, q0: 0.52, q1: 0.9 });   // a TV menu: prices first
      footX0 = I.qr ? m + qrS + m * 0.5 : m; footX1 = W - m;
    }
    const scene = standWall(row);

    // ── paint, back to front: the set, then the labels on the blocks and the type ──
    paintSet(ctx, W, H, S, scene, colours);
    for (const b of scene.blocks) faceLabel(ctx, b, { ...faceOf(b.d), ink: faceInk, S });

    // type
    microRow(ctx, I.name, I.when, m, W - m, top + ms, ms, MONO, ink, { weight: 500, em: 0.2 });
    drawBlock(ctx, hf, m - hf.size * 0.01, hY, ink, { cap: CAP });
    if (incL) incL.lines.forEach((l, i) => tx(ctx, l, m, incY + i * incL.size * 1.5, incF(incL.size), ink, { em: 0.12, size: incL.size }));
    if (I.qr) qrBlock(ctx, I.qr, m, by - qrS - ms * 2, qrS, { caption: 'Menu', family: MONO, fill: ink, capSize: ms * 0.9 });
    if (foot) microRow(ctx, foot, '', footX0, footX1, by - ms * 0.2, ms * 0.9, MONO, ink, { weight: 500, em: 0.16 });
  },
};
