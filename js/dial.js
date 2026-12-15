// The dial: a vertical selector that always rests centered on one item.
// Drag the titles or the wheel; tap the partly visible item above or below to step.
// A drag follows the finger as far as it goes (also outside the window), and a
// flick coasts and slows down before settling on an item. No wrap-around.
// Items for which isSkipped(i) is true are passed over when stepping or settling.
// Items may differ in height (an episode title can wrap to two lines); the
// gap between items stays the same, and the window shows less of the
// neighbours around a taller item.

const TUNING = {
  coastMs: 325, // a flick travels (release speed x this) before stopping
  minFlick: 0.25, // px/ms; slower releases just settle on the nearest item
  tapSlop: 10, // px of movement still counted as a tap
  tapLockMs: 600, // ignore repeat taps within this time
  ridgePeriod: 12, // px; must match .ridges in app.css
};

export function createDial(el, wheelEl, opts = {}) {
  const render = opts.render || defaultRender;
  const isSkipped = opts.isSkipped || (() => false);
  const onBlocked = opts.onBlocked || (() => {}); // a finger or key while locked
  let onChange = opts.onChange || (() => {});
  let onSelect = opts.onSelect || (() => {});

  let items = [];
  let index = 0;
  let pos = 0;
  let H = 30; // nominal item height (CSS --item-h), used for drag distance
  let winH = 120;
  const heights = new Map(); // index -> measured height of its node
  let anim = 0;
  let drag = null;
  let lastTap = -Infinity;
  const nodes = new Map();
  const ac = new AbortController();
  const sig = { signal: ac.signal };

  el.tabIndex = 0;
  el.setAttribute('role', 'listbox');

  function measure() {
    H = parseFloat(getComputedStyle(el).getPropertyValue('--item-h')) || 30;
    winH = el.clientHeight;
  }

  const hOf = (i) => heights.get(i) || H;
  // Distance between the centers of item i and item i + 1.
  const gapAfter = (i) => (hOf(i) + hOf(i + 1)) / 2;

  function nodeFor(i) {
    let n = nodes.get(i);
    if (n) return n;
    n = document.createElement('div');
    n.className = 'dial-item';
    n.setAttribute('role', 'option');
    n.id = `${el.id}-opt-${i}`;
    render(n, items[i], i);
    el.appendChild(n);
    nodes.set(i, n);
    heights.set(i, n.offsetHeight || H);
    return n;
  }

  /** Offset of item i's center from the window's center, for the current pos. */
  function centerOffset(i, k, f) {
    let y = -f * (k + 1 < items.length ? gapAfter(k) : hOf(k));
    if (i > k) for (let j = k; j < i; j++) y += gapAfter(j);
    else for (let j = i; j < k; j++) y -= gapAfter(j);
    return y;
  }

  function draw() {
    const lo = Math.max(0, Math.floor(pos) - 2);
    const hi = Math.min(items.length - 1, Math.ceil(pos) + 2);
    for (const [i, n] of nodes) {
      if (i < lo || i > hi) {
        n.remove();
        nodes.delete(i);
      }
    }
    for (let i = lo; i <= hi; i++) nodeFor(i); // create and measure first
    const k = Math.max(0, Math.min(items.length - 1, Math.floor(pos)));
    const f = pos - k;
    const centered = Math.round(pos);
    for (let i = lo; i <= hi; i++) {
      const n = nodes.get(i);
      const y = winH / 2 + centerOffset(i, k, f) - hOf(i) / 2;
      n.style.transform = `translate3d(0, ${y}px, 0)`;
      n.classList.toggle('selected', i === centered);
      n.setAttribute('aria-selected', i === centered ? 'true' : 'false');
    }
    // Shade everything outside the centered item (its height, blended while moving).
    if (items.length) {
      const k2 = Math.min(items.length - 1, k + 1);
      const ch = hOf(k) + (hOf(k2) - hOf(k)) * f;
      el.style.setProperty('--shade', `${Math.max(0, (winH - ch) / 2)}px`);
    }
    if (items.length) el.setAttribute('aria-activedescendant', `${el.id}-opt-${centered}`);
    if (wheelEl) {
      const p = TUNING.ridgePeriod;
      const off = (((-pos * H * 0.5) % p) + p) % p;
      wheelEl.firstElementChild.style.transform = `translate3d(0, ${off - p}px, 0)`;
    }
  }

  const clamp = (i) => Math.max(0, Math.min(items.length - 1, i));

  // Move from `from` by `steps` (signed), passing over skipped items.
  function stepTarget(from, steps) {
    if (!steps) return from;
    const dir = Math.sign(steps);
    let left = Math.abs(steps);
    let i = from;
    let lastGood = from;
    while (left > 0) {
      i += dir;
      if (i < 0 || i >= items.length) break;
      if (!isSkipped(i)) {
        lastGood = i;
        left--;
      }
    }
    return lastGood;
  }

  // Past either end of the list, the dial gives a little and springs back.
  function resist(value, min, max) {
    if (value < min) return min - Math.min(0.6, (min - value) * 0.35);
    if (value > max) return max + Math.min(0.6, (value - max) * 0.35);
    return value;
  }

  function animateTo(target, reason, durMs) {
    cancelAnimationFrame(anim);
    const from = pos;
    const dist = Math.abs(target - from);
    const dur = durMs || 160 + 70 * Math.min(3, dist);
    const t0 = performance.now();
    const tick = (now) => {
      const k = Math.min(1, (now - t0) / dur);
      const e = 1 - Math.pow(1 - k, 3);
      pos = from + (target - from) * e;
      draw();
      if (k < 1) {
        anim = requestAnimationFrame(tick);
        return;
      }
      pos = target;
      draw();
      if (target !== index) {
        index = target;
        onChange(index, items[index], reason);
      }
    };
    anim = requestAnimationFrame(tick);
  }

  function step(delta, reason = 'step') {
    animateTo(stepTarget(index, delta), reason);
  }

  function onDown(ev) {
    if (!items.length) return;
    if (locked) { onBlocked(); return; }
    if (ev.button !== undefined && ev.button !== 0) return;
    cancelAnimationFrame(anim);
    pos = index;
    measure();
    draw();
    drag = {
      id: ev.pointerId,
      src: ev.currentTarget,
      startY: ev.clientY,
      lastY: ev.clientY,
      raw: index, // position following the finger, before edge resistance
      maxMove: 0,
      samples: [{ t: performance.now(), y: ev.clientY }],
    };
    ev.currentTarget.setPointerCapture(ev.pointerId);
    ev.preventDefault();
  }

  function onMove(ev) {
    if (!drag || ev.pointerId !== drag.id) return;
    const dy = ev.clientY - drag.startY;
    drag.maxMove = Math.max(drag.maxMove, Math.abs(dy));
    const now = performance.now();
    drag.samples.push({ t: now, y: ev.clientY });
    while (drag.samples.length > 2 && now - drag.samples[0].t > 120) drag.samples.shift();
    if (drag.maxMove < TUNING.tapSlop) return;
    // Follow the finger, item by item (items can differ in height).
    drag.raw -= (ev.clientY - drag.lastY) / unitAt(drag.raw);
    drag.lastY = ev.clientY;
    pos = resist(drag.raw, 0, items.length - 1);
    draw();
    ev.preventDefault();
  }

  function onUp(ev) {
    if (!drag || ev.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    const now = performance.now();

    if (d.maxMove < TUNING.tapSlop) {
      pos = index;
      draw();
      if (d.src !== el) return; // taps on the wheel do nothing
      if (now - lastTap < TUNING.tapLockMs) return;
      lastTap = now;
      const y = ev.clientY - el.getBoundingClientRect().top;
      const top = (winH - hOf(index)) / 2;
      if (y < top) step(-1, 'tap');
      else if (y > top + hOf(index)) step(1, 'tap');
      else onSelect(index, items[index]);
      return;
    }

    const a = d.samples[0];
    const b = d.samples[d.samples.length - 1];
    const v = b.t > a.t ? -(b.y - a.y) / (b.t - a.t) : 0; // px/ms, + = finger moving up
    let end = pos;
    if (Math.abs(v) >= TUNING.minFlick && now - b.t < 100) {
      end = pos + (v / unitAt(pos)) * TUNING.coastMs; // coast
    }
    let target = clamp(Math.round(end));
    target = settle(target, Math.sign(end - index) || 1);
    const dist = Math.abs(target - pos);
    const dur = Math.min(1400, 180 + 200 * Math.sqrt(dist));
    animateTo(target, dist > 1.5 ? 'flick' : 'drag', dur);
  }

  /** Item height used to turn finger movement into list movement, at position p. */
  function unitAt(p) {
    const i = Math.floor(p);
    if (i < 0 || i >= items.length - 1) return H;
    return gapAfter(i);
  }

  /** A resting place: t, or the nearest item that is not skipped (ahead first). */
  function settle(t, dir) {
    if (!isSkipped(t)) return t;
    for (let i = t + dir; i >= 0 && i < items.length; i += dir) if (!isSkipped(i)) return i;
    for (let i = t - dir; i >= 0 && i < items.length; i -= dir) if (!isSkipped(i)) return i;
    return t;
  }

  function onCancel(ev) {
    if (!drag || ev.pointerId !== drag.id) return;
    drag = null;
    animateTo(index, 'cancel');
  }

  for (const target of [el, wheelEl].filter(Boolean)) {
    target.addEventListener('pointerdown', onDown, sig);
    target.addEventListener('pointermove', onMove, sig);
    target.addEventListener('pointerup', onUp, sig);
    target.addEventListener('pointercancel', onCancel, sig);
    // Never let a drag here scroll the page.
    target.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false, signal: ac.signal });
  }
  el.addEventListener('keydown', (e) => {
    if (locked) {
      if (['ArrowUp', 'ArrowDown', 'Enter', ' '].includes(e.key)) { onBlocked(); e.preventDefault(); }
      return;
    }
    if (e.key === 'ArrowUp') { step(-1, 'key'); e.preventDefault(); }
    if (e.key === 'ArrowDown') { step(1, 'key'); e.preventDefault(); }
    if (e.key === 'Enter' || e.key === ' ') { onSelect(index, items[index]); e.preventDefault(); }
  }, sig);

  // Width changes can re-wrap titles, so measure the items again too.
  const ro = new ResizeObserver(() => {
    measure();
    for (const [i, n] of nodes) heights.set(i, n.offsetHeight || H);
    draw();
  });
  ro.observe(el);

  function clearNodes() {
    for (const n of nodes.values()) n.remove();
    nodes.clear();
    heights.clear();
  }

  let locked = false;

  return {
    get index() { return index; },
    get locked() { return locked; },
    // While locked the dial shows what it shows and ignores fingers and keys.
    setLocked(on) {
      on = !!on;
      if (on === locked) return;
      locked = on;
      if (on && drag) { drag = null; animateTo(index, 'cancel'); }
      for (const n of [el, wheelEl].filter(Boolean)) n.classList.toggle('locked', on);
      if (on) el.setAttribute('aria-disabled', 'true');
      else el.removeAttribute('aria-disabled');
    },
    get items() { return items; },
    // Replace the list and center `at`, without calling onChange.
    setItems(list, at = 0) {
      cancelAnimationFrame(anim);
      items = list;
      index = pos = items.length ? clamp(at) : 0;
      clearNodes();
      measure();
      draw();
    },
    // Center `i` without calling onChange. animate: slide there.
    set(i, animate = false) {
      i = clamp(i);
      if (animate) {
        cancelAnimationFrame(anim);
        const from = pos;
        const t0 = performance.now();
        const dur = 220;
        index = i;
        const tick = (now) => {
          const k = Math.min(1, (now - t0) / dur);
          pos = from + (i - from) * (1 - Math.pow(1 - k, 3));
          draw();
          if (k < 1) anim = requestAnimationFrame(tick);
        };
        anim = requestAnimationFrame(tick);
      } else {
        cancelAnimationFrame(anim);
        index = pos = i;
        draw();
      }
    },
    // Re-render visible items (after progress changes).
    refresh() {
      for (const [i, n] of nodes) {
        n.textContent = '';
        n.className = 'dial-item';
        n.removeAttribute('style');
        n.removeAttribute('aria-label');
        render(n, items[i], i);
        heights.set(i, n.offsetHeight || H);
      }
      draw();
    },
    step,
    destroy() { ro.disconnect(); ac.abort(); cancelAnimationFrame(anim); clearNodes(); },
  };
}

function defaultRender(n, item) {
  const t = document.createElement('div');
  t.className = 'dial-title';
  t.textContent = item.title;
  n.appendChild(t);
  if (item.sub) {
    const s = document.createElement('div');
    s.className = 'dial-sub';
    s.textContent = item.sub;
    n.appendChild(s);
  }
}
