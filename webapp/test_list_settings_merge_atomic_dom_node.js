// A peer's saved version whose settings the settings tab cannot draw as tables (a list item that is not a list, a null
// element in a list) must not be merged in: nothing of state, browser storage, the merge base, Undo or the folder changes.
// The existing "which version" question is kept, and loading the peer's version from it is rejected with a readable message.
// Real: production DOM, month read-back, merge, save, import validation and Undo. Replaced: OS folder handles (in memory),
// the choice dialog, the save timers, toasts (recorded). No browser, layout or solver claim. Synthetic data and names only.
// The harness follows test_merge_shift_import_atomic_dom_node.js.
// TOBAN_DOM_MODULE=/installed/node_modules/jsdom node test_list_settings_merge_atomic_dom_node.js
const fs = require('fs'), path = require('path'), assert = require('assert/strict');
let JSDOM;
for (const name of [process.env.TOBAN_DOM_MODULE, 'jsdom', path.join(process.env.HOME || '', '.toban-test/node_modules/jsdom')].filter(Boolean)) {
  try { ({ JSDOM } = require(name)); break; } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
}
if (!JSDOM) throw new Error('List-settings merge regression requires installed jsdom 26.1.0. No dependency is downloaded. This test was NOT run.');
const root = process.env.TOBAN_SOURCE_ROOT || __dirname;
const source = f => fs.readFileSync(f === 'app-folder.js' && process.env.TOBAN_FOLDER_SOURCE || path.join(root, 'src', f), 'utf8');
const scripts = ['i18n.js', 'rules-core.js', 'model.js', ...fs.readdirSync(path.join(root, 'src/calendars')).filter(f => f.endsWith('.js')).sort().map(f => 'calendars/' + f),
  'messages.js', 'solver.js', 'check.js', 'report.js', 'docxgen.js', 'plugins.js', 'merge.js', ...fs.readdirSync(path.join(root, 'src/rules')).filter(f => f.endsWith('.js')).sort().map(f => 'rules/' + f),
  'app-core.js', 'app-folder.js', 'app-month.js', 'app-input.js', 'app-settings.js', 'app-solve.js', 'app-main.js'];
const clone = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
const names = ['Synthetic Alpha', 'Synthetic Beta', 'Synthetic Gamma'];
const rawRules = { profile: { id: 'synthetic-merge-lists', label: 'Synthetic merge lists', roles: [{ id: 'S', label: 'Staff', refs: [] }],
  shifts: [{ id: 'day', on: 'all' }, { id: 'night', on: 'all' }] },
  doctors: names.map(name => ({ name, team: 'S', quota: 20 })), composition: [{ shift: 'night', min: 1 }], forbid_sequence: [{ from: 'night', to: 'any' }],
  rule_states: { oncall: 'off', period_charge: 'off' }, weights: {} };
const rawMonth = { year: 2026, month: 11, notes: 'Synthetic base note', next_first_day_in_calendar: true,
  duty_days: Object.fromEntries(names.map(name => [name, {}])), fixed: { night: { 7: names[0] } }, local_sentinel: { keep: 1 } };
