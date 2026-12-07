import * as THREE from 'three';

// Average wakeskate dimensions from the brief, in inches.
export const DIMS = { length: 42.5, waist: 16, noseTail: 11, rocker: 2.1, thickness: 1 };

const IN = 0.0254; // meters per inch (glTF and AR use meters, so AR shows true size)
export const L = DIMS.length * IN;
export const T = DIMS.thickness * IN;
const ROCKER = DIMS.rocker * IN;
const K = ROCKER / (L / 2) ** 2; // parabolic rocker: tips rise ROCKER above the middle
export const HALF_MAX = (DIMS.waist / 2) * IN; // widest half-width, used for texture mapping

// Outline traced from the Leaf deck photos, drawn in a 160 x 425 box (1 unit = 0.1 in).
// Right half only, nose (y = 0) to tail (y = 425); each entry is a quadratic segment.
const RIGHT_HALF = [
  [[105, 0], [135, 0], [138, 30]],
  [[138, 30], [182, 212.5], [138, 395]],
  [[138, 395], [135, 425], [105, 425]],
];

function sampleOutline() {
  const pts = [];
  RIGHT_HALF.forEach(([a, c, b], si) => {
    const n = si === 1 ? 140 : 60;
    for (let i = si === 0 ? 0 : 1; i <= n; i++) {
      const t = i / n, u = 1 - t;
      pts.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]);
    }
  });
  return pts;
}

// The rail is a half-round of radius T/2. Its center line runs along the outline,
// pulled inward by that radius along the outline's normal; the flat faces stop there.
const R_UNITS = (DIMS.thickness / 2) * 10;
function insetCurve() {
  const o = sampleOutline();
  return o.map((p, i) => {
    const a = o[Math.max(i - 1, 0)], b = o[Math.min(i + 1, o.length - 1)];
    let tx = b[0] - a[0], ty = b[1] - a[1];
    const len = Math.hypot(tx, ty) || 1; tx /= len; ty /= len;
    const nx = ty, ny = -tx; // outward normal for the right half, nose to tail
    return { x: p[0] - R_UNITS * nx, y: p[1] - R_UNITS * ny, nx, ny };
  });
}
const INSET = insetCurve();

export const bend = (y) => K * y * y; // y in meters from the board's middle; +z is the top (front)
const mx = (xUnits) => (xUnits - 80) * 0.1 * IN;
const my = (yUnits) => (212.5 - yUnits) * 0.1 * IN; // nose at +y
const halfWidthAt = (yUnits) => {
  for (let i = 1; i < INSET.length; i++) {
    if (yUnits <= INSET[i].y) return mx(INSET[i].x) + T / 2;
  }
  return mx(INSET[INSET.length - 1].x) + T / 2;
};

function surface(side, COLS) {
  const pos = [], uv = [], idx = [];
  const sign = side === 'top' ? 1 : -1;
  INSET.forEach((q) => {
    const y = my(q.y), hw = Math.max(mx(q.x), 0.001);
    for (let j = 0; j <= COLS; j++) {
      const x = -hw + (2 * hw * j) / COLS;
      pos.push(x, y, sign * (T / 2) + bend(y));
      let u = (x + HALF_MAX) / (2 * HALF_MAX);
      if (side === 'bottom') u = 1 - u; // reads correctly when the board is flipped over
      uv.push(u, (y + L / 2) / L);
    }
  });
  const w = COLS + 1;
  for (let i = 0; i < INSET.length - 1; i++) {
    for (let j = 0; j < COLS; j++) {
      const a = i * w + j, b = a + 1, c = a + w, d = c + 1;
      if (side === 'top') idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function edge(SEG) {
  const pos = [], idx = [];
  const r = T / 2;
  // one rail per side, each a strip of half-round profiles following the outline
  [1, -1].forEach((side) => {
    const base = pos.length / 3;
    INSET.forEach((q) => {
      const cx = side * mx(q.x), cy = my(q.y);
      const nx = side * q.nx, ny = -q.ny; // svg y points down; meters y points up
      for (let k = 0; k <= SEG; k++) {
        const a = Math.PI / 2 - (Math.PI * k) / SEG;
        const out = r * Math.cos(a);
        const y = cy + out * ny;
        pos.push(cx + out * nx, y, r * Math.sin(a) + bend(cy));
      }
    });
    const n = SEG + 1;
    for (let i = 0; i < INSET.length - 1; i++) {
      for (let k = 0; k < SEG; k++) {
        const a = base + i * n + k, b = a + 1, c = a + n, d = b + n;
        if (side > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
      }
    }
  });
  // nose and tail: half-round strips across the straight ends, joining the two rails
  [0, INSET.length - 1].forEach((i) => {
    const q = INSET[i], hw = mx(q.x), cy = my(q.y), dir = i === 0 ? 1 : -1;
    const base = pos.length / 3;
    for (let k = 0; k <= SEG; k++) {
      const a = Math.PI / 2 - (Math.PI * k) / SEG;
      const y = cy + r * Math.cos(a) * dir, z = r * Math.sin(a) + bend(cy);
      pos.push(-hw, y, z, hw, y, z);
    }
    for (let k = 0; k < SEG; k++) {
      const a = base + k * 2, b = a + 1, c = a + 2, d = a + 3;
      if (dir > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function buildBoard() {
  const faceMat = () => new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0, side: THREE.DoubleSide });
  const top = new THREE.Mesh(surface('top', 40), faceMat());
  const bottom = new THREE.Mesh(surface('bottom', 40), faceMat());
  const edgeMat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0, side: THREE.DoubleSide });
  const rail = new THREE.Mesh(edge(12), edgeMat);
  top.name = 'Top'; bottom.name = 'Bottom'; rail.name = 'Edge';
  const group = new THREE.Group();
  group.name = 'Wakeskate';
  group.add(top, bottom, rail);
  return { group, top, bottom, rail, edgeMat };
}

// Where the snap-zoom hotspots sit on the board (local coordinates) and which way they face.
export function hotspotFrame(id, logoSpot) {
  if (id === 'logo') {
    const front = logoSpot[0] === 'f';
    const yFrac = logoSpot[1] === 't' ? 0.165 : 0.842; // from the nose
    const y = L / 2 - yFrac * L;
    const z = (front ? 1 : -1) * (T / 2) + bend(y);
    return { point: new THREE.Vector3(0, y, z), normal: new THREE.Vector3(0, 0, front ? 1 : -1), dist: 0.45 };
  }
  if (id === 'nose') {
    const y = L / 2 - 0.02;
    return { point: new THREE.Vector3(halfWidthAt(8) * 0.6, y - 0.06, bend(y) * 0.8), normal: new THREE.Vector3(1, 0, 0.12).normalize(), dist: 0.42 };
  }
  // rail at the waist
  return { point: new THREE.Vector3(HALF_MAX, 0, 0), normal: new THREE.Vector3(1, 0, 0), dist: 0.22 };
}
