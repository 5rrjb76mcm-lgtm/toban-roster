// Settings that the settings tab cannot draw as tables (a list item that is not a list, a null element in a list) must be
// rejected at every entrance before live state, browser storage or Undo change, whether or not the rule that reads them is in use.
// "Invalid JSON" must only be shown when nothing was applied.
// Real: production index.html and scripts in jsdom, T.init(), the JSON editor and its button, the profile file input, the bundled
// profile selector, A.applyLoaded (whole-month adoption), A.buildFromPrevious and the "create from previous" file input, browser
// storage, Undo, the model (T.Problem). Replaced: OS folder restoration, toasts (recorded), confirm/alert/prompt (recorded), and the
// "not saved to a folder" question before a new month is created (answered "switch without saving").
// Not exercised: a browser, layout, the OS file picker, a connected folder's file I/O, the solver. Synthetic data and names only.
// TOBAN_DOM_MODULE=/installed/node_modules/jsdom node test_list_settings_import_atomic_dom_node.js
const fs = require('fs'), path = require('path'), assert = require('assert/strict');
let JSDOM;
for (const name of [process.env.TOBAN_DOM_MODULE, 'jsdom', path.join(process.env.HOME || '', '.toban-test/node_modules/jsdom')].filter(Boolean)) {
  try { ({ JSDOM } = require(name)); break; } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
}
if (!JSDOM) throw new Error('List-settings import regression requires jsdom 26.1.0. Set TOBAN_DOM_MODULE. This test was NOT run.');
const root = process.env.TOBAN_SOURCE_ROOT || __dirname;
const source = f => fs.readFileSync(path.join(root, 'src', f), 'utf8');
const scripts = ['i18n.js', 'rules-core.js', 'model.js', ...fs.readdirSync(path.join(root, 'src/calendars')).filter(f => f.endsWith('.js')).sort().map(f => 'calendars/' + f),
  'messages.js', 'solver.js', 'check.js', 'report.js', 'docxgen.js', 'plugins.js', 'merge.js', ...fs.readdirSync(path.join(root, 'src/rules')).filter(f => f.endsWith('.js')).sort().map(f => 'rules/' + f),
  'app-core.js', 'app-folder.js', 'app-month.js', 'app-input.js', 'app-settings.js', 'app-solve.js', 'app-main.js'];
const clone = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
const names = ['Synthetic One', 'Synthetic Two', 'Synthetic Three', 'Synthetic Four'];
const rawRules = { profile: { id: 'synthetic-list-settings', label: 'Synthetic base', roles: [{ id: 'S', label: 'Staff', refs: [] }], shifts: [{ id: 'day', on: 'all' }, { id: 'night', on: 'all' }] },
  doctors: names.map(name => ({ name, team: 'S', quota: 15 })), composition: [{ shift: 'night', min: 1 }, { shift: 'day', min: 1 }], forbid_sequence: [{ from: 'night', to: 'any' }],
  rule_states: { oncall: 'off' }, weights: {} };
