// Italia pack — elegant Italian restaurant posters to match the "Italia" menu look: warm cream paper, one tomato-red
// ink, a flowing script for the big word, high-contrast Bodoni capitals for dish names and prices, tracked small caps
// for ingredients. Three templates: Trattoria (cream, one dish), Rosso (red, one dish), Carta (a menu card, 2–4 dishes).
import { unit, grain } from './lib.js';
import { F, tx, tw, info, fitBlock, fitSize, clip, wrap, aspect, dish, cleanPrice, ensureExtra, qrBlock } from './mc-kit.js';

const C = { cream: '#EFE9DD', paper: '#F4EFE6', red: '#B3341F', ink: '#8E2A19', soft: 'rgba(179,52,31,0.55)' };
const SCRIPT = 'Pinyon Script', SERIF = 'Bodoni Moda', SANS = 'Jost';
const FONTS = [SCRIPT, SERIF, SANS];
const load = () => ensureExtra('Pinyon+Script&family=Bodoni+Moda:ital,opsz,wght@0,6..96,400..700;1,6..96,400&family=Jost:wght@400;500',
  ['400 64px "Pinyon Script"', '500 64px "Bodoni Moda"', '400 64px "Jost"']);

const caps = (s) => String(s || '').toUpperCase();
/** Tracked small caps, centred or aligned, clipped to width. Returns the baseline step used. */
function smallCaps(ctx, str, x, y, maxW, size, fill, align = 'center') {
  const f = F(size, SANS, 400);
  const s = fitSize(ctx, caps(str), maxW, size, size * 0.75, (q) => F(q, SANS, 400), 0.22);
  tx(ctx, clip(ctx, caps(str), maxW, F(s, SANS, 400), 0.22, s), x, y, F(s, SANS, 400), fill, { align, em: 0.22, size: s });
  return s;
}
/** Ingredients as up to `lines` centred lines of tracked caps. Returns height used. */
function ingredients(ctx, str, cx, y, maxW, size, fill, lines = 2, align = 'center') {
  if (!str) return 0;
  const f = F(size, SANS, 400);
  const ls = wrap(ctx, caps(str), maxW, f, 0.2, size).slice(0, lines);
  ls.forEach((l, i) => tx(ctx, l, cx, y + i * size * 1.55, f, fill, { align, em: 0.2, size }));
  return ls.length * size * 1.55;
}
/** A thin double frame inset from the edge — the printed-menu border. */
function frame(ctx, W, H, inset, col, u) {
  ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = Math.max(1, 2 * u);
  ctx.strokeRect(inset, inset, W - 2 * inset, H - 2 * inset);
  ctx.lineWidth = Math.max(1, 1 * u);
  const i2 = inset + 9 * u; ctx.strokeRect(i2, i2, W - 2 * i2, H - 2 * i2);
  ctx.restore();
}
/** Little ornament: a short rule with a diamond in the middle. */
function ornament(ctx, cx, y, w, col, u) {
  ctx.save(); ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineWidth = Math.max(1, 1.5 * u);
  ctx.beginPath(); ctx.moveTo(cx - w / 2, y); ctx.lineTo(cx - 10 * u, y); ctx.moveTo(cx + 10 * u, y); ctx.lineTo(cx + w / 2, y); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx, y - 5 * u); ctx.lineTo(cx + 5 * u, y); ctx.lineTo(cx, y + 5 * u); ctx.lineTo(cx - 5 * u, y); ctx.closePath(); ctx.fill();
  ctx.restore();
}
/** Script headline fitted to a box (Pinyon has long swashes: give it air). Returns the fit. */
function scriptFit(ctx, str, maxW, maxH, maxSize, lines = 2) {
  return fitBlock(ctx, str, maxW, maxH, { family: SCRIPT, weight: 400, maxSize, minSize: maxSize * 0.3, lh: 1.0, maxLines: lines });
}
function drawScript(ctx, fit, cx, top, fill, align = 'center') {
  fit.lines.forEach((l, i) => tx(ctx, l, cx, top + fit.size * 0.78 + i * fit.size * 1.0, F(fit.size, SCRIPT, 400), fill, { align, size: fit.size }));
  return fit.size * 0.78 + (fit.lines.length - 1) * fit.size + fit.size * 0.3;
}
/** Price as Bodoni: "£12.50" → "£ 12.50" (the menu's spaced euro/pound style). */
const priceText = (p) => { const c = cleanPrice(p); const m = /^(\D*)(.*)$/.exec(c); return m && m[1] ? `${m[1].trim()} ${m[2]}` : c; };

