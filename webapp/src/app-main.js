// 当直表アプリ（画面）: 起動: 画面の組み立て（タブ・イベント）と初期化。デバッグ用の T.* 公開
// app-*.js は T.app（以下 A）を介して互いを参照する。他のファイルの関数・共有変数（A.state, A.dirHandle など）は必ず A. を付ける（build.py --check が検査）。
(function (T, A) {
  const $ = s => document.querySelector(s);
  const state = A.state;

  // ---------- タブ ----------
  function renderAll() { A.renderSettingsMonth(); A.renderDoctor(); A.renderFixed(); A.renderResult(); A.renderSettings(); A.renderFolderBar(); A.renderHeader(); renderHelp(); T.applyI18n(); }
  // ヘルプはその言語の lang ファイル（help）から組み立てる。無い言語は英語（i18n.js の T.help）
  function renderHelp() {
    const box = $("#helpBody"); if (!box) return;
    box.innerHTML = (T.help() || []).map(b => b.kind === "details"
      ? `<details class="box"><summary>${T.esc(b.title)}</summary>${b.html}</details>`
      : `<div class="box"><h3>${T.esc(b.title)}</h3>${b.html}</div>`).join("");
  }
  // 表示言語: 施設の既定（rules.lang）→ このブラウザでの選択（localStorage）の順で決める
  const LANG_KEY = "toban.lang";
  // 選んでいなければ、施設の既定 → ブラウザの言語（日本語以外なら英語）
  function initLang() {
    for (const L of T.LANGS_DATA || []) T.registerLang(L); // 埋め込んだ lang/*.json（データの script は app より先に走る）
    let l = null; try { l = localStorage.getItem(LANG_KEY); } catch (e) { }
    const nav = (navigator.language || "").toLowerCase().startsWith("ja") ? "ja" : "en";
    T.setLang(l || (state.rules || {}).lang || nav);
    const nav0 = nav;
    langPaint = () => { // 言語の選択肢を作り直す（フォルダの訳のプラグインを読んだ後・フォルダを替えた後にも呼ぶ）
      const codes = T.LANGS().map(([k]) => k); let want = null, changed = false; try { want = localStorage.getItem(LANG_KEY); } catch (e) { }
      if (!want) want = (state.rules || {}).lang || null; // ブラウザで選んでいなければ、施設の設定の言語（起動時と同じ優先順）
      if (!codes.includes(T.lang())) { T.setLang(codes.includes((state.rules || {}).lang) ? state.rules.lang : nav0); changed = true; } // いまの言語が無くなった（その言語のないフォルダへ替えた）
      else if (want && want !== T.lang() && codes.includes(want)) { T.setLang(want); changed = true; } // 選んでいた言語が、プラグインを読んで使えるようになった
      for (const id of ["#langSel", "#startLang"]) { const x = $(id); if (x) { x.innerHTML = opts(); x.value = T.lang(); } }
      if (changed) { renderAll(); A.repaintStartGate(); }
    };
    const opts = () => T.LANGS().map(([k, label]) => `<option value="${k}"${k === T.lang() ? " selected" : ""}>${label}</option>`).join("");
    // ヘッダーと開始画面の両方に言語の選択を置く（開始画面はヘッダーより前に出るので、そこで選べないと最初の画面が読めない）
    const change = async v => { // 共通の窓口を通す（計算中は断る・保存中は終わってから。同じ版の勤務表と説明資料が別の言語にならない）
      const r = await A.transition("lang", async () => {
        T.setLang(v); try { localStorage.setItem(LANG_KEY, v); } catch (e) { }
        A.readAll(); renderAll(); // 役割・勤務帯の表示名もその言語で読み直す
        A.repaintStartGate(); return true;
      });
      for (const id of ["#langSel", "#startLang"]) { const x = $(id); if (x) x.value = r === false ? T.lang() : v; } // 断られたら選択肢を元に戻す
    };
    for (const id of ["#langSel", "#startLang"]) { const x = $(id); if (!x) continue; x.innerHTML = opts(); x.addEventListener("change", () => change(x.value)); }
  }
  let langPaint = () => { }; // initLang が中身を入れる
  function renderLangs() { langPaint(); }
  function showTab(id) { const r = showTab0(id); T.applyI18n(); return r; }
  function showTab0(id) {
    const input = $("#input"), doctor = $("#doctorPane");
    if (input && doctor && !doctor.hidden && input.hidden !== (id !== "input")) {
      A.readAll(); A.resetDoctorSelection(); // 出る直前に未確定の欄を確保し、入るときは必ず選び直す。
    }
    const pane = id === "resultCal" ? "result" : id; /* 3-1 結果 と 3-2 医師別カレンダー は同じ #result の中の2画面 */ document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t.dataset.tab === id)); document.querySelectorAll(".pane").forEach(p => p.hidden = p.id !== pane); if (pane === "result") A.renderResult(id === "resultCal" ? "resCal" : "resMain"); if (id === "settings") A.renderSettings(); if (id === "input") { A.renderSettingsMonth(); A.renderDoctor(); A.renderFixed(); } }

  function init() {
    const saved = A.load();
    if (saved) Object.assign(state, saved); else { state.rules = JSON.parse(JSON.stringify(T.DEFAULT_RULES)); state.month = T.SAMPLE_MONTH ? JSON.parse(JSON.stringify(T.SAMPLE_MONTH)) : A.blankMonth(new Date().getFullYear(), new Date().getMonth() + 1); }
    if (!state.rules) state.rules = JSON.parse(JSON.stringify(T.DEFAULT_RULES));
    state.ui = state.ui || {}; A.resetDoctorSelection(); // 旧版の保存済み doctor は復元しない。
    A.ensureMonth(state.month); // 設定の欠損補完と月データの整形（保存データが古い版でも落ちない）
    window.addEventListener("unhandledrejection", ev => { const r = ev.reason; A.toast(T.t("処理に失敗しました: {err}", { err: (r && r.message || r) })); });
    initLang();
    // 起動時の描画が失敗しても、開始画面・タブ・ボタンの用意まで進める（保存されている状態は、読むだけで変えない）
    let drawError = null; A.bindSettingsMonth(); A.bindDoctor(); A.bindFixed(); A.bindSettings(); try { renderAll(); } catch (e) { drawError = e; }
    A.restoreFolder();
    window.addEventListener("beforeunload", ev => { if (A.isDirty() || A.hasPendingRulesJsonDraft?.() || A.hasPendingInputDrafts?.() || A.hasPendingSettingsDrafts?.()) { ev.preventDefault(); ev.returnValue = T.t("未保存の変更があります"); } });
    document.querySelectorAll(".tab").forEach(t => t.addEventListener("click", () => { A.readAll(); showTab(t.dataset.tab); }));
    document.querySelectorAll(".subnav .sub").forEach(b => b.addEventListener("click", () => {
      A.readAll();
      if ($("#doctorPane").hidden !== (b.dataset.sub !== "doctorPane")) A.resetDoctorSelection();
      document.querySelectorAll(".subnav .sub").forEach(x => x.classList.toggle("active", x === b));
      ["monthSettings", "doctorPane", "fixedPane"].forEach(id => $("#" + id).hidden = id !== b.dataset.sub);
      if (b.dataset.sub === "doctorPane") A.renderDoctor(); else if (b.dataset.sub === "fixedPane") A.renderFixed(); else A.renderSettingsMonth();
    }));
    $("#btnSolve").addEventListener("click", A.runSolve);
    $("#btnCancel").addEventListener("click", () => { if (A.highs && A.highs.terminate) { A.highs.terminate(); A.highs = null; } });
    $("#btnDocx").addEventListener("click", A.downloadDocx);
    $("#docLabel").addEventListener("change", async ev => {
      state.month.doc_label = ev.target.value; A.save();
      if (state.result && state.result.asg) { if (A.dirHandle) await A.saveToFolder(); /* 知らせは保存側（版の追加か、出さなかった理由）。ここで成功と言い切らない */ else A.toast(T.t("表題を「{label}」にしました。フォルダ接続中なら保存時にdocxと説明資料へ反映されます", { label: ev.target.value })); }
      else A.toast(T.t("表題を「{label}」にしました（計算後の保存で反映）", { label: ev.target.value }));
    });
    $("#btnReportHtml").addEventListener("click", A.downloadReportHtml);
    $("#btnSaveJson").addEventListener("click", A.downloadMonthJson);
    // ファイルの読込は、読み終わって状態に当てるところまで窓口の中で行う（読取中に計算が始まっても、当てる時点で守られる）
    $("#fileLoadJson").addEventListener("change", ev => { const f = ev.target.files[0]; ev.target.value = ""; A.transition("data", () => A.loadJsonFile(f)); });
    $("#fileFromPrev").addEventListener("change", ev => { const f = ev.target.files[0]; ev.target.value = ""; A.transition("data", () => A.createFromPrevFile(f)); });
    $("#btnNewMonth").addEventListener("click", () => A.transition("month", async () => {
      if (!(await A.saveBeforeSwitch())) return;
      if (!confirm(T.t("入力を空にして新しい月を作ります。よろしいですか"))) return;
      const y = prompt(T.t("年"), state.month.year); if (y == null) return;
      const mo = prompt(T.t("月"), (state.month.month % 12) + 1); if (mo == null) return;
      let month; try { T.requireMonth({ year: y, month: mo }); month = A.blankMonth(+y, +mo); } catch (e) { alert(e.message); return; }
      state.meta = null; state.base = null; state.month = month; state.result = null; state.ui.doctor = 0; A.clearUndo(); A.save(); renderAll(); showTab("input");
    }));
    $("#btnSample").addEventListener("click", () => A.transition("month", async () => { if (!T.SAMPLE_MONTH) return; if (!(await A.saveBeforeSwitch())) return; if (!confirm(T.t("サンプル（2026年11月）を読み込みます"))) return; state.rules = JSON.parse(JSON.stringify(T.DEFAULT_RULES)); state.meta = null; state.base = null; state.month = JSON.parse(JSON.stringify(T.SAMPLE_MONTH)); state.result = null; state.ui.doctor = 0; A.ensureMonth(state.month); A.clearUndo(); A.save(); renderAll(); showTab("input"); }));
    showTab("input");
    T.applyI18n();
    // 設定タブを描けない設定で起動したことを、1 回知らせる（設定タブの中にも同じ知らせが出ている）
    { const fail = A.settingsDrawFailure();
      if (fail) A.toast(T.t("設定に、設定タブで表示できない値があります（{err}）。月の入力はそのまま残っています。設定タブの「詳細（JSONで直接編集）」で直して「JSONを反映」を押してください", { err: fail.message }));
      else if (drawError) A.toast(T.t("処理に失敗しました: {err}", { err: drawError && drawError.message || drawError })); }
  }

  // デバッグ用（ブラウザのコンソールから状態を確認する。アプリの動作には使わない）
  T.init = init; T.fromPrevious = A.fromPrevious; T.getState = () => state; T._cur = () => JSON.stringify({ rules: state.rules, month: state.month, result: state.result }); T._sig = A.sig; T._find = A.findMonthData; T._reconcile = A.reconcileWithFolder; T._dirty = A.isDirty;
  document.addEventListener("DOMContentLoaded", init);

  Object.assign(A, { renderAll, showTab, renderLangs }); // 他のファイルから使う関数
})(globalThis.T = globalThis.T || {}, globalThis.T.app = globalThis.T.app || {});
