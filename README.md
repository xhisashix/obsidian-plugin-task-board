# Obsidian Task Board

Backlog 課題ノートと非 Backlog の手動タスクノート（1タスク = 1ノート + Frontmatter）を一元管理する個人用 Obsidian プラグインです。Dataview / Templater / Bases 不要で動作します。

## 主な機能

- **テーブルビュー**
  - プロジェクト別折りたたみグループ、`parentIssueKey` による子課題インデント（`↳`）
  - ステータス・優先度・開始日・期限日によるソート（空値は末尾固定）
  - カテゴリ（`categories`）・マイルストーン（`milestones`）のタグ表示
  - 期限切れ（赤字＋バッジ）・本日期限の強調表示、Backlog 外部リンク
- **ガントチャートビュー**
  - `2週間` / `1ヶ月` / `3ヶ月` の期間レンジ切替、前後移動、「今日へ移動」ボタン
  - 今日ライン、週末背景色分け、期間バー・マイルストーン（`◆`）・日程未設定・期間外表示
  - バー／タイトルのツールチップにカテゴリ・マイルストーンを補足表示
- **クイック確認機能**
  - **右側クイックプレビュー・パネル（`👁` ボタン）**: ボードを離れずにメタ情報と本文 Markdown を確認可能。左端ドラッグで幅を変更（ダブルクリックで `460px` にリセット、設定に保存）。`Esc` または背景クリックで閉じる。
  - **Obsidian 標準ページプレビュー連携**: タイトルやバー上で `Cmd`（Windows/Linux は `Ctrl`）+ ホバーで標準のページプレビューを表示。
- **フィルタ・検索**
  - プロジェクト・ステータス・担当者・カテゴリ・マイルストーン・種別（Backlog / 手動タスク）
  - キーワード検索（課題キー・タイトル・プロジェクト名・担当者・カテゴリ・マイルストーン）
  - 「完了を隠す」（初期 ON）、「日程未設定を隠す」（ガント時のみ、初期 OFF）、「プロジェクト別グループ」（テーブル時のみ、初期 ON）
- **手動タスク作成モーダル**
  - タイトル、**保存先フォルダ**（既存フォルダ選択＋新規パス自由入力）、プロジェクト名、プロジェクトキー、ステータス、優先度、担当者、種別、カテゴリ、マイルストーン、開始日、期限日
  - 作成後に自動でボードを更新（オプションで作成したノートを開く）
- **自動更新**
  - Vault / MetadataCache の変更を 500ms デバウンスで自動反映

## 対象ノートの判定ルール

### 抽出対象（いずれかを満たす Markdown ファイル）

1. Frontmatter に `issueKey` が存在する（Backlog 課題ノート）
2. Frontmatter が `type: task` である（手動タスクノート）

### 除外対象

1. Frontmatter が `type: backlog-comments` である（コメント履歴ノート）
2. 設定の「テンプレート除外パス」配下のファイル（大文字・小文字を区別しない）
3. 設定で「対象フォルダ」が指定されている場合、そのフォルダ配下以外のファイル

### 主な Frontmatter プロパティ

| プロパティ | 型 | 用途 |
| :--- | :--- | :--- |
| `issueKey` | `string` | 課題キー（Backlog 課題判定・親子紐づけ） |
| `parentIssueKey` | `string` | 親課題キー（子課題インデント表示） |
| `projectKey` / `projectName` | `string` | プロジェクトキー・名 |
| `title` | `string` | 件名（省略時はファイル名） |
| `status` | `string` | ステータス |
| `assignee` | `string` | 担当者 |
| `issueType` | `string` | 種別 |
| `priority` | `string` | 優先度（`高` / `中` / `低` など） |
| `categories` | `string[]` | カテゴリ名一覧（YAML リスト形式、未設定時は `[]`） |
| `milestones` | `string[]` | マイルストーン名一覧（YAML リスト形式、未設定時は `[]`） |
| `startDate` / `dueDate` | `YYYY-MM-DD` | 開始日・期限日 |
| `url` | `string` | Backlog 課題 URL（外部リンク表示用） |

## インストール

### GitHub Releases から手動インストール

1. Releases ページから最新リリースの `obsidian-task-board-<version>.zip` をダウンロードし、Vault の `.obsidian/plugins/` 配下に展開します（展開すると `obsidian-task-board/` フォルダ内に `manifest.json`・`main.js`・`styles.css` の 3 ファイルのみが配置されます）。
   - 個別に `manifest.json`, `main.js`, `styles.css` をダウンロードして `.obsidian/plugins/obsidian-task-board/` に配置することもできます。
2. Obsidian の「設定」→「コミュニティプラグイン」を再読み込みし、**Task Board** を有効化します。

### BRAT を利用する場合

BRAT に本リポジトリ（`xhisashix/obsidian-plugin-task-board`）を登録してインストール・更新できます。

## 設定項目

| 項目 | 初期値 | 説明 |
| :--- | :--- | :--- |
| 対象フォルダ | （空欄） | 指定フォルダ配下のノートのみ抽出（空欄で Vault 全体） |
| テンプレート除外パス | `templates` | 除外するパス（カンマ区切り、大文字・小文字無視） |
| 手動タスク保存先フォルダ | `tasks` | 新規作成時の初期フォルダ |
| 完了扱いとするステータス名 | `完了, done, Closed` | 「完了を隠す」・期限切れ判定で使用 |
| デフォルト表示ビュー | `table` | 新規タブで開いたときの初期ビュー（`table` / `gantt`） |
| ガントチャート初期期間レンジ | `14` | ガント初期表示期間（`14` / `30` / `90`） |

## 開発・テスト・ビルド

```bash
npm install      # 依存パッケージ導入
npm test         # 単体テスト実行 (Vitest)
npm run build    # 型チェック + 本番ビルド (main.js 生成)
npm run dev      # 開発ウォッチビルド
```

## リリース手順

`manifest.json`・`versions.json`・`package.json` のバージョンを更新してコミットした後、セマンティックバージョン（`v` なし）のタグをプッシュすると、GitHub Actions がテスト・ビルドを実行してドラフトリリースを作成します。

```bash
git tag -a 1.0.0 -m "Release 1.0.0"
git push origin 1.0.0
```
