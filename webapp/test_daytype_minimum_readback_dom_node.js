// A lower bound written by day type at the first level (positions.work.min = {weekday: 1}, {off_days: 0}, or mixed
// with a per-shift value such as {day: 1, weekday: 0}) keeps its meaning through the settings read-back: the day type
// that is not written stays the fixed count, and the stored value is not copied under each shift.
// Real: index.html markup, the app start-up, delegated settings events, the read-back, the model bounds, the rules
// summary, the input check, the input signature, the profile export and the reload from the browser storage.
// Substituted: the browser (jsdom 26.1.0; no native browser), the start gate / OS folder access (A.restoreFolder),
// the download (captured), dialogs. No solver here (see test_daytype_minimum_readback_solver_dom_node.js).
// Fictional data only.
// TOBAN_DOM_MODULE=/installed/node_modules/jsdom node test_daytype_minimum_readback_dom_node.js
const fs = require('fs'), path = require('path'), assert = require('assert');
let JSDOM;
for (const name of [process.env.TOBAN_DOM_MODULE, 'jsdom', path.join(process.env.HOME || '', '.toban-test/node_modules/jsdom')].filter(Boolean)) {
  try { ({ JSDOM } = require(name)); break; } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
}
if (!JSDOM) throw new Error('Day-type minimum read-back DOM regression requires jsdom 26.1.0. Set TOBAN_DOM_MODULE to its installed module path. This test was NOT run.');
const N = ['Synthetic Trainer', 'Synthetic Colleague'], clone = x => JSON.parse(JSON.stringify(x));
const root = process.env.TOBAN_SOURCE_ROOT || __dirname;
const source = f => fs.readFileSync(f === 'app-settings.js' && process.env.TOBAN_SETTINGS_SOURCE || path.join(root, 'src', f), 'utf8');
const scripts = ['i18n.js', 'rules-core.js', 'model.js', ...fs.readdirSync(path.join(root, 'src/calendars')).filter(f => f.endsWith('.js')).sort().map(f => 'calendars/' + f),
  'messages.js', 'solver.js', 'check.js', 'report.js', 'docxgen.js', 'plugins.js', 'merge.js', ...fs.readdirSync(path.join(root, 'src/rules')).filter(f => f.endsWith('.js')).sort().map(f => 'rules/' + f),
  'app-core.js', 'app-folder.js', 'app-month.js', 'app-input.js', 'app-settings.js', 'app-solve.js', 'app-main.js'];