const rawMonth = { year: 2026, month: 11, notes: 'Synthetic monthly input', next_first_day_in_calendar: true, duty_days: Object.fromEntries(names.map(name => [name, {}])) };
const key = 'toban_state_v2:/synthetic/list-settings-import.html';
const tick = () => new Promise(resolve => setImmediate(resolve));
async function until(fn, label) { const end = Date.now() + 7000; while (!fn()) { if (Date.now() > end) throw new Error('Timed out: ' + label); await tick(); } }
// rulesOn: the composition rule and the shift-sequence rule are in use (the tables that read the list items are on the screen)
async function makeApp({ rulesOn = true, lang = 'en' } = {}) {
  const dom = new JSDOM(source('index.html'), { url: 'https://example.invalid/synthetic/list-settings-import.html', runScripts: 'outside-only' }), w = dom.window;
  await new Promise(resolve => w.document.readyState === 'complete' ? resolve() : w.addEventListener('load', resolve, { once: true }));
  const errors = [], alerts = [], toasts = [];
  w.addEventListener('error', e => { errors.push(String(e.error || e.message)); e.preventDefault(); });
  w.confirm = () => true; w.alert = msg => alerts.push(String(msg)); w.prompt = () => null;
  w.T = { DEFAULT_RULES: clone(rawRules), SAMPLE_MONTH: clone(rawMonth), PROFILES: [], LANGS_DATA: ['en', 'ja'].map(code => JSON.parse(fs.readFileSync(path.join(root, 'lang', code + '.json'), 'utf8'))) };
  for (const f of scripts) w.eval(source(f) + '\n//# sourceURL=' + f);
  const A = w.T.app; A.restoreFolder = () => {}; A.toast = text => toasts.push(String(text)); // OS folder restoration only; import, save and rendering are production.
  w.localStorage.setItem('toban.lang', lang);
  const initial = clone(rawRules); w.T.fillDefaultRules(initial);
  for (const d of w.T.RULE_DEFS) if (d.states.includes('off')) initial.rule_states[d.id] = 'off';
  if (rulesOn) { initial.rule_states.composition = 'soft'; initial.rule_states.shift_sequence = 'hard'; }
  w.T.fillDefaultRules(initial);
  w.localStorage.setItem(key, JSON.stringify({ rules: initial, month: rawMonth, result: null, ui: { doctor: 1 } }));
  w.T.init();
  const q = s => w.document.querySelector(s), click = s => { assert(q(s), 'Missing ' + s); q(s).click(); };
  const mode = which => { click('.tab[data-tab="settings"]'); click(`[data-setmode="${which}"]`); };
  return { dom, w, A, T: w.T, q, click, mode, errors, alerts, toasts };
}
const fakeFile = value => ({ name: 'synthetic-list-settings.json', text: async () => JSON.stringify(value) });
async function apply(a, r, route) {
  if (route === 'file') {
    const el = a.q('#fileLoadProfile');
    Object.defineProperty(el, 'files', { configurable: true, value: [fakeFile(r)] });
    el.dispatchEvent(new a.w.Event('change', { bubbles: true }));
  } else if (route === 'json') {
    a.q('#rulesJson').value = JSON.stringify(r); a.click('#btnApplyRules');
  } else {
    a.q('#setProfile').value = r.profile.id; a.click('#btnLoadProfile');
  }
  await tick(); await until(() => a.A.switching === 0, route + ' import'); await tick();
}
const incoming = a => { const r = clone(a.A.state.rules); r.profile.id = 'synthetic-incoming-lists'; r.profile.label = 'Synthetic incoming lists'; return r; };
const incomingMonth = a => ({ rules: incoming(a), month: { ...clone(rawMonth), notes: 'Synthetic incoming monthly input' }, result: null, saved_at: '2026-10-01T00:00:00.000Z' });
const profileOf = r => (r.profile ||= {});
// [label, how to write it, what the message must name]. The first four are the shapes of the original report.
const bad = [
  ['composition {}', r => { r.composition = {}; }, /"composition".* as a list .*an object/],
  ['profile.shifts {}', r => { profileOf(r).shifts = {}; }, /"profile\.shifts".* as a list .*an object/],
  ['forbid_sequence [null]', r => { r.forbid_sequence = [null]; }, /Item 1 of "forbid_sequence".* is null/],
  ['profile.calendar.closure [null]', r => { (profileOf(r).calendar ||= {}).closure = [null]; }, /Item 1 of "profile\.calendar\.closure".* is null/],
  ['composition [null]', r => { r.composition = [null]; }, /Item 1 of "composition".* is null/],
  ['composition 5', r => { r.composition = 5; }, /"composition".* as a list .*a number/],
  ['plugins_off {}', r => { r.plugins_off = {}; }, /"plugins_off".* as a list .*an object/],
  ['profile.shifts "x"', r => { profileOf(r).shifts = 'x'; }, /"profile\.shifts".* as a list .*a string/],
  ['profile.fixed_tags [null]', r => { profileOf(r).fixed_tags = [null]; }, /Item 1 of "profile\.fixed_tags".* is null/],
  ['profile.day_flags [tag, null]', r => { profileOf(r).day_flags = ['Synthetic clinic day', null]; }, /Item 2 of "profile\.day_flags".* is null/],
];
const prefix = { file: /^Could not load: /, bundled: /^Could not load: /, json: /^Invalid JSON: /, external: /^Could not load: /, folder: /^Could not load: / };
const compositionCount = a => new a.T.Problem(a.A.state.rules, a.A.state.month).comp.length;
// One real edit in the settings table that is on the screen: the first weight of "other weights". Returns the settings afterwards.
function editFirstWeight(a) {
  a.mode('daily'); const el = a.q('#weightsTable [data-w]'); assert(el, 'a weight field is on the screen');
  el.value = String((+el.value || 0) + 1); el.dispatchEvent(new a.w.Event('change', { bubbles: true }));
  return { key: el.dataset.w, rules: JSON.stringify(a.A.state.rules) };
}

