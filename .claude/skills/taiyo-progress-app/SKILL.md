---
name: taiyo-progress-app
description: 太陽シルバーサービスの業務アプリ「受注残・進捗管理」（受注残・進捗管理表。リポジトリ akamar08taiyo-bot/solar-silver-progress-app、公開は https://akamar08taiyo-bot.github.io/solar-silver-progress-app/ 、太陽ポータルのタイル「受注残・進捗管理」）を直す・機能を足す・公開するときに必ず使う。受注残・受注残一覧・営業所合計・目標進捗・推移グラフ・マスタ設定（担当者）・次月へ移行の話や、「申請書・見積書作成」（住宅改修・特定福祉用具）から受注残に入れる機能（taiyo-link。2026-12-02 になくした）の話が出たら、アプリ名を言われなくても使う。1ファイルの index.html の作り、本番の Firebase につながないブラウザのテスト（にせの Firestore）、公開のしかた、落とし穴がまとまっている。
---

# 受注残・進捗管理（太陽シルバーサービス）

レンタル・販売の受注残（案件ごとの状態・金額）と、営業所・担当者ごとの進捗（目標・実績・見込み）を管理するアプリ。営業所ごとに Firebase（Firestore）にデータを持つ。
使うのは営業所の担当者（プログラマーではない）。このスキルは 2026-10-25〜26 のセッションで「申請書・見積書作成」との連動（taiyo-link）を作ったときの知識をまとめたもの（その連動は 2026-12-02 にユーザーの指示でなくした。下の「なくした機能」）。
ポータル全体に共通のこと（公開の流れ・ユーザーの好み・報告のしかた）は `taiyo-portal` スキル、申請書・見積書作成の側は `taiyo-jutaku-mitsumori-app`・`taiyo-tokutei-app` スキル（あれば一緒に読む）。

## まず全体をつかむ

| もの | 場所 |
|---|---|
| コード | `index.html` の1ファイル（約3500行）。React 18・lucide-react・Firebase を CDN（esm.sh・gstatic）から import map で読み、`<script type="text/babel">` を Babel standalone（版を固定）でその場で変換して動かす。ビルドはない。Tailwind は CDN |
| 説明書 | `manual.html`（印刷用の説明書。アプリの「使い方」の `Usage` からも開く）。機能を変えたら、`Usage` の文・`manual.html`・ポータルのタイルの使い方の文の3つを直す |
| 本番 | **main ＝ 本番**（push すると GitHub Pages の「pages build and deployment」がすぐ配信）。作業は別のブランチ（2026-10 は `claude/taiyo-link-dedupe`）で、ユーザーの「公開して」で main に fast-forward して push |
| テスト | `test/analytics.test.mjs`、ブラウザは `test/e2e-no-taiyo-link.mjs`（`test/harness/`） |

## なくした機能：申請書・見積書作成から受注残に入れる（taiyo-link）

- 2026-12-02、ユーザーの指示「受注残にいれる機能はなくす」「申請書作成アプリから受注残に入れる機能のことです」でまるごと消した。
  消したもの：`index.html` の `// taiyo-link-begin`〜`// taiyo-link-end`（`readTaiyoLinkRows`・`planTaiyoLink`・`taiyoStaffOf`・`taiyoOrderDoc`・`taiyoOrderPatch` など）、
  お知らせ `TaiyoLinkNotice`（「申請書・見積書作成から届いています」「受注残に入れる」「今は入れない」「出さない」）、`MainApp` の読み込み・書きこみ、
  「使い方」（`Usage`）の「申請書・見積書作成から」、`manual.html` の「申請書・見積書作成から入れる」、テスト `test/taiyoLink.test.mjs`・`test/e2e-taiyo-link.mjs`。
- 消す前の最後の版は **d1552a5**（`git show d1552a5:index.html`）。もう一度作るときはそこから戻す。決まり（重ねて入れない・担当の名前でつなぐ・売上月・変わった案件）は d1552a5 のこのスキルにある。
- 申請書・見積書作成（住宅改修・特定福祉用具）は、この端末の localStorage に案件のまとめ（`taiyo-jutaku-sales-v1`・`taiyo-tokutei-sales-v1`）を書き続けていてもよい。このアプリはもう読まない。
- 前の版で入れた受注残の行は `taiyoLink`・`taiyoSynced` を持ったまま。ふつうの行として表示・編集でき、このアプリはその項目を使わない（消す・書きかえることもしない）。
  localStorage の `solar_silver_taiyo_link_ignored`・`solar_silver_taiyo_link_staff`、sessionStorage の `solar_silver_taiyo_link_later` も残っていてよい（読まない）。
