#!/bin/sh
# 当直表アプリのテスト一式。使い方: sh run_tests.sh [highs の npm パッケージのパス]
#   highs パッケージが無ければ scratch に npm i highs@1.15.2 で用意する（組み込みの wasm と同じ版）。
#   Python 版との突合（toban.py）は ../tools/.venv があるときだけ行う。
set -u
cd "$(dirname "$0")"
HP="${1:-}"
if [ -z "$HP" ]; then
  for c in "$HOME/.toban-test/node_modules/highs" ./node_modules/highs; do [ -d "$c" ] && HP="$c" && break; done
fi
if [ -z "$HP" ]; then
  mkdir -p "$HOME/.toban-test" && (cd "$HOME/.toban-test" && npm init -y >/dev/null 2>&1 && npm i highs@1.15.2 --silent) && HP="$HOME/.toban-test/node_modules/highs"
fi
echo "highs: $HP"
fail=0
run() { echo "== $1"; if ! node "$@" ; then fail=1; fi; }
PY=../tools/.venv/bin/python
echo "== 画面（src/app-*.js）の構文と相互参照"
for f in src/*.js; do node --check "$f" || fail=1; done
if [ -x "$PY" ]; then "$PY" build.py --check || fail=1; fi
# 未定義の変数（関数の中で外の変数を使っている、など。画面のコードは node の試験を通らないので、ここで拾う）。eslint 8 が ~/.toban-test にあるときだけ
ESL="$HOME/.toban-test/node_modules/.bin/eslint"
if [ -x "$ESL" ]; then
  echo "== 未定義の変数（eslint no-undef）"
  "$ESL" --no-eslintrc --env browser,es2022 --parser-options=ecmaVersion:2022 --rule '{"no-undef":"error"}' --global T,A,state,JSZip,Module src/*.js src/rules/*.js src/calendars/*.js ../plugin-example/*/*.js || fail=1
else echo "--  未定義の変数の検査は省略（cd ~/.toban-test && npm i eslint@8 で入れると走る）"; fi
# post64: a staff name that contains a list separator stays whole in the fixed grid (DOM substitute)
run test_fixed_grid_separator_names_node.js
# Reject JSON numeric overflow before lossy cloning at import boundaries
run test_json_nonfinite_import_dom_node.js
# post60: finite soft-cap settings (bundled HiGHS)
run test_soft_cap_finite_node.js
# post59: reject invalid shift-specific run limits before solving
run test_shift_run_max_validation_node.js "$HP"
run test_shift_run_max_history_dom_node.js
run test_golden_node.js "$HP"
run test_refine_node.js "$HP"
run test_timeout_objective_node.js "$HP"
run test_merge_node.js
# post58: regression candidates
run test_save_same_timestamp_node.js
run test_save_result_clock_skew_node.js
run test_result_calendar_language_node.js
# post57: person-key merge preservation and autosave
run test_merge_person_keys_node.js
run test_merge_person_keys_folder_node.js
run test_rules_json_commit_guard_node.js
# post57b: applying a retained JSON draft must not revert settings committed after the draft started
run test_rules_json_apply_guard_node.js
run test_rules_json_apply_guard_dom_node.js
run test_settings_draw_failure_recovery_dom_node.js
# post56: candidate regressions; see review package for execution scope
run test_rules_json_navigation_dom_node.js
run test_save_settings_draft_dom_node.js
run test_uncommitted_input_navigation_dom_node.js
run test_same_weekday_cap_validation_node.js "$HP"
# post55: static-authored candidates; local runtime validation required
run test_save_rules_json_draft_dom_node.js
run test_oc_shift_order_node.js "$HP"
run test_previous_oc_without_worker_node.js "$HP"
run test_month_name_refs_own_keys_dom_node.js
run test_report_period_state_node.js
# post54: static-authored candidates; local runtime validation required
run test_autosave_pending_dom_node.js
run test_days_off_fixed_composition_person_lint_node.js "$HP"
run test_person_day_own_keys_node.js
run test_report_postnight_note_node.js
# post53: static-authored candidates; local runtime validation required
run test_calendar_person_field_preservation_dom_node.js
run test_days_off_carry_person_lint_node.js "$HP"
run test_report_capacity_node.js
run test_merge_history_own_keys_node.js
# post52: static-authored regression sources; runtime validation required
run test_month_tag_identity_node.js
run test_calendar_avoid_date_dom_node.js
run test_composition_slack_bounds_node.js "$HP"
run test_days_off_overlap_lint_node.js "$HP"
# post51: authored regression sources; runtime validation is required
run test_merge_single_fixed_conflict_node.js
run test_inactive_day_fixed_dom_node.js
run test_pair_lint_semantics_node.js
run test_run_min_lint_bound_node.js
run test_merge_scalar_clear_node.js
run test_merge_paid_entry_node.js
run test_merge_person_day_tuple_node.js
run test_merge_person_day_false_node.js
run test_merge_shift_import_atomic_dom_node.js
# post50: static-authored candidates; execute in the local verification environment
run test_merge_rename_projection_dom_node.js
run test_plugin_noop_language_draft_dom_node.js
run test_report_next_fixed_names_node.js
run test_soft_shortfall_bounds_node.js "$HP"
run test_cath_multi_postnight_node.js
# post49: static-authored candidate regressions (local validation required)
run test_merge_new_identity_dom_node.js
run test_plugin_load_generation_node.js
run test_plugin_reload_draft_dom_node.js
run test_days_off_min_person_lint_node.js "$HP"
if [ -x "$PY" ]; then
  echo "== Python standby-role guards"
  "$PY" ../tools/test_standby_role_guard.py || fail=1
  run test_python_standby_roles_node.js "$PY"
