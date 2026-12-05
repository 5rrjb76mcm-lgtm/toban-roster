# 規則の部品化（ルールモジュール）の設計

- 状態（2026-09-22 時点の記録。以後の登録の形は §4 以降が正。2026-09-25 に出発点の科だけが使う 4 部品（カテ室の必要人数・副担当担当の平日夜勤回避・休日の役割の組合せ 2 件）を本体から外し、その施設のプラグイン（非公開）へ移した。見本データと試験はその規則を使わない）: 段階 0〜4 まで実装済み。`src/rules/` に 35 部品（2026-09-25 時点）。規則の一覧（`RULE_DEFS`）のうち部品でないのはオンコール（`oncall`）だけで、これは本体に残す（第 3 節）。名簿の欄（`columns`）・説明資料の第 9 節（`report`）・規則ごとの入力チェック（`lint`）・設定欄のボタン（`ui.acts`）も部品が持つ。本体に残るものは第 8.1 節。
- 対象: `webapp/src` の規則（`RULE_DEFS` の規則（2026-09-25 時点で 35＋オンコール））を、1 規則 1 部品にまとめる作り替え。
- この文書は `generalization-policy.md` §6.2 のモジュール登録の素案（`T.modules.register`）を置き換える。素案は減点の数え直し（`penalty`）、規則の 3 状態（必須／減点／なし）、作成モードより前に書いたもので、いまの実装と合わない。

## 1. なぜ部品にするか（全員向け）

いまの規則は、1 つの規則が平均して 4〜6 か所に分かれている。

| 場所 | 中身 |
| --- | --- |
| `model.js` | 規則の一覧（`RULE_DEFS`）、値の読み取り、規則の要約の文（`rulesSummary` の分岐） |
| `solver.js` | 整数計画の制約と目的関数の項 |
| `check.js` | 必須条件の検算（`check`）、減点の数え直し（`penalty`）、入力チェック（`lint`） |
| `app-settings.js` | 規則ごとの設定欄（`ruleParams`）とその読み取り、名簿の欄 |
| `messages.js`、`lang/*.json` | 違反・入力チェックの文面、画面の文言の訳 |
| `app-solve.js` | 解なしの診断のときの直し方（規則ごとの分岐） |

規則を 1 つ足すたびに、これを全部揃えて直す。直し漏れは静かに起きる（2026-09-21 の 2 連休の式の誤りは、減点の突き合わせを入れて初めて見つかった）。

部品にすると、1 つの規則が 1 つのファイルにまとまり、登録の関数が「解く側・検算・減点が揃っていること」を強制する。登録された部品は、減点の突き合わせと総当たりの試験に自動で乗る。

## 2. 変えないこと（原則）

1. **二重実装は崩さない。** 1 つの式から解く側と検算の両方を自動で作ると、式の誤りが両方に同じ形で入り、突き合わせで見つからなくなる。部品は、解く側（`solve`）・検算（`check`）・減点の数え直し（`penalty`）を**別々に書く**。共通にするのは「必須／減点／なし」の分岐などの仕掛けだけで、規則の中身（何を数え、何と比べるか）は 3 回書く。
2. **検算は解く側を見ない。** `check` と `penalty` は、割当（`Asg`）と `Problem` だけを受け取る。LP の変数や式は渡さない。
3. **単一の HTML で配る。** 本体の部品は `build.py` が組み立て時に取り込む。施設の部品は保存フォルダの `plugins/` から実行時に読む（接続済みのフォルダなので `file://` の制限に当たらない。第 8 節）か、`--plugins` で焼き込む（`file://` で動かない、個人情報を扱う画面で他人のコードを動かすことになる）。
4. **設定と保存データの形は変えない。** 部品にしても `rules.json` と月データのキーは同じ。部品化は内部の作り替えで、利用者から見える変化は無い。
5. **Python 版は凍結のまま。** 部品化の対象外。Python 版は知らない規則を使う設定で止まる（いまと同じ）。

## 3. 本体に残すもの・部品にするもの

| 本体（部品にしない） | 部品にする |
| --- | --- |
| 暦・枠の組み立て（1 日の区分、計算で決める日、1 枠の人数の下限・上限） | `RULE_DEFS` にある規則すべて（人数の理想値 `count_target` も部品） |
| 勤務・待機の変数、1 枠の人数の制約、待機の構成（オンコールの人数の表） | |
| 不可・有給・固定指定・前月末の接続 | |
| 避けたい日の参照解、既存案からの変更（`base`）、採点（`pin`）、試験用の崩し（`jitter`） | |
| 検算の枠の充足・不可・固定との不一致・固定指定による許容の分類 | |

オンコール（`oncall`）は規則の一覧にあるが、**本体に残す**（段階 3 で決めた）。待機の変数・待機の人数の表・「オンコールを使わない施設では待機を置かない」の検算は枠の組み立てそのもので、
部品にすると規則を「なし」にしたとき（部品は呼ばれない）に構造の検算が抜ける。設定欄（待機の人数の表）は作成モードの手順 4 が `ruleParams` 経由で出す。減点 `missing_young_oc` も本体。

## 4. 登録の関数

