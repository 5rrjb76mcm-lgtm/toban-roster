// Settings that the settings tab cannot draw as tables must not stop the app: start-up goes on to the start screen, the tabs
// and the buttons; the settings tab shows a notice and the JSON editor with the current settings instead of its tables, and
// applying corrected JSON there brings the tables back. Browser storage is only read; stale tables are never read back.
// Real: production index.html, style.css and scripts in jsdom, T.init(), the start screen (A.restoreFolder), the tabs, the month
// sub-screens, the JSON editor and its button, Undo, the rule checkbox of the builder, browser storage, toasts.
// Replaced: the folder picker (its presence only; no folder is opened), the solve button's handler (counted), timers of one
// second or longer (not waited for), confirm/alert/prompt (recorded). jsdom has no page reload: "start-up from a saved state"
// is a new window that is given the saved state. Not exercised: a browser, layout, a connected folder, the solver.
// Synthetic data and names only.
// TOBAN_DOM_MODULE=/installed/node_modules/jsdom node test_settings_draw_failure_recovery_dom_node.js
const fs = require('fs'), path = require('path'), assert = require('assert/strict');
let JSDOM;
for (const name of [process.env.TOBAN_DOM_MODULE, 'jsdom', path.join(process.env.HOME || '', '.toban-test/node_modules/jsdom')].filter(Boolean)) {
  try { ({ JSDOM } = require(name)); break; } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
}
if (!JSDOM) throw new Error('Settings draw-failure regression requires jsdom 26.1.0. Set TOBAN_DOM_MODULE. This test was NOT run.');
const root = process.env.TOBAN_SOURCE_ROOT || __dirname;
const source = f => fs.readFileSync(path.join(root, 'src', f), 'utf8');
const scripts = ['i18n.js', 'rules-core.js', 'model.js', ...fs.readdirSync(path.join(root, 'src/calendars')).filter(f => f.endsWith('.js')).sort().map(f => 'calendars/' + f),
  'messages.js', 'solver.js', 'check.js', 'report.js', 'docxgen.js', 'plugins.js', 'merge.js', ...fs.readdirSync(path.join(root, 'src/rules')).filter(f => f.endsWith('.js')).sort().map(f => 'rules/' + f),
  'app-core.js', 'app-folder.js', 'app-month.js', 'app-input.js', 'app-settings.js', 'app-solve.js', 'app-main.js'];
const clone = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
const names = ['Synthetic One', 'Synthetic Two', 'Synthetic Three', 'Synthetic Four'];
const rawRules = { profile: { id: 'synthetic-draw-failure', label: 'Synthetic base', roles: [{ id: 'S', label: 'Staff', refs: [] }], shifts: [{ id: 'day', on: 'all' }, { id: 'night', on: 'all' }] },
  doctors: names.map(name => ({ name, team: 'S', quota: 15 })), composition: [{ shift: 'night', min: 1 }, { shift: 'day', min: 1 }], forbid_sequence: [{ from: 'night', to: 'any' }],
  rule_states: { oncall: 'off' }, weights: {} };
