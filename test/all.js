// Runs every test in this folder, 3 at a time (2 when the computer is busy). Usage: node test/all.js [quick] [name ...]
// quick: without the slow ones. A name: only the tests that have it in their file name. Exit code 1 when a test fails.
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const SLOW = ['ocr.js', 'other-browsers.js', 'release.js'];      // reads photos, starts Safari's engine and Firefox, installs the finished site
const ALONE = ['speed.js'];                                      // measures time, so nothing else may run
const ARGS = { 'students.js': ['1'] }, LIMIT = 10 * 60e3, LINES = 25;

const args = process.argv.slice(2), quick = args.includes('quick'), names = args.filter(a => a != 'quick');
const tests = fs.readdirSync(__dirname).filter(f => f.endsWith('.js') && f != 'all.js' && !(quick && SLOW.includes(f)) && (!names.length || names.some(n => f.includes(n))));
const rank = f => SLOW.includes(f) ? 0 : ALONE.includes(f) ? 2 : 1, todo = tests.sort((a, b) => rank(a) - rank(b)), failed = [], began = Date.now();
const places = () => os.loadavg()[0] > 2 * os.cpus().length ? 2 : 3, seconds = t => ((Date.now() - t) / 1000).toFixed(0).padStart(4) + ' s';

function run(file) {
  return new Promise(done => {
    const start = Date.now(), child = spawn(process.execPath, [path.join(__dirname, file), ...(ARGS[file] || [])], { cwd: path.join(__dirname, '..') });
    let out = '', late = false;
    for (const s of [child.stdout, child.stderr]) s.setEncoding('utf8').on('data', t => { out = (out + t).slice(-60000); });
    const limit = setTimeout(() => { late = true; child.kill(); setTimeout(() => child.kill('SIGKILL'), 5000).unref(); }, LIMIT);
    child.on('error', e => { out += e.message; }).on('close', code => {
      clearTimeout(limit);
      console.log(`${code === 0 ? 'ok  ' : 'FAIL'} ${seconds(start)}  ${file}${late ? '  stopped: it took too long' : ''}`);
      if (code !== 0) { failed.push(file); const lines = out.trimEnd().split('\n'); console.log(lines.filter((l, i) => i >= lines.length - LINES || /^\W*(FAIL|not ok)/.test(l)).map(l => '           ' + l).join('\n')); }
      done();
    });
  });
}

(async () => {
  const running = new Set();
  for (const file of todo) {
    while (running.size >= (ALONE.includes(file) ? 1 : places())) await Promise.race(running);
    const job = run(file).then(() => running.delete(job)); running.add(job);
    if (ALONE.includes(file)) await job;
  }
  await Promise.all(running);
  console.log(`${tests.length - failed.length} of ${tests.length} tests passed in ${seconds(began).trim()}${failed.length ? '. Failed: ' + failed.join(', ') : ''}`);
  process.exit(failed.length || !tests.length ? 1 : 0);
})();