```js
T.rules.register({
  // --- 一覧に出る情報（いまの RULE_DEFS の 1 行） ---
  id: "same_weekday_cap",          // 規則の識別子。rules.rule_states のキー
  api: 1,                          // T.RULE_API と一致しなければ登録を拒否
  order: 540,                      // 解く側・検算・減点で呼ぶ順（第 6.3 節）
  group: "combo",                  // 規則の表の区分（T.RULE_GROUPS）
  label: "同じ曜日の勤務の上限",     // 日本語の原文。訳は lang/<言語>.json の ui
  states: ["hard", "soft", "off"], def: "soft",
  weight: "same_weekday_excess", w0: 15,   // 減点の重みのキーと既定値
  sub: [],                         // この規則の中で使うほかの重み
  w0sub: { young_oc_split: 4 },    // sub の重みの既定値（プラグインの規則は同梱の重みの表に無いので、ここで持つ）
  relax: "same_weekday",           // 旧来の診断グループのキー。ctx.limit の必須行は、これがなくても rule:<id> で診断できる
  needs: [],                       // 先に動いている必要がある部品（第 5.3 節の「提供する事実」）
  lookback(rules) { return 4; },   // 前月末から取り込む必要がある日数（連続の規則など。省略可。本体は有効な規則の最大を採る）
  overlaps: [],                    // 同じことを扱う規則の id。両方とも使われていると、設定画面と入力チェック（LINT_RULE_OVERLAP）で注意が出る
  overlapsNote: "",                // 規則の一覧に添える注意の文（本体の設定と数え方が違うときなど。日本語。訳は lang/<言語>.json の ui）
  normalize(R) {},                 // 設定を読み込んだとき（fillDefaultRules）に呼ばれる。独自データ（R.local_<施設>）の既定値の補完と旧形式からの移行。複製に対して呼ばれ、成功したときだけ採用。入力チェックは計算・出力の前にその設定・月の複製で再検証し、失敗なら LINT_PLUGIN_HOOK で止める。何度呼んでも同じ結果に（省略可）
  normalizeMonth(m, R) {},         // 月データを読み込んだとき（normalizeMonth）に呼ばれる。月の独自データ（m.local_<施設>）の補完と移行（省略可）。R は読むだけの複製（書き換えても設定には反映されない）
  rename(R, m, oldName, newName) {}, // 名簿で氏名を変えたときに呼ばれる。名簿の欄（columns の rename）以外に持つ人ごとのデータを追随させる。複製に対して呼ばれ、失敗すると改名そのものが取り消される（省略可）
  share(R) {},                     // 共有用のプロファイル（名簿を含めない書き出し）を作るときに呼ばれる。R は書き出す複製。本体は名簿を役割と目安だけにし、氏名をキーにした項目と name が氏名の要素を落とすが、名簿の外にほかの形で個人の記録を持つならここで自分の項目から除く（省略可）
  refDeclarers(P, prm) { return []; }, // 参照解方式の対象者（氏名の配列）。本人の申告を無視した計算での回数を基準回数にして、申告で負担が減らないようにする規則が返す。本体の solveWithAvoidRef は、動いている規則が返した人を避けたい日の申告者と合わせて 2 段階で解き、参照解の回数を ctx.opts.avoidRef に渡す。参照解を作るとき（ctx.opts.ignoreAvoid）は、その規則の solve / penalty は何もしないこと（例: dayoff_work_cap。省略可）

  // --- 値 ---
  params: [                        // 簡単な値は宣言だけで設定欄と読み取りが自動で作られる
    { key: "max_same_weekday_shifts", type: "int", min: 1, label: "同じ曜日の勤務は月 {v} 回まで", blank: "上限なし" },
  ],
  read(P, rules) { return { max: rules.max_same_weekday_shifts }; },  // Problem を作るときに 1 回。結果は P.prm[id]

  // --- 3 つの実装（別々に書く） ---
  solve(ctx, prm) { },             // 第 5.1 節
  check(ctx, prm) { },             // 第 5.2 節（必須のときの違反）
  penalty(ctx, prm) { },           // 第 5.2 節（減点のときの点。必須でも固定指定が絡む分）

  // --- 画面・文面（無ければ省略） ---
  ui: { render(R, h) {}, read(R, el) {},   // params で書けない表（構成の表など）
        acts: { compAdd: "構成の条件を追加" }, act(R, act, btn) {} },  // 表のボタン（data-act）。acts は戻る操作の名前、act が値を書き換える
        // month: { render(R, m) {}, read(m, box) {} } を足すと、月別条件タブにこの規則の欄が出る（月ごとの値。plugin-example/README.md 0c）
  columns: [],                     // 名簿に足す欄（第 5.4 節）
  uses: ["quals"],                 // ほかの規則が名簿に足す欄（key）をこの規則も使う。持ち主の規則が「なし」でも、この規則が有効なら欄が出る（例: プラグインが本体の「資格」の欄を使う）
  summary(P, prm, t) { return t("月 {n} 回まで", { n: prm.max }); },  // 規則の要約（説明資料の第 0 節）
  report(ctx, prm) { },            // 説明資料の第 9 節（調整目標の達成状況）の行。ctx.line(文) で積む（第 5.6 節）
  reportAlways: false,             // true なら規則を「なし」にしていても report を呼ぶ（情報として出す行）
  lint(ctx, prm) { },              // 入力チェック（この規則に関わる矛盾。ctx.push で積む。第 5.7 節）
  explainSlot(ctx, prm) { return []; }, // 任意の純粋な説明フック。候補の実勤務を妨げる、入力から証明できる事実だけを返す（第 5.1 節）
  diagnoseHint: "月の設定 → …",     // 解なしの診断でこの規則を外すと解けたときの直し方
  messages: {                      // 違反・入力チェックの文面（英語が原文）。登録時に T.MSG に足す
    SAME_WEEKDAY_OVER: { en: "…", ja: "…" },
  },

  // --- 試験 ---
  fixtures: [                      // 減点の突き合わせ・総当たりが自動で使う設定（第 5.5 節）
    { label: "同じ曜日を減点、重み 1", base: "cardiology", states: { same_weekday_cap: "soft" }, unitWeights: true },
  ],
  python: false,                   // Python 版が実装しているか（false なら toban.py は止まる）
});
```

- `T.RULE_DEFS` は登録された部品の一覧（`T.rules.defs`）。`model.js` の一覧（`RULE_DEFS_INLINE`）が先に全規則を登録し、`rules/*.js` がその上に実装を重ねる。
  同じ id を登録し直すと、控え（`{id, group}`）の上に実装を重ねるときは足し、実装の上に実装を重ねるとき（プラグインの読み直し）は入れ替える（新しい定義に無い関数やフックは残らない。オブジェクトの参照は保つ）。
  部品に移した規則は、`model.js` の一覧では `{ id, group }` だけの控えにする（一覧での位置＝設定タブの表の並びを決める）。`T.ruleState`・`P.state`・`P.softW` はそのまま使える。
- `T.rules.isOn(P, id)` は、その規則と `needs` の先（間接の依存先も）が有効で、実際に実行されるかを返す。未登録の id は false。別の規則に減点などの処理を任せるときは、状態だけを見る `P.state(id)` ではなくこちらを使う。
- **2 つの順がある。** 設定タブの表の並びは `model.js` の一覧の位置、解く側・検算で呼ぶ順は `order`（第 6.3 節）。別のものなので混ぜない。
- `id` の接頭辞: 本体の部品は無印（いまの id のまま）。施設固有の部品は `local.<施設 id>.<名前>`（第 8 節）。
- `api` は部品と本体の約束の版。`ctx` の形や登録の引数を非互換に変えたときに上げる。

### 4.1 Shared-profile privacy boundary

`profileForExport(false)` works on a clone and removes roster attributes other than role and quota/share. Personal name-keyed entries are removed, exact name values are replaced with placeholders, and personal `{name, ...}` array records are removed. Registered roster columns are inspected even when their rule is off or the column is hidden; their empty `begin`/`end` contract identifies personal entries, including former staff. Column conversion failures, missing plug-ins, and failed `share` hooks block the export without changing the live rules.

The exporter distinguishes known schema locations from personal data. Core profile/role/shift/position keys, role references, registered weights/rule states, and built-in setting fields retain their configuration meaning even when a staff name is `night`, `I`, `work`, or `target_deviation`. This is a bounded schema in `app-settings.js`, not an exemption for an entire object or for matching words elsewhere. Scalar/count shapes are checked again after `share`; the original structural string values are recorded before hooks run so a hook cannot hide a newly injected name behind an identifier field.

Unknown children, including children of `profile`, remain opaque. Ordinary name keys/values and personal records still receive conservative cleanup. A name that also denotes a structural token is ambiguous in an opaque key or value (including an unknown array). The exporter leaves that occurrence for `share(R)` to remove, then refuses the export if it remains rather than silently corrupting unknown configuration. Known personal arrays and entries proven personal by a column's empty read can still be anonymized. A structural array row containing a personal `name` record is also refused unless `share` removes it; keeping the row and merely renaming its `name` would leak the associated private fields. Unchanged plug-in data is never inferred to be public from the column contract.