const key = 'toban_state_v2:/synthetic/merge-lists.html', dataName = '202611_data.json';
const baseAt = '2026-10-01T00:00:00.000Z', peerAt = '2026-10-02T00:00:00.000Z';
const tick = () => new Promise(resolve => setImmediate(resolve));
const missing = () => Object.assign(new Error('Synthetic missing entry'), { name: 'NotFoundError' });
function memoryFolder() {
  const files = new Map(), writes = [], creates = [];
  const dir = { kind: 'directory', name: '202611',
    async getFileHandle(name, options = {}) {
      if (!files.has(name)) { if (!options.create) throw missing(); files.set(name, ''); creates.push(name); }
      return { async getFile() { return { async text() { return files.get(name); } }; },
        async createWritable() { let pending; return {
          async write(blob) { pending = typeof blob === 'string' ? blob : await blob.text(); },
          async close() { if (pending !== undefined) files.set(name, pending); writes.push(name); }
        }; }
      };
    }
  };
  const folder = { kind: 'directory', name: 'Synthetic merge folder', files, writes, creates,
    async *entries() { yield ['202611', dir]; },
    async getDirectoryHandle(name) { if (name === '202611') return dir; throw missing(); },
    async getFileHandle() { throw missing(); }
  };
  return folder;
}
// rulesOn: the composition rule and the shift-sequence rule are in use on both PCs
async function makeApp({ rulesOn = true } = {}) {
  const dom = new JSDOM(source('index.html'), { url: 'https://example.invalid/synthetic/merge-lists.html', runScripts: 'outside-only' }), w = dom.window;
  await new Promise(resolve => w.document.readyState === 'complete' ? resolve() : w.addEventListener('load', resolve, { once: true }));
  const errors = [], alerts = [], choices = [], toasts = [];
  w.addEventListener('error', e => { errors.push(String(e.error || e.message)); e.preventDefault(); });
  w.confirm = () => true; w.alert = message => alerts.push(String(message)); w.prompt = () => null; w.Blob = globalThis.Blob;
  const nativeTimer = w.setTimeout.bind(w);
  w.setTimeout = (fn, delay, ...args) => delay === 3000 || delay === 4000 ? 0 : nativeTimer(fn, delay, ...args);
  w.T = { DEFAULT_RULES: clone(rawRules), SAMPLE_MONTH: clone(rawMonth), PROFILES: [], LANGS_DATA: ['en', 'ja'].map(code => JSON.parse(fs.readFileSync(path.join(root, 'lang', code + '.json'), 'utf8'))) };
  for (const f of scripts) w.eval(source(f) + '\n//# sourceURL=' + f);
  const A = w.T.app;
  A.restoreFolder = () => {}; A.toast = text => toasts.push(String(text));
  w.localStorage.setItem('toban.lang', 'en');
  const initial = clone(rawRules); w.T.fillDefaultRules(initial);
  for (const d of w.T.RULE_DEFS) if (d.states.includes('off')) initial.rule_states[d.id] = 'off';
  if (rulesOn) { initial.rule_states.composition = 'soft'; initial.rule_states.shift_sequence = 'hard'; }
  w.T.fillDefaultRules(initial);
  w.localStorage.setItem(key, JSON.stringify({ rules: initial, month: rawMonth, result: { local_result: 'Synthetic retained result' }, ui: {} }));
  w.T.init();
  const q = s => w.document.querySelector(s), folder = memoryFolder();
  A.dirHandle = folder; A.dirGen++; A.monthDirs = ['202611'];
  A.readAll(); A.markSaved('フォルダ ' + folder.name, baseAt);
  const original = JSON.parse(A.payloadJson(baseAt)); folder.files.set(dataName, JSON.stringify(original));
  A.clearUndo();
  const note = q('[data-path="notes"]'); assert(note);
  note.value = 'Synthetic local edit'; note.dispatchEvent(new w.Event('change', { bubbles: true }));
  await tick(); A.readAll(); A.persist();
  assert.equal(A.isDirty(), true); assert.equal(q('#btnUndo').disabled, false);
  A.choose = async (message, options) => { choices.push({ message, values: options.map(o => o.value) }); return null; };
  return { dom, w, A, q, folder, original, errors, alerts, choices, toasts };
}
const incoming = a => { const peer = clone(a.original); peer.month.holidays = [3]; peer.saved_at = peerAt; return peer; };
function putPeer(a, peer) { const text = JSON.stringify(peer); a.folder.files.set(dataName, text); return text; }
const invoke = (a, route) => route === 'manual' ? a.A.saveToFolder() : route === 'auto' ? a.A.autosaveJson() : a.A.reconcileWithFolder();
function checkpoint(a) {
  return { state: JSON.stringify(a.A.state), refs: { ...a.A.state }, storage: a.w.localStorage.getItem(key), saveGen: a.A.saveGen,
    undo: a.q('#undoNote').textContent, rulesField: a.q('#rulesJson').value, note: a.q('[data-path="notes"]'), files: JSON.stringify([...a.folder.files]) };
}
function assertPreserved(a, before) {
  assert.equal(JSON.stringify(a.A.state), before.state, 'state including result, renames, metadata and merge bases');
  for (const k of Object.keys(before.refs)) assert.equal(a.A.state[k], before.refs[k], k + ' identity');
  assert.equal(a.w.localStorage.getItem(key), before.storage, 'browser recovery data');
  assert.equal(a.A.saveGen, before.saveGen, 'synchronization generation');
  assert.equal(a.q('#undoNote').textContent, before.undo, 'prior Undo history');
  assert.equal(a.q('#btnUndo').disabled, false);
  assert.equal(a.q('#rulesJson').value, before.rulesField, 'old settings remain displayed');
  assert.equal(a.q('[data-path="notes"]'), before.note, 'no partial rerender');
  assert.equal(JSON.stringify([...a.folder.files]), before.files, 'peer JSON remains byte-for-byte unchanged');
  assert.deepEqual(a.folder.writes, [], 'no filesystem writes'); assert.deepEqual(a.folder.creates, [], 'no newly created file');
  assert.equal(a.A.isDirty(), true);
}
const profileOf = r => (r.profile ||= {});
const bad = [
  ['composition {}', r => { r.composition = {}; }, /"composition".* as a list .*an object/],
  ['profile.shifts {}', r => { profileOf(r).shifts = {}; }, /"profile\.shifts".* as a list .*an object/],
  ['forbid_sequence [null]', r => { r.forbid_sequence = [null]; }, /Item 1 of "forbid_sequence".* is null/],
  ['profile.calendar.closure [null]', r => { (profileOf(r).calendar ||= {}).closure = [null]; }, /Item 1 of "profile\.calendar\.closure".* is null/],
  ['composition [null]', r => { r.composition = [null]; }, /Item 1 of "composition".* is null/],
  ['plugins_off {}', r => { r.plugins_off = {}; }, /"plugins_off".* as a list .*an object/],
  ['profile.fixed_tags [null]', r => { profileOf(r).fixed_tags = [null]; }, /Item 1 of "profile\.fixed_tags".* is null/],
  ['profile.day_flags [null]', r => { profileOf(r).day_flags = [null]; }, /Item 1 of "profile\.day_flags".* is null/],
];
async function rejection(a, route, write, names2, load = false) {
  const peer = incoming(a); write(peer.rules);
  putPeer(a, peer); const raw = JSON.stringify(peer), before = checkpoint(a);
  a.A.choose = async (message, options) => {
    a.choices.push({ message, values: options.map(o => o.value) });
    const wanted = route === 'reconcile' ? 'file' : 'load';
    assert(options.some(o => o.value === wanted), 'the peer version is not silently adopted as a merge');
    return load ? wanted : null;
  };
  let status, thrown = null; try { status = await invoke(a, route); } catch (e) { thrown = e; }
  const said = a.alerts.slice(); a.alerts.length = 0;
  assertPreserved(a, before); assert.equal(JSON.stringify(peer), raw, 'caller-owned incoming fixture');
  assert.equal(thrown, null, 'no exception escapes'); if (route !== 'reconcile') assert.equal(status, 'skipped');
  assert.equal(a.choices.length, 1, 'the existing whole-version question is what the user sees');
  assert.equal(said.length, load ? 1 : 0, 'loading the whole version is rejected by its own check');
  if (load) { assert.match(said[0], /^Could not load: /); assert.match(said[0], names2); assert.doesNotMatch(said[0], /TypeError|not iterable|Cannot read/); }
  assert.deepEqual(a.toasts.filter(x => /merged/i.test(x)), [], 'no merge is announced');
  assert.doesNotThrow(() => a.A.renderAll(), 'every screen still draws');
  a.A.undo(); await tick(); assert.equal(a.A.state.month.notes, a.original.month.notes, 'the earlier edit still has a functioning Undo');
}
async function accepted(a, route, edit) {
  const peer = incoming(a); edit(peer.rules); const expected = clone(peer.rules), text = putPeer(a, peer);
  a.A.choose = async () => { throw new Error('A valid peer edit must merge without a question'); };
  const status = await invoke(a, route);
  if (route !== 'reconcile') assert.equal(status, 'saved');
  for (const k of ['composition', 'forbid_sequence', 'plugins_off']) assert.deepEqual(clone(a.A.state.rules[k]), expected[k], k);
  for (const k of ['fixed_tags', 'day_flags', 'calendar']) assert.deepEqual(clone(a.A.state.rules.profile[k]), expected.profile[k], 'profile.' + k);
  assert.equal(a.A.state.month.notes, 'Synthetic local edit'); assert.deepEqual(clone(a.A.state.month.holidays), [3]);
  assert.doesNotThrow(() => a.A.renderAll(), 'accepted settings draw');
  if (route === 'reconcile') assert.equal(a.folder.files.get(dataName), text, 'reconcile itself does not write');
  else { const saved = JSON.parse(a.folder.files.get(dataName)); assert.deepEqual(saved.rules.composition, expected.composition); assert.equal(saved.month.notes, 'Synthetic local edit'); }
}
const cases = [], test = (label, fn, opts) => cases.push({ label, fn, opts });
for (const route of ['auto', 'manual', 'reconcile']) for (const [label, write, names2] of bad.slice(0, 4))
  test(`${route}: peer settings with ${label} are not merged in`, a => rejection(a, route, write, names2));