/** One dish, centred column: name · script · dish · ingredients · price. box = {x, y, w, h}. */
function oneDish(ctx, I, box, ink, u, { onRed = false } = {}) {
  const { x, w } = box; let y = box.y;
  const cx = x + w / 2, S = Math.min(box.w, box.h);
  const ms = Math.max(12 * u, S / 46);
  // restaurant name, tracked Bodoni caps
  if (I.name) {
    const s = fitSize(ctx, caps(I.name), w * 0.8, S / 17, S / 30, (q) => F(q, SERIF, 500), 0.14);
    tx(ctx, caps(I.name), cx, y + s * 0.8, F(s, SERIF, 500), ink, { align: 'center', em: 0.14, size: s });
    y += s * 1.5;
    ornament(ctx, cx, y, w * 0.28, ink, u); y += ms * 2.2;
  }
  // script word
  const head = I.headline || I.dishName || 'Benvenuti';
  const priceH = I.price ? S / 9 : 0;
  const sf = scriptFit(ctx, head, w * 0.92, box.h * 0.22, S / 5.2, 2);
  y += drawScript(ctx, sf, cx, y, ink);
  // the dish takes what's left above the text block
  const img = I.dishes[0] && I.dishes[0].image;
  const textH = (I.dishName && I.headline ? S / 16 : 0) + (I.includes || I.desc ? ms * 3.6 : 0) + priceH + ms * 2;
  const room = box.y + box.h - y - textH;
  if (img && room > S * 0.15) {
    const a = aspect(img); let dh = room * 0.94, dw = dh * a;
    if (dw > w * 0.86) { dw = w * 0.86; dh = dw / a; }
    dish(ctx, img, cx - dw / 2, y + (room - dh) / 2, dw, dh, { anchor: 'center', contact: onRed ? 'rgba(40,8,2,0.35)' : 'rgba(90,30,15,0.22)', spread: 0.8, flat: 0.07 });
    y += room;
  } else y += Math.max(0, room);
  if (I.dishName && I.headline) {
    const s = fitSize(ctx, caps(I.dishName), w * 0.9, S / 16, S / 30, (q) => F(q, SERIF, 500), 0.06);
    tx(ctx, caps(I.dishName), cx, y + s * 0.8, F(s, SERIF, 500), ink, { align: 'center', em: 0.06, size: s }); y += s * 1.35;
  }
  y += ingredients(ctx, I.includes || I.desc, cx, y + ms, w * 0.8, ms, ink, 2) + (I.includes || I.desc ? ms * 0.6 : 0);
  if (I.price) {
    const s = fitSize(ctx, priceText(I.price), w * 0.6, S / 9.5, S / 20, (q) => F(q, SERIF, 400), 0.02);
    tx(ctx, priceText(I.price), cx, y + s * 0.95, F(s, SERIF, 400), ink, { align: 'center', em: 0.02, size: s });
  }
}
const withDesc = (data) => { const I = info(data); const d0 = (data.dishes || [])[0] || {}; I.desc = String(d0.description || '').split(/[.;]/)[0].trim(); return I; };

