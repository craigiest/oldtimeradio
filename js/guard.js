// The guarded switch at the top of the back, drawn in perspective.
//
// The lever, its ball and the red cover are worked out here as 3D shapes,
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

// The cover: a channel open at the plate and at the hinge end.
const COVER = { x0: 32, x1: 76, y0: 26, len: 78, deep: 34, pinZ: 9 };
const OPEN_DEG = 150; // lifted: up past straight out, leaning back over the plate
// The lever: from the nut, tipped up (ON) or down (OFF) from straight out.
const LEVER = { x: 54, y: 74, len: 33, tilt: 30, rBase: 3.2, rTip: 4.2, ball: 8.5 };

function norm(v) { const l = Math.hypot(v.x, v.y, v.z); return { x: v.x / l, y: v.y / l, z: v.z / l }; }
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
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
  const y0 = pivot ? COVER.y0 : 0;
  const z0 = pivot ? COVER.pinZ : 0;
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

const shade = (rgb, k) => `rgb(${rgb.map((c) => Math.round(Math.max(0, Math.min(255, c * k)))).join(',')})`;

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

  function coverPanels() {
    const { x0, x1, y0, len, deep } = COVER;
    const y1 = y0 + len;
    const P = (x, y, z) => ({ x, y, z });
    return [
      { pts: [P(x0, y0, deep), P(x1, y0, deep), P(x1, y1, deep), P(x0, y1, deep)], n: { x: 0, y: 0, z: 1 }, top: true },
      { pts: [P(x0, y0, 0), P(x0, y1, 0), P(x0, y1, deep), P(x0, y0, deep)], n: { x: -1, y: 0, z: 0 } },
      { pts: [P(x1, y0, 0), P(x1, y1, 0), P(x1, y1, deep), P(x1, y0, deep)], n: { x: 1, y: 0, z: 0 } },
      { pts: [P(x0, y1, 0), P(x1, y1, 0), P(x1, y1, deep), P(x0, y1, deep)], n: { x: 0, y: 1, z: 0 } },
    ];
  }

  function draw() {
    layer.textContent = '';
    const items = []; // { depth, paint(), lever? }, drawn farthest first

    // The cover's panels: whichever side faces the viewer.
    for (const panel of coverPanels()) {
      const pts = panel.pts.map((p) => hingeTurn(p, cover));
      const n = hingeTurn(panel.n, cover, false);
      const mid = pts.reduce((a, p) => ({ x: a.x + p.x / 4, y: a.y + p.y / 4, z: a.z + p.z / 4 }), { x: 0, y: 0, z: 0 });
      const outside = dot(n, sub(eye3, mid)) > 0;
      const lit = Math.max(0, dot(outside ? n : { x: -n.x, y: -n.y, z: -n.z }, LIGHT));
      const fill = outside
        ? shade([214, 32, 22], 0.55 + 0.6 * lit)
        : shade([176, 24, 15], 0.62 + 0.3 * lit); // the hollow inside, a little in shadow
      const flat = pts.map(project);
      items.push({
        depth: Math.hypot(...Object.values(sub(eye3, mid))),
        paint() {
          const d = flat.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
          el('polygon', { points: d, fill, stroke: fill, 'stroke-width': 0.6, 'stroke-linejoin': 'round' }, layer);
          if (panel.top && outside) {
            // A highlight down the middle of the face, like the chrome-red cover.
            const a = (t) => ({ x: flat[0].x + (flat[1].x - flat[0].x) * t, y: flat[0].y + (flat[1].y - flat[0].y) * t });
            const b = (t) => ({ x: flat[3].x + (flat[2].x - flat[3].x) * t, y: flat[3].y + (flat[2].y - flat[3].y) * t });
            const band = [a(0.42), a(0.56), b(0.56), b(0.42)].map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
            el('polygon', { points: band, fill: '#ffffff', opacity: 0.28 }, layer);
          }
        },
      });
    }

    // The hinge pin, through the cover's walls.
    {
      const pa = project({ x: COVER.x0 - 3, y: COVER.y0, z: COVER.pinZ });
      const pb = project({ x: COVER.x1 + 3, y: COVER.y0, z: COVER.pinZ });
      const r = 3.2 * pa.s;
      items.push({
        depth: Math.hypot(...Object.values(sub(eye3, { x: (COVER.x0 + COVER.x1) / 2, y: COVER.y0, z: COVER.pinZ - 1 }))),
        paint() {
          el('rect', { x: pa.x, y: pa.y - r, width: pb.x - pa.x, height: 2 * r, rx: r, fill: 'url(#g-pin)' }, layer);
        },
      });
    }

    // The lever: a tapered chrome shaft with a ball on its end.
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
        depth: Math.hypot(...Object.values(sub(eye3, tip))) - LEVER.ball,
        paint() {
          el('circle', { cx: T.x, cy: T.y, r: LEVER.ball * T.s, fill: 'url(#g-ball)' }, layer);
        },
      });
    }

    // The lever is under the cover until the cover has swung up past the
    // lever's tip, and in front of it after; the rest goes farthest first.
    items.sort((p, q) => q.depth - p.depth);
    const under = cover < 70;
    const lever = items.filter((it) => it.lever);
    const rest = items.filter((it) => !it.lever);
    for (const it of under ? [...lever, ...rest] : [...rest, ...lever]) it.paint();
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
