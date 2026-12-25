// Reading aloud instead of typing. The browser turns the voice into text; here the text is compared with the passage by its sound.
// Only `match` and `tokens` hold rules, so they can be tested without a microphone.
(function (root) {
  const HAN = /\p{Script=Han}/u, DIGITS = '零一二三四五六七八九';
  // 25 -> 二十五. Browsers write numbers as figures.
  function number(s) {
    if (s.length > 4 || s.length > 1 && s[0] == '0') return [...s].map(d => DIGITS[d]).join('');
    let out = '', zero = false;
    [...s].forEach((d, i) => { const unit = ['', '十', '百', '千'][s.length - 1 - i]; if (d == '0') { zero = true; return; } if (zero && out) out += '零'; zero = false; out += DIGITS[d] + unit; });
    return (out || '零').replace(/^一十/, '十');
  }
  // What was heard, one entry a character: { c, s: toneless readings }. sound: text -> one toneless reading for each character
  function tokens(text, sound) {
    text = String(text || '').normalize('NFKC').replace(/(\d{4})(?=年)/g, y => [...y].map(d => DIGITS[d]).join('')).replace(/(\d+):00/g, '$1点').replace(/\d+/g, number);
    const s = sound(text);
    return [...text].flatMap((c, i) => HAN.test(c) ? [{ c, s: c == '二' || c == '两' ? ['er', 'liang'] : [s[i]] }] : []);
  }
  // Which characters of the passage were read. want: [{ c, s, done }] from a little before the place the student is at.
  // Words may be left out, words may be added. Leaving out a character that is done already costs nothing.
  function match(heard, want) {
    const n = heard.length, m = want.length, same = (a, b) => a.c == b.c || b.s.some(x => a.s.includes(x));
    const S = Array.from({ length: n + 1 }, () => new Float64Array(m + 1)), from = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1));      // 1: a pair, 2: not read, 3: extra
    for (let j = 1; j <= m; j++) { S[0][j] = S[0][j - 1] - (want[j - 1].done ? 0 : 1); from[0][j] = 2; }
    let best = 0, bi = 0, bj = 0;
    for (let i = 1; i <= n; i++) for (let j = 0; j <= m; j++) {
      let v = S[i - 1][j] - (j && !want[j - 1].done ? .6 : 0), f = 3;
      if (j) {
        const skip = S[i][j - 1] - (want[j - 1].done ? 0 : 1); if (skip > v) { v = skip; f = 2; }
        if (same(heard[i - 1], want[j - 1])) { const pair = S[i - 1][j - 1] + (heard[i - 1].c == want[j - 1].c ? 2.1 : 2); if (pair >= v) { v = pair; f = 1; } }
      }
      S[i][j] = v; from[i][j] = f;
      if (v > best + 1e-9) { best = v; bi = i; bj = j; }
    }
    const out = [];
    for (let i = bi, j = bj; i || j;) { const f = from[i][j]; if (f == 1) { out.push(j - 1); i--; j--; } else if (f == 2) j--; else i--; }
    return out.reverse();
  }

  // ---------- the microphone
  const Rec = root.SpeechRecognition || root.webkitSpeechRecognition;
  let rec = null, wanted = false, quick = 0;
  // on.text(alternatives, final, which), on.state('on' | 'off', why)
  function start(on) {
    if (!Rec) return false;
    wanted = true; if (rec) return true;
    const r = rec = new Rec(), began = Date.now(); let why = '', first = 0;
    r.lang = 'zh-CN'; r.continuous = true; r.interimResults = true; r.maxAlternatives = 3;
    r.onresult = e => {
      if (rec != r) return;
      quick = 0;
      for (let i = Math.max(first, e.resultIndex || 0); i < e.results.length; i++) { const x = e.results[i]; on.text(Array.from(x, a => a.transcript), x.isFinal, r.n + ':' + i); if (x.isFinal) first = i + 1; if (rec != r) return; }
    };
    r.onerror = e => { if (!['no-speech', 'aborted'].includes(e.error)) why = e.error || 'error'; };
    r.onend = () => {
      if (rec != r) return;
      rec = null; quick = Date.now() - began < 1000 ? quick + 1 : 0;
      if (wanted && !why && quick < 4) setTimeout(() => { if (wanted && !rec) start(on); }, 150);      // browsers stop after a silence
      else { wanted = false; quick = 0; on.state('off', why || 'silent'); }
    };
    r.n = ++start.n;
    try { r.start(); } catch { rec = null; wanted = false; on.state('off', 'error'); return false; }
    on.state('on'); return true;
  }
  start.n = 0;
  function stop() { wanted = false; quick = 0; const r = rec; rec = null; if (r) try { r.abort(); } catch {} }

  const api = { tokens, match, number, start, stop, can: !!Rec, get on() { return wanted; } };
  if (typeof module !== 'undefined') module.exports = api; else root.Speech = api;
})(typeof window == 'undefined' ? globalThis : window);