for (const [label, write, names2] of bad.slice(4)) test(`auto: peer settings with ${label} are not merged in`, a => rejection(a, 'auto', write, names2));
for (const [label, write, names2] of bad) test(`auto: loading the whole peer version with ${label} is rejected and says why`, a => rejection(a, 'auto', write, names2, true));
// While the rule is not in use the base version merges these in without a word; they break the settings tab when the rule is switched on
for (const [label, write, names2] of [bad[0], bad[2]]) test(`auto: ${label} is not merged in although the rule is not in use`, a => rejection(a, 'auto', write, names2), { rulesOn: false });
for (const route of ['auto', 'manual', 'reconcile']) test(`${route}: peer settings with writings that draw today still merge`, a => accepted(a, route, rules => {
  rules.composition = []; rules.plugins_off = []; rules.forbid_sequence = {}; profileOf(rules).fixed_tags = 'Synthetic training'; rules.profile.day_flags = ['Synthetic clinic day']; rules.profile.calendar = { holidays: 'none', closure: {} };
}));
test('auto: a peer version merges although the settings in this browser hold a value the check would reject', async a => {
  // a latent value that is already in this browser (readable while the rule is not in use). The check is for incoming settings only,
  // so the peer's month edit still merges; this browser's settings are kept and saved as before
  a.A.state.rules.composition = {}; a.A.persist(); const peer = incoming(a); putPeer(a, peer);
  a.A.choose = async () => { throw new Error('A valid peer edit must merge without a question'); };
  assert.equal(await invoke(a, 'auto'), 'saved'); assert.deepEqual(clone(a.A.state.month.holidays), [3]); assert.equal(a.A.state.month.notes, 'Synthetic local edit');
  assert.deepEqual(clone(a.A.state.rules.composition), {}); assert.deepEqual(JSON.parse(a.folder.files.get(dataName)).rules.composition, {});
}, { rulesOn: false });

