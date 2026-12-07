---
name: holograb-library
description: Use when a website, web app or 3D scene should show real 3D scans from holograb (holograb.com/library). Covers placing scans as 3D slots or galleries in HTML, React, Next.js, Vue or Svelte pages, loading the .splat files into three.js, and telling holograb about a finished demo site.
---

# holograb library

holograb publishes real 3D scans (Gaussian splats) at https://holograb.com/library. Every file there is public and loads from any website (CORS is open).

## Do this first, every time

Read the current guide and scan list in full. Use curl rather than a web-fetch tool, because the guide's code must be used exactly as written. Scans are added over time and the guide may change, so never work from memory and never guess a scan id:

```bash
curl -fsSL https://holograb.com/library/llms.txt
curl -fsSL https://holograb.com/library/library.json
```

Then follow llms.txt. It covers:
- plain HTML;
- React and Next.js, with TypeScript declarations;
- Vue and Nuxt configuration;
- Content-Security-Policy;
- three.js with Spark, tested, plus notes on React Three Fiber and Babylon.js.

## The short version

- Load once: `<script src="https://holograb.com/library/holograb.js" defer></script>`
- One scan: `<holograb-splat scan="ID"></holograb-splat>`. By default it's a full-width square; size it with CSS. Options:
  - `rotate="on|off"`;
  - `controls="turn|full|off"` (turn is the default and keeps page scrolling);
  - `background` (any CSS colour).
- Every scan: `<holograb-gallery></holograb-gallery>`.
- three.js: load `https://holograb.com/library/scans/ID/model.splat` with Spark: `new SplatMesh({ url })` plus one `SparkRenderer` in the scene. It's +Y up, stands on y = 0, and library.json gives its bounds for framing.
- Link to the holograb.com files; don't copy them into the project, so re-scans show up by themselves.
- claude.ai artifacts can't load other websites; see "claude.ai artifacts" in llms.txt.
- When a demo site is online, it can be listed on holograb.com (llms.txt, "Tell holograb about a demo site"). Ask the user before filing it: it's a public GitHub issue under their account.