else echo "-- Python standby-role guards skipped (venv unavailable)"; fi
run test_asg_boundary_authority_node.js
if [ -x "$PY" ]; then echo "== Python assignment boundary authority"; "$PY" ../tools/test_asg_boundary_authority.py || fail=1; else echo "-- Python assignment boundary authority skipped (venv unavailable)"; fi
run test_delimited_names_node.js "$HP"
# post64: a staff name that contains a list separator stays whole in the previous-month connection lists (DOM substitute)
run test_previous_connection_separator_names_node.js
run test_profile_export_node.js
run test_profile_export_collision_node.js
run test_profile_included_roster_dom_node.js
run test_profile_nested_config_dom_node.js
run test_rule_field_ownership_dom_node.js
run test_rule_absent_entries_dom_node.js
run test_profile_edge_preservation_dom_node.js
run test_roster_cleanup_collision_node.js "$HP"
run test_rule_text_preservation_dom_node.js "$HP"
run test_roster_qual_preservation_dom_node.js
run test_settings_import_node.js
run test_profile_shift_import_atomic_dom_node.js
run test_month_shift_import_atomic_dom_node.js
run test_list_settings_import_atomic_dom_node.js
run test_list_settings_merge_atomic_dom_node.js
run test_duplicate_roster_row_preservation_dom_node.js
run test_profile_alias_uniqueness_dom_node.js
run test_report_change_identity_node.js
run test_report_duty_state_node.js
run test_report_next_duty_scope_node.js
run test_report_boundary_penalty_consistency_node.js
run test_report_work_gap_scope_node.js
run test_report_holiday_assignments_node.js
if [ -x "$PY" ]; then echo "== Python work-gap report scope"; "$PY" ../tools/test_report_work_gap_scope.py || fail=1; else echo "-- Python work-gap report scope skipped (venv unavailable)"; fi
if [ -x "$PY" ]; then echo "== Python next-duty report scope"; "$PY" ../tools/test_report_next_duty_scope.py || fail=1; else echo "-- Python next-duty report scope skipped (venv unavailable)"; fi
run test_dayoff_raw_projection_dom_node.js
run test_weight_readback_preservation_dom_node.js
run test_staffing_summary_dom_node.js
run test_historical_name_guard_dom_node.js
run test_history_cleanup_dom_node.js
run test_role_edit_preservation_node.js
run test_role_metadata_preservation_node.js
run test_post47_role_identity_reservation_dom_node.js
run test_profile_day_flags_preservation_dom_node.js
run test_profile_list_projection_dom_node.js
run test_profile_text_preservation_dom_node.js
run test_name_order_preservation_dom_node.js
run test_settings_builder_preservation_dom_node.js "$HP"
run test_profile_staffing_shorthand_dom_node.js "$HP"
run test_profile_count_preservation_dom_node.js
run test_profile_minimum_preservation_dom_node.js
# post64: a blank shift minimum beside a written one is the fixed count (settings screen, model, summary; DOM substitute)
run test_partial_minimum_fixed_dom_node.js
# post65: a first-level day-type minimum keeps its meaning through the settings read-back (DOM substitute)
run test_daytype_minimum_readback_dom_node.js
run test_profile_null_ideal_preservation_dom_node.js
run test_profile_empty_ideal_preservation_dom_node.js
run test_profile_pending_input_dom_node.js
run test_oncall_standby_preservation_dom_node.js
run test_role_delete_preservation_node.js
run test_calendar_day_readback_node.js
run test_calendar_clear_confirmation_dom_node.js
run test_calendar_person_selection_dom_node.js
run test_calendar_boundary_count_node.js
run test_jp_holidays_node.js
run test_calendar_value_preservation_dom_node.js
run test_month_day_flag_preservation_dom_node.js
run test_previous_selection_preservation_node.js
run test_previous_date_preservation_dom_node.js
run test_fixed_condition_readback_node.js
run test_role_merge_preservation_node.js
run test_empty_roster_node.js
run test_undo_roster_order_node.js
run test_undo_reused_deleted_name_node.js
run test_undo_deleted_name_occurrences_node.js
run test_undo_profile_identity_node.js
run test_undo_month_node.js
run test_numeric_validation_node.js "$HP"
run test_fractional_targets_node.js "$HP" "$PY"
run test_previous_fixed_integrity_node.js
run test_save_node.js
run test_staffing_signature_node.js
run test_save_exists_node.js
run test_save_context_node.js
run test_save_peer_update_node.js
run test_save_local_input_node.js
run test_save_fallback_input_dom_node.js
run test_save_catalog_node.js
run test_save_catalog_dom_node.js
run test_save_failure_record_dom_node.js
run test_save_doc_failure_record_node.js
run test_start_note_dom_node.js
run test_month_source_freshness_dom_node.js
run test_import_previous_node.js
run test_import_previous_oc_conflict_node.js "$HP"
run test_editing_month_header_node.js
run test_header_layout_contract_dom_node.js
run test_import_previous_role_identity_node.js
run test_history_numeric_carry_node.js
run test_solve_guard_node.js
run test_worker_url_cleanup_node.js
run test_solve_input_snapshot_node.js "$HP"
run test_absent_assignment_node.js
run test_diagnose_node.js "$HP"
run test_diagnose_ui_node.js
run test_rule_diagnostic_rows_node.js "$HP"
run test_rule_diagnose_node.js "$HP"
run test_rule_diagnose_nonmonotone_node.js "$HP"
run test_rule_diagnostic_ui_node.js
run test_diagnostic_role_label_dom_node.js
echo "== 公開前点検のパス判定（tools/test_private_paths.py）"; python3 ../tools/test_private_paths.py || fail=1
echo "== 公開前点検のメタデータ判定（tools/test_prepublish_check.py）"; python3 ../tools/test_prepublish_check.py || fail=1
run test_report_rule_state_node.js "$HP"
run test_docx_node.js /tmp/toban_test.docx
run test_output_escape_node.js
run test_input_escape_node.js
run test_docx_abbrev_node.js
run test_docx_fixed_tags_node.js
run test_files_node.js
run test_dutydays_node.js "$HP"
run test_infer_node.js "$HP"
run test_prevconn_node.js "$HP"
run test_period_slots_node.js "$HP"
run test_period_charge_next_slot_node.js "$HP"
run test_oc_period_boundary_node.js "$HP"
run test_next_fixed_work_slots_node.js "$HP"
run test_fixed_oc_capacity_node.js "$HP"
run test_charge_day_split_node.js "$HP"
if [ -x "$PY" ]; then echo "== Python charge boundary regression"; "$PY" ../tools/test_charge_boundary.py || fail=1; else echo "-- Python charge boundary regression skipped (venv unavailable)"; fi
if [ -x "$PY" ]; then echo "== Python fixed charge candidate regression"; "$PY" ../tools/test_charge_fixed_candidate.py || fail=1; else echo "-- Python fixed charge candidate regression skipped (venv unavailable)"; fi
run test_lint_node.js "$HP"
run test_shift_eligible_node.js "$HP"
run test_composition_inactive_flag_dom_node.js "$HP"
run test_composition_day_selector_preservation_dom_node.js
run test_composition_day_projection_dom_node.js
run test_sequence_selector_preservation_dom_node.js
run test_pair_shift_preservation_dom_node.js
run test_rule_setting_preservation_node.js "$HP"
run test_rule_param_numeric_preservation_dom_node.js "$HP"
run test_custom_scalar_preservation_dom_node.js "$HP"
run test_custom_numeric_matrix_dom_node.js "$HP"
run test_fixed_slot_node.js "$HP"
if [ -x "$PY" ]; then
  run test_python_friday_night_off_node.js "$HP" "$PY"
  run test_python_saved_count_node.js "$HP" "$PY"
  echo "== Python saved count compatibility"
  "$PY" ../tools/test_saved_count_compat.py || fail=1
  echo "== Python unsupported rule compatibility guards"
  "$PY" ../tools/test_unsupported_rule_guards.py || fail=1
  run test_python_unsupported_rules_node.js "$PY"
  echo "== Python Friday minimum state contract"
  "$PY" ../tools/test_friday_night_off.py || fail=1
  "$PY" ../tools/test_arrhythmia_night_state.py || fail=1