const cases = [], test = (label, fn, opts) => cases.push({ label, fn, opts });
const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.stack || e)));

// ---- the three settings entrances
async function settingsRejection(a, route, write, names2) {
  a.A.clearUndo(); const oldNotes = a.A.state.rules.notes;
  a.A.pushUndo('Synthetic prior edit'); a.A.state.rules.notes = 'Synthetic prior edit'; a.A.save(); await tick();
  const r = incoming(a); write(r);
  // Install the bundled option before the rejection snapshot; rendering it is not an import mutation.
  if (route === 'bundled') { a.T.PROFILES = [clone(r)]; a.A.renderSettings(); }
  const before = JSON.stringify(a.A.state), refs = { ...a.A.state }, saved = a.w.localStorage.getItem(key), note = a.q('#undoNote').textContent, comp = compositionCount(a);
  const originalSave = a.A.save; let saves = 0; a.A.save = (...args) => { saves++; return originalSave(...args); };
  try { await apply(a, r, route); } finally { a.A.save = originalSave; }
  const said = a.alerts.slice(); a.alerts.length = 0;
  assert.equal(JSON.stringify(a.A.state), before, 'do not replace state');
  for (const k of Object.keys(refs)) assert.equal(a.A.state[k], refs[k], k + ' reference');
  assert.equal(a.w.localStorage.getItem(key), saved, 'do not overwrite browser storage'); assert.equal(saves, 0);
  assert.equal(said.length, 1, 'one readable rejection');
  assert.match(said[0], prefix[route]); assert.match(said[0], names2); assert.doesNotMatch(said[0], /TypeError|not iterable|Cannot read/);
  assert.deepEqual(a.toasts.filter(x => /applied|loaded|Switched/i.test(x)), [], 'no success message');
  assert.equal(compositionCount(a), comp, 'the model still reads the old settings');
  assert.doesNotThrow(() => a.A.renderSettings(), 'the settings tab still draws');
  assert.doesNotThrow(() => a.A.blankMonth(2026, 12), 'a new month can still be created');
  assert.equal(a.q('#undoNote').textContent, note); assert.equal(a.q('#btnUndo').disabled, false);
  a.A.undo(); assert.equal(a.A.state.rules.notes, oldNotes, 'the earlier edit is still undoable');
}
for (const route of ['file', 'json', 'bundled']) {
  for (const [label, write, names2] of bad) test(`${route}: ${label} rejects before replacing or saving`, a => settingsRejection(a, route, write, names2));
  // While the rule is not in use the base version accepts these and breaks later, when the rule is switched on
  for (const [label, write, names2] of [bad[0], bad[2]]) test(`${route}: ${label} rejects although the rule is not in use`, async a => {
    await settingsRejection(a, route, write, names2);
    a.A.state.rules.rule_states.composition = 'soft'; a.A.state.rules.rule_states.shift_sequence = 'hard';
    assert.doesNotThrow(() => a.A.renderSettings(), 'switching the rules on afterwards still draws');
  }, { rulesOn: false });
  test(`${route}: after a rejection, one edit in the settings table changes only that field`, async a => {
    const control = await makeApp(); let expected; try { expected = editFirstWeight(control); } finally { control.w.close(); }
    const r = incoming(a); r.composition = {}; if (route === 'bundled') { a.T.PROFILES = [clone(r)]; a.A.renderSettings(); }
    await apply(a, r, route); assert.equal(a.alerts.length, 1); a.alerts.length = 0;
    const got = editFirstWeight(a);
    assert.equal(got.key, expected.key); assert.equal(got.rules, expected.rules, 'same settings as the same edit without the rejected import');
    assert.equal(compositionCount(a), 2);
  });
  test(`${route}: writings that draw today stay accepted`, async a => {
    const r = incoming(a), P = profileOf(r);
    r.composition = []; r.plugins_off = route === 'json' ? 'rules/synthetic-absent.js' : []; r.forbid_sequence = {}; r.pair_cap = null; // empty lists, one plug-in name as a string (no plug-in is loaded here, so it stays as written), the one-object shorthand
    P.fixed_tags = 'Synthetic training'; P.day_flags = ['Synthetic clinic day']; P.calendar = { holidays: 'none', closure: {} }; // one value instead of a list, string elements
    r.rule_states.quota_target = 'soft'; r.weights.target_deviation = -1;                         // a numeric mistake stays repairable in the settings
    const expected = clone(r); if (route === 'bundled') { a.T.PROFILES = [clone(r)]; a.A.renderSettings(); }
    await apply(a, r, route);
    assert.deepEqual(a.alerts, []); assert.equal(a.A.state.rules.profile.id, r.profile.id, 'the settings were replaced');
    for (const k of ['composition', 'plugins_off', 'forbid_sequence', 'pair_cap']) assert.deepEqual(clone(a.A.state.rules[k]), expected[k], k);
    for (const k of ['fixed_tags', 'day_flags', 'calendar']) assert.deepEqual(clone(a.A.state.rules.profile[k]), expected.profile[k], 'profile.' + k);
    assert.equal(a.A.state.rules.weights.target_deviation, -1);
    assert.doesNotThrow(() => a.A.renderSettings(), 'accepted settings draw');
    assert.equal(a.q('#btnUndo').disabled, false); a.A.undo(); assert.equal(a.A.state.rules.profile.id, rawRules.profile.id);
  });
}
for (const [label, write] of [['omitted', r => { delete r.composition; delete r.plugins_off; delete r.forbid_sequence; delete r.profile.shifts; }],
  ['null', r => { r.composition = null; r.plugins_off = null; r.forbid_sequence = null; r.profile.shifts = null; }]])
  test(`json: ${label} list items stay accepted`, async a => {
    const r = incoming(a); write(r); await apply(a, r, 'json');
    assert.deepEqual(a.alerts, []); assert.equal(a.A.state.rules.profile.id, r.profile.id); assert.deepEqual(a.toasts, ['JSON applied']);
    assert.doesNotThrow(() => a.A.renderSettings());
  });