const rawMonth = { year: 2026, month: 11, notes: 'Synthetic monthly input', duty_days: Object.fromEntries(names.map(name => [name, {}])) };
const key = 'toban_state_v2:/synthetic/settings-draw-failure.html';
const tick = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));
async function until(fn, label) { const end = Date.now() + 7000; while (!fn()) { if (Date.now() > end) throw new Error('Timed out: ' + label); await tick(2); } }
// The saved state of a browser: the synthetic settings with every optional rule off except (rulesOn) composition and shift sequence.
function savedState(edit, { rulesOn = true } = {}) {
  const w = new JSDOM('', { runScripts: 'outside-only' }).window; w.T = {};
  for (const f of ['i18n.js', 'rules-core.js', 'model.js', ...scripts.filter(f => f.startsWith('rules/'))]) w.eval(source(f));
  const rules = clone(rawRules); w.T.fillDefaultRules(rules);
  for (const d of w.T.RULE_DEFS) if (d.states.includes('off')) rules.rule_states[d.id] = 'off';
  if (rulesOn) { rules.rule_states.composition = 'soft'; rules.rule_states.shift_sequence = 'hard'; }
  w.T.fillDefaultRules(rules); w.close(); if (edit) edit(rules);
  return { rules, month: clone(rawMonth), result: null, ui: { doctor: 1 } };
}
// picker: the browser can choose folders (the start screen appears). before(A): just before T.init().
async function makeApp(state0, { picker = false, lang = 'en', before = null } = {}) {
  const dom = new JSDOM(source('index.html').replace('/*__CSS__*/', source('style.css')), { url: 'https://example.invalid/synthetic/settings-draw-failure.html', runScripts: 'outside-only' }), w = dom.window;
  await new Promise(resolve => w.document.readyState === 'complete' ? resolve() : w.addEventListener('load', resolve, { once: true }));
  const errors = [], alerts = [], saved = JSON.stringify(state0);
  w.addEventListener('error', e => { errors.push(String(e.error || e.message)); e.preventDefault(); });
  w.Blob = globalThis.Blob; w.confirm = () => true; w.alert = msg => alerts.push(String(msg)); w.prompt = () => null;
  if (picker) w.showDirectoryPicker = async () => { throw new w.DOMException('Synthetic user cancelled', 'AbortError'); };
  const native = w.setTimeout.bind(w); w.setTimeout = (fn, delay, ...args) => delay >= 1000 ? 99 : native(fn, delay, ...args); // toast hiding (4 s), autosave (3 s)
  w.T = { DEFAULT_RULES: clone(rawRules), SAMPLE_MONTH: clone(rawMonth), PROFILES: [], LANGS_DATA: ['en', 'ja'].map(code => JSON.parse(fs.readFileSync(path.join(root, 'lang', code + '.json'), 'utf8'))) };
  for (const f of scripts) w.eval(source(f) + '\n//# sourceURL=' + f);
  const A = w.T.app; let solves = 0; A.runSolve = () => { solves++; };
  if (!picker) A.restoreFolder = () => {}; // no folder support in this browser: nothing to restore, no start screen
  w.localStorage.setItem('toban.lang', lang); w.localStorage.setItem(key, saved);
  if (before) before(A, w);
  let initError = null; try { w.T.init(); } catch (e) { initError = e; }
  const q = s => w.document.querySelector(s), qa = s => [...w.document.querySelectorAll(s)], click = s => { assert(q(s), 'Missing ' + s); q(s).click(); };
  const stored = () => JSON.parse(w.localStorage.getItem(key));
  const shown = el => !!el && !el.closest('[hidden]') && w.getComputedStyle(el).display !== 'none';
  const view = () => ({ gate: !!q('#startGate') && !q('#startGate').hidden, startNote: q('#startNote') ? q('#startNote').textContent : '', toast: q('#toast').hidden ? '' : q('#toast').textContent });
  const settingsView = () => ({ notice: q('#settingsDrawFail') && !q('#settingsDrawFail').hidden ? q('#settingsDrawFail').textContent : '', failing: q('#settings').classList.contains('drawfail'),
    tables: ['doctorTable', 'hardRules', 'weightsTable', 'profileBuilder'].map(id => q('#' + id).innerHTML.length > 0), tablesShown: qa('#settings > [data-modepane]').some(shown), modesShown: shown(q('#settings > .setmodes')),
    editorShown: shown(q('#rulesJson')), editorOpen: q('#rulesJson').closest('details').open, editor: q('#rulesJson').value });
  return { dom, w, A, T: w.T, q, qa, click, stored, shown, view, settingsView, errors, alerts, saved, initError, solves: () => solves };
}
const profileOf = r => (r.profile ||= {});
// [label, how it is written, the same item written correctly]. The first four are the shapes of the original report.
const broken = [
  ['composition {}', r => { r.composition = {}; }, r => { r.composition = []; }],
  ['profile.shifts {}', r => { profileOf(r).shifts = {}; }, r => { r.profile.shifts = [{ id: 'day', on: 'all' }, { id: 'night', on: 'all' }]; }],
  ['forbid_sequence [null]', r => { r.forbid_sequence = [null]; }, r => { r.forbid_sequence = [{ from: 'night', to: 'any' }]; }],
  ['profile.calendar.closure [null]', r => { (profileOf(r).calendar ||= {}).closure = [null]; }, r => { r.profile.calendar.closure = []; }],
  ['composition [null]', r => { r.composition = [null]; }, r => { r.composition = [{ shift: 'night', min: 1 }]; }],
  ['plugins_off {}', r => { r.plugins_off = {}; }, r => { r.plugins_off = []; }],
  ['profile.fixed_tags [null]', r => { profileOf(r).fixed_tags = [null]; }, r => { delete r.profile.fixed_tags; }],
  ['profile.day_flags [null]', r => { profileOf(r).day_flags = [null]; }, r => { delete r.profile.day_flags; }],
];
const NOTICE = /^The settings contain a value that the settings tab cannot show \(.+\)\. Your month data is unchanged\. Correct it in "Advanced \(edit the JSON directly\)" below and press "Apply JSON"$/s;
const START_NOTICE = /^The settings contain a value that the settings tab cannot show \(.+\)\. Your month data is unchanged\. Correct it under "Advanced \(edit the JSON directly\)" in the Settings tab and press "Apply JSON"$/s;
function assertFailing(a, why) {
  const v = a.settingsView();
  assert.match(v.notice, NOTICE, why + ': the notice is shown'); assert.equal(v.failing, true);
  assert.deepEqual(v.tables, [false, false, false, false], why + ': no half-drawn or stale table is left'); assert.equal(v.tablesShown, false); assert.equal(v.modesShown, false);
  assert.equal(v.editorOpen, true, why + ': the JSON editor is open'); assert.equal(v.editor, JSON.stringify(a.A.state.rules, null, 1), why + ': the editor holds the current settings');
  assert(a.A.settingsDrawFailure() instanceof a.w.Error);
}
function assertDrawn(a, why) {
  const v = a.settingsView();
  assert.equal(v.notice, '', why + ': no notice'); assert.equal(v.failing, false); assert.deepEqual(v.tables, [true, true, true, true], why + ': the tables are drawn');
  if (a.A.settingsDrawFailure) assert.equal(a.A.settingsDrawFailure(), null); // absent in a version without the notice: the controls still compare
}

