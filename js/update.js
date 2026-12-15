// Updates. The service worker (sw.js) keeps this release on the phone, so
// the radio opens with no internet. A newer release downloads in the
// background and waits; it takes over when the radio is next opened, or
// when the listener taps Update now in Settings.

export function createUpdater() {
  let reg = null;

  async function register() {
    if (!('serviceWorker' in navigator)) return;
    try {
      reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    } catch (e) {
      reg = null;
    }
  }

  /** True when a newer release is downloaded and waiting. */
  function ready() {
    return !!(reg && reg.waiting && navigator.serviceWorker.controller);
  }

  function settle(w) {
    return new Promise((res) => {
      const done = () => ['installed', 'activated', 'redundant'].includes(w.state);
      if (done()) { res(w.state); return; }
      w.addEventListener('statechange', () => { if (done()) res(w.state); });
    });
  }

  /**
   * Ask the web site for a newer release.
   * Returns 'ready' | 'current' | 'offline' | 'failed' | 'unavailable'.
   */
  async function check() {
    if (!reg) return 'unavailable';
    if (ready()) return 'ready';
    if (!navigator.onLine) return 'offline';
    try {
      await reg.update();
    } catch (e) {
      return navigator.onLine ? 'failed' : 'offline';
    }
    const w = reg.installing;
    if (w) {
      const state = await settle(w);
      if (state === 'redundant') return 'failed';
    }
    return ready() ? 'ready' : 'current';
  }

  /** Switch to the waiting release and start the radio again. */
  function applyNow() {
    if (!ready()) { location.reload(); return; }
    let reloaded = false;
    const go = () => { if (!reloaded) { reloaded = true; location.reload(); } };
    navigator.serviceWorker.addEventListener('controllerchange', go, { once: true });
    reg.waiting.postMessage({ type: 'update-now' });
    setTimeout(go, 4000);
  }

  return { register, ready, check, applyNow };
}
