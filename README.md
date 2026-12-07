# Leaf wakeskate demo

A customizable 3D wakeskate you can spin in 360°, zoom into, and drop into your room with AR.

**Live site:** published by GitHub Pages from the `docs/` folder on `main` (see *Deploying* below).

## What it does

- **360° orbit with snap close-ups.** Drag to spin. Tap a red dot to glide into a close-up of the logo, the nose and rocker, or the rail, with the background softly blurred. Press *Back to 360°* to return.
- **View in your space (AR).** On a phone or tablet, the board stands upright on its tail at true size (42.5 × 16 in). iPhone and iPad use AR Quick Look in Safari. Android uses WebXR in Chrome. On a computer, a QR code opens the same design on a phone.
- **Customize:**
  - Top and bottom: one of 12 colors, a Leaf art preset, or your own uploaded image (best at 1500 × 4000 px, JPG or PNG).
  - Edge: one of 12 colors.
  - Logo: Logo 1 or Logo 2, placed at the front top, front bottom, back top or back bottom.
- **Share link.** The design is saved in the page address, so *Copy share link* reopens the same board. Uploaded images stay on the visitor's device and aren't part of the link.

## Board size

Averages from the brief: 42.5 in long, 16 in waist, 11 in nose and tail, 2.1 in rocker, 1 in thick. The board is generated in code (`src/board.js`), so sizes can change in one place.

## Run it locally

```bash
npm install
npm run dev      # http://localhost:5173/demo/
npm run build    # rebuilds the live site into docs/
```

## Project layout

```
index.html              landing page (grows into the website home)
demo/index.html         the wakeskate builder
src/board.js            3D board geometry: outline, rocker, rounded rails
src/design.js           colors, presets, logos, share-link encoding
src/demo.js             scene, customizer, close-ups, AR hand-off
src/style.css           styles for both pages
src/assets/             logos, Leaf art presets, background
docs/                   the built site that GitHub Pages serves (made by npm run build)
```

## Deploying

GitHub Pages serves the ready-built site in `docs/`. One-time setup: in the repository's **Settings → Pages**, set **Source** to **Deploy from a branch**, branch **main**, folder **/docs**. After changing the code, run `npm run build` and upload the new `docs/` folder.

## Notes

- Logo 1 is a cleaned-up version made from a photo of the sticker. Replace `src/assets/logos/logo1.png` when a clean original exists.
- Leaf art presets come from photos of Leaf boards; swap in higher-resolution files in `src/assets/presets/` with the same names.