Labels and free text are not structural exemptions: exact names are anonymized, and embedded names produce the existing confirmation warning. Arbitrary profile/calendar/template/plug-in identifiers are preserved but still scanned for names. Day-flag IDs retain both accepted spellings (`"id"` and `{id, label}`), and composition's `flag:<id>` references retain their scope; names in these identifiers still produce a warning. Qualification selectors (`composition.qual`, `composition.not_qual`, and `run_length.exempt_qual`) likewise retain their exact strings and delimiter syntax, with the same name warning. A declared role ID is exempt only when the whole identifier equals the staff name; embedded names still warn. Other opaque personal formats require the plug-in's `share` hook, including records for former staff that are not owned by a roster column. Included-roster export remains the lossless, private handover path and does not perform these privacy transformations. The profile builder preserves unknown calendar, role and shift fields during ordinary readback, including the readback before export. Role metadata follows the original role through an identifier change, and shift metadata is matched by shift ID. Unedited closure rows are kept as stored; an explicit closure edit retains fields from a uniquely matching month and never restores removed months. These preserved fields still pass through the shared-profile privacy rules above.

## 5. 共通の道具

### 5.1 解く側の道具 `SolveCtx`

`solve(ctx, prm)` が受け取る。いまの `buildLP` の局所変数を名前付きで渡すもの。

| 名前 | 中身 | いまの実装 |
| --- | --- | --- |
| `P`, `lp`, `LP`, `E`, `W` | 問題、LP、式の組み立て、重み | 同名 |
| `names`, `slots`, `key(s)`, `has(s)` | 当番に入る人、枠、枠のキー、その枠があるか（前月末を含む） | 同名 |
| `work(s, n)`, `oc(s, n)` | 当月の勤務・待機の変数（無い枠は 0） | `work[key+"|"+n]` |
| `Wv(s, n)`, `Ov(s, n)`, `Ev(s, n)` | 前月末は定数、当月は変数の勤務・待機・どちらか | 同名 |
| `total(n)` | 当月の勤務回数の式 | `total[n]` |
| `workday(d, n)` | その日の勤務の枠数の式（前月末を含む） | `workday` |
| `y(d, n)` | その日に勤務したか（0/1。要るときだけ作る） | `yOf` |
| `busy(d, n)` | 休みでない日か（明けを休みに数えない施設では明けも） | `busyOf` |
| `roleSum(s, ref)` | 枠の勤務者のうち、規則での役目が `ref` の人数の式 | `isI` / `isA` / `isY` |
| `fractionalCountDeviation(n, target, prefix, shortfall=false)` | 整数の勤務回数と小数目標との差の式。`shortfall=true` は不足だけ。制約は整数境界で、端数は目的関数の係数と定数に置く | `quota_target` / `avoid_days` |
| `fixedWorkAt(s, n)`, `fixedOcAt(s, n)` | その**実在する枠・種類**が固定入力／月境界の定数で確定しているか。勤務と OC は別 | 固定入力の事実 |
| `fixedWorkDay(d, n)` | その日に実在する実勤務が固定／定数で 1 件以上あるか | 固定入力の事実 |
| `fixedEngAt(s, n)` | 勤務か OC の関与が固定／定数で必須か。期間責任者の固定は最初の実在枠の関与だけを保証 | 固定入力の事実 |
| `fixedInvolved(days, n)` | 旧 API。いずれかの日に勤務固定があるかという参考情報のみ。**制約を緩める証明には使わない** | 互換性のため保持 |
| `firstPrev` | 前月末の接続の最初の日（0 以下） | `firstPrev` |
| `relaxed(key)` | 診断でその規則を外しているか | `relax.has` |
| `provide(name, value)`, `use(name)` | 部品どうしの事実の受け渡し（第 5.3 節） | 無し（新設） |

**3 状態の仕掛け** `ctx.limit` … いまの `pairBy`・`le1`・「減点なら補助変数」の繰り返しを 1 つにする。

```js
// expr（式）sense rhs を、規則 id の状態に従って入れる
//   必須: 制約。fixed が真なら、その行の違反が固定入力だけで不可避と部品が証明したことを表す
//         fixedExcess（省略時 1）までだけ許し、重み fixed_conflict で数える
//   減点: 超過分の補助変数を作り、P.softW(id) を掛けて目的関数へ
//   なし: 何もしない
ctx.limit(id, expr, "<=", rhs, { fixed: false, fixedExcess: 0, ub: 10 });
```

規則の中身（何の式を何と比べるか）は部品が書き、状態による分岐は `limit` が受け持つ。

**固定例外の契約（API 1 の安全性修正）**: `fixed` は「関係する日に固定がある」という意味ではない。未固定の変数を自由に選んでも、その**行**が固定入力だけで破られる場合だけ真にする。
- 同日 2 枠は日勤と夜勤の両方が固定。2 点の禁止は両端が固定／前月の定数／実在する翌月 1 日の固定。片側だけなら未固定の側に禁止を適用する。
- 正の勤務日数・勤務帯回数の上限は、対象の有効な固定回数だけで上限を超えるかを調べる。`fixedExcess: Math.max(0, fixedCount - cap)` とし、固定が上限を超えていても裁量で回数を追加できない。例: 上限 1、固定 3 なら最大 3（許容超過 2）。
- `fixedExcess` は 0 以上の整数（`limit` の超過用補助変数は整数）。省略時の 1 は、違反量が最大 1 の論理行向け。`ub` は減点状態の補助変数の上限で、必須状態の許容量ではない。
- 勤務の制約に OC 固定を使わない。`fixedEngAt` は勤務か OC のどちらかを保証するだけで、それぞれの種類を固定しない。存在しない勤務帯の保存入力は例外を作らない。
- 負の項・否定条件・下限は別の証明が必要。`x - y <= 0` で `x=1` だけ固定されていても、未固定の `y=1` で満たせるため例外ではない。「勤務開始かつその前日は休み」などは否定リテラルも確定して初めて証明になる。単に未固定をすべて 0 とした値を使わない。
- `soft` の減点量と `off` はこの例外予算で切らない。規則固有の対象外の役割・資格も変えない。
- 解く側の当月の事実は、診断で解除した固定等式を含めない。前月の値はそれを式に含めたときの定数。翌月固定の解除時は翌月の固定事実も外し、境界接続を扱う規則は対応する行を省く。

旧 `fixedInvolved` や「どちらかが固定」を使う施設部品は上の証明へ移行する。同じ `api: 1` で読み込めるが、旧式の無制限な固定緩和には戻らない。必須の複数単位の超過を許す部品には明示的な `fixedExcess` が必要。

#### Diagnostic row contract (API 1, additive)

`ctx.limit` accepts optional scope metadata in its existing options argument:

```js
ctx.limit("local:example:cap", expression, "<=", cap, {
  days: [5, 6],                    // integer days, including previous/next boundary days when relevant
  slot: [5, "day"],               // one exact slot, or omit
  slots: [[5, "day"], [6, "day"]], // a multi-slot row, or omit
  names: [name],                   // people affected by this row, or omit
});
```

Use the narrowest accurate scope. A same-shift run window declares all its slots; a run across any shift declares its days; a monthly per-person bound may declare only its name. Scope means “rows involving this date, slot, or person,” not “remove just that assignment from an expression.” A slot present in several overlapping windows selects every declared window containing it. Scope is optional: an old plug-in using `ctx.limit` without metadata still supports a whole-rule test.