const trattoria = {
  id: 'italia-trattoria', name: 'Trattoria', style: 'Italian',
  description: 'Elegant Italian — warm cream paper, a red script headline over the real dish, Bodoni capitals and a double frame',
  formats: ['a4', 'a3', 'ig-post', 'ig-story', 'square', 'screen', 'table-card'],
  dishes: { min: 1, max: 1 }, fonts: FONTS,
  defaults: { headline: 'Benvenuti' },
  headlines: ['Benvenuti', 'Fatto in casa', 'Primi', 'Buon appetito', 'Stasera'],
  async render(ctx, W, H, data) {
    await load();
    const u = unit(W, H), I = withDesc(data), S = Math.min(W, H);
    ctx.fillStyle = C.cream; ctx.fillRect(0, 0, W, H); grain(ctx, 0, 0, W, H, 0.03, 11);
    const inset = S * 0.035; frame(ctx, W, H, inset, C.red, u);
    const m = S * 0.085;
    if (W / H > 1.3) {   // screen: dish left, words right
      const img = I.dishes[0] && I.dishes[0].image;
      if (img) { const a = aspect(img); let dh = H * 0.62, dw = dh * a; if (dw > W * 0.46) { dw = W * 0.46; dh = dw / a; } dish(ctx, img, W * 0.29 - dw / 2, H / 2 - dh / 2, dw, dh, { anchor: 'center', contact: 'rgba(90,30,15,0.22)' }); }
      oneDish(ctx, { ...I, dishes: [] }, { x: W * 0.52, y: m, w: W * 0.44, h: H - 2 * m }, C.red, u);
    } else oneDish(ctx, I, { x: m, y: m * 1.05, w: W - 2 * m, h: H - 2 * m }, C.red, u);
    if (I.qr && H / W > 1.2) qrBlock(ctx, I.qr, W - inset - S * 0.15, H - inset - S * 0.17, S * 0.11, { caption: 'Menu', family: SANS, fill: C.red, pad: C.cream, capSize: S / 70 });
  },
};

const rosso = {
  id: 'italia-rosso', name: 'Rosso', style: 'Italian',
  description: 'Elegant Italian on tomato red — a cream script headline, the dish, Bodoni price; pairs with Trattoria',
  formats: ['a4', 'a3', 'ig-post', 'ig-story', 'square', 'screen', 'table-card'],
  dishes: { min: 1, max: 1 }, fonts: FONTS,
  defaults: { headline: 'La specialità' },
  headlines: ['La specialità', 'Della casa', 'Stasera', 'Aperitivo'],
  async render(ctx, W, H, data) {
    await load();
    const u = unit(W, H), I = withDesc(data), S = Math.min(W, H);
    ctx.fillStyle = C.red; ctx.fillRect(0, 0, W, H); grain(ctx, 0, 0, W, H, 0.05, 5);
    const inset = S * 0.035; frame(ctx, W, H, inset, 'rgba(239,233,221,0.7)', u);
    const m = S * 0.085;
    if (W / H > 1.3) {
      const img = I.dishes[0] && I.dishes[0].image;
      if (img) { const a = aspect(img); let dh = H * 0.66, dw = dh * a; if (dw > W * 0.46) { dw = W * 0.46; dh = dw / a; } dish(ctx, img, W * 0.71 - dw / 2, H / 2 - dh / 2, dw, dh, { anchor: 'center', contact: 'rgba(40,8,2,0.35)' }); }
      oneDish(ctx, { ...I, dishes: [] }, { x: m, y: m, w: W * 0.44, h: H - 2 * m }, C.cream, u, { onRed: true });
    } else oneDish(ctx, I, { x: m, y: m * 1.05, w: W - 2 * m, h: H - 2 * m }, C.cream, u, { onRed: true });
    if (I.qr && H / W > 1.2) qrBlock(ctx, I.qr, W - inset - S * 0.15, H - inset - S * 0.17, S * 0.11, { caption: 'Menu', family: SANS, fill: C.cream, pad: C.cream, capSize: S / 70 });
  },
};

