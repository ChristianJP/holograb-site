// Colour Block — the moodboard's signature shot: one saturated backdrop (the brand colour) sweeping into the floor,
// the dish big and centred under a hard key light with a crisp shadow, a huge tight caps headline, a round price
// sticker in the partner colour. Reference template for the studio-colour pack (sc-kit.js).
import { unit } from './lib.js';
import {
  info, pickSwatch, partnerOf, inkOn, sweep, hero, priceSticker, headlineOf, F, tx, fitBlock, drawBlock, fitSize, clip,
  microRow, qrBlock, cleanPrice, rgba, hex,
} from './sc-kit.js';

const DISPLAY = 'Archivo', MONO = 'DM Mono';

export default {
  id: 'colour-block',
  name: 'Colour Block',
  style: 'Studio',
  description: 'Bold studio shot — your dish on a seamless wall of your brand colour, hard light and shadow, a huge headline and a price sticker',
  formats: ['a4', 'a3', 'ig-post', 'ig-story', 'square', 'screen', 'table-card'],
  dishes: { min: 1, max: 1 },
  fonts: [DISPLAY, MONO],
  defaults: { headline: '' },   // no headline typed → the dish's own name, which fits any dish
  headlines: ['SMASH IT', 'HOT & FRESH', 'NEW IN', 'TODAY ONLY'],
  photo: true,   // also draws a word-free product photo when data.photo (see pack-studio.js)
  render(ctx, W, H, data) {
    const u = unit(W, H), I = info(data), S = Math.min(W, H), r = H / W;
    const wide = r < 0.8, square = !wide && r < 1.15, story = r > 1.6;
    const img = I.dishes[0] && I.dishes[0].image;
    const sw = pickSwatch(data, { prefer: ['tomato', 'marigold', 'cobalt', 'mint', 'tangerine', 'grass'], dish: img });
    const P = partnerOf(sw);
    const ink = sw.ink, m = S * 0.07, ms = S * 0.022;
    const head = headlineOf(I, 'Made fresh').toUpperCase();
    const price = I.price, was = I.was;
    const qrS = S * (wide ? 0.15 : 0.13);

    if (data.photo) {
      // Product photo: the scene only (no words, price or QR), the dish filling the frame like the moodboard shots.
      const baseY = H * (wide ? 0.86 : story ? 0.74 : square ? 0.82 : 0.8);
      const maxW = W * (wide ? 0.6 : story ? 0.92 : 0.84), maxH = H * (wide ? 0.74 : story ? 0.46 : 0.62);
      const probe = hero(null, img, 0, 0, maxW, maxH), dh = probe ? probe.h : maxH;
      sweep(ctx, W, H, { wall: sw.bg, floor: sw.floor, horizon: baseY - dh * 0.42, soft: H * 0.09, light: { x: W * 0.3, y: H * 0.28, r: Math.max(W, H) * 0.8 }, amount: 0.14, vignette: 0.18 });
      hero(ctx, img, W / 2, baseY, maxW, maxH, { dir: 1 });
      return;
    }

    if (!wide) {
      // layout first (the backdrop's horizon follows the dish), then paint back to front
      const top = story ? H * 0.07 : m;
      ctx.save(); ctx.font = F(ms, MONO, 500); ctx.restore();
      const hTop = top + ms * 2.6;
      const hf = fitBlock(ctx, head, W - 2 * m, H * (story ? 0.25 : square ? 0.2 : 0.22), { family: DISPLAY, weight: 900, maxSize: S * (story ? 0.26 : 0.22), minSize: S * 0.07, lh: 0.84, em: -0.035, maxLines: 3 });
      let textBot = hTop + hf.size * 0.74 + (hf.lines.length - 1) * hf.size * hf.lh;
      const incS = I.includes ? fitSize(ctx, I.includes, W - 2 * m, S * 0.038, S * 0.024, (z) => F(z, DISPLAY, 600), 0) : 0;
      if (incS) textBot += incS * 1.75;
      const footTop = H - (story ? H * 0.06 : m) - (I.qr ? qrS + ms * 2.5 : ms * 2);
      // the dish: as big as fits, centred in the space between the words and the footer (a touch low, on the floor)
      const t = img ? (img.width || 1) / (img.height || 1) : 1.4;
      const avail = footTop - textBot - S * 0.05;
      const maxW = W * (square ? 0.74 : story ? 0.94 : 0.86), maxH = Math.max(S * 0.3, avail * (story ? 0.82 : 0.9));
      const probe = hero(null, img, 0, 0, maxW, maxH);   // size only
      const dh = probe ? probe.h : maxH;
      const baseY = Math.min(footTop + (story ? 0 : ms), textBot + S * 0.05 + (avail - dh) * (story ? 0.62 : 0.7) + dh * 0.94);
      const horizon = baseY - dh * 0.42;
      sweep(ctx, W, H, { wall: sw.bg, floor: sw.floor, horizon, soft: H * 0.09, light: { x: W * 0.28, y: H * 0.3, r: Math.max(W, H) * 0.75 }, amount: 0.14, vignette: 0.18 });
      microRow(ctx, I.name, I.when, m, W - m, top + ms, ms, MONO, ink, { weight: 500, em: 0.2 });
      let y = drawBlock(ctx, hf, m - hf.size * 0.03, hTop, ink, { cap: 0.74 });
      if (incS) {
        y += incS * 1.75;
        tx(ctx, clip(ctx, I.includes, W - 2 * m, F(incS, DISPLAY, 600)), m, y, F(incS, DISPLAY, 600), ink, { size: incS, alpha: 0.92 });
      }
      const R = hero(ctx, img, W / 2, baseY, maxW, maxH, { dir: 1 });
      // price sticker: upper right of the dish
      if (price) {
        const pr = S * (square ? 0.12 : 0.135);
        const cx = Math.min(W - m - pr * 0.75, (R ? R.x + R.w : W * 0.75) - pr * 0.35);
        const cy = Math.max(y + pr * 0.9, (R ? R.y : H * 0.5) + pr * 0.55);
        priceSticker(ctx, cx, cy, pr, { price, was, fill: P.bg, ink: inkOn(P.bg), family: DISPLAY, labelFamily: MONO, rot: -0.14 });
      }
      // bottom row: phone / address left, QR right
      const by = H - (story ? H * 0.06 : m);
      if (I.qr) qrBlock(ctx, I.qr, W - m - qrS, by - qrS - ms * 2, qrS, { caption: 'Menu', family: MONO, fill: ink, capSize: ms * 0.9 });
      const foot = [I.phone, I.address].filter(Boolean).join('  ·  ');
      if (foot) microRow(ctx, foot, '', m, W - m - (I.qr ? qrS + m * 0.5 : 0), by - ms * 0.2, ms * 0.9, MONO, ink, { weight: 500, em: 0.16 });
      return;
    }

    // screen 16:9 — headline left, dish right on the floor
    const horizon = H * 0.7;
    sweep(ctx, W, H, { wall: sw.bg, floor: sw.floor, horizon, soft: H * 0.1, light: { x: W * 0.62, y: H * 0.25, r: W * 0.6 }, amount: 0.14, vignette: 0.16 });
    microRow(ctx, I.name, I.when, m, W - m, m + ms, ms, MONO, ink, { weight: 500, em: 0.2 });
    const colW = W * 0.44;
    const hf = fitBlock(ctx, head, colW, H * 0.5, { family: DISPLAY, weight: 900, maxSize: H * 0.26, minSize: H * 0.08, lh: 0.84, em: -0.035, maxLines: 3 });
    let y = drawBlock(ctx, hf, m - hf.size * 0.03, m + ms * 3.2, ink, { cap: 0.74 });
    if (I.includes) {
      const s = fitSize(ctx, I.includes, colW, H * 0.045, H * 0.028, (z) => F(z, DISPLAY, 600), 0);
      y += s * 1.75;
      tx(ctx, clip(ctx, I.includes, colW, F(s, DISPLAY, 600)), m, y, F(s, DISPLAY, 600), ink, { size: s, alpha: 0.92 });
    }
    const R = hero(ctx, img, W * 0.72, H * 0.88, W * 0.5, H * 0.72, { dir: -1 });
    if (price) {
      const pr = H * 0.15;
      priceSticker(ctx, R ? Math.min(W - m - pr, R.x + R.w * 0.95) : W * 0.9, R ? Math.max(m + pr, R.y + pr * 0.4) : H * 0.3, pr, { price, was, fill: P.bg, ink: inkOn(P.bg), family: DISPLAY, labelFamily: MONO, rot: -0.14 });
    }
    if (I.qr) qrBlock(ctx, I.qr, m, H - m - qrS - ms * 2, qrS, { caption: 'Menu', family: MONO, fill: ink, capSize: ms * 0.9 });
    const foot = [I.phone, I.address].filter(Boolean).join('  ·  ');
    if (foot) microRow(ctx, foot, '', m + (I.qr ? qrS + m * 0.5 : 0), W * 0.52, H - m - ms * 0.2, ms * 0.9, MONO, ink, { weight: 500, em: 0.16 });
  },
};