`T.buildLP(P, { diagnosticRows: rows })` appends one record for each active hard `ctx.limit` call:

```js
{ id, key, days: [], slot: null, slots: [], names: [] }
```

`key` is the canonical whole-rule key. Arrays are copied, deduplicated, and normalized; `slots` includes `slot`, and `days` includes days from declared slots. Soft/off rows are not appended. Collection alone changes neither the ordinary LP text nor its objective. This is metadata for declared rule rows, not an IIS or a proof of irreducible conflict. A constant true row may be removed by the LP builder after it is declared. A hard row with an unavoidable fixed allowance is still included. Diagnostics cannot infer semantics or a complete explanation for constraints written directly with `lp.add`.

Always construct relaxation keys with `T.rules.relaxKey(id, scope = {})`:

- `relaxKey(id)` → `rule:<encoded-id>`
- `relaxKey(id, {day: 5})` → `rule:<encoded-id>:day:5`
- `relaxKey(id, {slot: [5, "day"]})` → `rule:<encoded-id>:slot:5:day`
- `relaxKey(id, {name})` → `rule:<encoded-id>:name:<encoded-name>`

IDs, names and shift identifiers use `encodeURIComponent`; do not split raw IDs or names on colons, and do not concatenate unencoded user values. For example, `local:example:cap` becomes `local%3Aexample%3Acap`. Supply at most one scope selector. Matching compares keys constructed from the known ID and declared metadata; encoded-looking names and IDs remain distinct from their decoded forms.

Passing these keys through `opts.relax` skips matching **hard limit rows only**. Soft penalties remain unchanged. The solve hook always runs, so helper-variable definitions, structural constraints, and facts produced with `lp.add`/`provide` remain intact. Direct-only plug-ins need explicit migration to `ctx.limit` to participate in generic rule-row diagnostics; do not skip their whole solve hook or invent private criteria. Existing `def.relax` group keys retain their legacy behavior and are separate from this row contract. The diagnostic caller should distinguish tested rows, untested rows, and unsupported coverage rather than interpret missing coverage as feasibility.

#### Optional pure candidate explanation

`T.rules.explainSlot(P, [day, kind], name, opts = {})` calls `def.explainSlot(ctx, prm)` only for active hard rules. The hook receives `{P, slot, name, opts, firstPrev, relaxed, fixedWorkAt, fixedOcAt, fixedWorkDay, fixedEngAt}`; it receives no LP and must not mutate the problem, inputs, or assignment. Return an array of evidence records or `[]`:

```js
{ code: "LOCAL_EXPLANATION", args: {who: name}, days: [5],
  slot: [5, "day"], names: [name], evidence: { /* rule-owned proof facts */ } }
```

Declare English and Japanese messages as usual. The public helper adds the rule `id`, canonical `key`, and normalized scope; it omits records for relaxed rows. This optional hook explains a proposed **work** assignment, not an on-call assignment. An empty result means no proof was supplied, not that the candidate is feasible. Plug-ins must own their criteria and evidence; the core must not guess facility-specific meanings.

The built-in `shift_run_max` hook reports a window only when all other `K` shifts in a `K+1` window are actual fixed work or valid boundary constants. A nearby fixed shift or a tentative assignment alone is insufficient. A fully fixed window is already covered by the fixed-input allowance, so it is not reported as an exclusion. Missing shifts, fixed-only exemptions, and released next-month connections are respected. `fixed_only` explains a candidate lacking the explicit work fixation required by that rule. These hooks are partial static evidence, not an exhaustive list of exclusions and not a proof that any reported rule is the sole infeasibility cause.


Optional explanation failures do not invalidate already verified diagnostic alternatives. The diagnostic passes an `errors` array to `T.rules.explainSlot`; each failed hook is recorded as `{ruleId,error}` while other hooks continue. A hook must return an array of records with a message `code` and a nonempty concrete `evidence` object. Invalid records are not treated as exclusions. Direct API calls without an error collector throw for developer visibility.


### 5.2 検算の道具 `CheckCtx`

`check(ctx, prm)` と `penalty(ctx, prm)` が受け取る。**LP には触れない。**

| 名前 | 中身 | いまの実装 |
| --- | --- | --- |
| `P`, `A`, `names`, `N`, `lab(d)`, `slab(s)` | 問題、割当、当番に入る人、月の日数、日付と枠の表示 | 同名 |
| `worked(n, s)`, `onCall(n, s)`, `engaged(n, s)` | その枠で勤務・待機・どちらかをしたか（前月末を含む） | `A.worked` など |
| `workday(n, d)`, `y(n, d)`, `busy(n, d)` | 勤務の枠数、勤務したか、休みでない日か | `workday` / `yOf` / `busyOf` |
| `runs(n)` | 勤務した日の並び（前月末から翌月 1 日まで） | `runsOf` |
| `offDays(n)` | 休みの日（明けの扱いを含む） | `offOf` |
| `roleCount(s, ref)` | 枠の勤務者のうち役目が `ref` の人数 | `isRoleAt` |
| `viol(code, args, days, names, fixed?)` | 必須条件の違反を 1 件積む。`fixed === true` は固定入力だけによる不可避性の証明。省略時は必須違反 V。`days`・`names` の固定への接触から W を推定しない | `viol` |
| `add(weightKey, w, x)` | 減点を積む（`penalty` のとき） | `add` |
| `limit(id, value, sense, rhs, {fixed, fixedExcess, code, args, days, names})` | 解く側と同じ不可避性の証明と予算。`check` は超過が予算内なら W、予算を超えたら V。`penalty` は必須なら予算までを fixed_conflict、減点なら全超過を数える | 共通 |
| `fixedWorkAt`, `fixedOcAt`, `fixedWorkDay`, `fixedEngAt` | §5.1 と同じ固定入力の事実（診断による解除なし） | 共通 |
| `provide` / `use` | 事実の受け渡し | 新設 |
| `unN(n, d)`, `unO(n, d)` | 夜間の不可、日中の不可（`"allday"` / 半日） | `lint` 向け |
| `canWork(n, s)` | 名簿の配置設定・予備の月許可・固定配置専用（規則 `fixed_only` が必須のとき）・不可・日中の業務（規則 `duty_conflicts` を使うときだけ）を見て、その枠の実勤務に入れるか。同じ実在勤務枠の固定は不可・日中業務より優先するが、候補外の人は許さない。OCの候補判定や、他の必須規則も含めた配置可能性の証明には使わない | `lint` 向け（`canWork`） |
| `fixedWork()` | 固定指定した勤務の日（人 → 日の並び。名簿の人で枠がある分だけ） | `lint` 向け |
| `push(code, args, hintArgs)` | 入力チェックの指摘を積む（`lint` のとき）。直し方は `messages` の `<code>_HINT` | `push` |

`SolveCtx.limit` と `CheckCtx.limit` は同じ引数の並びにする。部品を読むと、解く側と検算が同じことを言っているかが目で比べられる。ただし中身（式の組み立てと数の計算）は別々に書く（原則 1）。