- `test/e2e-no-taiyo-link.mjs`：まとめがあってもお知らせが出ない・受注残に何も書かない・前に入れた行もそのまま・画面が動く（パソコンとスマホの幅）ことを確かめる。

## ログイン（2026-12-02。作業用ブランチ claude/google-login、まだ公開していない）

- アクセスコード・本社画面・匿名ログインをなくし、**Google ログイン＋管理者の承認**にした（ユーザーの指示。会社の Google アカウントはまだない）。
- データ：`members/<メール>`（承認。branchId・branchName・appId）・`accessRequests/<メール>`（申請）・`admins/<メール>`（管理者の印。管理画面で作る）・`offices/<営業所コード>`（appId）。
  appId（データの置き場所）は前の版と同じ。前の版の一覧 `artifacts/solar-silver-head-office/public/data/branches` から「今までのデータを使う」で引き継ぐ。
- ルールは `firestore.rules`、管理者の手順は `docs/ログインの設定.md`。申請書・見積書作成の同期（`-` のブランチ claude/jutaku-google-login）も同じ承認で使う。
- 2回目からはすぐ開く（`solar_silver_member_cache` に覚えて裏で確かめる。ログインは browserLocalPersistence）。
- テスト：`test/e2e-google-login.mjs`（にせの Google ログイン・申請・承認）。setup.sh のあとに fake を変えたら `cp test/harness/fake-firebase-*.js <準備>/lib/`。

## テスト

```sh
cd /home/user/solar-silver-progress-app
node --test "test/*.test.mjs"                     # 単体テスト（Node 22 では `node --test test/` の形は動かない。必ずこの形）
sh test/harness/setup.sh <準備のフォルダ>          # 初めの1回：React・lucide-react・Babel を npm から入れて ESM にまとめ、Tailwind の CSS を作る
node test/e2e-no-taiyo-link.mjs <準備のフォルダ> <画像を置くフォルダ>   # ブラウザのテスト（Playwright は PLAYWRIGHT か /opt/node-tools の既定の場所）
```

- ブラウザのテストは**本番の Firebase につながない**：`test/harness/open.mjs` が CDN と Firebase の URL を手元のもの・にせの Firestore（`fake-firebase-*.js`。`window.__fakeFS`・`window.__fakeWrites` にだけ書く）に差しかえ、localhost 以外の通信は止める（止めた URL は `blocked`）。
  初めの中身は `seedFS`（`artifacts/<appId>/public/data/staff/1` など）、localStorage は `local`（営業所 `solar_silver_branch_setting`・2つのまとめ）。
- テストのお客様・担当者は架空の名前（見本 花子・見本 太郎・例題・試験）。本物の担当者名・お客様名はテストに入れない。

## 公開

1. 作業のブランチで commit・push。`git fetch` で main とほかのセッションの push を見る。
2. ユーザーが「公開して」と言ったら、main に fast-forward（`git checkout main && git merge --ff-only <ブランチ> && git push origin main`）。
3. デプロイの確かめ：`gh run list --repo akamar08taiyo-bot/solar-silver-progress-app --limit 3 --json headSha,status,conclusion,name` で自分の head の「pages build and deployment」が completed／success。
4. ポータルのタイルの使い方の文（`taiyo-portal/index.html` の `APPS` の `name:'受注残・進捗管理'`）を直すときはポータルも push（`taiyo-portal` スキル）。**ポータルの本番のブランチは `master`**（main ではない）。

公開の状態（2026-12-02）：taiyo-link をなくした 82ad334 を main に公開（ユーザーの「ポータルも直して、公開する」）。ポータルのタイルの使い方の文（受注残・進捗管理と申請書・見積書作成の2つ）も同じ日に直して公開。いまの状態は `git log origin/main` で確かめる。

## 落とし穴

- **clone によっては main だけを取ってくる設定**（`remote.origin.fetch` が `+refs/heads/main:refs/remotes/origin/main`）。作業のブランチを push しても `origin/<ブランチ>` ができず、
  終わりの確かめ（stop hook）が「push していない・リモートのブランチがない」と言う → `git fetch origin <ブランチ>:refs/remotes/origin/<ブランチ>` で作る（push 済みかは `git ls-remote origin <ブランチ>`）。
- index.html の JSX は Babel がその場で変換する。構文の誤りは画面が真っ白になるだけで分かりにくい → 直したらブラウザのテストを必ず動かす。
- 担当者の id は数字（`Date.now()`）。select の値は文字なので `Number()` でそろえる。
