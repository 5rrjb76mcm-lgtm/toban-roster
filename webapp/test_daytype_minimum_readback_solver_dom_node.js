// A lower bound written by day type at the first level keeps its meaning through the settings read-back, down to the
// solver: an input that is short of people stays "no solution" with the capacity warning, instead of turning solvable
// because the unwritten day type silently fell from the fixed count to one.
// Real: index.html markup, the app start-up, delegated settings events, the read-back, the profile export, the model,
// the input check, HiGHS (the installed npm package, the same version as the bundled wasm) and the independent check.
// Substituted: the browser (jsdom 26.1.0; no native browser), the start gate / OS folder access (A.restoreFolder),
// the download (captured), dialogs, and the app's solver worker (T.solve is called directly on the app's state).
// Fictional data only.
// TOBAN_DOM_MODULE=/installed/node_modules/jsdom node test_daytype_minimum_readback_solver_dom_node.js /installed/node_modules/highs
const fs = require('fs'), path = require('path'), assert = require('assert');
const highsPath = process.argv[2];
if (!highsPath) { console.log('（highs のパス指定が無いので、日の種別ごとの下限の読み戻しの試験（実ソルバー）は省略）'); process.exit(0); }
let JSDOM;
for (const name of [process.env.TOBAN_DOM_MODULE, 'jsdom', path.join(process.env.HOME || '', '.toban-test/node_modules/jsdom')].filter(Boolean)) {
  try { ({ JSDOM } = require(name)); break; } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
}
if (!JSDOM) throw new Error('Day-type minimum read-back solver regression requires jsdom 26.1.0. Set TOBAN_DOM_MODULE to its installed module path. This test was NOT run.');
const N = ['Synthetic Alpha', 'Synthetic Beta', 'Synthetic Gamma', 'Synthetic Delta'], clone = x => JSON.parse(JSON.stringify(x));
const root = process.env.TOBAN_SOURCE_ROOT || __dirname;
const source = f => fs.readFileSync(f === 'app-settings.js' && process.env.TOBAN_SETTINGS_SOURCE || path.join(root, 'src', f), 'utf8');
const scripts = ['i18n.js', 'rules-core.js', 'model.js', ...fs.readdirSync(path.join(root, 'src/calendars')).filter(f => f.endsWith('.js')).sort().map(f => 'calendars/' + f),
  'messages.js', 'solver.js', 'check.js', 'report.js', 'docxgen.js', 'plugins.js', 'merge.js', ...fs.readdirSync(path.join(root, 'src/rules')).filter(f => f.endsWith('.js')).sort().map(f => 'rules/' + f),
  'app-core.js', 'app-folder.js', 'app-month.js', 'app-input.js', 'app-settings.js', 'app-solve.js', 'app-main.js'];
const key = 'toban_state_v2:/synthetic/daytype-minimum-solver.html';
// Four people. The count range is mandatory and the tolerance is 0, so the roster can cover at most 4 x quota slots.
const rulesOf = quota => ({ profile: { id: 'synthetic-daytype-minimum-solver', quota_mode: 'absolute', roles: [{ id: 'S', label: 'Staff', refs: [] }], shifts: [{ id: 'day', label: 'Day', on: 'all' }, { id: 'night', label: 'Night', on: 'all' }] },
  doctors: N.map(name => ({ name, team: 'S', quota })), quota_tolerance: 0, rule_states: { oncall: 'off', quota_range: 'hard' }, weights: {} });
