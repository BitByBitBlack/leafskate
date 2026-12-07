import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import '@google/model-viewer';
import QRCode from 'qrcode';
import { buildBoard, hotspotFrame, L } from './board.js';
import { COLORS, PRESETS, LOGOS, SPOTS, DEFAULT_DESIGN, encodeDesign, decodeDesign } from './design.js';

const $ = (id) => document.getElementById(id);
const stage = $('stage');
const canvas = $('c');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- design state ----------
const fromLink = location.hash.startsWith('#design=') ? decodeDesign(location.hash.slice(8)) : null;
const design = structuredClone(fromLink || DEFAULT_DESIGN);
const uploads = { top: null, bottom: null }; // HTMLImageElement, kept on this device only
let face = 'top';

// ---------- three.js scene ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const key = new THREE.DirectionalLight(0xffffff, 1.2);
key.position.set(1.5, 2.5, 2);
scene.add(key, new THREE.HemisphereLight(0xdff5e8, 0x0b1a17, 0.5));

const camera = new THREE.PerspectiveCamera(32, 1, 0.02, 20);
const HOME = new THREE.Vector3(0.75, 0.25, 2.05);
camera.position.copy(HOME);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.enablePan = false;
controls.minDistance = 0.7;
controls.maxDistance = 3.4;
controls.autoRotate = !reduceMotion;
controls.autoRotateSpeed = 1.6;

const board = buildBoard();
const pivot = new THREE.Group(); // slight lean, like a board propped up for display
pivot.rotation.set(0.08, 0, -0.2);
pivot.add(board.group);
scene.add(pivot);

// ---------- face textures (art or color + logo, drawn on a canvas) ----------
const TEX_W = 1024, TEX_H = Math.round(1024 * (42.5 / 16));
const faceCanvas = { top: document.createElement('canvas'), bottom: document.createElement('canvas') };
const faceTex = {};
for (const f of ['top', 'bottom']) {
  faceCanvas[f].width = TEX_W; faceCanvas[f].height = TEX_H;
  faceTex[f] = new THREE.CanvasTexture(faceCanvas[f]);
  faceTex[f].colorSpace = THREE.SRGBColorSpace;
  faceTex[f].anisotropy = renderer.capabilities.getMaxAnisotropy();
}
board.top.material.map = faceTex.top;
board.bottom.material.map = faceTex.bottom;

const imgCache = new Map();
function loadImage(url) {
  if (!imgCache.has(url)) {
    imgCache.set(url, new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = url; }));
  }
  return imgCache.get(url);
}
function drawCover(ctx, im) {
  const s = Math.max(TEX_W / im.width, TEX_H / im.height);
  const w = im.width * s, h = im.height * s;
  ctx.drawImage(im, (TEX_W - w) / 2, (TEX_H - h) / 2, w, h);
}

let drawToken = 0;
async function drawFaces() {
  const token = ++drawToken;
  const logoUrl = design.logo === 'l1' ? LOGOS.l1 : (design.l2White ? LOGOS.l2white : LOGOS.l2black);
  const [logo, ...arts] = await Promise.all([
    loadImage(logoUrl),
    ...['top', 'bottom'].map((f) => (design[f].mode === 'art' ? loadImage(PRESETS.find((p) => p.id === design[f].art).url) : null)),
  ]);
  if (token !== drawToken) return;
  ['top', 'bottom'].forEach((f, i) => {
    const ctx = faceCanvas[f].getContext('2d');
    const d = design[f];
    ctx.fillStyle = d.color;
    ctx.fillRect(0, 0, TEX_W, TEX_H);
    if (d.mode === 'art' && arts[i]) drawCover(ctx, arts[i]);
    if (d.mode === 'upload' && uploads[f]) drawCover(ctx, uploads[f]);
    const onThis = (design.spot[0] === 'f') === (f === 'top');
    if (onThis) {
      const lw = TEX_W * (design.logo === 'l1' ? 0.62 : 0.5);
      const lh = lw * (logo.height / logo.width);
      const cy = TEX_H * (design.spot[1] === 't' ? 0.165 : 0.842);
      ctx.drawImage(logo, (TEX_W - lw) / 2, cy - lh / 2, lw, lh);
    }
    faceTex[f].needsUpdate = true;
  });
  board.edgeMat.color.set(design.edge);
  scheduleExport();
}