「固定したときだけ配置」の人は、`fixed_only` 規則の状態によらず勤務回数の目安・目標の対象外。勤務容量の診断では、有効な当月の実勤務固定を F 件として、必須なら F 件、なしなら F 件以上の配置が可能と扱う。予備の役割を兼ねる場合は、別に月許可と月 1 回の上限も適用する。相対の目安と目標の自動調整では、この人の比重・目安は合計に入れず、候補に含まれる人の必須の実勤務固定を各枠の必要人数から差し引く。ただし、目標対象者自身の必須固定人数を下回らない（固定がなければ各枠 0 人まで）。OC・翌月の接続・存在しない勤務帯は差し引かない。規則がなしでも固定は必須だが、追加の未固定勤務は目標配分で予測しない。

勤務回数の容量診断では、不足は各枠の最小人数（実勤務の固定人数がそれを上回る枠は固定人数）の合計、超過は最大人数の合計と比較する。固定人数が上限以下なら、人数の幅がない枠は両者が一致する。理想人数は減点の基準なので、この必須容量の判定には使わない。

### 5.3 規則どうしが共有する事実

| 事実 | 使う規則 | 置き場所 |
| --- | --- | --- |
| 勤務した日 `y`、休みでない日 `busy`、勤務の並び | 連勤の上限・下限、連日、休みの日数、2 連休、勤務の間隔 | 本体の道具（5.1・5.2） |
| 役割の人数 `roleSum` | 日勤と夜勤の組合せ、同日集約、オンコール | 本体の道具 |
| 有効な固定入力の事実（不可避性は規則ごとに証明） | 連日・同日 2 枠・翌月 1 日の接続 | 本体の道具 |
| **期間の担当**（日ごとの担当者、期間に担当したか、完全な土日の担当日数） | 期間責任者、週末の均等、連続する週末、週末担当の日勤、履歴込みの偏り、土日の分割 | 部品 `period_charge` が `provide("charge", …)` で出し、使う部品は `needs: ["period_charge"]` |

`needs` に書いた部品が「なし」のとき、使う側の部品も動かない（いまの `chargeOn` の分岐と同じ）。`needs` の先の `needs` もたどる（A ← B ← C で A を「なし」にする・A のファイルを無効にすると、B も C も動かない）。循環は登録時に拒否する。

### 5.4 名簿の欄

名簿の欄の出し分け（金曜夜勤・休日日勤の希望・翌日が平日の夜勤・専門業務・専門外来の候補・資格）は、欄を使う規則の部品が `columns` で持つ。
`氏名・役割・何年目・目安・当番に入るか` は本体の欄（何年目は構成の規則を使うとき、目安は回数の規則を使うときだけ出す）。

```js
columns: [{ key: "fri", order: 10, at: "duty", label: "金曜夜勤の最低回数（月）", when: R => …,
            render(d, R, h) { … },                 // 1 人分のセルの中身（HTML）。h は esc / tx / sel / term
            begin() { return {}; },                 // 人をまたぐ値の入れ物（規則の値が人→値の表のとき）
            read(td, d, R, acc, name) { … },        // 1 人分を読む。d は名簿の 1 行（人の項目ならここに書く）、acc は begin の入れ物
            end(R, acc) { R.friday_night_min = acc; },  // 読み終わったら規則の値へ
            rename(R, o, n) { … },                  // 改名に追随
            field: "cath" }]                        // 人の項目に書く欄は、欄を隠しているときも値を残すために項目名を書く
```

- `at` は本体のどの欄の後に置くか（`years` / `quota` / `duty`。省略は `duty`＝末尾）。`order` は同じ位置の中での並び。
- 欄が出るのは規則を使っているとき（`when` があればそれも真のとき）。隠れた欄の値は `columnsAll` で読み、`field` があれば前の値を残す。
- 画面側（`app-settings.js`）は `T.rules.columns(R)` で見出しとセルを並べ、読み取りは `begin → read（人ごと）→ end` の順に呼ぶ。
- 名簿から外すときも、非表示・「なし」の欄を含む `columnsAll` の `begin → end` を複製で呼ぶ。空の読み取りによって除かれる項目のうち、対象者の氏名キー・氏名配列・`{name: 氏名}` 配列要素だけを削除する。構造キーや共通値は空の読み取りでも維持すること。フックが失敗した場合、削除は取り消される。
- 欄の契約がない独自データは氏名との一致だけで削除しない。既知の氏名配列（`name_order` と旧形式の候補指定）は別に処理する。未登録・欄で宣言していない個人条件の消去は保証されないため、施設のプラグインは上の契約で個人欄を管理すること。共有用の匿名化と `share` は別の処理であり、この削除契約を匿名化の代わりに使わない。


### 5.5 試験との約束

3 実装（解く側・検算・減点）の一致試験は、共通の `Problem` の読み取りや仕様の解釈を同じように間違えると通ってしまう。`test_spec_examples_node.js` は人が規則の文から決めた期待値を検算と減点に直接当てる正解例で、規則の意味を変えたときはここも直す（期待値の根拠は各例のコメント）。

- **減点の突き合わせ**（`test_penalty_node.js`）は、登録された部品の `fixtures` を順に使う。いまの 22 設定の手書きの一覧は、部品の `fixtures` と本体の見本（施設プロファイル）に分かれる。
- **点が付いたかの一覧**（どの設定でも 0 点の項）は部品ごとに出す。重みを持つ部品で 0 点のままの項があれば失敗にする（いまは一覧を出すだけ）。
- **総当たり**（`test_brute_node.js`）は、いまは固定の設定（`CASES`）を回す。部品の `fixtures` が加わるのは減点の突き合わせだけ（`windows` による自動参加は未実装）。
- **入力チェックの移し替え**は `lint_same_node.js <git の版>` で確かめる（見本の施設と、わざと矛盾を入れた月で、指摘の code・値・文面・直し方の集合が同じか。並びは比べない）。
- 入力チェックの `_HINT` の揃いは、本体と部品の両方の `push("LINT_…")` を走査する。
- **訳の網羅**は、部品の `label`・`messages`・`summary`・`params` の文言と、`report` が `t("…")` に渡す文面も対象にする（走査は `src/*.js` と `src/rules/*.js`。`T.t` / `t` / `tx` / `tv` の呼び出し）。

### 5.6 説明資料の行

説明資料の第 9 節（調整目標の達成状況）は、部品の `report(ctx, prm)` が `ctx.line(文)` で積んだ行を並べる。`ctx` は `CheckCtx`（mode `report`）で、
`t`（訳）・`term`（役割の呼び方の差し込み）・`sep`（区切り）・`opts`（避けたい日の参照解 `avoidRef` など）が使える。
呼ぶ順は解く順（`order`）ではなく一覧の順（設定タブに並ぶ順）。規則を「なし」にした部品は呼ばれない。「なし」でも情報として出したい行
（同じ曜日の超過、連勤の分布、休日の役割の組合せ）は `reportAlways: true` を付け、部品の中で規則の状態を見て出し分ける。
本体に残る行はオンコールの `missing_young_oc` だけ。
- 登録の検査（`build.py --check` と同じ段で走る）: `solve` があるのに `check` も `penalty` も無い部品、`weight` があるのに `penalty` が無い部品、`messages` の `en` が無い部品を拒否する。

