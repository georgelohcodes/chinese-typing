// One student, several devices: puts what two of them did into one state. No page code, so it can be tested on its own.
// base is what this device shared last, mine is what it has now, theirs is what the account has. Only what is new since base is added,
// so nothing is lost and nothing counts twice.
(function (root) {
  const isObj = o => !!o && typeof o === 'object' && !Array.isArray(o), obj = o => isObj(o) ? o : {}, n = x => Number.isFinite(x) ? x : 0;
  // The same text for the same content: the database gives the keys back in another order
  const canon = v => Array.isArray(v) ? '[' + v.map(canon).join() + ']' : isObj(v) ? '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join() + '}' : JSON.stringify(v === undefined ? null : v);
  const same = (a, b) => canon(a) === canon(b);
  // Each entry: the side that changed it wins, also when it removed it. Both changed it: pick() decides, and a removal loses.
  function each(base, mine, theirs, pick) {
    const out = {};
    for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
      const b = base[k], m = mine[k], t = theirs[k], v = same(m, b) ? t : same(t, b) || same(m, t) ? m : m === undefined ? t : t === undefined ? m : pick(m, t, b);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  const maxOf = (a, b) => { const out = { ...b }; for (const k in a) out[k] = Math.max(n(a[k]), n(b[k])); return out; };
  const SUM = ['points', 'chars', 'done', 'full', 'fixed', 'own'], MAX = ['run', 'streak', 'rain', 'pick'];

  function game(base, mine, theirs, first) {
    const out = {}, key = x => x.t + ' ' + x.id + ' ' + x.ex, logM = mine.log || [], logT = theirs.log || [], had = new Set(logT.map(key));
    // The first time, a device can hold a copy of what the account has already ("Load a copy"). Then the larger number counts, not the sum.
    const copied = first && logM.some(x => had.has(key(x)));
    const add = (b, m, t) => copied ? Math.max(n(m), n(t)) : Math.max(0, n(t) + n(m) - n(b));
    for (const k of SUM) out[k] = add(base[k], mine[k], theirs[k]);
    for (const k of MAX) out[k] = Math.max(n(mine[k]), n(theirs[k]));
    out.goal = mine.goal !== base.goal && !(first && theirs.goal) ? mine.goal : theirs.goal || mine.goal;
    const B = obj(base.days), M = obj(mine.days), T = obj(theirs.days); out.days = {};
    for (const d of new Set([...Object.keys(T), ...Object.keys(M)])) {
      const p = add((B[d] || {}).p, M[d] ? M[d].p : (B[d] || {}).p, T[d] ? T[d].p : 0);     // a day this device has dropped as too old stays as it is
      if (p) out.days[d] = { p, ok: !!((M[d] || {}).ok || (T[d] || {}).ok || p >= out.goal) };
    }
    out.stars = each(obj(base.stars), obj(mine.stars), obj(theirs.stars), (m, t) => [0, 1, 2].map(i => Math.max(n(m[i]), n(t[i]))));      // an own page that was changed or deleted has lost its stars
    out.seals = { ...obj(theirs.seals) }; for (const [k, t] of Object.entries(obj(mine.seals))) out.seals[k] = Math.min(t, out.seals[k] || t);
    const inM = new Set(logM.map(key)), old = new Set((base.log || []).map(key));
    out.log = [...logT.filter(x => inM.has(key(x)) || !old.has(key(x))), ...logM.filter(x => !had.has(key(x)) && !old.has(key(x)))].sort((a, b) => a.t - b.t).slice(-200);
    return out;
  }
  function merge(base, mine, theirs) {
    if (!theirs) return mine;
    const first = !base, B = obj(base), pageMap = list => Object.fromEntries((list || []).map(p => [p.id, p])), out = {};
    out.game = game(obj(B.game), obj(mine.game), obj(theirs.game), first);
    out.words = each(obj(B.words), obj(mine.words), obj(theirs.words), (m, t) => m.n < t.n || m.n === t.n && m.due < t.due ? m : t);      // not sure who was later: rather once more
    out.book = each(obj(B.book), obj(mine.book), obj(theirs.book), (m, t) => m.at > t.at || m.at === t.at && m.left < t.left ? m : t);
    out.best = maxOf(obj(mine.best), obj(theirs.best)); out.top = maxOf(obj(mine.top), obj(theirs.top));
    // On a device that is new to the account, the account's settings count
    out.set = first ? { ...obj(mine.set), ...obj(theirs.set) } : each(obj(B.set), obj(mine.set), obj(theirs.set), m => m);
    const P = each(pageMap(B.pages), pageMap(mine.pages), pageMap(theirs.pages), m => m);
    out.pages = Object.values(P).sort((a, b) => b.id.slice(2) - a.id.slice(2));
    return out;
  }
  const api = { merge, same };
  if (typeof module !== 'undefined') module.exports = api; else root.Merge = api;
})(this);