const key = 'toban_state_v2:/synthetic/daytype-minimum-readback.html';
const rawRules = { profile: { id: 'synthetic-daytype-minimum', roles: [{ id: 'S', label: 'Staff', refs: [] }], shifts: [{ id: 'day', label: 'Day', on: 'all' }, { id: 'night', label: 'Night', on: 'all' }] }, doctors: N.map(name => ({ name, team: 'S', quota: 15 })), rule_states: { oncall: 'off', quota_target: 'soft' }, weights: {} }; // quota_target: the roster shows the quota column
const rawMonth = { year: 2026, month: 11, notes: 'Synthetic day-type minimum' };
async function makeApp(saved, fixture = rawRules, defaults = fixture) {
  const dom = new JSDOM(source('index.html'), { url: 'https://example.invalid/synthetic/daytype-minimum-readback.html', runScripts: 'outside-only' }), w = dom.window;
  await new Promise(resolve => w.document.readyState === 'complete' ? resolve() : w.addEventListener('load', resolve, { once: true }));
  const errors = []; w.addEventListener('error', e => { errors.push(e.error || e.message); e.preventDefault(); });
  w.confirm = () => true; w.alert = msg => { throw new Error('Unexpected alert: ' + msg); }; w.prompt = () => null;
  w.T = { DEFAULT_RULES: clone(defaults), SAMPLE_MONTH: clone(rawMonth), PROFILES: [], LANGS_DATA: ['en', 'ja'].map(code => JSON.parse(fs.readFileSync(path.join(root, 'lang', code + '.json'), 'utf8'))) };
  for (const f of scripts) w.eval(source(f) + '\n//# sourceURL=' + f);
  const A = w.T.app; A.restoreFolder = () => {}; // Start-gate/OS-folder access is outside this DOM-adapter test.
  A.toast = () => {};
  w.localStorage.setItem('toban.lang', 'en');
  const initial = clone(fixture); w.T.fillDefaultRules(initial);
  for (const def of w.T.RULE_DEFS) if (def.states.includes('off') && fixture.rule_states?.[def.id] === undefined) initial.rule_states[def.id] = 'off';
  w.T.fillDefaultRules(initial);
  w.localStorage.setItem(key, saved || JSON.stringify({ rules: initial, month: rawMonth, result: null, ui: { doctor: 1 } }));
  w.T.init();
  const q = s => w.document.querySelector(s), need = s => { const el = typeof s === 'string' ? q(s) : s; assert(el, 'Missing ' + s); return el; };
  const fire = (el, type) => el.dispatchEvent(new w.Event(type, { bubbles: true }));
  const click = s => need(s).click();
  const change = (s, v) => { const el = need(s); el.value = v; fire(el, 'change'); };
  const type = (s, v) => { const el = need(s); el.value = v; fire(el, 'input'); fire(el, 'change'); }; // typed, then committed
  const leave = (s, v) => { const el = need(s); el.value = v; fire(el, 'input'); fire(el, 'focusout'); }; // typed, then the field is only left
  const tick = () => new Promise(r => w.setTimeout(r, 0));
  const enter = () => { click('.tab[data-tab="settings"]'); click('[data-setmode="build"]'); };
  return { dom, w, A, q, click, change, type, leave, tick, enter, errors };
}
const EXPECTED_CASES = 27; let passed = 0, failed = 0, completed = false;
process.on('exit', () => { if (!completed || passed + failed !== EXPECTED_CASES || failed) { console.error(`NOT PASSED: ${passed}/${EXPECTED_CASES}, ${failed} failed, finished=${completed}`); process.exitCode = 1; } });
const watchdog = setTimeout(() => { console.error('FAIL day-type minimum read-back regression timed out'); process.exit(1); }, 480000);
const cases = [], test = (name, work, fn) => cases.push({ name, work, fn });
function problem(a) { return new a.w.T.Problem(a.A.state.rules, a.A.state.month); }
const semantics = a => { const p = problem(a); return clone(p.slots.map(s => [s, p.countOf(s), p.countMinOf(s), p.countIdealOf(s)])); };
const work = a => clone(a.A.state.rules.profile.positions.work);
const workText = a => JSON.stringify(a.A.state.rules.profile.positions.work);
// "lower..upper" of the representative weekday and off-day slot of each shift
const ranges = a => { const p = problem(a), f = (k, off) => { const s = p.slots.find(x => x[1] === k && p.isHoliday(x[0]) === off); assert(s, 'slot ' + k + ' ' + off); return `${p.countMinOf(s)}..${p.countOf(s)}`; }; return { 'wd:day': f('day', false), 'wd:night': f('night', false), 'off:day': f('day', true), 'off:night': f('night', true) }; };
const staffingSummary = a => (a.w.T.rulesSummary(problem(a)) || []).flatMap(g => g.items).filter(i => /per slot|1枠/.test(i)).join('\n');
const lintCodes = a => clone(a.w.T.lint(problem(a)).map(x => x.code)); // cloned: the list belongs to the page
const minCell = (a, k) => { const text = a.q(`#shiftTbl [data-countkeep="countmin:${k}"]`), field = a.q(`#shiftTbl input[data-countmin="${k}"]`); assert(text || field, 'lower-bound cell of ' + k); return text ? 'text:' + text.textContent : 'field:' + field.value; };
const minCells = a => ({ day: minCell(a, 'day'), night: minCell(a, 'night') });
const minField = (a, k) => a.q(`#shiftTbl input[data-countmin="${k}"]`);
async function until(a, fn, label) { for (let i = 0; i < 100; i++) { if (fn()) return; await a.tick(); } throw new Error('Timed out: ' + label); }
async function importFile(a, r) { const el = a.q('#fileLoadProfile'); Object.defineProperty(el, 'files', { configurable: true, value: [{ name: 'synthetic-daytype-minimum-profile.json', text: async () => JSON.stringify(r) }] }); el.dispatchEvent(new a.w.Event('change', { bubbles: true })); await until(a, () => a.A.switching === 0 && a.A.state.rules.profile.label === r.profile.label, 'import'); assert.deepStrictEqual(clone(a.A.state.rules.profile.positions.work), r.profile.positions.work); }
async function fixture(w) { const a = await makeApp(); a.enter(); a.A.readSettings(); const r = clone(a.A.state.rules); r.profile.label = 'Synthetic imported staffing'; r.profile.positions = { work: clone(w) }; await importFile(a, r); a.enter(); return a; }
async function exported(a) { let result; const pending = []; a.A.download = (name, blob) => pending.push(new Promise((resolve, reject) => { const reader = new a.w.FileReader(); reader.onload = () => { result = JSON.parse(reader.result); resolve(); }; reader.onerror = reject; reader.readAsText(blob); })); a.q('#setExportRoster').checked = true; a.click('#btnExportProfile'); await until(a, () => pending.length > 0, 'export download'); await Promise.all(pending); assert(result); return result; }
// The exported profile and a reload from the browser storage (with one more read-back) keep the staffing.
async function persisted(a, expected) { const out = await exported(a), p = new a.w.T.Problem(out, clone(a.A.state.month)); assert.deepStrictEqual(clone(p.slots.map(s => [s, p.countOf(s), p.countMinOf(s), p.countIdealOf(s)])), expected, 'included-roster export retains staffing'); const saved = a.w.localStorage.getItem(key); assert(saved); const b = await makeApp(saved, a.A.state.rules); try { assert.deepStrictEqual(semantics(b), expected, 'reload retains staffing'); b.enter(); b.A.readSettings(); assert.deepStrictEqual(semantics(b), expected, 'reload and read-back retain staffing'); assert.deepStrictEqual(b.errors, []); } finally { b.dom.window.close(); } return out; }
const snapshot = a => ({ work: work(a), text: workText(a), ranges: ranges(a), semantics: semantics(a), summary: staffingSummary(a), lint: lintCodes(a), cells: minCells(a), sig: a.A.inputSig() });
// The trigger is not a staffing edit: nothing about the staffing may change. `sameSig` is for triggers that edit nothing at all.
async function untouched(a, before, { minOnly = false, sameSig = false, summary = s => s } = {}) {
  assert.deepStrictEqual(ranges(a), before.ranges, 'bounds of the four slot kinds'); assert.deepStrictEqual(semantics(a), before.semantics, 'upper, lower and ideal of every slot');
  assert.strictEqual(summary(staffingSummary(a)), before.summary, 'staffing line of the rules summary'); assert.deepStrictEqual(lintCodes(a), before.lint, 'input-check codes');
  if (minOnly) assert.deepStrictEqual(work(a).min, before.work.min, 'stored lower bound');
  else { assert.deepStrictEqual(work(a), before.work, 'stored staffing'); assert.strictEqual(workText(a), before.text, 'stored staffing, key order included'); }
  a.enter(); assert.deepStrictEqual(minCells(a), before.cells, 'lower-bound cells');
  if (sameSig) assert.strictEqual(a.A.inputSig(), before.sig, 'input signature (no "recalculation needed" from a button that edits nothing)');
}
const WEEKDAY_ONLY = { count: { day: 3, night: 2 }, min: { weekday: 1 } }, WEEKDAY_RANGES = { 'wd:day': '1..3', 'wd:night': '1..2', 'off:day': '3..3', 'off:night': '2..2' };
const start = (a, expected) => { const before = snapshot(a); assert.deepStrictEqual(before.ranges, expected, 'starting bounds'); return before; };