const carta = {
  id: 'italia-carta', name: 'Carta', style: 'Italian',
  description: 'A printed Italian menu card — script title, the lead dish, then each dish in Bodoni capitals with ingredients and prices',
  formats: ['a4', 'a3', 'ig-post', 'ig-story', 'table-card', 'screen'],
  dishes: { min: 2, max: 5 }, fonts: FONTS,
  defaults: { headline: 'Il Menu' },
  headlines: ['Il Menu', 'Primi', 'Secondi', 'Dolci', 'Signatures'],
  async render(ctx, W, H, data) {
    await load();
    const u = unit(W, H), I = info(data), S = Math.min(W, H);
    const list = (data.dishes || []).filter(Boolean);
    ctx.fillStyle = C.paper; ctx.fillRect(0, 0, W, H); grain(ctx, 0, 0, W, H, 0.03, 17);
    const inset = S * 0.035; frame(ctx, W, H, inset, C.red, u);
    const wide = W / H > 1.3, m = S * 0.08;
    // left/top: title + lead dish; right/bottom: the list
    const top = { x: m, y: m, w: wide ? W * 0.42 : W - 2 * m, h: wide ? H - 2 * m : H * 0.42 };
    const lst = wide ? { x: W * 0.5, y: m * 1.2, w: W * 0.5 - m, h: H - 2.4 * m } : { x: m * 1.1, y: m + H * 0.43, w: W - 2.2 * m, h: H - H * 0.43 - 2 * m };
    const cx = top.x + top.w / 2;
    const sf = scriptFit(ctx, I.headline || 'Il Menu', top.w * 0.9, top.h * 0.38, S / 5, 1);
    let y = top.y + drawScript(ctx, sf, cx, top.y, C.red);
    const img = list[0] && list[0].image;
    if (img) {
      const a = aspect(img), room = top.y + top.h - y;
      let dh = room * 0.95, dw = dh * a; if (dw > top.w * 0.8) { dw = top.w * 0.8; dh = dw / a; }
      dish(ctx, img, cx - dw / 2, y + (room - dh) / 2, dw, dh, { anchor: 'center', contact: 'rgba(90,30,15,0.2)' });
    }
    // dishes: NAME (Bodoni caps) ……… price, ingredients under in tracked caps
    const n = Math.max(1, list.length);
    const rowH = lst.h / n;
    const ns = Math.min(rowH * 0.3, S / 20), is = Math.max(10 * u, Math.min(rowH * 0.15, S / 52));
    list.forEach((d, i) => {
      const ry = lst.y + i * rowH + ns;
      const price = d.priceLabel ? priceText(d.priceLabel) : '';
      const pw = price ? tw(ctx, price, F(ns * 0.85, SERIF, 400), 0.02, ns * 0.85) : 0;
      const nameW = lst.w - pw - ns;
      const s = fitSize(ctx, caps(d.name), nameW, ns, ns * 0.55, (q) => F(q, SERIF, 500), 0.04);
      tx(ctx, clip(ctx, caps(d.name), nameW, F(s, SERIF, 500), 0.04, s), lst.x, ry, F(s, SERIF, 500), C.red, { em: 0.04, size: s });
      if (price) tx(ctx, price, lst.x + lst.w, ry, F(ns * 0.85, SERIF, 400), C.red, { align: 'right', em: 0.02, size: ns * 0.85 });
      const desc = String(d.description || '').split(/[.;]/)[0];
      ingredients(ctx, desc, lst.x, ry + is * 2, lst.w * 0.85, is, C.soft, rowH > ns * 3.2 ? 2 : 1, 'left');
    });
    if (I.name) {
      const s = fitSize(ctx, caps(I.name), W * 0.5, S / 34, S / 60, (q) => F(q, SERIF, 500), 0.16);
      tx(ctx, caps(I.name), W / 2, H - inset - S * 0.035, F(s, SERIF, 500), C.red, { align: 'center', em: 0.16, size: s });
    }
  },
};

export default [trattoria, rosso, carta];