// ---- the JSON editor: "Invalid JSON" only when nothing was applied
test('json: text that is not JSON says "Invalid JSON" and applies nothing', async a => {
  const before = JSON.stringify(a.A.state), saved = a.w.localStorage.getItem(key);
  a.q('#rulesJson').value = '{ "doctors": '; a.click('#btnApplyRules'); await tick(); await until(() => a.A.switching === 0, 'apply'); await tick();
  assert.equal(a.alerts.length, 1); assert.match(a.alerts[0], /^Invalid JSON: SyntaxError/); a.alerts.length = 0;
  assert.equal(JSON.stringify(a.A.state), before); assert.equal(a.w.localStorage.getItem(key), saved); assert.equal(a.q('#btnUndo').disabled, true);
});
test('json: a drawing failure after the settings were applied is not reported as "Invalid JSON"', async a => {
  const r = incoming(a), draw = a.A.renderSettingsMonth; let thrown = 0;
  a.A.renderSettingsMonth = (...args) => { if (!thrown++) throw new Error('Synthetic drawing failure'); return draw(...args); }; // one screen fails once, after the replacement
  try { await apply(a, r, 'json'); } finally { a.A.renderSettingsMonth = draw; }
  assert.equal(thrown, 1); assert.equal(a.alerts.length, 1); const said = a.alerts[0]; a.alerts.length = 0;
  assert.doesNotMatch(said, /Invalid JSON/); assert.match(said, /^The JSON was applied, but .*Synthetic drawing failure.*"Undo" restores/);
  assert.deepEqual(a.toasts, [], 'no plain success message either');
  assert.equal(a.A.state.rules.profile.id, r.profile.id, 'the message is true: the settings were replaced');
  assert.equal(JSON.parse(a.w.localStorage.getItem(key)).rules.profile.id, r.profile.id);
  assert.equal(a.q('#btnUndo').disabled, false, 'Undo is offered'); a.A.undo(); assert.equal(a.A.state.rules.profile.id, rawRules.profile.id);
});
test('json: the same when it is the settings tab itself that cannot be drawn after the settings were applied', async a => {
  // A value no entrance check knows about. Whether the drawing function throws or reports the failure by returning an Error, the user is told the same.
  const r = incoming(a), text = a.T.numberInputText; let thrown = 0; // the settings tables call this to write their number fields
  a.T.numberInputText = (...args) => { if (!thrown++) throw new Error('Synthetic settings-tab failure'); return text(...args); };
  try { await apply(a, r, 'json'); } finally { a.T.numberInputText = text; }
  assert.equal(thrown >= 1, true); assert.equal(a.alerts.length, 1); const said = a.alerts[0]; a.alerts.length = 0;
  assert.doesNotMatch(said, /Invalid JSON/); assert.match(said, /^The JSON was applied, but .*Synthetic settings-tab failure.*"Undo" restores/);
  assert.deepEqual(a.toasts, []); assert.equal(a.A.state.rules.profile.id, r.profile.id); assert.equal(JSON.parse(a.w.localStorage.getItem(key)).rules.profile.id, r.profile.id);
  assert.equal(a.q('#btnUndo').disabled, false, 'Undo is offered'); a.A.undo(); assert.equal(a.A.state.rules.profile.id, rawRules.profile.id);
  assert.doesNotThrow(() => a.A.renderSettings()); assert.equal(a.q('#doctorTable').innerHTML.length > 0, true, 'the tables are back after Undo');
});
test('json: the rejection is written in Japanese too, and names the item and the kind of value only', async a => {
  for (const [write, want] of [[r => { r.composition = {}; }, 'JSONの形式が不正です: Error: 設定の composition は一覧（[ ] で囲んだ形）で書いてください。いまは{ }（入れ物）です。空にするときは [] と書きます'],
    [r => { r.plugins_off = 5; }, 'JSONの形式が不正です: Error: 設定の plugins_off は一覧（[ ] で囲んだ形）で書いてください。いまは数です。空にするときは [] と書きます'],
    [r => { r.profile.shifts = 'Synthetic secret value'; }, 'JSONの形式が不正です: Error: 設定の profile.shifts は一覧（[ ] で囲んだ形）で書いてください。いまは文字列です。空にするときは [] と書きます'],
    [r => { r.composition = true; }, 'JSONの形式が不正です: Error: 設定の composition は一覧（[ ] で囲んだ形）で書いてください。いまはtrue / falseです。空にするときは [] と書きます'],
    [r => { r.profile.fixed_tags = ['Synthetic secret value', null]; }, 'JSONの形式が不正です: Error: 設定の profile.fixed_tags の 2 番目が null です。その要素を消すか、{ } で囲んだ形で書いてください']]) {
    const r = incoming(a); write(r); await apply(a, r, 'json');
    assert.deepEqual(a.alerts, [want]); a.alerts.length = 0;
  }
}, { lang: 'ja' });