const EXPECTED_CASES = 30; let started = 0, ended = 0, passed = 0, failed = 0, finished = false;
const watchdog = setTimeout(() => { console.error('List-settings merge regression timed out'); process.exit(1); }, 120000);
process.on('exit', () => {
  console.log(`ACCOUNTING registered=${cases.length} started=${started} ended=${ended} passed=${passed} failed=${failed} finished=${finished}`);
  if (!finished || cases.length !== EXPECTED_CASES || started !== EXPECTED_CASES || ended !== EXPECTED_CASES || passed !== EXPECTED_CASES || failed) process.exitCode = 1;
});
(async () => {
  assert.equal(cases.length, EXPECTED_CASES, 'case inventory');
  for (const c of cases) {
    let a; started++;
    try { a = await makeApp(c.opts); await c.fn(a); assert.deepEqual(a.errors, []); assert.deepEqual(a.alerts, []); passed++; console.log('PASS ' + c.label); }
    catch (e) { failed++; console.error('FAIL ' + c.label + '\n' + (e.stack || e)); }
    finally { if (a) a.dom.window.close(); ended++; }
  }
  finished = true; clearTimeout(watchdog); console.log(`List-settings merge: ${passed}/${EXPECTED_CASES} passed, ${failed} failed`); if (failed) process.exitCode = 1;
})().catch(e => { console.error(e.stack || e); clearTimeout(watchdog); process.exitCode = 1; });