else echo "--  Python Friday minimum checks skipped (../tools/.venv is unavailable)"; fi
run test_fixed_only_pairs_node.js "$HP"
run test_fixed_only_windows_node.js "$HP"
run test_fixed_only_caps_node.js "$HP"
run test_fixed_only_engagement_node.js "$HP"
if [ -x "$PY" ]; then
  run test_python_fixed_only_contract_node.js "$HP" "$PY"
  run test_python_previous_work_array_node.js "$HP" "$PY"
  echo "== Python previous-month worker array contract"
  "$PY" ../tools/test_previous_work_array.py || fail=1
  run test_python_same_weekday_cap_node.js "$HP" "$PY"
  run test_python_period_charge_off_node.js "$HP" "$PY"
  echo "== Python disabled period charge contract"
  "$PY" ../tools/test_period_charge_off.py || fail=1
  echo "== Python same-weekday cap contract"
  "$PY" ../tools/test_same_weekday_cap.py || fail=1
  echo "== Python supported fixed-only contract"
  "$PY" ../tools/test_fixed_only_contract.py || fail=1
else echo "--  Python fixed-only contract checks skipped (../tools/.venv is unavailable)"; fi
if [ -x "$PY" ]; then echo "== Python next OC boundary report"; "$PY" ../tools/test_report_next_oc_boundary.py || fail=1; else echo "-- Python next OC boundary report skipped (venv unavailable)"; fi
if [ -x "$PY" ]; then echo "== Python previous OC without worker regression"; "$PY" ../tools/test_previous_oc_without_worker.py || fail=1; else echo "-- Python previous OC without worker regression skipped (venv unavailable)"; fi
run test_fixed_input_preservation_node.js "$HP"
if [ -x "$PY" ]; then
  run test_python_oncall_off_node.js "$HP" "$PY"
  echo "== Python oncall-state contract"
  "$PY" ../tools/test_oncall_off.py || fail=1