// ---- whole-month adoption (file load, opening a month of the folder, the folder's data at start, the peer's saved version)
for (const route of ['external', 'folder']) {
  for (const [label, write, names2] of bad) test(`month ${route}: ${label} rejects before adoption`, async a => {
    const A = a.A;
    A.state.result = { status: 'synthetic-uncomputed-result', local_result: { keep: 9 } };
    A.state.base = clone(A.state.month); A.state.baseRules = clone(A.state.rules);
    A.state.renames = [['Synthetic Old Name', names[0]]];
    A.state.meta = { savedSig: 'synthetic-before', savedTag: A.tag(), savedAt: '2026-09-30T00:00:00.000Z' };
    A.clearUndo(); const oldNote = A.state.rules.notes;
    A.pushUndo('Synthetic prior settings edit'); A.state.rules.notes = 'Synthetic prior settings edit'; A.save(); await tick();
    const value = incomingMonth(a); write(value.rules);
    if (route === 'folder') A.dirHandle = { name: 'Synthetic read-only folder' }; // No filesystem I/O.
    const before = JSON.stringify(A.state), refs = { ...A.state }, stored = a.w.localStorage.getItem(key), raw = JSON.stringify(value);
    const undoLabel = a.q('#undoNote').textContent, generation = A.saveGen;
    const save = A.save; let saves = 0; A.save = (...args) => { saves++; return save(...args); };
    let thrown = null; try { A.applyLoaded(value, 'Synthetic import', { fromFolder: route === 'folder' }); } catch (e) { thrown = e; } finally { A.save = save; }
    const said = a.alerts.slice(); a.alerts.length = 0;
    assert.equal(JSON.stringify(A.state), before, 'do not replace state');
    for (const k of Object.keys(refs)) assert.equal(A.state[k], refs[k], k + ' identity');
    assert.equal(a.w.localStorage.getItem(key), stored, 'do not overwrite browser storage');
    assert.equal(thrown, null, 'no exception escapes the adoption'); assert.equal(said.length, 1, 'one readable rejection');
    assert.match(said[0], prefix[route]); assert.match(said[0], names2); assert.doesNotMatch(said[0], /TypeError|not iterable|Cannot read/);
    assert.equal(JSON.stringify(value), raw, 'do not change the file object');
    assert.equal(A.saveGen, generation, 'no save is scheduled for the folder'); assert.equal(saves, 0);
    assert.doesNotThrow(() => A.renderAll(), 'every screen still draws');
    assert.equal(a.q('#undoNote').textContent, undoLabel); assert.equal(a.q('#btnUndo').disabled, false);
    A.dirHandle = null; A.undo(); assert.equal(A.state.rules.notes, oldNote, 'the earlier edit is still undoable');
  });
  test(`month ${route}: writings that draw today stay accepted`, async a => {
    const value = incomingMonth(a), r = value.rules, P = profileOf(r);
    r.composition = []; r.plugins_off = []; r.forbid_sequence = {}; P.fixed_tags = 'Synthetic training'; P.day_flags = ['Synthetic clinic day']; P.calendar = { holidays: 'none', closure: {} };
    const expected = clone(r); if (route === 'folder') a.A.dirHandle = { name: 'Synthetic read-only folder' };
    assert.doesNotThrow(() => a.A.applyLoaded(value, 'Synthetic import', { fromFolder: route === 'folder' }));
    assert.deepEqual(a.alerts, []); assert.equal(a.A.state.rules.profile.id, r.profile.id); assert.equal(a.A.state.month.notes, value.month.notes);
    for (const k of ['composition', 'plugins_off', 'forbid_sequence']) assert.deepEqual(clone(a.A.state.rules[k]), expected[k], k);
    for (const k of ['fixed_tags', 'day_flags', 'calendar']) assert.deepEqual(clone(a.A.state.rules.profile[k]), expected.profile[k], 'profile.' + k);
    assert.doesNotThrow(() => a.A.renderAll(), 'accepted settings draw');
  });
  test(`month ${route}: a month without settings still loads over settings the check would reject`, async a => {
    a.A.state.rules.composition = {}; // already in the browser state, readable while the rule is not in use (the rejection is for incoming settings only)
    const value = { ...clone(rawMonth), notes: 'Synthetic bare month' }, rules = a.A.state.rules;
    if (route === 'folder') a.A.dirHandle = { name: 'Synthetic read-only folder' };
    assert.doesNotThrow(() => a.A.applyLoaded(value, 'Synthetic import', { fromFolder: route === 'folder' }));
    assert.deepEqual(a.alerts, []); assert.equal(a.A.state.month.notes, value.notes); assert.equal(a.A.state.rules, rules);
  }, { rulesOn: false });
}