const cases = [], test = (label, fn) => cases.push({ label, fn });
const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.stack || e)));
const done = a => { assert.deepEqual(a.errors, [], 'no page error'); assert.deepEqual(a.alerts, [], 'no alert'); assert.deepEqual(unhandled, []); };

// ---- start-up from a saved state the settings tab cannot draw (a browser without folder support: no start screen)
for (const [label, write, repair] of broken) test(`start-up with ${label}: the app works, the settings tab offers the repair, and the repair brings the tables back`, async () => {
  const a = await makeApp(savedState(write)); try {
    assert.equal(a.initError, null, 'start-up does not stop');
    assert.deepEqual(a.stored(), JSON.parse(a.saved), 'the saved state is only read');
    assert.match(a.view().toast, START_NOTICE, 'told once at start-up');
    // every tab, the three month screens and the solve button respond
    assert.equal(a.shown(a.q('#input')), true);
    for (const sub of ['doctorPane', 'fixedPane', 'monthSettings']) { a.click(`.subnav .sub[data-sub="${sub}"]`); assert.equal(a.q('#' + sub).hidden, false, sub + ' opens'); }
    a.click('#btnSolve'); assert.equal(a.solves(), 1, 'the solve button is bound');
    a.click('.tab[data-tab="result"]'); assert.equal(a.q('#result').hidden, false);
    // month input is kept and still saved
    a.click('.tab[data-tab="input"]'); const note = a.q('[data-path="notes"]'); assert(note); note.value = 'Synthetic edit after start-up'; note.dispatchEvent(new a.w.Event('change', { bubbles: true })); await tick();
    assert.equal(a.stored().month.notes, 'Synthetic edit after start-up'); assert.deepEqual(a.stored().rules, JSON.parse(a.saved).rules, 'the settings are saved as they were');
    // the settings tab: notice + JSON editor instead of tables; nothing is read back from the missing tables
    a.click('.tab[data-tab="settings"]'); assert.equal(a.q('#settings').hidden, false); assertFailing(a, 'settings tab');
    const before = JSON.stringify(a.A.state.rules), undoNote = a.q('#undoNote').textContent; assert.equal(a.A.readSettings('Synthetic read-back'), undefined); a.click('.tab[data-tab="input"]'); a.click('.tab[data-tab="settings"]');
    assert.equal(JSON.stringify(a.A.state.rules), before, 'no read-back from tables that are not drawn'); assert.equal(a.q('#undoNote').textContent, undoNote, 'and no Undo entry for it');
    // repair in the JSON editor
    const fixed = clone(a.A.state.rules); repair(fixed); a.q('#rulesJson').value = JSON.stringify(fixed, null, 1); a.q('#rulesJson').dispatchEvent(new a.w.Event('input', { bubbles: true }));
    a.click('#btnApplyRules'); await tick(); await until(() => a.A.switching === 0, 'apply'); await tick();
    assertDrawn(a, 'after the repair'); assert.equal(a.settingsView().tablesShown, true); assert.equal(a.settingsView().modesShown, true);
    assert.equal(a.stored().month.notes, 'Synthetic edit after start-up', 'the month input survived');
    assert.doesNotThrow(() => new a.T.Problem(a.A.state.rules, a.A.state.month));
    const b = await makeApp(a.stored()); try { assert.equal(b.initError, null); b.click('.tab[data-tab="settings"]'); assertDrawn(b, 'next start-up'); assert.equal(b.view().toast, ''); done(b); } finally { b.w.close(); }
    done(a);
  } finally { a.w.close(); }
});