else echo "--  Python oncall-state checks skipped (../tools/.venv is unavailable)"; fi
run test_avoid_reference_node.js "$HP"
run test_reserve_permission_node.js "$HP"
run test_reserve_lint_node.js "$HP"
run test_reserve_targets_node.js
run test_fixed_only_lint_node.js "$HP"
run test_fixed_work_candidate_lint_node.js "$HP"
run test_fixed_only_busy_supply_node.js "$HP"
run test_fixed_only_targets_node.js "$HP"
run test_variable_capacity_node.js "$HP"
run test_partial_minimum_solver_node.js "$HP"
# post65: the same read-back down to the solver (DOM substitute, real HiGHS)
run test_daytype_minimum_readback_solver_dom_node.js "$HP"
run test_optional_slot_lint_node.js "$HP"
run test_count_limits_node.js "$HP"
if [ -x "$PY" ]; then
  run test_python_quota_candidate_scope_node.js "$HP" "$PY"
  echo "== Python normalized quota report"
  "$PY" ../tools/test_report_normalized_quota.py || fail=1
  echo "== Python incomplete assignment report regression"
  "$PY" ../tools/test_report_missing_work.py || fail=1
  echo "== Python solve output directory regression"
  "$PY" ../tools/test_solve_output_dir.py || fail=1
  echo "== Python quota candidate scope"
  "$PY" ../tools/test_quota_candidate_scope.py || fail=1