### 5.7 入力チェック

入力チェック（`T.lint`）は本体と部品に分かれる。本体が見るのは名簿・不可・固定指定の形（枠があるか、名簿の人か、不可と重なるか）と待機（オンコール）の固定、
役割の一覧、プロファイルの取り違え、各枠に入れる人がいるか。規則ごとの矛盾（固定指定と連日・同日・目安、期間責任者、専門業務、日中の業務、
休みの日数からの人数の見積もり、連勤の設定）は、その規則の部品の `lint(ctx, prm)` が `ctx.push` で積む。
規則を「なし」にした部品の入力チェックは出ない。必須のときだけ意味のあるものは部品の中で `P.isHard(id)` を見る（減点なら解けるので指摘しない）。
勤務日の見積もり（休みの日数の部品が出す事実 `busy_days`）は、構成の部品の入力チェックが `ctx.facts` にあるときだけ使う（`needs` にはしない。
`needs` は解く側も止めるため）。

## 6. 組み立てと呼ぶ順

### 6.1 ファイル

```
webapp/src/rules/
  same_weekday_cap.js
  dayoff_weekday_cap.js
  dayoff_work_cap.js
  friday_night_min.js
  …
webapp/src/rules-core.js       ← T.rules.register、SolveCtx / CheckCtx、limit
```

`build.py` は `src/rules-core.js` の後に `src/rules/*.js` を `order` の順で取り込む。`build.py --check` の相互参照の検査は、部品が `T.rules.register` 以外の名前を外に出さないことも見る。

### 6.2 1 回の計算の流れ

1. `new Problem(rules, month)`: 本体の読み取り → 各部品の `read(P, rules)` で `P.prm[id]` を作る。
2. `buildLP`: 本体の変数と枠の制約 → `SolveCtx` を作る → 状態が「なし」でない部品の `solve` を `order` の順に呼ぶ。
3. `check`: 本体の検算 → 部品の `check` を順に → 固定指定による許容の分類（本体）。
4. `penalty`: 本体の項（既存案からの変更など）→ 部品の `penalty` を順に。
5. `lint`、`rulesSummary`、設定画面、診断: 部品の `lint`・`summary`・`params`/`ui`・`diagnoseHint` を順に。

### 6.3 呼ぶ順 `order`

移す途中で、**移す前と後で解く側に渡す式が変わらない**ことを確かめる（第 7 節）。そのために、`order` はいまの `buildLP` の中の順に合わせて振る（100 刻み。間に足せるように）。補助変数の名前は通し番号（`lp.n`）で付くので、順が変わると LP の文字列が変わるためである。

口（`T.rules.runSolve(ctx, upto)` など）は複数置ける。`upto` 以下の順の部品をそこで動かし、動かした部品は覚えて二度呼ばない。
解く側の口は、移す前に規則があった位置に `upto` を指定して置く（150 人数の理想値、560 同じ曜日・金曜夜勤、810 回数の偏り・構成、930 当番に入る人数・希望・翌日が平日の夜勤、
950 夜勤翌日の業務、980 待機の偏り、末尾に残り）。道具の**定義**（`total`・`workday`・`firstPrev`・`fxW`・`yOf`・`busyOf`）は最初の口より前、枠の制約より前に置いてある
（定義だけでは LP は変わらない。使う部品が呼んだときに初めて変数ができる）。
検算の口は `upto` の代わりに id の配列も受け取る（`runCheck(cctx, ["composition"])`）。違反の並びを移す前と同じに保つためで、検算では順より並びが見える。
減点は合計なので、末尾の 1 つの口で全部を動かす。
人数の理想値（count_target）だけは、移す前は枠の制約の中で枠ごとに補助変数を作っていたので、移すと補助変数の並びが変わり LP の文字列が変わる（`lp_same_node.js` で nurse-2shift だけ DIFF）。
その部品は「崩した割当を固定して解いた点数と減点の数え直しが、移す前後で一致する」ことで確かめた（3 通りの割当で一致）。

## 7. 移し方

一度に移さず、1 部品ずつ移して、そのたびに次の 3 つを確かめる。

1. **LP が同じ**: `node webapp/lp_same_node.js [git の版]` が、見本の施設と規則の状態を変えた 8 設定で、その版と いまの `src` の `buildLP(P).lp.toLP()` を 3 段で比べる。
   (a) 文字列が同じ、(b) 制約の並びと補助変数の名前をそろえると同じ（部品に移すと人ごと・枠ごとの並びが変わるので、段階 2 からは多くがこれ）、
   (c) 制約の集合が違うとき: 移す前の版で解いた割当と崩した割当 2 つを、両方の版で全枠固定して解いた点数と減点の数え直しが一致する（`limit` の減点の式は `v ≥ expr − rhs` の形なので、
   移す前の `expr − 1 ≤ v` とは文字列が違うが同値）。(c) でも点数が違えば失敗。
2. **試験一式が通る**: golden（結果が基準と同じ）・回帰・減点の突き合わせ・総当たり・Python 版との突き合わせ。
3. **画面が同じ**: 設定タブの規則の表と要約の文が、移す前後で同じ。

| 段階 | 移す部品 | ねらい |
| --- | --- | --- |
| 0 | 登録の仕組み・`SolveCtx`・`CheckCtx`・`limit`。`RULE_DEFS` を登録から作る（中身は空の部品として全規則を登録）。**済** | 動きは何も変わらない |
| 1 | 他と絡まない規則: 同じ曜日の上限、金曜夜勤の最低回数、回数の偏り、人数の理想値、構成、当番に入る人数、当直希望、休日日勤の希望、偏り（待機）、翌日が平日の夜勤、夜勤翌日の業務。**済** | 部品の形を実際に使って確かめる |
| 2 | 共通の事実を使う規則: 連日、同日 2 枠、連勤の上限・下限、勤務帯のつながり、勤務の間隔、休みの日数、2 連休、週休日、隣接しない連日、OC を含む連続、勤務回数の範囲・目標。**済** | `y`・`busy`・`limit` の道具を固める |
| 3 | 絡みの多い規則: 期間責任者（`provide("charge")`）と週末の均等、日勤と夜勤の組合せ、同日集約、日中の専門業務、定期業務との両立、希望休の上限、避けたい日。オンコールは本体に残すと決めた。**済** | 事実の受け渡しを固める |
| 4 | 名簿の欄・設定欄の宣言化（`columns`・`params`）、説明資料の第 9 節を部品の `report` から作る。**済** | 画面側の分散をなくす |

段階ごとにコミットし、作業記録に「移した部品」「LP が同じだったか」を残す。

## 8. 施設固有の部品