// ---- The stored form {weekday: 1}: every action that reads the settings back, one by one.
const triggers = [
  ['the profile name', async a => { a.change('#setProfLabel', 'Synthetic renamed'); }],
  ['a shift label', async a => { a.change('#shiftTbl tr[data-shift="day"] [data-slabel]', 'Daytime'); assert.ok(staffingSummary(a).includes('Daytime'), 'the edit was read'); }, { summary: s => s.replaceAll('Daytime', 'Day') }],
  ['a weight on the daily screen', async a => { a.click('[data-setmode="daily"]'); const el = a.q('#weightsTable [data-w]'); assert(el, 'a weight field'); a.change(el, String(+el.value + 1)); }],
  ['the roster years on the daily screen', async a => { a.click('[data-setmode="daily"]'); a.type('#doctorTable tr[data-i="0"] [data-f="years"]', '7'); assert.strictEqual(a.A.state.rules.doctors[0].years, 7, 'the edit was read'); }],
  ['the roster quota, typed and only left', async a => { a.click('[data-setmode="daily"]'); a.leave('#doctorTable tr[data-i="0"] [data-f="quota"]', '14'); assert.strictEqual(a.A.state.rules.doctors[0].quota, 14, 'the edit was read'); }],
];
for (const [label, act, options] of triggers) test(`first-level {weekday: 1}: editing ${label} keeps the off-day slots fixed`, WEEKDAY_ONLY, async a => {
  const before = start(a, WEEKDAY_RANGES); assert.ok(before.cells.day.startsWith('text:') && before.cells.night.startsWith('text:'), 'both lower bounds are shown as text');
  await act(a); await a.tick(); await untouched(a, before, options);
});
test('first-level {weekday: 1}: the export button (nothing edited) keeps the stored value, the signature and the exported file', WEEKDAY_ONLY, async a => {
  const before = start(a, WEEKDAY_RANGES), out = await exported(a);
  assert.deepStrictEqual(out.profile.positions.work, WEEKDAY_ONLY, 'exported profile'); await untouched(a, before, { sameSig: true });
});
test('first-level {weekday: 1}: repeated read-backs, the export and the reload from the browser storage', WEEKDAY_ONLY, async a => {
  const before = start(a, WEEKDAY_RANGES); a.A.readSettings(); a.A.readSettings(); await untouched(a, before, { sameSig: true });
  const out = await persisted(a, before.semantics); assert.deepStrictEqual(out.profile.positions.work, WEEKDAY_ONLY, 'exported profile');
  assert.deepStrictEqual(JSON.parse(a.w.localStorage.getItem(key)).rules.profile.positions.work, WEEKDAY_ONLY, 'browser storage');
});
test('first-level {weekday: 1}: the exported profile, imported into a fresh app and read back, means the same', WEEKDAY_ONLY, async a => {
  const before = start(a, WEEKDAY_RANGES), out = await exported(a), b = await makeApp();
  try { b.enter(); out.profile.label = 'Synthetic round trip'; await importFile(b, out); b.enter(); b.change('#setProfLabel', 'Synthetic round trip renamed'); assert.deepStrictEqual(work(b), WEEKDAY_ONLY); assert.deepStrictEqual(ranges(b), before.ranges); assert.deepStrictEqual(b.errors, []); } finally { b.dom.window.close(); }
});
test('first-level {weekday: 1}: raising the night upper limit moves only the night, and its off-day slots stay fixed', WEEKDAY_ONLY, async a => {
  start(a, WEEKDAY_RANGES); a.change('[data-count="night"]', '3');
  assert.deepStrictEqual(work(a), { count: { day: 3, night: 3 }, min: { weekday: 1 } }); assert.deepStrictEqual(ranges(a), { 'wd:day': '1..3', 'wd:night': '1..3', 'off:day': '3..3', 'off:night': '3..3' });
  await persisted(a, semantics(a));
});
// ---- Other stored forms of the same kind.
test('first-level {off_days: 0} with a plain count and an ideal: the weekday slots stay fixed', { count: 2, min: { off_days: 0 }, ideal: { day: 1 } }, async a => {
  const before = start(a, { 'wd:day': '2..2', 'wd:night': '2..2', 'off:day': '0..2', 'off:night': '0..2' });
  a.change('#setProfLabel', 'Synthetic renamed'); await untouched(a, before, { minOnly: true }); assert.deepStrictEqual(work(a).ideal, { day: 1 }, 'stored ideal');
  await exported(a); await untouched(a, before, { minOnly: true }); await persisted(a, before.semantics);
});
test('first-level {off_days: 1} with a count by day type: the weekday slots stay fixed', { count: { weekday: 3, off_days: 2 }, min: { off_days: 1 } }, async a => {
  const before = start(a, { 'wd:day': '3..3', 'wd:night': '3..3', 'off:day': '1..2', 'off:night': '1..2' });
  a.change('#setProfLabel', 'Synthetic renamed'); await untouched(a, before, { minOnly: true }); await persisted(a, before.semantics);
});
const MIXED = { count: { day: 3, night: 2 }, min: { day: 1, weekday: 0 } }, MIXED_RANGES = { 'wd:day': '1..3', 'wd:night': '0..2', 'off:day': '1..3', 'off:night': '2..2' };
test('mixed {day: 1, weekday: 0}: an unrelated edit keeps the night (shown as text) fixed on off days', MIXED, async a => {
  const before = start(a, MIXED_RANGES); assert.deepStrictEqual(before.cells.day, 'field:1'); assert.ok(before.cells.night.startsWith('text:'));
  a.change('#setProfLabel', 'Synthetic renamed'); await untouched(a, before); await exported(a); await untouched(a, before, { sameSig: false }); await persisted(a, before.semantics);
});
test('mixed {day: 1, weekday: 0}: editing the day lower bound does not move the night', MIXED, async a => {
  start(a, MIXED_RANGES); a.change(minField(a, 'day'), '2');
  assert.deepStrictEqual(work(a).min, { day: 2, weekday: 0 }); assert.strictEqual(JSON.stringify(work(a).min), '{"day":2,"weekday":0}');
  assert.deepStrictEqual(ranges(a), { 'wd:day': '2..3', 'wd:night': '0..2', 'off:day': '2..3', 'off:night': '2..2' }); await persisted(a, semantics(a));
});
// Clearing the day's own value leaves the first-level day types, which then apply to the day as well (weekday 0, off days
// fixed). The night, which was not touched, keeps its bounds.
test('mixed {day: 1, weekday: 0}: clearing the day lower bound does not move the night', MIXED, async a => {
  start(a, MIXED_RANGES); a.change(minField(a, 'day'), '');
  assert.deepStrictEqual(work(a).min, { weekday: 0 }); assert.deepStrictEqual(ranges(a), { 'wd:day': '0..3', 'wd:night': '0..2', 'off:day': '3..3', 'off:night': '2..2' });
  a.enter(); assert.ok(minCell(a, 'day').startsWith('text:') && minCell(a, 'night').startsWith('text:'), 'both shifts now show the day-type text'); await persisted(a, semantics(a));
});
test('mixed with a count by day type {day: 1, weekday: 0}: raising the day upper limit does not move the night lower bounds', { count: { day: 3, night: { weekday: 3, off_days: 2 } }, min: { day: 1, weekday: 0 } }, async a => {
  start(a, { 'wd:day': '1..3', 'wd:night': '0..3', 'off:day': '1..3', 'off:night': '2..2' }); a.change('[data-count="day"]', '4');
  assert.deepStrictEqual(work(a).min, { day: 1, weekday: 0 }); assert.deepStrictEqual(ranges(a), { 'wd:day': '1..4', 'wd:night': '0..3', 'off:day': '1..4', 'off:night': '2..2' }); await persisted(a, semantics(a));
});
test('explicit empty shift beside a first-level day type {day: null, weekday: 1}: stored as is, the night stays fixed on off days', { count: { day: 3, night: 2 }, min: { day: null, weekday: 1 } }, async a => {
  const before = start(a, { 'wd:day': '1..3', 'wd:night': '1..2', 'off:day': '1..3', 'off:night': '2..2' }); assert.deepStrictEqual(before.cells.day, 'field:');
  a.change('#setProfLabel', 'Synthetic renamed'); await untouched(a, before); await persisted(a, before.semantics);
});
test('explicit empty shift written last {weekday: 1, day: null}: the key order is kept too', { count: { day: 3, night: 2 }, min: { weekday: 1, day: null } }, async a => {
  const before = start(a, { 'wd:day': '1..3', 'wd:night': '1..2', 'off:day': '1..3', 'off:night': '2..2' });
  a.change('#setProfLabel', 'Synthetic renamed'); await untouched(a, before); await persisted(a, before.semantics);
});
test('nested day beside a first-level day type {day: {weekday: 1}, weekday: 0}: the nested day stays nested, the night stays fixed on off days', { count: { day: 3, night: 2 }, min: { day: { weekday: 1 }, weekday: 0 } }, async a => {
  const before = start(a, { 'wd:day': '1..3', 'wd:night': '0..2', 'off:day': '1..3', 'off:night': '2..2' });
  a.change('#setProfLabel', 'Synthetic renamed'); await untouched(a, before); a.change('[data-count="night"]', '3');
  assert.deepStrictEqual(work(a).min, { day: { weekday: 1 }, weekday: 0 }); assert.deepStrictEqual(ranges(a), { 'wd:day': '1..3', 'wd:night': '0..3', 'off:day': '1..3', 'off:night': '3..3' }); await persisted(a, semantics(a));
});
// The shorthand without a count key is kept as stored until a staffing field is edited; the ideal is the only editable one.
test('shorthand {weekday: 3, off_days: 2, min: {weekday: 1}}: an unrelated edit keeps it, and an ideal edit keeps the off-day slots fixed', { weekday: 3, off_days: 2, min: { weekday: 1 } }, async a => {
  const before = start(a, { 'wd:day': '1..3', 'wd:night': '1..3', 'off:day': '2..2', 'off:night': '2..2' });
  a.change('#setProfLabel', 'Synthetic renamed'); await untouched(a, before);
  a.change('#shiftTbl input[data-countideal="day"]', '2'); assert.deepStrictEqual(work(a).min, { weekday: 1 }, 'stored lower bound after the ideal edit');
  assert.deepStrictEqual(ranges(a), before.ranges, 'bounds after the ideal edit'); await persisted(a, semantics(a));
});