const rawMonth = { year: 2026, month: 11, holidays: [], notes: 'Synthetic day-type minimum solver' }; // 21 weekdays, 9 days off: 30 + 30 slots
async function makeApp(fixture) {
  const dom = new JSDOM(source('index.html'), { url: 'https://example.invalid/synthetic/daytype-minimum-solver.html', runScripts: 'outside-only' }), w = dom.window;
  await new Promise(resolve => w.document.readyState === 'complete' ? resolve() : w.addEventListener('load', resolve, { once: true }));
  const errors = []; w.addEventListener('error', e => { errors.push(e.error || e.message); e.preventDefault(); });
  w.confirm = () => true; w.alert = msg => { throw new Error('Unexpected alert: ' + msg); }; w.prompt = () => null;
  w.T = { DEFAULT_RULES: clone(fixture), SAMPLE_MONTH: clone(rawMonth), PROFILES: [], LANGS_DATA: ['en', 'ja'].map(code => JSON.parse(fs.readFileSync(path.join(root, 'lang', code + '.json'), 'utf8'))) };
  for (const f of scripts) w.eval(source(f) + '\n//# sourceURL=' + f);
  const A = w.T.app; A.restoreFolder = () => {}; // Start-gate/OS-folder access is outside this DOM-adapter test.
  A.toast = () => {};
  w.localStorage.setItem('toban.lang', 'en');
  const initial = clone(fixture); w.T.fillDefaultRules(initial);
  for (const def of w.T.RULE_DEFS) if (def.states.includes('off') && fixture.rule_states?.[def.id] === undefined) initial.rule_states[def.id] = 'off';
  w.T.fillDefaultRules(initial);
  w.localStorage.setItem(key, JSON.stringify({ rules: initial, month: rawMonth, result: null, ui: { doctor: 1 } }));
  w.T.init();
  const q = s => w.document.querySelector(s), need = s => { const el = typeof s === 'string' ? q(s) : s; assert(el, 'Missing ' + s); return el; };
  const click = s => need(s).click(), change = (s, v) => { const el = need(s); el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
  const tick = () => new Promise(r => w.setTimeout(r, 0));
  const enter = () => { click('.tab[data-tab="settings"]'); click('[data-setmode="build"]'); };
  return { dom, w, A, q, click, change, tick, enter, errors };
}
const EXPECTED_CASES = 4; let passed = 0, failed = 0, completed = false;
process.on('exit', () => { if (!completed || passed + failed !== EXPECTED_CASES || failed) { console.error(`NOT PASSED: ${passed}/${EXPECTED_CASES}, ${failed} failed, finished=${completed}`); process.exitCode = 1; } });
const watchdog = setTimeout(() => { console.error('FAIL day-type minimum read-back solver regression timed out'); process.exit(1); }, 480000);
const HIGH = 'LINT_CAPACITY_HIGH';
function problem(a) { return new a.w.T.Problem(a.A.state.rules, a.A.state.month); }
const work = a => clone(a.A.state.rules.profile.positions.work);
const ranges = a => { const p = problem(a), f = (k, off) => { const s = p.slots.find(x => x[1] === k && p.isHoliday(x[0]) === off); assert(s, 'slot ' + k + ' ' + off); return `${p.countMinOf(s)}..${p.countOf(s)}`; }; return { 'wd:day': f('day', false), 'wd:night': f('night', false), 'off:day': f('day', true), 'off:night': f('night', true) }; };
const lintCodes = a => clone(a.w.T.lint(problem(a)).map(x => x.code)); // cloned: the list belongs to the page
async function until(a, fn, label) { for (let i = 0; i < 100; i++) { if (fn()) return; await a.tick(); } throw new Error('Timed out: ' + label); }
async function importFile(a, r) { const el = a.q('#fileLoadProfile'); Object.defineProperty(el, 'files', { configurable: true, value: [{ name: 'synthetic-daytype-minimum-solver-profile.json', text: async () => JSON.stringify(r) }] }); el.dispatchEvent(new a.w.Event('change', { bubbles: true })); await until(a, () => a.A.switching === 0 && a.A.state.rules.profile.label === r.profile.label, 'import'); assert.deepStrictEqual(clone(a.A.state.rules.profile.positions.work), r.profile.positions.work); }
async function fixture(w, quota) { const a = await makeApp(rulesOf(quota)); a.enter(); a.A.readSettings(); const r = clone(a.A.state.rules); r.profile.label = 'Synthetic imported staffing'; r.profile.positions = { work: clone(w) }; await importFile(a, r); a.enter(); return a; }
async function exportOnly(a) { const pending = []; a.A.download = (name, blob) => pending.push(blob); a.q('#setExportRoster').checked = true; a.click('#btnExportProfile'); await until(a, () => pending.length > 0, 'export download'); }
// Real HiGHS on the app's current state; with an answer, the independent check and the number of people in every slot.
function solve(a, highs, size) {
  const P = problem(a), result = a.w.T.solve(P, highs, { timeLimit: 20, mipGap: 0 });
  if (result.asg) { const checked = a.w.T.check(P, result.asg); assert.deepStrictEqual(clone(checked.VC), [], 'independent check: no mandatory violation');
    for (const s of P.slots) { const n = checked.A.workers(s).length; assert.ok(n >= P.countMinOf(s) && n <= P.countOf(s), `${s.join(':')} has ${n} workers within ${P.countMinOf(s)}..${P.countOf(s)}`); if (size) assert.ok(size(n, P.isHoliday(s[0]), s[1]), `${s.join(':')} has ${n} workers`); } }
  return result.status;
}
const cases = [], test = (name, w, quota, fn) => cases.push({ name, work: w, quota, fn });
// The actions between the two solves: an edit that has nothing to do with the staffing, and a button that edits nothing.
const readBack = async a => { a.change('#setProfLabel', 'Synthetic renamed'); await exportOnly(a); a.A.readSettings(); };
const WEEKDAY_ONLY = { count: { day: 2, night: 2 }, min: { weekday: 1 } }, WEEKDAY_RANGES = { 'wd:day': '1..2', 'wd:night': '1..2', 'off:day': '2..2', 'off:night': '2..2' };
// 42 weekday slots from one + 18 off-day slots fixed at two: at least 78 assignments. 4 x 15 = 60 are not enough.
test('first-level {weekday: 1}, short of people: no solution and the capacity warning, before and after the read-back', WEEKDAY_ONLY, 15, async (a, highs) => {
  assert.deepStrictEqual(ranges(a), WEEKDAY_RANGES); assert.deepStrictEqual(lintCodes(a), [HIGH]); assert.strictEqual(solve(a, highs), 'Infeasible', 'real HiGHS status before');
  await readBack(a);
  assert.strictEqual(solve(a, highs), 'Infeasible', 'real HiGHS status after'); assert.deepStrictEqual(lintCodes(a), [HIGH], 'input-check codes after'); assert.deepStrictEqual(ranges(a), WEEKDAY_RANGES); assert.deepStrictEqual(work(a), WEEKDAY_ONLY, 'stored staffing');
});
test('first-level {weekday: 1}, enough people: every off-day slot has the fixed two people, before and after the read-back', WEEKDAY_ONLY, 25, async (a, highs) => {
  const size = (n, off) => off ? n === 2 : n >= 1 && n <= 2;
  assert.deepStrictEqual(ranges(a), WEEKDAY_RANGES); assert.deepStrictEqual(lintCodes(a), []); assert.strictEqual(solve(a, highs, size), 'Optimal', 'real HiGHS status before');
  await readBack(a);
  assert.deepStrictEqual(ranges(a), WEEKDAY_RANGES, 'bounds after'); assert.deepStrictEqual(lintCodes(a), [], 'input-check codes after'); assert.strictEqual(solve(a, highs, size), 'Optimal', 'real HiGHS status after'); assert.deepStrictEqual(work(a), WEEKDAY_ONLY, 'stored staffing');
});
// 42 weekday slots fixed at two = 84 assignments, more than 60.
test('first-level {off_days: 1} with a count by day type, short of people: no solution before and after the read-back', { count: { weekday: 2, off_days: 2 }, min: { off_days: 1 } }, 15, async (a, highs) => {
  const want = { 'wd:day': '2..2', 'wd:night': '2..2', 'off:day': '1..2', 'off:night': '1..2' };
  assert.deepStrictEqual(ranges(a), want); assert.deepStrictEqual(lintCodes(a), [HIGH]); assert.strictEqual(solve(a, highs), 'Infeasible', 'real HiGHS status before');
  await readBack(a);
  assert.strictEqual(solve(a, highs), 'Infeasible', 'real HiGHS status after'); assert.deepStrictEqual(lintCodes(a), [HIGH], 'input-check codes after'); assert.deepStrictEqual(ranges(a), want); assert.deepStrictEqual(work(a).min, { off_days: 1 }, 'stored lower bound');
});
// Control (unchanged behaviour): inside a nested value the unwritten day type is one. 60 slots from one, 60 available.
test('control: nested from the start {day: {weekday: 1}, night: {weekday: 1}} stays solvable, off days from one', { count: { day: 2, night: 2 }, min: { day: { weekday: 1 }, night: { weekday: 1 } } }, 15, async (a, highs) => {
  const want = { 'wd:day': '1..2', 'wd:night': '1..2', 'off:day': '1..2', 'off:night': '1..2' }, nested = work(a);
  assert.deepStrictEqual(ranges(a), want); assert.deepStrictEqual(lintCodes(a), []); assert.strictEqual(solve(a, highs), 'Optimal', 'real HiGHS status before');
  await readBack(a);
  assert.deepStrictEqual(work(a), nested, 'stored staffing'); assert.deepStrictEqual(ranges(a), want); assert.deepStrictEqual(lintCodes(a), [], 'input-check codes after'); assert.strictEqual(solve(a, highs), 'Optimal', 'real HiGHS status after');
});
(async () => {
  assert.equal(cases.length, EXPECTED_CASES); const highs = await require(highsPath)();
  for (const { name, work: w, quota, fn } of cases) { let a; try { a = await fixture(w, quota); await fn(a, highs); assert.deepStrictEqual(a.errors, []); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.error('FAIL ' + name + '\n' + e.stack.split('\n').slice(0, 8).join('\n')); } finally { a?.dom.window.close(); } }
  completed = true; clearTimeout(watchdog); console.log(`day-type minimum read-back (real HiGHS): ${passed}/${EXPECTED_CASES} passed, ${failed} failed`);
})().catch(e => { console.error(e); clearTimeout(watchdog); process.exitCode = 1; });