- 施設にしか無い規則は、施設の部品フォルダの `rules/<名前>.js` に `T.rules.register({ id: "local.<施設 id>.<名前>", … })` で書く。形は本体の部品と同じで、同じ登録の検査と試験の約束（第 5.5 節）がかかる。
- 取り込む道は 2 つで、フォルダの形（種類ごとのサブフォルダ `rules/ calendars/ docx/ lang/ profiles/`）は同じ:
  (a) 実行時: 保存フォルダ（`toban.html` と同じ層）の `plugins/` を、フォルダに接続したときに `app-folder.js` が読んで `T.plugins.load(kind, name, text)`（`src/plugins.js`）に渡す。組み立て不要。
  読めなかった部品は `LINT_PLUGIN_ERROR`、部品の規則で計算した月（`month.plugins_used`）を部品なしで開くか、設定（`rules.rule_states`）で「なし」以外なのに登録の無い規則があると `LINT_PLUGIN_MISSING`。
  これらプラグインの有無の確認は `T.lintPlugins(P)` でも単独で得られる（`T.lint` の一部でもある）。計算の入口（app-solve.js）はまずこれで止め、次に `T.lint` を走らせる。`T.lint` が例外を出したら（プラグインの `lint` の不具合など）計算しない。
  実行時に読んだプラグインは読み込みの世代（`T.plugins.generation()`）と中身の印（`T.plugins.stamp()`）を持ち、計算中に読み直されていたら結果を採用しない。結果（`result.plugins`）と配布物の版の署名にも印が入る。
  計算中にフォルダへ接続したときのプラグインは、計算の後始末（`A.loadPendingPlugins`）で読み、読み終わるまで次の計算は始まらない。読み込んだ規則は既存の結果に入っていないので、再計算を促す。
  成功後の自動保存より前に保留分を読み切る。保存と直接ダウンロード（勤務表 docx・説明資料 HTML）は、出す前に共通の `A.outputCheck(S)`（写しに対する判定）で、入力の読み取り／プラグインの欠落・読込失敗（`T.lintPlugins`）／計算後のプラグインの変化（`result.plugins` と `T.plugins.stamp()`。組み立て時に取り込んだプラグインは build.py が埋めた中身の印 `T.PLUGINS[].hash` で見る。印の無い旧形式の結果は通す）／検算（`T.check`。印の有無によらず必ず行い、違反か例外なら出さない）を順に確かめ、当たれば月データだけ保存して再計算を促す。結果には `result.build`（`T.BUILD_ID`）も記録する。保存は開始時の写し（月・設定・結果・年月・言語・接続の世代）から作り、月の切替・JSON の読込・言語の切替・プラグインの読み直し・画面からのフォルダの変更と再接続は `A.awaitSaves()` で進行中の保存を待ってから行う（保存中に月や接続先が替わっていたら、写しの月・フォルダにだけ書き、現在の保存基準は更新しない）。
  設定タブの読み戻しは、画面が表現できない値を保持する: 1 枠の人数が日の種別ごと（`{ weekday, off_days }`）のときは欄ではなく値を見せ、読み戻しで書き換えない。下限（`min`）を 1 段目に日の種別で書いた値（`{ weekday: 1 }` など）は、勤務帯の下に複製せず 1 段目のまま残す（入れ子にすると、書いていない日の種別が固定から 1 に変わる）。役割の識別子を変えた回は、画面の表（オンコールの必要人数）の行・列の旧い識別子を新しい識別子に読み替える。
  画面の側の約束は 2 か所にまとめてある。状態を切り替える操作（月・新しい月・サンプル・JSON の読込・フォルダの変更と再接続・表示言語・プラグインの読み直し）はすべて共通の窓口 `A.transition(kind, fn)`（app-core.js）を通す。窓口が「計算・診断中は断る」「進行中の保存を待つ」「ほかの切替の処理中は断る（切替どうしを並行させない）」を担うので、新しい切替のボタンはこの窓口に処理を渡すだけでよい（保存の待ち行列の中からの接続は通さない）。フォルダへの保存は `A.prepareSave`（写しから出力を作る。state は読むだけ）→ `A.writeSave`（フォルダへ書く）→ `A.commitSave`（保存済みにする）の 3 段階で、`saveToFolderCore` はその並べ方だけを持つ（app-folder.js）。出力に関わる変更が無く同じ版のままでも、保存先に勤務表か説明資料が無ければ（別のフォルダへ移した・消した）`writeSave` が同じ内容・同じ版で書き直す（版は増えない）。JSON の読込と前月からの作成（`A.loadJsonFile` / `A.createFromPrevFile`）、ヘッダーの月の切替（`A.onMonthChange` の各分岐）は、読み取りと検証・選択の後、当てる直前にもう一度未保存の入力の確認（`saveBeforeSwitch`）を行う（待つ間の入力を無確認で置き換えない）。画面の読み戻し（`A.readAll`）は、親のタブまで含めて実際に表示中の画面だけを読む（隠れた画面の古い欄を状態に戻さない）。前月の取り込みは、保存・統合と同じ施設の判定（`A.otherFacility`）で別の施設のデータを確認なしに混ぜない。フォルダから月を読む操作（`A.openMonth` / `A.onMonthChange`）は、読み取りの前に年月と接続の世代を覚え（`A.switchMark`）、読み終えた後と当てる直前に確かめる（`A.switchStale`）。待つ間に保存フォルダや月が替わっていたら古い読取結果を捨て、前のフォルダのデータを今のフォルダの「保存済み」にしない。接続直後の照合（`reconcileCore`）も同じ見張りを持ち、加えて同期の基準の世代（`A.saveGen`。保存・統合のたびに進む）を見て、読取りを待つ間に自動保存が済んでいたら古い読取結果を捨てて照合し直す。起動時の自動の再接続（前回のフォルダに権限が残っているとき）も窓口の中で行う。フォルダの読取りは `NotFoundError` だけを「無い」とみなし、それ以外の失敗（権限・読取り障害）は「確かめられない」として保存を止める（無いものとして上書きしない）。
  フォルダを替えると（`T.plugins.beginFolder`）、前のフォルダで実行時に読んだ登録（規則・区分・拡張・暦・様式・文面・訳・プロファイル）はすべて最初の写しへ戻る。保存データが参照する規則が無ければ `LINT_PLUGIN_MISSING` が知らせる（`LINT_PLUGIN_STALE` は互換のため残してあるが、いまは出ない）。
  部品が同梱の id（`jp`・`week_block` など）を上書きしていた場合は、そのフォルダの間だけ上書きが効き、フォルダを替えると同梱の定義に戻る。暦は、上書きしたプラグインを設定で無効にしたときも、下にあった定義（同梱の定義）に戻る（無効な定義の `holidays()` は呼ばない）。読み込みの失敗・フォルダの切替で定義を戻すときは、登録（`register`）ではなく復元（`T.calendars.restore`）で、下の定義の連鎖も写しのとおりに戻す。訳のプラグインで言語が増えた・減ったときは、読み込みの後に言語の選択肢を作り直す（`A.renderLangs`）。
  読み込みの途中で失敗した部品が新しく登録した暦・様式はその場で外す（半分だけ読めた部品を黙って使わない）。
  (b) 組み立て時: `build.py --plugins <フォルダ>`（繰り返し可）。本体の同じ種類のあとに焼き込み、一覧は `T.PLUGINS`。1 ファイルで配りたいとき用。
  作り方と見本は `plugin-example/README.md`（規則・暦・docx の様式・訳・プロファイルの 5 種類）。試験は `test_plugins_node.js`。
