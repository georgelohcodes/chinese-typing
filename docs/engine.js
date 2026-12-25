// Typing logic only: no page code here, so it can be tested on its own.
(function (root) {
  const HAN = /\p{Script=Han}/u;

  // "lǜ" -> "lv", "hǎo" -> "hao"
  function plain(p) {
    return p.normalize('NFKD').replace(/u([\u0300-\u036f]*)\u0308/g, 'v$1').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }
  // What a student may type for one syllable
  function spellings(p, more) {
    const s = plain(p || '');
    return [...({ r: ['r', 'er'], ng: ['ng', 'en'], shei: ['shei', 'shui'] }[s] || [s]), ...(more || [])].filter(Boolean);
  }

  class Typer {
    // chars: characters to type. pinyin: one syllable each ('' for punctuation).
    // letters: true lets the student type pinyin letters instead of characters.
    // only: true where the student types, false where the text is shown already. null: type every Chinese character.
    // alt: more readings for a character, without tones, such as ['dei', 'de'].
    // same: when a typed character counts as the one in the text.
    constructor(chars, pinyin, letters = false, { only = null, alt = null, same = (a, b) => a === b } = {}) {
      const asked = chars.map((c, i) => HAN.test(c) && (!only || !!only[i]));
      Object.assign(this, { chars, pinyin, letters, only, alt, same, asked, pos: 0, buffer: '', state: 'ok', misses: {}, hints: {} });
      this.total = asked.filter(Boolean).length;
      this.maybe = new Set();   // see after()
      this.rest = [''];         // see feed()
      this.skip();
    }
    skip() { while (this.pos < this.chars.length && !this.asked[this.pos]) this.pos++; }
    get done() { return this.pos >= this.chars.length; }
    get mistakes() { return Object.values(this.misses).reduce((a, b) => a + b, 0); }
    hint() { if (!this.done) this.hints[this.pos] = true; }

    // Every place in the text the student can be at after typing c. None: c is wrong.
    // They may type the shown text too, from any point. That can leave more than one place:
    // in 天天[天]空[气] the first 天 typed is a shown one or the gap, and 天天天空气 must not be a mistake.
    after(c) {
      let from = this.pos;
      while (from > 0 && !this.asked[from - 1]) from--;
      const next = new Set();
      let here = false;
      for (let i = Math.min(from, ...this.maybe); i <= this.pos; i++) {
        here = here || i === from || this.maybe.has(i);
        if (here && this.same(this.chars[i], c)) next.add(i + 1);
        if (this.asked[i]) here = false;
      }
      return next;
    }

    // Give it everything now in the box. Returns what should stay in the box.
    // state: 'ok', 'wrong', or 'latin' (letters typed while characters are expected)
    feed(text) {
      let b = String(text ?? ''), state = 'ok';
      this.skip();                               // the page may have set pos
      while (!this.done) {
        b = b.replace(/^[^\p{L}\p{Script=Han}]+/u, '');      // spaces, punctuation, tone numbers
        if (!b) break;
        const c = String.fromCodePoint(b.codePointAt(0)), han = HAN.test(c);
        if (han || !this.letters) {
          const next = this.after(c);
          if (!next.size) {
            const after = b.replace(/^[^\p{Script=Han}]+/u, '');
            if (!han && after) { b = after; continue; }      // letters left over from before
            state = han ? 'wrong' : 'latin'; break;
          }
          b = b.slice(c.length);
          this.maybe = next;
          this.rest = [''];
          if (!this.same(this.chars[this.pos], c)) continue;          // shown text
        } else {
          b = plain(b.toLowerCase().replace(/u:/g, 'ü')).replace(/[^\p{L}\p{Script=Han}]+/gu, '');
          // rest: what may still come of a longer reading, such as the "i" of "dei" when "de" was enough
          const ok = this.rest.flatMap(r => spellings(this.pinyin[this.pos], this.alt?.[this.pos]).map(s => r + s));
          const hit = ok.filter(s => b.startsWith(s)).sort((x, y) => x.length - y.length)[0];
          if (!hit) { state = ok.some(s => s.startsWith(b)) ? 'ok' : 'wrong'; break; }
          b = b.slice(hit.length);
          this.rest = [...new Set(ok.filter(s => s.startsWith(hit)).map(s => s.slice(hit.length)))];
          this.maybe = new Set();
        }
        this.pos++; this.skip();
      }
      if (this.done) { b = ''; state = 'ok'; }
      // One wrong try is one mistake, however many keys it takes to delete it.
      if (state === 'wrong' && this.state !== 'wrong') this.misses[this.pos] = (this.misses[this.pos] || 0) + 1;
      this.state = state;
      return this.buffer = b;
    }
  }

  function score(total, mistakes, ms) {
    return {
      cpm: ms > 0 ? Math.round(total / (ms / 60000)) : 0,
      accuracy: total ? Math.round(100 * total / (total + mistakes)) : 100
    };
  }

  // The positions of each word, in text order
  function split(words) {
    const all = new Map();
    words.forEach((w, i) => all.has(w) ? all.get(w).push(i) : all.set(w, [i]));
    return [...all.values()];
  }

  // Words [[characters, pinyin], …] with commas between, as a text to type
  function row(list) {
    const c = [], p = [], w = [];
    list.forEach(([z, y], k) => {
      z.forEach((ch, i) => { c.push(ch); p.push(y[i]); w.push(k); });
      c.push('，'); p.push(''); w.push(-c.length);
    });
    if (c.length) c[c.length - 1] = '。';
    return { chars: c, pinyin: p, words: w };
  }

  // Words that held a missed or hinted character, each three times.
  function drill(chars, pinyin, words, indexes) {
    const list = [...new Set(indexes.map(i => words[i]))].map(k => {
      const ix = words.flatMap((w, i) => w === k ? [i] : []);
      return [ix.map(i => chars[i]), ix.map(i => pinyin[i])];
    });
    return row([...list, ...list, ...list]);
  }

  // The same mixed order each time for the same text
  function shuffle(list, text) {
    const out = [...list];
    let h = 7;
    for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0;
    for (let i = out.length - 1; i > 0; i--) {
      h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
      const j = (h >>> 8) % (i + 1);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  // Which characters to hide: whole words, about a third, never two in a row. can[i]: this position may be hidden.
  // Each round takes the words that were hidden longest ago, words of 2 or more characters first.
  function gaps(chars, words, can, round = 0) {
    const list = split(words).map(ix => ix.filter(i => HAN.test(chars[i]))).filter(ix => ix.length);
    const free = list.flatMap((ix, k) => ix.every(i => !can || can[i]) ? [k] : []);
    const order = shuffle(free, chars.join('')).sort((a, b) => (list[a].length < 2) - (list[b].length < 2));
    const size = Math.max(1, Math.min(Math.round(list.length / 3), Math.ceil(free.length / 2)));
    const last = {}, turns = Math.abs(Math.trunc(round)) % 500 || 0;
    let hidden;
    for (let r = 0; r <= turns; r++) {
      hidden = new Set();
      for (const k of [...order].sort((a, b) => (last[a] ?? -1) - (last[b] ?? -1)))
        if (hidden.size < size && !hidden.has(k - 1) && !hidden.has(k + 1)) hidden.add(k);
      hidden.forEach(k => last[k] = r);
    }
    const only = chars.map(() => false);
    for (const k of hidden) for (const i of list[k]) only[i] = true;
    return only;
  }

  // One entry per word the student typed. ok: never missed, never hinted, wherever it stands in the text.
  function results(typer, { chars, pinyin, words }) {
    const out = new Map(), bad = i => !!(typer.misses[i] || typer.hints[i]);
    for (const all of split(words)) {
      const typed = all.filter(i => typer.asked[i] && (i < typer.pos || bad(i)));
      if (!typed.length) continue;
      const z = all.map(i => chars[i]).join(''), ok = !typed.some(bad), old = out.get(z);
      if (!old || (old.ok && !ok)) out.set(z, { z, p: all.map(i => pinyin[i]), ok });
    }
    return [...out.values()];
  }

  const whole = (z, p) => typeof z === 'string' && HAN.test(z) && Array.isArray(p) && p.length === [...z].length
    && [...z].every((c, i) => typeof p[i] === 'string' && (p[i] || !HAN.test(c)));

  // A copy of the saved book without what is damaged
  function clean(book) {
    const out = {}, num = (x, or) => Number.isFinite(x) ? x : or;
    for (const [z, e] of Object.entries(book || {}))
      if (e && whole(z, e.p)) out[z] = { p: [...e.p], left: e.left === 1 ? 1 : 2, n: Math.max(1, Math.floor(num(e.n, 1))), at: num(e.at, 0) };
    return out;
  }

  // The saved list of missed words after one more exercise. A word leaves it when it was right twice.
  function updateBook(book, results, now = Date.now()) {
    const out = clean(book);
    for (const r of Array.isArray(results) ? results : []) {
      if (!r || !whole(r.z, r.p)) continue;
      const old = out[r.z];
      if (!r.ok) out[r.z] = { p: [...r.p], left: 2, n: (old ? old.n : 0) + 1, at: now };
      else if (old && !--old.left) delete out[r.z];
    }
    return Object.fromEntries(Object.entries(out).sort(([, a], [, b]) => b.at - a.at).slice(0, 300));
  }

  // Words from the book as a text to type: most missed first, all of them once, then all once more.
  function review(book, max = 12) {
    const list = Object.entries(clean(book)).sort(([, a], [, b]) => b.n - a.n || b.at - a.at).slice(0, max).map(([z, e]) => [[...z], e.p]);
    return row([...list, ...list]);
  }

  const api = { HAN, plain, spellings, Typer, score, drill, gaps, results, updateBook, review };
  if (typeof module !== 'undefined') module.exports = api; else root.Engine = api;
})(this);