else echo "--  Python quota candidate checks skipped (../tools/.venv is unavailable)"; fi
run test_count_limits_edges_node.js "$PY"
run test_days_off_numeric_preservation_dom_node.js "$HP"
run test_roster_share_preservation_dom_node.js "$HP"
run test_roster_quota_preservation_dom_node.js
run test_month_count_limits_dom_node.js
run test_month_history_readback_dom_node.js
run test_month_text_preservation_dom_node.js
run test_month_day_list_preservation_dom_node.js
run test_weekend_wish_ownership_dom_node.js
run test_dayoff_weekday_node.js "$HP"
run test_dayoff_work_node.js "$HP"
run test_dayoff_work_edges_node.js "$HP"
run test_dayoff_work_settings_node.js "$PY"
run test_dayoff_fixed_node.js "$HP"
run test_penalty_node.js "$HP"
run test_brute_node.js "$HP"
run test_spec_examples_node.js
run test_oc_matrix_node.js "$HP"
run test_plugins_off_preservation_dom_node.js
run test_plugins_node.js "$HP"
run ../plugin-example/test_local_data_node.js
# 実ブラウザの通し試験（Playwright + インストール済みの Chrome）。組み立てた HTML を一時ファイルに作って使う。Playwright か Chrome が無ければ試験の側が省略と表示する
if [ -x "$PY" ]; then
  E2E_HTML=$(mktemp -d)/toban_e2e.html
  if "$PY" build.py --out "$E2E_HTML" >/dev/null 2>&1; then run test_browser_e2e.js "$E2E_HTML"; run test_reserve_ui_browser.js "$E2E_HTML"; else echo "FAIL 通し試験用の組み立てに失敗"; fail=1; fi
  rm -f "$E2E_HTML"
else echo "--  実ブラウザの通し試験は省略（../tools/.venv が無いので組み立てられない）"; fi
PY=../tools/.venv/bin/python
PYSKIP=""
if [ -x "$PY" ] && [ -f ../tools/toban.py ]; then
  echo "== Python 版との突合（同じ規則 data/rules.json、曜日パターン形式 data/202611.json）"
  TMP=$(mktemp -d)
  if cp data/202611.json "$TMP/202611.json" && (cd ../tools && "$PY" toban.py solve "$TMP/202611.json" --rules "$(pwd)/../webapp/data/rules.json" --time 60 | grep "状態"); then
    run test_node.js "$TMP/202611_py_assignment.json" "$HP" 60
  else echo "FAIL Python 版の実行に失敗（突合できない）"; fail=1; fi
else echo "警告: Python 版との突合を省略（../tools/.venv か ../tools/toban.py が無い）"; PYSKIP=1; fi
# post60: keep explicit empty shift-run limits in persistence signatures
run test_shift_run_signature_node.js
run test_shift_run_signature_dom_node.js
[ "$fail" = 0 ] && echo "ALL OK${PYSKIP:+（Python 突合は省略）}" || { echo "FAILED"; exit 1; }