- まず本体の規則の値（構成の規則、効く日、対象外の資格など）で表せないかを考え、表せないときだけ施設固有の部品にする。値で表せる形に広げたほうがよいものは、本体の部品として足す。

## 8.1 段階 1〜4 で本体に残したもの

- 名簿の本体の欄（氏名・役割・何年目・目安・当番）と、改名時の月データの追随。部品の欄は `columns`（段階 4 で移した）。
- 入力チェックのうち名簿・不可・固定指定の形・待機の固定・役割の一覧・各枠に入れる人がいるか（第 5.7 節）。規則ごとの入力チェックは段階 4 の後に部品へ移した。
  移すときに規則の状態に従うようにした 3 点: 金曜夜勤の名簿にない人の指定（`LINT_FRIDAY_MIN_NOT_CANDIDATE`）と固定指定が目安を超える指摘（`LINT_FIXED_OVER_QUOTA`）は
  その規則を使うときだけ、固定した夜勤・オンコールと日中の業務の重なり（`LINT_FIXED_NIGHT_NEXT_*`・`LINT_FIXED_OC_*_EXTERNAL`）は規則 `duty_conflicts` を使うときだけ出る
  （移す前はどれも規則の状態に関わらず出ていた）。
- 名簿・役割の追加・削除・並べ替えのボタンは本体。部品の設定欄のボタン（構成の表・勤務帯のつながりの表の行の追加・削除）は部品の `ui.acts` / `ui.act`。
- 説明資料の第 9 節のうち、オンコールの行（`missing_young_oc`）は本体（`report.js`）。ほかの節（違反の一覧・集計・専門業務の表・月末）も本体で、部品の `check` が積んだ違反と本体の道具（`T.cathTable`・`T.restDays`）から作る。
- 段階 2 で: 予備の役割の登用（月 1 回まで・`chief_duty`）は勤務回数の規則ではなく本体。翌月 1 日の固定指定のうち、期間責任者の月またぎの接続は本体（段階 3 の `period_charge` へ）。
  週休日の一覧（`T.restDays`）は説明資料も使うので本体に残し、部品の `check` が呼ぶ。
- 段階 2 で直した挙動: 翌月 1 日の固定指定との連日（`consecutive_days`）は、移す前は規則の状態を見ずに常に必須だった（連日を許す 2 交代の施設でも、翌月 1 日に固定があると月末の勤務が禁止された）。
  部品では規則の状態に従う（必須なら禁止、減点なら減点、使わないなら何もしない）。検算（`CONSECUTIVE_NEXT_MONTH`）はもともと必須のときだけだったので、これで解く側と検算がそろった。
- 段階 3 で: 期間責任者の部品が事実 `charge` を出す。解く側は `{cday, chargedP, fullDays}`（式）、検算は `{map}`（期間 → 日 → 担当者。本体が結果の表示に使う）、
  減点は `{cday, charged, fullDays}`（数）。週末の均等は `needs: ["period_charge"]` でこれを使う。
  その日の担当（`cday` / `map`）は、その日の最初の枠（日勤帯があれば日勤帯。`T.chargeDaySlots`）に関わる人。同じ日の後の枠が別の人になる「日の途中の交代」は必須の違反ではなく減点（`charge_handover`。1 日あたり、既定 200）で、
  各枠に関わる期間責任者が 1 名であることは必須のまま。週末の均等・連続・履歴は、その日の担当（最初の枠の人）で数える。
  専門業務の表（`T.cathTable`）・週休日の一覧（`T.restDays`）は説明資料も使うので本体に残し、部品の `check` が呼ぶ。
  避けたい日の参照解（`solveWithAvoidRef`）は本体で、部品は `ctx.opts`（`avoidRef` / `ignoreAvoid`）を見る。参照解の対象者は、避けたい日の申告者と、動いている部品が `refDeclarers` で名乗った人（土日の実勤務の上限 `dayoff_work_cap`）。定期業務の診断の人ごとの外し（`duties:<氏名>`）は部品が `ctx.relaxed` で見る。
  `lp_same_node.js` の並びをそろえる処理に、目的関数の項の整列を足した（部品にすると項の入る順が変わる。段階 3 の 8 設定はすべて制約の集合が同じ）。
- 段階 4 で: 第 9 節の並びが変わった（移す前は手書きの順、いまは一覧の順）。同日 2 枠と連日の行は 1 行にまとめていたのを部品ごとの 2 行に分けた。
  規則を「なし」にした部品の行は出なくなった（移す前は当直希望・避けたい日・OC を含む連続などが規則の状態に関わらず出ていた）。
  `reportAlways` を付けた 3 部品（同じ曜日の上限・連勤の上限・日勤と夜勤の組合せ）だけは移す前と同じく常に出る。

## 9. 決めていないこと

- オンコールを部品にするか（待機の変数と構成の表が本体と一体。段階 3 で決める）。
- 部品の設定値を `rules` のどこに置くか。いまは規則ごとにばらばらのキー（`max_same_weekday_shifts`、`run_length.max`、`days_off.basis` など）。部品化の後で `rules.params[<id>]` に寄せるかは、保存データの移行と合わせて別に決める（原則 4 のため、部品化の間は動かさない）。
- 診断の宣言的な行メタデータと候補説明フックは第 5.1 節を参照。追加の相互作用の説明は今後の課題。

## 10. 暦の部品（祝日の出どころ）

規則の部品とは別の小さな登録口。祝日は国・地域ごとに違うので、日本の祝日を本体から `src/calendars/jp.js` に出し、施設が選ぶ形にした。

```js
T.calendars.register({ id: "jp", label: { ja: "日本の祝日", en: "Japanese public holidays" }, holidays(y, m) { return [3, 23]; } });
```

- `holidays(y, m)` はその年月の祝日の日付（1〜末日）の並びを返す。振替休日・国民の休日のような国ごとの決まりも部品の中で片付ける。
- `none`（祝日なし＝土日だけ）は本体が登録する。
- 施設の休日（年末年始のように毎年同じ月日の休み）は祝日ではないので、施設プロファイルの `profile.calendar.closure`（`[{ month, days }]`）に書く。
  `profile.calendar.holidays` が出どころの id。暦の指定が無い保存データは「日本の祝日＋12/29〜1/3」（移す前と同じ）。
- 本体の口: `T.calendarOf(rules)`（整えた暦）、`T.holidaysOf(rules, y, m)` → `{ holidays, closure }`（月の設定の `holidays` / `closure_days` に入れる形）、`T.isOffDay(rules, y, m, d)`。
  月を作るとき（`blankMonth` / 「暦から自動入力」）と翌月 1 日が休日かの判定が使う。計算は月の設定に写した日付だけを見るので、暦の部品は解く側・検算に触れない。
- 画面: 作成モードの第 2 段「暦（祝日と施設の休日）」で出どころを選び、施設の休日を「月/日」のカンマ区切りで書く。説明資料の「施設の構成」に暦の 1 行が出る。
- 「土日」の定義（金土が休みの地域など）は動かしていない。置き場は `profile.calendar.weekend` を予定しているが、`isWeekend` の使用箇所が多いので別の段階にする。
- 同梱のプロファイルは暦を明示する（試験が確かめる）。病棟の 2 交代は施設の休日なし、当直系は年末年始あり。
