// The guarded switch at the top of the back, drawn in perspective.
//
// The lever and the red cover are worked out here as 3D shapes,
// projected to 2D and drawn into an SVG, farthest first. Each frame decides
// which side of each panel of the cover faces the viewer (red outside, dark
// inside), so nothing depends on a browser's 3D transforms, which Safari
// sorts and hides unreliably.
//
// Coordinates are the plate's, in CSS pixels: x right, y down, z out of
// the plate toward the viewer.

const SVG = 'http://www.w3.org/2000/svg';

const EYE = { x: 120, y: 64, d: 420 }; // the viewer: a little to the right of the middle
const LIGHT = norm({ x: -0.4, y: -0.7, z: 0.6 }); // from the upper left, in front

// The cover, as a real one is made: a top with rounded edges, rising from
// the hinge toward the free end, where it runs on past the legs as a hood
// whose front edge hangs down a little, for a fingertip to lift. Under the
// hood an end wall, split by a slot into two legs, stands either side of
// the nut. Closed, it covers the whole lever, which it pushes away from the
// hinge, through the slot and under the hood. The side walls reach down to
// a shoulder, are cut away in a dip, then reach down again into the legs.
// It turns on a pin high up at its hinge end, held by black tabs standing
// up from the mount.
const COVER = { xc: 54, y0: 28, len: 80, w: 20, h0: 30, h1: 49, r: 5, legY: 90, lip: 12, leg: 7, slot: 31, rim: 2.4 };
const hTop = (u) => COVER.h0 + (COVER.h1 - COVER.h0) * u;
const PIN = { y: COVER.y0 + 5, z: COVER.h0 - 7 };
const OPEN_DEG = 115; // lifted: a little past straight out, as a real one stops
const SEG = 30; // slices along the cover
// How far a side wall reaches down, as a share of the cover's height there,
// along its length up to the legs (0 at the hinge end, 1 at the legs).
const WALL = [[0, 0.45], [0.06, 0.7], [0.15, 0.8], [0.35, 0.95], [0.45, 1], [0.55, 0.8], [0.66, 0.6], [0.76, 0.62], [0.86, 1], [1, 1]];
// The lever: from the nut, tipped up (ON) or down (OFF) from straight out.
// A slim bat: thin at the collar, a little thicker toward its rounded end.
const LEVER = { x: 54, y: 74, len: 36, tilt: 36, rBase: 2.3, rTip: 3.6 };

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function wallDepth(u) {
  for (let i = 1; i < WALL.length; i++) {
    const [u0, d0] = WALL[i - 1];
    const [u1, d1] = WALL[i];
    if (u <= u1) return d0 + (d1 - d0) * smooth(u0, u1, u);
  }
  return WALL[WALL.length - 1][1];
}

function norm(v) { const l = Math.hypot(v.x, v.y, v.z); return { x: v.x / l, y: v.y / l, z: v.z / l }; }
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const neg = (a) => ({ x: -a.x, y: -a.y, z: -a.z });
const centroid = (pts) => pts.reduce((a, p) => ({ x: a.x + p.x / pts.length, y: a.y + p.y / pts.length, z: a.z + p.z / pts.length }), { x: 0, y: 0, z: 0 });
const eye3 = { x: EYE.x, y: EYE.y, z: EYE.d };

/** Perspective: where a point appears on the plate, and how much it is enlarged. */
function project(p) {
  const s = EYE.d / (EYE.d - p.z);
  return { x: EYE.x + (p.x - EYE.x) * s, y: EYE.y + (p.y - EYE.y) * s, s };
}

/** Turn a point (or, with pivot null, a direction) about the hinge pin's axis. */
function hingeTurn(p, deg, pivot = true) {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const y0 = pivot ? PIN.y : 0;
  const z0 = pivot ? PIN.z : 0;
  const dy = p.y - y0;
  const dz = p.z - z0;
  // Lifting swings the free end out (+z) and up (-y).
  return { x: p.x, y: y0 + dy * c - dz * s, z: z0 + dy * s + dz * c };
}