// ---- a new month from the previous month's data (the file input, and the header's "create from ...", share A.buildFromPrevious)
for (const [label, write, names2] of bad) test(`from previous: ${label} is not adopted`, async a => {
  const value = incomingMonth(a); value.month = { ...value.month, year: 2026, month: 10 }; write(value.rules);
  const before = JSON.stringify(a.A.state), refs = { ...a.A.state }, stored = a.w.localStorage.getItem(key), raw = JSON.stringify(value);
  const built = a.A.buildFromPrevious(clone(value));
  assert.equal(typeof built.error, 'string', 'the conversion reports an error instead of returning settings'); assert.match(built.error, names2);
  assert.equal(JSON.stringify(a.A.state), before); for (const k of Object.keys(refs)) assert.equal(a.A.state[k], refs[k], k + ' identity');
  // the same through the real file input
  const save = a.A.save; let saves = 0, asked = 0; a.A.save = (...args) => { saves++; return save(...args); };
  a.A.choose = async (message, options) => { asked++; assert(options.some(o => o.value === 'go')); return 'go'; }; // the unsaved-month question; not the subject here
  try { const el = a.q('#fileFromPrev'); Object.defineProperty(el, 'files', { configurable: true, value: [fakeFile(value)] });
    el.dispatchEvent(new a.w.Event('change', { bubbles: true })); await tick(); await until(() => a.A.switching === 0, 'create from previous'); await tick(); } finally { a.A.save = save; }
  assert(asked >= 1, 'the file was read up to the conversion');
  assert.equal(a.alerts.length, 1); assert.match(a.alerts[0], /^Could not load: /); assert.match(a.alerts[0], names2); a.alerts.length = 0;
  assert.equal(JSON.stringify(a.A.state), before); assert.equal(a.w.localStorage.getItem(key), stored); assert.equal(saves, 0); assert.equal(JSON.stringify(value), raw);
  assert.equal(a.A.state.month.month, 11, 'still the month that was open');
});
test('from previous: valid settings still create the next month', async a => {
  const value = incomingMonth(a); value.month = { ...value.month, year: 2026, month: 10 }; value.rules.composition = []; value.rules.forbid_sequence = {};
  const built = a.A.buildFromPrevious(clone(value));
  assert.equal(built.error, undefined); assert.equal(built.month.month, 11); assert.equal(built.rules.profile.id, value.rules.profile.id);
});