// ---------- hotspots and snap close-ups ----------
const HOTSPOTS = [
  { id: 'logo', label: 'Logo close-up' },
  { id: 'nose', label: 'Nose and rocker' },
  { id: 'rail', label: 'Rail and 1 in thickness' },
];
HOTSPOTS.forEach((h) => {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'hotspot'; b.setAttribute('aria-label', h.label); b.title = h.label;
  b.addEventListener('click', () => zoomTo(h));
  $('hotspots').append(b);
  h.el = b;
});

let zoomed = null;
let tween = null; // { from, to, fromT, toT, t, dur }
let saved = null;
let idleTimer = 0;

function startTween(toPos, toTarget, dur = 0.9) {
  tween = { from: camera.position.clone(), to: toPos.clone(), fromT: controls.target.clone(), toT: toTarget.clone(), t: 0, dur: reduceMotion ? 0.01 : dur };
}
function worldFrame(h) {
  const fr = hotspotFrame(h.id, design.spot);
  pivot.updateMatrixWorld();
  return {
    point: board.group.localToWorld(fr.point.clone()),
    normal: fr.normal.clone().transformDirection(board.group.matrixWorld),
    dist: fr.dist,
  };
}
function zoomTo(h) {
  if (!zoomed) saved = { pos: camera.position.clone(), target: controls.target.clone() };
  zoomed = h;
  const fr = worldFrame(h);
  controls.enabled = false;
  controls.autoRotate = false;
  startTween(fr.point.clone().addScaledVector(fr.normal, fr.dist), fr.point);
  stage.classList.add('zoomed');
  $('zoomLabel').textContent = h.label;
  $('zoombar').hidden = false;
}
function unzoom() {
  if (!zoomed) return;
  zoomed = null;
  startTween(saved.pos, saved.target);
  stage.classList.remove('zoomed');
  $('zoombar').hidden = true;
  setTimeout(() => { controls.enabled = true; }, 900);
  scheduleAutoRotate();
}
$('unzoom').addEventListener('click', unzoom);
addEventListener('keydown', (e) => { if (e.key === 'Escape') { unzoom(); $('arpanel').hidden = true; } });

function viewFace(f) {
  if (zoomed) return;
  const dist = camera.position.distanceTo(controls.target);
  const dirs = { top: new THREE.Vector3(0.35, 0.12, 1), bottom: new THREE.Vector3(-0.35, 0.12, -1), edge: new THREE.Vector3(1, 0.12, 0.12) };
  controls.autoRotate = false;
  startTween(dirs[f].normalize().multiplyScalar(dist).add(controls.target), controls.target);
  scheduleAutoRotate();
}
function scheduleAutoRotate() {
  clearTimeout(idleTimer);
  if (reduceMotion) return;
  idleTimer = setTimeout(() => { if (!zoomed) controls.autoRotate = true; }, 8000);
}
controls.addEventListener('start', () => { controls.autoRotate = false; tween = null; });
controls.addEventListener('end', scheduleAutoRotate);

// ---------- render loop ----------
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // keep the whole board in view on tall, narrow screens
  camera.fov = w / h < 0.8 ? 44 : 32;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(stage);
resize();

