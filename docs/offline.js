// Use without internet, and on the home screen. On file:// and in old browsers this does nothing, and it never throws.
window.Offline = (() => {
  const web = location.protocol == 'https:' || location.protocol == 'http:' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  let worker = false, ask = null;   // ask: the browser's own install window, when it offers one
  try { worker = web && !!navigator.serviceWorker; } catch {}
  if (worker) {
    const start = () => navigator.serviceWorker.register('sw.js').catch(() => {});
    document.readyState == 'complete' ? start() : addEventListener('load', start);
  }
  // A new release was saved while this page opened from the old copy: show it now, but never once the student has begun
  if (worker && navigator.serviceWorker.controller) {
    let begun = false; for (const n of ['pointerdown', 'keydown', 'input']) addEventListener(n, () => begun = true, { capture: true, once: true });
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!begun) location.reload(); }, { once: true });
  }
  const me = {
    onchange: null,   // called when canInstall() may have changed

    // Asks the browser not to delete the saved work. Only Chrome's and Safari's families decide without a question, and only they fill in vendor.
    async keep() {
      try { return web && /Google|Apple/.test(navigator.vendor) && (await navigator.storage.persisted() || await navigator.storage.persist()); } catch { return false; }
    },
    // 'button': install() opens the browser's own window. 'steps': install() gives the text to show. null: installed already, or not possible.
    canInstall() {
      if (!worker || navigator.standalone || matchMedia('(display-mode: standalone)').matches) return null;
      return ask ? 'button' : navigator.standalone === false ? 'steps' : null;   // only iPhone and iPad have navigator.standalone
    },
    // Call it from a tap. Resolves to true or false (installed or not), to the steps, or to null.
    async install() {
      const how = me.canInstall();
      if (how == 'steps') return 'Tap Share (it may be behind the ••• button), then Add to Home Screen.';
      if (how != 'button') return null;
      const event = ask; ask = null;   // works once
      try { await event.prompt(); return (await event.userChoice).outcome == 'accepted'; } catch { return false; } finally { changed(); }
    }
  };
  const changed = () => { try { me.onchange && me.onchange(); } catch {} };
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e; changed(); });
  addEventListener('appinstalled', () => { ask = null; changed(); });
  return me;
})();
