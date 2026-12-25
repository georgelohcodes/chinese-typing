// Playwright for the tests of this site. The site opens on its home screen and practises on a second screen.
// Most tests are about practice, so here every page opens there, the way it does after a reload.
// A click on something of the other screen, or in the closed options, first goes there, as a student would.
// test/home.js tests the home screen itself, without this.
const real = require('playwright');
const at = (p, sel) => p.evaluate(sel => {
  const e = document.querySelector(sel); if (!e || e.getClientRects().length) return '';
  if (document.body.classList.contains('focus') && e.closest('header,#home')) return 'back';
  if (document.body.classList.contains('focus') && e.closest('#opts:not(.open)')) return 'options';
  return e.closest('#home') ? 'home' : '';
}, sel).catch(() => '');
function wrap(p) {
  for (const name of ['click', 'tap']) {
    const act = p[name].bind(p);
    p[name] = async (sel, o) => {
      if (/^\[data-mode=/.test(sel) && await p.isHidden('#choose')) {       // another way to practise: back, and choose again
        const id = await p.evaluate(() => { window.asking = true; const on = document.querySelector('#list [aria-pressed=true]'); return document.getElementById('name').textContent == 'Review' || !on ? '' : on.dataset.id; });
        await act('#back'); await p.waitForSelector('#home', { state: 'visible' });
        await act(id ? `[data-id="${id}"]` : '[data-area=book]'); await act(sel, o); await p.evaluate(() => { window.asking = false; }); return;
      }
      const plain = !/>>/.test(sel), way = plain ? await at(p, sel) : '';
      if (way == 'back') { await act('#back'); await p.waitForSelector('#home', { state: 'visible' }); if (await at(p, sel) == 'home') await act('[data-area=' + (/my\d/.test(sel) ? 'mine' : 'learn') + ']'); }
      if (way == 'options') await act('#options');
      if (way == 'home') await act('[data-area=' + (/my\d/.test(sel) ? 'mine' : 'learn') + ']');
      await act(sel, o);
      if (plain && /^\[data-area="?(\d|learn)"?\]$/.test(sel) && await p.isVisible('#go')) await act('#go');      // a level, then its big button
    };
  }
  return p;
}
const context = c => { const make = c.newPage.bind(c); c.newPage = async () => { const p = await make(); await p.addInitScript(() => { try { sessionStorage.setItem('at', 'work'); } catch {}
  // The question before each practice gets the answer that is marked, unless a test wants to answer it
  const answer = () => { const c = document.getElementById('choose'); if (c && !c.hidden && !window.asking) c.querySelector('[aria-pressed=true]').click(); };
  addEventListener('DOMContentLoaded', () => { const c = document.getElementById('choose'); if (c) new MutationObserver(answer).observe(c, { attributes: true, attributeFilter: ['hidden'] }); });
}); return wrap(p); }; return c; };
const browser = b => { const make = b.newContext.bind(b); b.newContext = async o => context(await make(o)); b.newPage = async o => (await b.newContext(o)).newPage(); return b; };
module.exports = { ...real, chromium: { launch: async o => browser(await real.chromium.launch(o)) } };