// ---- a browser that can choose folders: the start screen appears and tells the same
for (const [label, write] of [broken[0], broken[3]]) test(`start-up with ${label} in a browser with folder support: the start screen appears and can be passed`, async () => {
  const a = await makeApp(savedState(write), { picker: true }); try {
    assert.equal(a.initError, null); await until(() => a.view().gate, 'start screen');
    assert.match(a.view().startNote, START_NOTICE, 'told on the start screen'); assert.equal(a.view().toast, '');
    const go = a.qa('#startBtns button').find(b => /without a folder/i.test(b.textContent)); assert(go, 'the "continue without a folder" button'); go.click();
    await until(() => !a.view().gate, 'start screen closes');
    a.click('.tab[data-tab="settings"]'); assertFailing(a, 'settings tab'); assert.deepEqual(a.stored().rules, JSON.parse(a.saved).rules);
    done(a);
  } finally { a.w.close(); }
});
test('start-up with valid settings in a browser with folder support is unchanged (control)', async () => {
  const a = await makeApp(savedState(), { picker: true }); try {
    assert.equal(a.initError, null); await until(() => a.view().gate, 'start screen'); assert.equal(a.view().startNote, '');
    a.qa('#startBtns button').find(b => /without a folder/i.test(b.textContent)).click(); await until(() => !a.view().gate, 'start screen closes');
    a.click('.tab[data-tab="settings"]'); assertDrawn(a, 'settings tab'); done(a);
  } finally { a.w.close(); }
});

// ---- a latent value: readable while the rule is not in use, undrawable once the rule is switched on in the builder
for (const [label, write, rule] of [['composition {}', r => { r.composition = {}; }, 'composition'], ['forbid_sequence [null]', r => { r.forbid_sequence = [null]; }, 'shift_sequence']])
  test(`switching on the rule that reads a latent ${label} shows the notice instead of failing silently, and Undo returns`, async () => {
    const a = await makeApp(savedState(write, { rulesOn: false })); try {
      assert.equal(a.initError, null); assert.equal(a.view().toast, '', 'nothing to tell while the rule is not in use');
      a.click('.tab[data-tab="settings"]'); a.click('[data-setmode="build"]'); assertDrawn(a, 'rule not in use');
      const box = a.q(`#profileBuilder [data-ron="${rule}"]`); assert(box && !box.checked); box.checked = true; box.dispatchEvent(new a.w.Event('change', { bubbles: true })); await tick();
      assert.notEqual(a.A.state.rules.rule_states[rule], 'off', 'the edit itself was taken'); assertFailing(a, 'after switching the rule on');
      assert.equal(a.q('#btnUndo').disabled, false); a.click('#btnUndo'); await tick();
      assert.equal(a.A.state.rules.rule_states[rule], 'off'); assertDrawn(a, 'after Undo'); done(a);
    } finally { a.w.close(); }
  });

// ---- the drawing function itself
test('A.renderSettings never throws: it returns an Error while the tables cannot be drawn and nothing once they can', async () => {
  const a = await makeApp(savedState()); try {
    a.click('.tab[data-tab="settings"]'); assert.equal(a.A.renderSettings(), undefined); assertDrawn(a, 'valid settings');
    const good = a.A.state.rules.composition; a.A.state.rules.composition = {}; let r; assert.doesNotThrow(() => { r = a.A.renderSettings(); });
    assert(r instanceof a.w.Error); assert.equal(r, a.A.settingsDrawFailure()); assertFailing(a, 'undrawable settings');
    assert.equal(a.settingsView().editorShown, true, 'the JSON editor is visible');
    a.A.state.rules.composition = good; assert.equal(a.A.renderSettings(), undefined); assertDrawn(a, 'drawable again'); done(a);
  } finally { a.w.close(); }
});
test('a JSON draft the user is writing is not overwritten when the tables cannot be drawn', async () => {
  const a = await makeApp(savedState()); try {
    a.click('.tab[data-tab="settings"]'); const ed = a.q('#rulesJson'), draft = ed.value.replace('Synthetic base', 'Synthetic draft in progress');
    ed.value = draft; ed.dispatchEvent(new a.w.Event('input', { bubbles: true })); assert.equal(a.A.hasPendingRulesJsonDraft(), true);
    a.A.state.rules.composition = {}; a.A.renderSettings();
    assert.equal(ed.value, draft, 'the draft is kept'); assert.match(a.settingsView().notice, NOTICE); assert.equal(a.settingsView().editorOpen, true); done(a);
  } finally { a.w.close(); }
});
test('the notice is written in Japanese too', async () => {
  const a = await makeApp(savedState(r => { r.composition = {}; }), { lang: 'ja' }); try {
    const head = '設定に、設定タブで表示できない値があります（', tail = '）。月の入力はそのまま残っています。下の「詳細（JSONで直接編集）」で直して「JSONを反映」を押してください';
    const startTail = '）。月の入力はそのまま残っています。設定タブの「詳細（JSONで直接編集）」で直して「JSONを反映」を押してください';
    const t = a.view().toast; assert(t.startsWith(head) && t.endsWith(startTail), 'start-up: ' + t);
    a.click('.tab[data-tab="settings"]'); const n = a.settingsView().notice; assert(n.startsWith(head) && n.endsWith(tail), 'settings tab: ' + n); done(a);
  } finally { a.w.close(); }
});