// ---- Controls: behaviour that is not changed (these pass before the fix as well).
test('control: nested from the start {day: {weekday: 1}, night: {weekday: 1}} stays nested, off days from one', { count: { day: 3, night: 2 }, min: { day: { weekday: 1 }, night: { weekday: 1 } } }, async a => {
  const before = start(a, { 'wd:day': '1..3', 'wd:night': '1..2', 'off:day': '1..3', 'off:night': '1..2' });
  a.change('#setProfLabel', 'Synthetic renamed'); await untouched(a, before); await persisted(a, before.semantics);
});
test('control: per-shift partial {day: 1} keeps the blank night fixed', { count: { day: 3, night: 2 }, min: { day: 1 } }, async a => {
  const before = start(a, { 'wd:day': '1..3', 'wd:night': '2..2', 'off:day': '1..3', 'off:night': '2..2' });
  a.change('#setProfLabel', 'Synthetic renamed'); await untouched(a, before); await persisted(a, before.semantics);
});
test('control: both day types written {weekday: 1, off_days: 2} mean the same after a read-back', { count: { day: 3, night: 2 }, min: { weekday: 1, off_days: 2 } }, async a => {
  const before = start(a, { 'wd:day': '1..3', 'wd:night': '1..2', 'off:day': '2..3', 'off:night': '2..2' });
  a.change('#setProfLabel', 'Synthetic renamed'); assert.deepStrictEqual(ranges(a), before.ranges); assert.deepStrictEqual(semantics(a), before.semantics); assert.strictEqual(staffingSummary(a), before.summary); await persisted(a, before.semantics);
});
test('control: {day: null, night: 1}, clearing the night removes the minimum and both shifts are fixed', { count: { day: 3, night: 2 }, min: { day: null, night: 1 } }, async a => {
  start(a, { 'wd:day': '1..3', 'wd:night': '1..2', 'off:day': '1..3', 'off:night': '1..2' }); a.change(minField(a, 'night'), '');
  assert.strictEqual(work(a).min, undefined); assert.deepStrictEqual(ranges(a), { 'wd:day': '3..3', 'wd:night': '2..2', 'off:day': '3..3', 'off:night': '2..2' }); await persisted(a, semantics(a));
});
test('control: a count by day type without a minimum is copied under each shift as before, fixed', { count: { weekday: 3, off_days: 2 } }, async a => {
  const before = start(a, { 'wd:day': '3..3', 'wd:night': '3..3', 'off:day': '2..2', 'off:night': '2..2' });
  a.change('#setProfLabel', 'Synthetic renamed'); assert.deepStrictEqual(work(a), { count: { day: { weekday: 3, off_days: 2 }, night: { weekday: 3, off_days: 2 } } }); assert.deepStrictEqual(semantics(a), before.semantics); await persisted(a, before.semantics);
});
test('control: an explicitly empty shift wins over the day types {day: "", weekday: 0, off_days: 2}', { count: 3, min: { day: '', weekday: 0, off_days: 2 } }, async a => {
  const before = start(a, { 'wd:day': '1..3', 'wd:night': '0..3', 'off:day': '1..3', 'off:night': '2..3' });
  a.change('#setProfLabel', 'Synthetic renamed'); assert.deepStrictEqual(ranges(a), before.ranges); assert.deepStrictEqual(semantics(a), before.semantics); await persisted(a, before.semantics);
});
test('control: day types beside two written shifts {day: 1, night: 2, weekday: 0}, clearing the day returns it to fixed', { count: { day: 3, night: 2 }, min: { day: 1, night: 2, weekday: 0 } }, async a => {
  start(a, { 'wd:day': '1..3', 'wd:night': '2..2', 'off:day': '1..3', 'off:night': '2..2' }); a.change(minField(a, 'day'), '');
  assert.deepStrictEqual(work(a).min, { night: 2 }); assert.deepStrictEqual(ranges(a), { 'wd:day': '3..3', 'wd:night': '2..2', 'off:day': '3..3', 'off:night': '2..2' }); await persisted(a, semantics(a));
});
test('control: an ideal by day type at the first level is kept as stored through an unrelated edit', { count: { day: 3, night: 2 }, min: { day: 1, night: 1 }, ideal: { weekday: 2 } }, async a => {
  const before = start(a, { 'wd:day': '1..3', 'wd:night': '1..2', 'off:day': '1..3', 'off:night': '1..2' });
  a.change('#setProfLabel', 'Synthetic renamed'); await untouched(a, before); await persisted(a, before.semantics);
});
(async () => { assert.equal(cases.length, EXPECTED_CASES); for (const { name, work: w, fn } of cases) { let a; try { a = await fixture(w); await fn(a); assert.deepStrictEqual(a.errors, []); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.error('FAIL ' + name + '\n' + e.stack.split('\n').slice(0, 8).join('\n')); } finally { a?.dom.window.close(); } } completed = true; clearTimeout(watchdog); console.log(`day-type minimum read-back: ${passed}/${EXPECTED_CASES} passed, ${failed} failed`); })().catch(e => { console.error(e); clearTimeout(watchdog); process.exitCode = 1; });