let last = performance.now();
const tmp = new THREE.Vector3();
const toCam = new THREE.Vector3();
function frame(now = performance.now()) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (tween) {
    tween.t = Math.min(1, tween.t + dt / tween.dur);
    const e = tween.t < 0.5 ? 4 * tween.t ** 3 : 1 - (-2 * tween.t + 2) ** 3 / 2;
    camera.position.lerpVectors(tween.from, tween.to, e);
    controls.target.lerpVectors(tween.fromT, tween.toT, e);
    if (tween.t >= 1) tween = null;
  }
  controls.update(dt);
  renderer.render(scene, camera);
  // place hotspot dots over the board, hiding any on the far side
  const w = stage.clientWidth, h = stage.clientHeight;
  HOTSPOTS.forEach((hs) => {
    const fr = worldFrame(hs);
    toCam.copy(camera.position).sub(fr.point);
    const facing = fr.normal.dot(toCam) > 0.05;
    tmp.copy(fr.point).project(camera);
    const show = facing && !zoomed && tmp.z < 1;
    hs.el.hidden = !show;
    if (show) hs.el.style.transform = `translate(${((tmp.x + 1) / 2) * w}px, ${((1 - tmp.y) / 2) * h}px)`;
  });
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- AR (model-viewer) ----------
const mv = $('mv');
const exporter = new GLTFExporter();
let exportTimer = 0, modelUrl = null, modelReady = false;
function scheduleExport() {
  modelReady = false;
  clearTimeout(exportTimer);
  exportTimer = setTimeout(async () => {
    try {
      // the board exports upright (nose up), so AR stands it on its tail edge
      const glb = await exporter.parseAsync(board.group, { binary: true, maxTextureSize: 2048 });
      if (modelUrl) URL.revokeObjectURL(modelUrl);
      modelUrl = URL.createObjectURL(new Blob([glb], { type: 'model/gltf-binary' }));
      mv.src = modelUrl;
    } catch (err) {
      console.error('AR export failed', err);
    }
  }, 500);
}
mv.addEventListener('load', () => { modelReady = true; });

function shareUrl() {
  return `${location.origin}${location.pathname}#design=${encodeDesign(design)}`;
}
async function openAR() {
  setMode('ar');
  const coarse = matchMedia('(pointer: coarse)').matches;
  if (modelReady && mv.canActivateAR) {
    mv.activateAR();
    setMode('orbit');
    return;
  }
  const panel = $('arpanel');
  if (coarse && !modelReady) {
    $('arText').textContent = 'Getting AR ready. Try again in a moment.';
    $('qr').removeAttribute('src');
  } else if (coarse) {
    $('arText').textContent = "AR isn't available in this browser. On iPhone use Safari; on Android use Chrome with Google Play Services for AR.";
    $('qr').removeAttribute('src');
  } else {
    $('arText').textContent = 'AR works on phones and tablets. Scan to open this board on your phone.';
    $('qr').src = await QRCode.toDataURL(shareUrl(), { margin: 1, width: 360, color: { dark: '#14201a', light: '#ffffff' } });
  }
  panel.hidden = false;
}
function setMode(m) {
  $('mOrbit').classList.toggle('on', m === 'orbit');
  $('mAR').classList.toggle('on', m === 'ar');
  $('mOrbit').setAttribute('aria-pressed', m === 'orbit');
  $('mAR').setAttribute('aria-pressed', m === 'ar');
}
$('mAR').addEventListener('click', openAR);
$('mOrbit').addEventListener('click', () => { $('arpanel').hidden = true; setMode('orbit'); });
$('arClose').addEventListener('click', () => { $('arpanel').hidden = true; setMode('orbit'); });

// ---------- share link ----------
function syncHash() { history.replaceState(null, '', `#design=${encodeDesign(design)}`); }
$('share').addEventListener('click', async () => {
  const btn = $('share');
  try {
    await navigator.clipboard.writeText(shareUrl());
    btn.textContent = uploads.top || uploads.bottom ? 'Copied (uploads stay on this device)' : 'Link copied';
  } catch {
    btn.textContent = 'Copy failed';
  }
  setTimeout(() => { btn.textContent = 'Copy share link'; }, 2500);
});

// ---------- panel ----------
function el(tag, props = {}, kids = []) {
  const n = document.createElement(tag);
  Object.assign(n, props);
  kids.forEach((k) => n.append(k));
  return n;
}

