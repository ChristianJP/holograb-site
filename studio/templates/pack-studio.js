// studio-colour templates — the 2026 colour-block food photography look (the owner's moodboard, Dec 2026):
// saturated seamless backdrops, hard key light and crisp shadows, plinths, spotlight discs, splits, floating shots.
// Shared helpers in sc-kit.js. export default an array of template modules (contract: lib.js).
// Every template here sits in the gallery's 'Studio' row and offers the colour swatches (data.colour, see sc-kit pickSwatch).
// A template that also sets `photo: true` draws a word-free PRODUCT PHOTO when data.photo is true; for each one this pack
// adds a twin in the 'Product photos' row (id '<id>-photo') — for delivery apps, websites and the Instagram grid.
//
// Each template is loaded on its own: one that is missing, half-written or broken is left out (and logged) instead of
// taking the whole Content gallery down, and a render that throws draws a plain backdrop instead of an error.
import { COLOURS, studioFinish, pickSwatch, mix } from './sc-kit.js';
// The owner wants the clean scan ("quality, no artefacts"): the 3D-render finish (rim light, bloom, grain) is OFF by
// default. FX = true turns it back on for every Studio template (kept for a future opt-in switch).
const FX = false;

const FILES = ['sc-colour-block.js', 'sc-plinth.js', 'sc-spotlight.js', 'sc-split.js', 'sc-levitate.js', 'sc-checker.js'];
const PHOTO_FORMATS = ['square', 'ig-post', 'ig-story', 'screen'];

const loaded = await Promise.all(FILES.map((f) => import(`./${f}`).then((m) => m.default).catch((e) => {
  console.warn('[studio pack] left out', f, e && e.message ? e.message : e);
  return null;
})));

const list = loaded.filter((t) => t && t.id && typeof t.render === 'function' && Array.isArray(t.formats) && t.formats.length);
for (const t of list) {
  t.style = 'Studio';
  if (!t.colours) t.colours = COLOURS;
  const draw = t.render;
  t.render = async function render(ctx, W, H, data, h) {
    try {
      if (!FX) return await draw.call(this, ctx, W, H, data, h);   // default: the dish exactly as scanned
      const sw = pickSwatch(data, {});
      const opts = { rim: mix(sw.pop, '#FFFFFF', 0.3), live: !!data.live };
      const dishes = (data.dishes || []).map((d) => (d && d.image ? { ...d, image: studioFinish(d.image, opts) } : d));
      const lit = new Proxy(data, { get: (o, k) => (k === 'dishes' ? dishes : o[k]) });
      return await draw.call(this, ctx, W, H, lit, h);
    }
    catch (e) {
      console.warn('[studio pack] render failed', t.id, e);
      ctx.save(); ctx.fillStyle = '#E8402E'; ctx.fillRect(0, 0, W, H); ctx.restore();
    }
  };
}

// Product photos: the same scenes with no words. Only the keys a photo needs are passed on (never data.qr, so the
// studio's "QR code" switch stays hidden for them).
const photos = list.filter((t) => t.photo).map((t) => ({
  id: `${t.id}-photo`,
  name: t.name,
  style: 'Product photos',
  photoOnly: true,
  description: `Product photo, no words — your dish in the ${t.name} look. For delivery apps, your website and Instagram`,
  formats: PHOTO_FORMATS.filter((f) => t.formats.includes(f)),
  dishes: t.dishes,
  fonts: [],
  defaults: {},
  colours: t.colours,
  render(ctx, W, H, data, h) {
    const d = { restaurant: data.restaurant, dishes: data.dishes, deal: {}, currency: data.currency, colour: data.colour, photo: true, qr: null };
    return t.render(ctx, W, H, d, h);
  },
}));

export default [...photos, ...list];