function el(name, attrs, parent) {
  const n = document.createElementNS(SVG, name);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
}

const shade = (rgb, k, glint = 0) => `rgb(${rgb.map((c) => Math.round(Math.max(0, Math.min(255, c * k + 255 * glint)))).join(',')})`;

// The cover's faces, closed, each with the normal of its outside.
const FACES = (() => {
  const { xc, y0, len, w, r, lip, leg, slot, rim } = COVER;
  const faces = [];
  const quad = (pts, hint, kind = 'red') => {
    let n = norm(cross(sub(pts[1], pts[0]), sub(pts[3], pts[0])));
    if (!Number.isFinite(n.x)) n = norm(cross(sub(pts[2], pts[1]), sub(pts[2], pts[3])));
    if (dot(n, hint(centroid(pts))) < 0) n = neg(n);
    faces.push({ pts, n, kind });
  };
  const yEnd = y0 + len;
  const yWall = yEnd - r;
  const zc = hTop(1) - r;
  const zLip = hTop(1) - lip; // the underside of the hood
  const yLeg = COVER.legY; // the face of the legs

  // The top, the hood and the legs: a path along the middle of the outside
  // (with its outward normal), swept across with rounded corners.
  const path = []; // { y, z, ny, nz, leg }
  const slope = norm({ x: 0, y: -(COVER.h1 - COVER.h0) / len, z: 1 });
  for (let i = 0; i <= SEG; i++) {
    const y = y0 + ((yWall - y0) * i) / SEG;
    path.push({ y, z: hTop((y - y0) / len), ny: slope.y, nz: slope.z });
  }
  for (let i = 1; i <= 5; i++) {
    const a = (Math.PI / 2) * (1 - i / 5);
    path.push({ y: yWall + r * Math.cos(a), z: zc + r * Math.sin(a), ny: Math.cos(a), nz: Math.sin(a) });
  }
  path.push({ y: yEnd, z: zLip, ny: 1, nz: 0 }); // the hood's front edge
  for (let i = 0; i <= 4; i++) path.push({ y: yEnd - ((yEnd - yLeg) * i) / 4, z: zLip, ny: 0, nz: -1 }); // under the hood
  for (const z of [zLip, slot, slot * 0.66, slot * 0.33, 0]) path.push({ y: yLeg, z, ny: 1, nz: 0, leg: true });
  const across = []; // [x offset, depth below the path]
  for (let i = 0; i <= 4; i++) { const b = (Math.PI / 2) * (i / 4); across.push([-w + r - r * Math.cos(b), -r + r * Math.sin(b)]); }
  for (const x of [-(w - leg), 0, w - leg]) across.push([x, 0]);
  for (let i = 0; i <= 4; i++) { const b = (Math.PI / 2) * (1 - i / 4); across.push([w - r + r * Math.cos(b), -r + r * Math.sin(b)]); }
  const at = (P, [cx, cd]) => ({ x: xc + cx, y: P.y + cd * P.ny, z: P.z + cd * P.nz });
  for (let i = 0; i < path.length - 1; i++) {
    const A = path[i];
    const B = path[i + 1];
    const inSlot = A.leg && B.leg && B.z < slot && A.z <= slot;
    for (let j = 0; j < across.length - 1; j++) {
      if (inSlot && Math.abs(across[j][0] + across[j + 1][0]) / 2 < w - leg) continue; // the slot
      quad([at(A, across[j]), at(A, across[j + 1]), at(B, across[j + 1]), at(B, across[j])],
        (c) => ({ x: (c.x - xc) / w, y: A.ny + B.ny, z: A.nz + B.nz }));
    }
  }
  // The slot's sides and its top, and the legs' feet.
  for (const side of [-1, 1]) {
    const x = xc + side * (w - leg);
    quad([{ x, y: yLeg, z: 0 }, { x, y: yLeg, z: slot }, { x, y: yLeg - rim, z: slot }, { x, y: yLeg - rim, z: 0 }],
      () => ({ x: -side, y: 0, z: 0 }), 'rim');
    const xo = xc + side * (w - r);
    quad([{ x, y: yLeg, z: 0 }, { x: xo, y: yLeg, z: 0 }, { x: xo, y: yLeg - rim, z: 0 }, { x, y: yLeg - rim, z: 0 }],
      () => ({ x: 0, y: 0, z: -1 }), 'rim');
  }
  quad([{ x: xc - w + leg, y: yLeg, z: slot }, { x: xc + w - leg, y: yLeg, z: slot }, { x: xc + w - leg, y: yLeg - rim, z: slot },
    { x: xc - w + leg, y: yLeg - rim, z: slot }], () => ({ x: 0, y: 0, z: -1 }), 'rim');

  // The side walls, under the rounded edges, down to their shaped lower
  // edge (and, past the legs, to the hood's underside); and that edge's
  // rounded thickness.
  const yBack = yLeg - r; // where the legs' rounded corners begin
  const ys = [];
  for (let i = 0; i <= SEG; i++) ys.push(y0 + ((yBack - y0) * i) / SEG);
  for (let i = 1; i <= 4; i++) ys.push(yBack + ((yWall - yBack) * i) / 4);
  const bottom = (y, hood) => (hood ? zLip + r : hTop((y - y0) / len) * (1 - wallDepth((y - y0) / (yBack - y0))));
  for (const side of [-1, 1]) {
    const x = xc + side * w;
    const xi = xc + side * (w - rim);
    for (let i = 0; i < ys.length - 1; i++) {
      const ya = ys[i];
      const yb = ys[i + 1];
      const hood = ya >= yBack - 0.01;
      const ta = hTop((ya - y0) / len) - r;
      const tb = hTop((yb - y0) / len) - r;
      const za = bottom(ya, hood);
      const zb = bottom(yb, hood);
      for (let k = 0; k < 3; k++) {
        const z = (top, bot, t) => top + (bot - top) * t;
        quad([{ x, y: ya, z: z(ta, za, k / 3) }, { x, y: yb, z: z(tb, zb, k / 3) }, { x, y: yb, z: z(tb, zb, (k + 1) / 3) },
          { x, y: ya, z: z(ta, za, (k + 1) / 3) }], () => ({ x: side, y: 0, z: 0 }));
      }
      quad([{ x, y: ya, z: za }, { x, y: yb, z: zb }, { x: xi, y: yb, z: zb }, { x: xi, y: ya, z: za }],
        () => ({ x: 0, y: 0, z: -1 }), 'rim');
    }
    // The wall between the legs' rounded corner and the hood.
    quad([{ x, y: yBack, z: 0 }, { x, y: yBack, z: zLip + r }, { x: xi, y: yBack, z: zLip + r }, { x: xi, y: yBack, z: 0 }],
      () => ({ x: 0, y: 1, z: 0 }), 'rim');
  }
  // The wall's end under the hinge-end corner, and the top's thickness there.
  quad([{ x: xc - w, y: y0, z: hTop(0) - r }, { x: xc + w, y: y0, z: hTop(0) - r }, { x: xc + w, y: y0, z: hTop(0) },
    { x: xc - w, y: y0, z: hTop(0) }], () => ({ x: 0, y: -1, z: 0 }), 'rim');
  return faces;
})();