function render() {
  document.querySelectorAll('#tabs button').forEach((b) => b.setAttribute('aria-selected', b.dataset.face === face));
  const isFace = face !== 'edge';
  const mode = isFace ? design[face].mode : 'color';
  const curColor = isFace ? design[face].color : design.edge;
  const faceName = face === 'top' ? 'Top' : 'Bottom';

  $('graphicBlock').hidden = !isFace;
  $('graphicTitle').textContent = `${faceName} graphic`;
  $('modes').replaceChildren(...[['color', 'Solid color'], ['art', 'Leaf art'], ['upload', 'Upload']].map(([id, label]) => {
    const b = el('button', { type: 'button', textContent: label, className: mode === id ? 'on' : '' });
    b.setAttribute('aria-pressed', mode === id);
    b.addEventListener('click', () => { design[face].mode = id; update(); });
    return b;
  }));

  $('colorBlock').hidden = !(face === 'edge' || mode === 'color');
  $('colorTitle').textContent = face === 'edge' ? 'Edge color' : 'Pick a color';
  $('swatches').replaceChildren(...COLORS.map(([name, hex]) => {
    const b = el('button', { type: 'button', title: name, className: hex === curColor ? 'on' : '' });
    b.style.background = hex;
    b.setAttribute('aria-label', name);
    b.setAttribute('aria-pressed', hex === curColor);
    b.addEventListener('click', () => { if (face === 'edge') design.edge = hex; else design[face].color = hex; update(); });
    return b;
  }));
  const named = COLORS.find(([, hex]) => hex === curColor);
  $('colorName').textContent = named ? `Selected: ${named[0]}` : '';

  $('artBlock').hidden = !(isFace && mode === 'art');
  $('presets').replaceChildren(...PRESETS.map((p) => {
    const on = isFace && design[face].art === p.id;
    const b = el('button', { type: 'button', title: p.name, className: on ? 'on' : '' }, [el('img', { src: p.url, alt: '', loading: 'lazy' })]);
    b.setAttribute('aria-label', p.name);
    b.setAttribute('aria-pressed', on);
    b.addEventListener('click', () => { design[face].art = p.id; update(); });
    return b;
  }));

  $('uploadBlock').hidden = !(isFace && mode === 'upload');
  $('uploadTitle').textContent = uploads[face] ? `Replace the ${face} image` : `Upload an image for the ${face}`;

  $('logos').replaceChildren(...[['l1', 'Logo 1', LOGOS.l1, '#f1f4f2'], ['l2', 'Logo 2', LOGOS.l2white, '#14201a']].map(([id, label, src, bg]) => {
    const chip = el('span', { className: 'chip' }, [el('img', { src, alt: '' })]);
    chip.style.background = bg;
    const b = el('button', { type: 'button', className: design.logo === id ? 'on' : '' }, [chip, label]);
    b.setAttribute('aria-pressed', design.logo === id);
    b.addEventListener('click', () => { design.logo = id; update(); });
    return b;
  }));
  $('spots').replaceChildren(...SPOTS.map(([id, label]) => {
    const b = el('button', { type: 'button', textContent: label, className: design.spot === id ? 'on' : '' });
    b.setAttribute('aria-pressed', design.spot === id);
    b.addEventListener('click', () => { design.spot = id; update(); viewFace(id[0] === 'f' ? 'top' : 'bottom'); });
    return b;
  }));
  $('l2row').hidden = design.logo !== 'l2';
  $('l2toggle').textContent = design.l2White ? 'White lines' : 'Black lines';
}

function update() {
  render();
  drawFaces();
  syncHash();
}

document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => {
  face = b.dataset.face;
  render();
  viewFace(face);
}));
$('l2toggle').addEventListener('click', () => { design.l2White = !design.l2White; update(); });
$('upload').addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const target = face;
  const url = URL.createObjectURL(file);
  const im = new Image();
  im.onload = () => { uploads[target] = im; design[target].mode = 'upload'; update(); };
  im.src = url;
  e.target.value = '';
});

render();
drawFaces();
