// The dial: a vertical selector that always rests centered on one item.
// Drag the titles or the wheel; tap the partly visible item above/below to step.
// A normal drag moves one item; a fast flick moves at most 3. No wrap-around.

/* exported createDial */
function createDial(el, wheelEl, items, opts = {}) {
  const T = Object.assign(
    {
      flick2: 0.9, // px/ms release speed for a 2-item flick
      flick3: 1.6, // px/ms release speed for a 3-item flick
      tapSlop: 10, // px of movement still counted as a tap
      tapLockMs: 600, // ignore repeat taps within this time
      dragThreshold: 0.2, // fraction of an item a slow drag must move to step
    },
    opts.tuning || {}
  );
  const onChange = opts.onChange || (() => {});
  const onSelect = opts.onSelect || (() => {});
  const onStat = opts.onStat || (() => {});

  let index = Math.max(0, Math.min(items.length - 1, opts.start || 0));
  let pos = index; // fractional position; index of the item at the center
  let H = 100; // item height, read from CSS
  let winH = 200;
  let anim = 0;
  let drag = null;
  let lastTap = -Infinity;
  const nodes = new Map();
  const ac = new AbortController();
  const sig = { signal: ac.signal };

  el.tabIndex = 0;

  function measure() {
    H = parseFloat(getComputedStyle(el).getPropertyValue('--item-h')) || 100;
    winH = el.clientHeight;
  }

  function nodeFor(i) {
    let n = nodes.get(i);
    if (n) return n;
    n = document.createElement('div');
    n.className = 'dial-item';
    n.setAttribute('role', 'option');
    n.id = el.id + '-opt-' + i;
    const t = document.createElement('div');
    t.className = 'dial-title';
    t.textContent = items[i].title;
    n.appendChild(t);
    if (items[i].sub) {
      const s = document.createElement('div');
      s.className = 'dial-sub';
      s.textContent = items[i].sub;
      n.appendChild(s);
    }
    el.appendChild(n);
    nodes.set(i, n);
    return n;
  }

  function render() {
    const top = (winH - H) / 2;
    const lo = Math.max(0, Math.floor(pos) - 2);
    const hi = Math.min(items.length - 1, Math.ceil(pos) + 2);
    for (const [i, n] of nodes) {
      if (i < lo || i > hi) {
        n.remove();
        nodes.delete(i);
      }
    }
    const centered = Math.round(pos);
    for (let i = lo; i <= hi; i++) {
      const n = nodeFor(i);
      n.style.transform = `translate3d(0, ${top + (i - pos) * H}px, 0)`;
      n.classList.toggle('selected', i === centered);
      n.classList.toggle('above', i < centered);
      n.classList.toggle('below', i > centered);
      n.setAttribute('aria-selected', i === centered ? 'true' : 'false');
    }
    el.setAttribute('aria-activedescendant', el.id + '-opt-' + centered);
    if (wheelEl) {
      const period = 12; // must match the ridge period in style.css
      const off = (((-pos * H * 0.5) % period) + period) % period;
      wheelEl.firstElementChild.style.transform = `translate3d(0, ${off - period}px, 0)`;
    }
  }

  function clampIndex(i) {
    return Math.max(0, Math.min(items.length - 1, i));
  }

  // Soft resistance past a limit.
  function resist(value, min, max) {
    if (value < min) return min - Math.min(0.5, (min - value) * 0.3);
    if (value > max) return max + Math.min(0.5, (value - max) * 0.3);
    return value;
  }

  function animateTo(target, reason) {
    cancelAnimationFrame(anim);
    const from = pos;
    const steps = Math.abs(target - from);
    const dur = 160 + 70 * Math.min(3, steps);
    const t0 = performance.now();
    const tick = (now) => {
      const k = Math.min(1, (now - t0) / dur);
      const e = 1 - Math.pow(1 - k, 3);
      pos = from + (target - from) * e;
      render();
      if (k < 1) {
        anim = requestAnimationFrame(tick);
      } else {
        pos = target;
        render();
        if (target !== index) {
          const moved = target - index;
          index = target;
          onChange(index, items[index], { reason, moved });
        }
      }
    };
    anim = requestAnimationFrame(tick);
  }

  function step(delta, reason) {
    animateTo(clampIndex(index + delta), reason);
  }

  function onDown(ev) {
    onStat('down', { type: ev.pointerType, button: ev.button });
    if (ev.button !== undefined && ev.button !== 0) return;
    cancelAnimationFrame(anim);
    pos = index; // settle any interrupted animation to the current item
    render();
    measure();
    drag = {
      id: ev.pointerId,
      src: ev.currentTarget,
      startY: ev.clientY,
      startT: performance.now(),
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
    if (drag.maxMove < T.tapSlop) return;
    // Follow the finger, at most 1 item from start (more comes from a flick),
    // and never past the ends.
    const raw = index - dy / H;
    const lo = Math.max(0, index - 1);
    const hi = Math.min(items.length - 1, index + 1);
    pos = resist(raw, lo, hi);
    render();
    ev.preventDefault();
  }

  function onUp(ev) {
    onStat('up', { tracked: !!drag && ev.pointerId === drag.id });
    if (!drag || ev.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    const now = performance.now();
    onStat('release', { move: Math.round(d.maxMove), ms: Math.round(now - d.startT), onWheel: d.src !== el });

    if (d.maxMove < T.tapSlop) {
      pos = index;
      render();
      if (d.src !== el) return; // taps on the wheel do nothing
      if (now - lastTap < T.tapLockMs) {
        onStat('tap-ignored');
        return;
      }
      lastTap = now;
      const r = el.getBoundingClientRect();
      const y = ev.clientY - r.top;
      const top = (winH - H) / 2;
      if (y < top) {
        onStat('tap-up');
        step(-1, 'tap');
      } else if (y > top + H) {
        onStat('tap-down');
        step(1, 'tap');
      } else {
        onStat('tap-select');
        onSelect(index, items[index]);
      }
      return;
    }

    // Release speed over the last ~120 ms, in px/ms (positive = finger moving up).
    const a = d.samples[0];
    const b = d.samples[d.samples.length - 1];
    const v = b.t > a.t ? -(b.y - a.y) / (b.t - a.t) : 0;
    const speed = Math.abs(v);
    const disp = pos - index;
    let steps = 0;
    if (speed >= T.flick3) steps = 3;
    else if (speed >= T.flick2) steps = 2;
    else if (Math.abs(disp) >= T.dragThreshold) steps = 1;
    let dir = Math.sign(steps >= 2 ? v : disp);
    if (steps >= 2 && Math.sign(disp) !== 0 && Math.sign(disp) !== dir) {
      steps = 0; // flick against the drag direction: settle back
    }
    const target = clampIndex(index + dir * steps);
    onStat(steps >= 2 ? 'flick' : 'drag', { speed, steps: Math.abs(target - index) });
    animateTo(target, steps >= 2 ? 'flick' : 'drag');
  }

  function onCancel(ev) {
    onStat('cancel', { tracked: !!drag && ev.pointerId === drag.id });
    if (!drag || ev.pointerId !== drag.id) return;
    drag = null;
    animateTo(index, 'cancel');
  }

  for (const target of [el, wheelEl].filter(Boolean)) {
    target.addEventListener('pointerdown', onDown, sig);
    target.addEventListener('pointermove', onMove, sig);
    target.addEventListener('pointerup', onUp, sig);
    target.addEventListener('pointercancel', onCancel, sig);
    // Belt and braces for iOS: never let a drag here scroll the page.
    target.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false, signal: ac.signal });
  }

  el.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp') { step(-1, 'key'); e.preventDefault(); }
    if (e.key === 'ArrowDown') { step(1, 'key'); e.preventDefault(); }
    if (e.key === 'Enter' || e.key === ' ') { onSelect(index, items[index]); e.preventDefault(); }
  }, sig);

  const ro = new ResizeObserver(() => { measure(); render(); });
  ro.observe(el);
  measure();
  render();

  return {
    get index() { return index; },
    set(i) { index = clampIndex(i); pos = index; render(); },
    step,
    destroy() { ro.disconnect(); ac.abort(); cancelAnimationFrame(anim); el.textContent = ''; },
  };
}
