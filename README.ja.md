# super-er-diagram

[![npm](https://img.shields.io/npm/v/super-er-diagram)](https://www.npmjs.com/package/super-er-diagram)
[![ci](https://github.com/sss1889/super-er-diagram/actions/workflows/ci.yml/badge.svg)](https://github.com/sss1889/super-er-diagram/actions/workflows/ci.yml)
[![license](https://img.shields.io/npm/l/super-er-diagram)](LICENSE)

[English](README.md) | **日本語**

**一枚の図に収まらなくなったデータベースのための、二層式ER図。**

従来のER図は、性質の違う二つの問いに一枚で答えようとしています。
「どんなテーブルがあり、どう関係しているのか」と「このテーブルにはどんな
カラムがあるのか」です。テーブルが50を超えたあたりで、後者の情報が前者を
物理的に潰します — ボックスは縦に伸び、矢印は交錯し、誰も図を更新しなく
なります。

super-er-diagram はこの二つを分離します。

- **全体図** — テーブル名だけをドメイン別クラスタに配置し、ロールバッジと
  FK矢印を添えます。ホバーで関連テーブルだけがハイライトされます。
- **クリックで詳細** — カラム・型・PK/FKバッジ・相互リンクがサイドパネルに
  一テーブルずつ表示されます。

ビューワは人に渡しやすい作りです。選択中のテーブルは URL に入るので
（`…/#table=orders`）リンクをそのまま共有できます。サイドバーの検索は
テーブルだけでなくカラム名にも一致します。俯瞰図は SVG / PNG として
ダウンロードでき、設計ドキュメントに貼れます。図はトラックパッドの
ピンチ（または Ctrl / ⌘ を押しながらスクロール）で拡大縮小でき、背景を
ドラッグすると移動できます。

ドメイン分類以外はすべてデータベースから直接生成されるため、図が実際の
スキーマから乖離しません。

**▶ [ライブデモ](https://sss1889.github.io/super-er-diagram/)**（架空のAIプロダクトのスキーマ）

![overview](docs/overview.png)

## クイックスタート

```bash
# 1. DBをイントロスペクトして設定ファイルの下書きを作る（PostgreSQL / MySQL / SQLite）
npx super-er-diagram init --url postgres://user:pass@localhost:5432/mydb

# 2. 下書きをレビュー: 各テーブルにドメインを割り当て、ロールを直し、
#    一行説明を書く（AIコーディングエージェントの下書きが効きます — 後述）
$EDITOR super-er-diagram.config.yaml

# 3. 静的ビューワを生成して配信
npx super-er-diagram generate --url postgres://user:pass@localhost:5432/mydb
npx serve er-diagram
```

出力は完全な静的サイトです — GitHub Pages・S3・社内ファイルサーバなど、
どこにでも置けます。

> [!WARNING]
> 生成されるサイトにはスキーマ構造の全体 — 全テーブル・カラム・コメント・
> FK — が含まれます（`data.js`、および `--no-schema-json` を付けない限り
> 生スナップショットの `schema.json` も）。スキーマを見せてよい場所にだけ
> ホストしてください。イントロスペクトには **read-only** のDBユーザーを
> 推奨します — CLI はカタログしか読みませんが、最小権限にコストはありません。

### 接続情報の解決

データベースURLは次の順で解決されます: `--url` フラグ →
設定ファイルの `connection.envVar` が指す環境変数（デフォルト
`DATABASE_URL`）。カレントディレクトリの `.env` は自動で読み込まれます
（設定済みの環境変数が優先）。URLが見つからない場合、CLIはローカルの
既知ポートをスキャンして検出結果をヒントとして表示します。

SQLite はサーバーが要りません。`--url` にファイルを指定します
（`sqlite:app.db`、`file:./dev.db`、または `./db.sqlite3` のようなパス）。
読み取りには Node.js 組み込みのドライバを使うため、Node.js 22.5 以上が
必要です。

### データベースなしで使う

スキーマがすでにファイルにあるなら、データベースを起動する必要はありません。
CI で便利です。

```bash
npx super-er-diagram init --from-prisma prisma/schema.prisma   # ファイル、またはスキーマのディレクトリ
npx super-er-diagram init --from-sql schema.sql                # pg_dump -s、mysqldump -d、sqlite3 .schema など
```

`init` はそのファイルを設定の `connection.schemaFile` に記録するので、
以降は `npx super-er-diagram generate` だけで再生成できます。Prisma スキーマは
`@map` / `@@map` の名前（データベース上の名前）で読み、暗黙の多対多は
`_AToB` という中間テーブルとして現れます。SQL ダンプは文ごとに読みます。
`CREATE TABLE`、`ALTER TABLE … ADD CONSTRAINT`、`CREATE INDEX`、
`CREATE TYPE … AS ENUM`、`COMMENT ON` を解釈し、それ以外は読み飛ばします。

認証情報は設定ファイルには書きません — 設定ファイルはコミットする前提の
ものです。書くのは秘密でないメタ情報だけで、`init` が自動で書き込みます:

```yaml
connection:
  dialect: postgres
  schema: public # PostgreSQLスキーマ
  envVar: DATABASE_URL # URLを読む環境変数名
```

これがあれば、日々の再生成は `npx super-er-diagram generate` だけです。

## 図が乖離しない仕組み

テーブル・カラム・型・外部キー・インデックス・enum の値は `generate` の
たびに `pg_catalog` / `information_schema` から読み直します。外部キーの
カラムがユニークなら、その関係は 1:1 として表示されます。人間（またはAI）が保守するのは
データベースからは分からないことだけで、YAMLファイル一つに収まります:

```yaml
title: "acme / shop-api"
hiddenFkColumns: [organization_id] # テナントキー: パネルには出すが矢印は描かない

domains: # 記述順 = 表示順（左 → 右）
  iam: { name: "認証・組織", short: IAM, color: "#5a5a5a", neutral: true }
  catalog: { name: "カタログ", short: CAT, color: "#c98a3a" }

tables:
  products:
    domain: catalog
    role: hub # hub | tx | child | master | log | join
    description: "販売商品。バリアントと価格の親。"
```

任意のスイッチがあと二つあります:

```yaml
# データベースに外部キー制約が（ほとんど）ない場合、*_id というカラム名から
# 関係を推測します。推測した関係は破線で描かれ、その旨が表示されます。
inferForeignKeys: true

connection:
  schema: [public, billing] # 複数の PostgreSQL スキーマをまとめて読む
```

複数スキーマのとき、先頭のスキーマのテーブルは名前そのまま、それ以外は
`schema.table`（例: `billing.invoices`）という名前になります。設定ファイルの
キーも同じです。

分類していないテーブルは _Uncategorized_ クラスタに入り、CLIが警告します —
クラッシュではなく、それがあなたのTODOリストです。

## AIコーディングエージェントと使う

このツールは Claude Code のようなエージェントに運転させる前提で設計して
います。唯一の創造的な作業 — ドメイン割り当て・ロール・説明文の下書き —
はスキーマを読めるLLMの得意分野そのもので、人間はYAMLの差分をレビュー
するだけです。

SKILL.md 標準のエージェント用スキルを同梱しています。Claude Code 用は
[`.claude/skills/`](.claude/skills/super-er-diagram/SKILL.md)、OpenAI
Codex 用は [`.codex/skills/`](.codex/skills/super-er-diagram/SKILL.md)
（内容は同一、CIで同期を強制）、加えて [AGENTS.md](AGENTS.md) も
あります。プロジェクトへのインストール:

```bash
# パッケージをインストール済みの場合 (npm i -D super-er-diagram):
cp -r node_modules/super-er-diagram/.claude/skills/super-er-diagram .claude/skills/  # Claude Code
cp -r node_modules/super-er-diagram/.codex/skills/super-er-diagram .codex/skills/    # Codex CLI

# npx のみ (node_modules に無い) の場合 — リポジトリから直接取得:
curl -fsSL --create-dirs -o .claude/skills/super-er-diagram/SKILL.md \
  https://raw.githubusercontent.com/sss1889/super-er-diagram/main/.claude/skills/super-er-diagram/SKILL.md
```

あとはエージェントに「ER図を更新して」と頼めば、イントロスペクト →
設定の下書き/追記 → 再生成まで進め、差分を渡してくれます。

## CLIリファレンス

| コマンド   | 用途                                                               |
| ---------- | ------------------------------------------------------------------ |
| `init`     | イントロスペクトして `super-er-diagram.config.yaml` の下書きを作成 |
| `generate` | 静的ビューワを `--out` に生成（デフォルト `er-diagram/`）          |
| `check`    | 設定がデータベースと合っていなければ失敗（終了コード 1）           |
| `diff`     | 保存済みの `schema.json` スナップショットからの変更を表示          |

主なオプション: `--url <db-url>`、`--schema <names>`（PostgreSQLスキーマ。
カンマ区切りで複数指定可、デフォルトは config → `public`）、`--from-prisma <path>` / `--from-sql <path>`（データベースの
代わりにスキーマのファイルを読む）、`--from-json <schema.json>`（前回の
実行が出力したスナップショットを再利用 — CIやテストで便利）、
`--config <path>`、`--out <dir>`、`--no-schema-json`（生スナップショットを
出力に含めない）。

### CIでずれを検知する

`check` は設定とデータベースを比べ、片方にしかないテーブルや、ドメインが
まだ決まっていないテーブルがあると終了コード 1 で終わります。
マイグレーションと同じ CI で回しておくと、テーブルを足したプルリクエストは
分類を済ませるまでマージできません。

```bash
npx super-er-diagram check            # --strict を付けると警告でも失敗
```

`diff` は、`generate` が書き出した `schema.json` スナップショットと現在の
スキーマを比べ、追加・削除・変更されたテーブル、カラム、外部キーを表示します。
`--format markdown` はプルリクエストのコメントにそのまま貼れる形式です。
`--exit-code` を付けると、変更があったときに終了コード 1 で終わります。

```bash
npx super-er-diagram diff --base er-diagram/schema.json --format markdown
```

## データ契約

ビューワは `data.js` が定義する `window.SCHEMA` を描画する静的ページです
（`src/core/types.ts` 参照）。CLIをデータベースに繋げない・繋ぎたくない
場合は、`data.js` をどんな方法で生成しても構いません — 元のブログ記事の
手書きフォーマットもそのまま描画できます。

## 開発

```bash
npm install
npm run dev        # 架空サンプルスキーマでビューワを起動
npm run build      # dist/viewer (vite) + dist/cli (tsc)
npm test           # ユニットテスト (vitest)
npm run test:e2e   # ブラウザスモークテスト (playwright)
```

`examples/fictional/` にはデモ・ドキュメント・テストで使う架空の
23テーブルAIプロダクトスキーマが入っています。

## 背景

100テーブル超のスキーマを、AIエージェントがマイグレーションを書く速度で
保守する中から生まれた記事「**ER図を考え直してみた**」が出発点です。
核となる考え方: _全体の把握と個別の把握を、決して一枚の図に同居させない。_
スキーマからのドキュメント自動生成自体には
[tbls](https://github.com/k1LoW/tbls) という先行事例があります — この
プロジェクトの貢献は二層式の読み体験のほうです。

## ライセンス

MIT