// ---- the check itself: exactly the two rules, nothing wider
test('T.requireListSettings rejects exactly the shapes of the two rules', async a => {
  const check = a.T.requireListSettings; assert.equal(typeof check, 'function');
  const values = [['{}', {}], ['[null]', [null]], ['[{}, null]', [{}, null]], ['[1]', [1]], ['["x"]', ['x']], ['[[]]', [[]]], ['[{}]', [{}]], ['"x"', 'x'], ['""', ''], ['5', 5], ['0', 0], ['true', true], ['false', false], ['null', null], ['[]', []], ['absent', undefined]];
  const set = (path2, v) => { const r = { profile: { calendar: {} } }, ks = path2.split('.'); let c = r; for (const k of ks.slice(0, -1)) c = c[k]; if (v !== undefined) c[ks.at(-1)] = clone(v); return r; };
  const isList = v => Array.isArray(v), listOnly = new Set(['composition', 'plugins_off', 'profile.shifts']), noNull = new Set(['composition', 'forbid_sequence', 'profile.calendar.closure', 'profile.fixed_tags', 'profile.day_flags']);
  let rejected = 0, accepted = 0;
  for (const item of ['composition', 'plugins_off', 'profile.shifts', 'forbid_sequence', 'profile.calendar.closure', 'profile.fixed_tags', 'profile.day_flags', 'profile.roles', 'name_order', 'pair_cap', 'weights'])
    for (const [label, v] of values) {
      // plugins_off: a string and the empty values draw today, so they are not rejected. They are not read as a list: the next read-back
      // rebuilds the item from the plug-in check boxes and drops it, when at least one is shown (preexisting, test_plugins_off_preservation_dom_node.js)
      const want = (listOnly.has(item) && v !== undefined && v !== null && !isList(v) && !(item === 'plugins_off' && (typeof v === 'string' || !v))) || (noNull.has(item) && isList(v) && v.includes(null));
      const r = set(item, v), raw = JSON.stringify(r); let threw = null; try { assert.equal(check(r), r); } catch (e) { threw = e; }
      assert.equal(!!threw, want, `${item}: ${label}`); assert.equal(JSON.stringify(r), raw, 'the check does not change the settings');
      if (threw) { rejected++; assert(threw.message.includes(`"${item}"`), 'names the item'); } else accepted++;
    }
  assert.deepEqual([rejected, accepted], [2 * 7 + 3 + 5 * 2, 11 * 16 - (2 * 7 + 3 + 5 * 2)]);
  for (const odd of [null, undefined, 5, 'x', [], { profile: null }, { profile: 5 }, { profile: { calendar: null } }]) assert.doesNotThrow(() => check(odd), 'other shapes are left to the existing checks');
});