// ---- start-up when another screen fails to draw: the tabs and buttons are still set up
test('start-up goes on to the tabs and buttons when a screen other than the settings tab fails to draw once', async () => {
  let thrown = 0;
  const a = await makeApp(savedState(), { before: A => { const draw = A.renderFixed; A.renderFixed = (...args) => { if (!thrown++) throw new Error('Synthetic drawing failure'); return draw(...args); }; } }); try {
    assert.equal(thrown >= 1, true); assert.equal(a.initError, null, 'start-up does not stop');
    assert.equal(a.view().toast, 'The operation failed: Synthetic drawing failure');
    a.click('#btnSolve'); assert.equal(a.solves(), 1); a.click('.tab[data-tab="settings"]'); assert.equal(a.q('#settings').hidden, false); assertDrawn(a, 'settings tab');
    assert.deepEqual(a.stored().rules, JSON.parse(a.saved).rules); done(a);
  } finally { a.w.close(); }
});

// ---- unchanged behaviour (controls)
test('valid settings: no notice, the tables are drawn, the JSON editor stays closed, read-back still works (control)', async () => {
  const a = await makeApp(savedState()); try {
    assert.equal(a.initError, null); assert.equal(a.view().toast, ''); a.click('.tab[data-tab="settings"]'); a.click('[data-setmode="daily"]'); assertDrawn(a, 'valid settings');
    assert.equal(a.settingsView().editorOpen, false); assert.equal(a.settingsView().tablesShown, true); assert.equal(a.settingsView().modesShown, true);
    const el = a.q('#weightsTable [data-w]'); assert(el); const k = el.dataset.w, v = (+el.value || 0) + 1; el.value = String(v); el.dispatchEvent(new a.w.Event('change', { bubbles: true })); await tick();
    assert.equal(a.A.state.rules.weights[k], v, 'the table edit is read back'); assert.equal(a.stored().rules.weights[k], v); assert.equal(a.q('#btnUndo').disabled, false); done(a);
  } finally { a.w.close(); }
});
test('writings that draw today start up without a notice (control)', async () => {
  const a = await makeApp(savedState(r => { r.composition = []; r.plugins_off = []; r.forbid_sequence = {}; r.profile.fixed_tags = 'Synthetic training'; r.profile.day_flags = ['Synthetic clinic day']; r.profile.calendar = { holidays: 'none', closure: {} }; })); try {
    assert.equal(a.initError, null); assert.equal(a.view().toast, ''); a.click('.tab[data-tab="settings"]'); assertDrawn(a, 'accepted writings'); done(a);
  } finally { a.w.close(); }
});

const EXPECTED_CASES = 19; let started = 0, completed = 0, passed = 0, failed = 0, finished = false;
process.on('exit', () => { if (!finished || cases.length !== EXPECTED_CASES || started !== EXPECTED_CASES || completed !== EXPECTED_CASES || passed !== EXPECTED_CASES || failed) process.exitCode = 1; });
const watchdog = setTimeout(() => { console.error('Settings draw-failure regression timed out'); process.exit(1); }, 180000);
(async () => {
  assert.equal(cases.length, EXPECTED_CASES);
  for (const { label, fn } of cases) {
    started++; unhandled.length = 0;
    try { await fn(); passed++; console.log('PASS ' + label); }
    catch (e) { failed++; console.error('FAIL ' + label + '\n' + e.stack); }
    finally { completed++; }
  }
  finished = true; clearTimeout(watchdog);
  console.log(`Settings draw failure: registered=${cases.length}, started=${started}, completed=${completed}, passed=${passed}, failed=${failed}`);
  if (failed) process.exitCode = 1;
})().catch(e => { clearTimeout(watchdog); console.error(e); process.exitCode = 1; });