export function createGuardArt(svg) {
  const defs = el('defs', {}, svg);
  // The shaft: shaded across its width; the gradient line is moved each frame.
  const shaftGrad = el('linearGradient', { id: 'g-shaft', gradientUnits: 'userSpaceOnUse' }, defs);
  for (const [o, c] of [[0, '#4a4741'], [0.3, '#f8f7f3'], [0.55, '#c3c0b8'], [1, '#55524c']]) {
    el('stop', { offset: o, 'stop-color': c }, shaftGrad);
  }
  const ballGrad = el('radialGradient', { id: 'g-ball', cx: '0.38', cy: '0.34', r: '0.75' }, defs);
  for (const [o, c] of [[0, '#ffffff'], [0.15, '#efede8'], [0.5, '#a19d95'], [0.85, '#4c4943'], [1, '#2e2c28']]) {
    el('stop', { offset: o, 'stop-color': c }, ballGrad);
  }
  const pinGrad = el('linearGradient', { id: 'g-pin', x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
  for (const [o, c] of [[0, '#f4f2ed'], [0.6, '#8d8a82'], [1, '#4f4c46']]) el('stop', { offset: o, 'stop-color': c }, pinGrad);
  const layer = el('g', {}, svg);

  let cover = 0; // degrees lifted
  let tilt = -LEVER.tilt; // degrees from straight out; + up (ON), - down (OFF)
  let anim = 0;

  /** Push a face to be drawn: red plastic, darker where its inside shows. */
  function face(items, pts, n, bead = false) {
    const mid = centroid(pts);
    const view = norm(sub(eye3, mid));
    const outside = dot(n, view) > 0;
    const m = outside ? n : neg(n);
    const lit = Math.max(0, dot(m, LIGHT));
    const glint = Math.pow(Math.max(0, dot(m, norm(add(LIGHT, view)))), 28);
    const fill = outside
      ? shade([206, 30, 20], (bead ? 0.62 : 0.5) + 0.62 * lit, 0.32 * glint)
      : shade([150, 20, 12], 0.6 + 0.35 * lit, 0.15 * glint); // the hollow inside, in shadow
    const flat = pts.map(project);
    items.push({
      depth: Math.hypot(...Object.values(sub(eye3, mid))),
      paint() {
        const d = flat.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
        el('polygon', { points: d, fill, stroke: fill, 'stroke-width': 0.7, 'stroke-linejoin': 'round' }, layer);
      },
    });
  }

  /** A dark box (the hinge bracket): the faces that look toward the viewer. */
  function box(items, [x0, x1], [y0, y1], [z0, z1], turn) {
    const P = (x, y, z) => (turn ? hingeTurn({ x, y, z }, cover) : { x, y, z });
    const faces = [
      [[P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], { x: 0, y: 0, z: 1 }],
      [[P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], { x: 0, y: 1, z: 0 }],
      [[P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1)], { x: 0, y: -1, z: 0 }],
      [[P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)], { x: 1, y: 0, z: 0 }],
      [[P(x0, y0, z0), P(x0, y1, z0), P(x0, y1, z1), P(x0, y0, z1)], { x: -1, y: 0, z: 0 }],
    ];
    for (const [pts, n0] of faces) {
      const n = turn ? hingeTurn(n0, cover, false) : n0;
      const mid = centroid(pts);
      if (dot(n, sub(eye3, mid)) <= 0) continue;
      const lit = Math.max(0, dot(n, LIGHT));
      const fill = shade([46, 46, 46], 0.55 + 0.7 * lit);
      const flat = pts.map(project);
      items.push({
        depth: Math.hypot(...Object.values(sub(eye3, mid))),
        paint() {
          el('polygon', { points: flat.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' '), fill, stroke: fill, 'stroke-width': 0.5 }, layer);
        },
      });
    }
  }

  function draw() {
    layer.textContent = '';
    const items = []; // { depth, paint() }, drawn farthest first

    // The cover, turned on the hinge.
    for (const f of FACES) face(items, f.pts.map((p) => hingeTurn(p, cover)), hingeTurn(f.n, cover, false), f.kind === 'rim');

    // The hinge: a black tab standing up outside each wall, the pin through
    // them, its head showing on the outside.
    const { xc, w } = COVER;
    for (const side of [-1, 1]) {
      const xa = xc + side * (w + 0.6);
      const xb = xc + side * (w + 3.6);
      box(items, [Math.min(xa, xb), Math.max(xa, xb)], [PIN.y - 6, PIN.y + 6], [0, PIN.z + 5], false);
      const head = { x: xb + side * 0.8, y: PIN.y, z: PIN.z };
      if (dot({ x: side, y: 0, z: 0 }, sub(eye3, head)) > 0) {
        const c = project(head);
        items.push({
          depth: Math.hypot(...Object.values(sub(eye3, head))) - 0.5,
          paint() {
            el('ellipse', { cx: c.x, cy: c.y, rx: 1.4 * c.s, ry: 2.8 * c.s, fill: 'url(#g-pin)' }, layer);
          },
        });
      }
    }

    // The lever: a slim chrome bat, its end rounded off.
    {
      const a = (tilt * Math.PI) / 180;
      const base = { x: LEVER.x, y: LEVER.y, z: 0 };
      const tip = { x: LEVER.x, y: LEVER.y - LEVER.len * Math.sin(a), z: LEVER.len * Math.cos(a) };
      const B = project(base);
      const T = project(tip);
      let ux = T.x - B.x;
      let uy = T.y - B.y;
      const ul = Math.hypot(ux, uy) || 1;
      ux /= ul; uy /= ul;
      const vx = -uy;
      const vy = ux;
      const wb = LEVER.rBase * B.s;
      const wt = LEVER.rTip * T.s;
      const midPt = { x: (base.x + tip.x) / 2, y: (base.y + tip.y) / 2, z: (base.z + tip.z) / 2 };
      items.push({
        lever: true,
        depth: Math.hypot(...Object.values(sub(eye3, midPt))),
        paint() {
          const m = { x: (B.x + T.x) / 2, y: (B.y + T.y) / 2 };
          const w = (wb + wt) / 2;
          shaftGrad.setAttribute('x1', m.x - vx * w);
          shaftGrad.setAttribute('y1', m.y - vy * w);
          shaftGrad.setAttribute('x2', m.x + vx * w);
          shaftGrad.setAttribute('y2', m.y + vy * w);
          const pts = [
            [B.x + vx * wb, B.y + vy * wb], [T.x + vx * wt, T.y + vy * wt],
            [T.x - vx * wt, T.y - vy * wt], [B.x - vx * wb, B.y - vy * wb],
          ].map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
          el('ellipse', { cx: B.x, cy: B.y, rx: wb, ry: wb * 0.8, fill: '#3e3b36' }, layer);
          el('polygon', { points: pts, fill: 'url(#g-shaft)' }, layer);
        },
      });
      items.push({
        lever: true,
        depth: Math.hypot(...Object.values(sub(eye3, tip))) - LEVER.rTip,
        paint() {
          el('circle', { cx: T.x, cy: T.y, r: LEVER.rTip * T.s, fill: 'url(#g-ball)' }, layer);
        },
      });
    }

    items.sort((p, q) => q.depth - p.depth);
    for (const it of items) it.paint();
  }

  /** Move to the given state, turning there unless `jump`. */
  function set(open, on, jump) {
    const toCover = open ? OPEN_DEG : 0;
    const toTilt = on ? LEVER.tilt : -LEVER.tilt;
    cancelAnimationFrame(anim);
    if (jump || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      cover = toCover;
      tilt = toTilt;
      draw();
      return;
    }
    const c0 = cover;
    const t0 = tilt;
    const start = performance.now();
    const COVER_MS = 360;
    const LEVER_MS = 170;
    const outBack = (k) => 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2); // snaps, a little past
    const easeInOut = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
    const frame = (now) => {
      const kc = Math.min(1, (now - start) / COVER_MS);
      const kl = Math.min(1, (now - start) / LEVER_MS);
      cover = c0 + (toCover - c0) * easeInOut(kc);
      tilt = t0 + (toTilt - t0) * outBack(kl);
      draw();
      if (kc < 1 || kl < 1) anim = requestAnimationFrame(frame);
    };
    anim = requestAnimationFrame(frame);
  }

  draw();
  return { set };
}