const EXPECTED_CASES = 84; let started = 0, completed = 0, passed = 0, failed = 0, finished = false;
process.on('exit', () => { if (!finished || cases.length !== EXPECTED_CASES || started !== EXPECTED_CASES || completed !== EXPECTED_CASES || passed !== EXPECTED_CASES || failed) process.exitCode = 1; });
const watchdog = setTimeout(() => { console.error('List-settings import regression timed out'); process.exit(1); }, 240000);
(async () => {
  assert.equal(cases.length, EXPECTED_CASES);
  for (const { label, fn, opts } of cases) {
    started++; let a; unhandled.length = 0;
    try { a = await makeApp(opts); a.mode('build'); await fn(a); await tick(); assert.deepEqual(a.errors, []); assert.deepEqual(a.alerts, []); assert.deepEqual(unhandled, []); passed++; console.log('PASS ' + label); }
    catch (e) { failed++; console.error('FAIL ' + label + '\n' + e.stack); }
    finally { a?.w.close(); completed++; }
  }
  finished = true; clearTimeout(watchdog);
  console.log(`List-settings import: registered=${cases.length}, started=${started}, completed=${completed}, passed=${passed}, failed=${failed}`);
  if (failed) process.exitCode = 1;
})().catch(e => { clearTimeout(watchdog); console.error(e); process.exitCode = 1; });
