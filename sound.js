// Small sounds made in the browser (no files), and words read aloud by the device's own Chinese voice.
window.Sound = (() => {
  let ctx = null, on = true;
  // [start, frequency, length, loudness, wave]
  const N = { c: 523, d: 587, e: 659, g: 784, a: 880, C: 1047, D: 1175, E: 1319 };
  const TUNES = {
    right: [[0, N.d, .11, .11, 'triangle']], wrong: [[0, 170, .16, .16, 'triangle']],
    row: [[0, N.a, .09, .10], [.07, N.E, .14, .10]], star: [[0, N.C, .12, .12], [.05, N.E, .16, .08]],
    end: [[0, N.c, .16, .13], [.11, N.e, .16, .13], [.22, N.g, .16, .13], [.33, N.C, .34, .14]],
    seal: [[0, 95, .14, .40], [.02, 210, .07, .18, 'triangle'], [.16, N.g, .16, .11], [.27, N.C, .32, .12]],
    goal: [[0, N.g, .13, .12], [.1, N.C, .13, .12], [.2, N.E, .13, .12], [.3, 1568, .5, .12], [.3, N.C, .5, .08]],
    crackers: Array.from({ length: 26 }, (_, i) => [i * .055 + (i * 7 % 5) * .009, 130 + i * 89 % 260, .035, .13, 'square'])      // firecrackers
  };
  // iPhones allow sound only when it is started during a tap. Typing does not count.
  function wake() {
    if (!on) return;
    try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state !== 'running') ctx.resume(); } catch {}
  }
  for (const n of ['touchend', 'click']) addEventListener(n, wake, true);
  function play(name, step = 0) {
    if (!on || !TUNES[name]) return;
    wake();
    try {
      const up = Math.pow(2, [0, 2, 4, 7, 9, 12, 9, 7, 4, 2][step % 10] / 12);       // the five notes of old Chinese music, up and down again
      for (const [at, f, len, loud, wave = 'sine'] of TUNES[name]) {
        const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
        o.type = wave; o.frequency.value = f * up;
        g.gain.setValueAtTime(loud, t); g.gain.exponentialRampToValueAtTime(.001, t + len);
        o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len + .02);
      }
    } catch {}
  }
  // Only voices that live on the device: others would send the text to a server.
  function voice(trad) {
    try {
      const all = speechSynthesis.getVoices().filter(v => v.localService && /^(zh|cmn)/i.test(v.lang) && !/HK|yue/i.test(v.lang));
      return all.find(v => trad == /TW/i.test(v.lang)) || all[0] || null;
    } catch { return null; }
  }
  function say(text, trad, then) {
    const v = voice(trad); if (!v) return false;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text); u.voice = v; u.lang = v.lang; u.rate = .85;
    if (then) { let once = () => { once = () => {}; then(); }; u.onend = u.onerror = () => once(); setTimeout(() => once(), 6000); }      // some browsers never say that they are done
    speechSynthesis.speak(u);
    return true;
  }
  try { speechSynthesis.getVoices(); } catch {}      // some browsers load the list only when asked
  return { play, say, voice, get on() { return on; }, set on(v) { on = !!v; } };
})();
