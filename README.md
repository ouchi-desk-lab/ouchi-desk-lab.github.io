# 比較アフィリエイトサイトのひな形

稼働中のアフィリエイトサイトから切り出した、**別ジャンルの比較メディアを量産するためのひな形**です。
Node 製の自作静的サイトジェネレーターで、Markdown を1本置くと記事が1ページ増えます。GitHub Actions で GitHub Pages に自動公開します。

- サイト固有の値（サイト名・URL・アフィリエイトID・広告・解析・連絡先・カテゴリ）は **`src/lib/config.mjs` に集約**
- ジャンル固有の編集方針は **`docs/editorial-policy.md`**（記事生成とエージェントが読む）
- 全サイト共通の編集ルールは `scripts/generate-article.mjs` の `SYSTEM` 定数

---

## 新しいサイトを立ち上げる手順

### ① フォルダをコピーする

```bash
cd site-template
node scripts/new-site.mjs camp-lab     # ../camp-lab に作られる（node_modules・dist・.git は除外）
cd ../camp-lab
npm install
npm run dev                            # build + http://localhost:4321
```

手でコピーする場合は、`node_modules`・`dist`・`.git` を除いてフォルダごと複製し、`package.json` の `name` を変えます。

### ② `src/lib/config.mjs` を埋める

各項目に日本語のコメントがあります。最低限、次を入れます。

| 項目 | 入れるもの |
|---|---|
| `site.name` / `tagline` / `description` | サイト名・キャッチコピー・説明文 |
| `site.genre` | 扱うジャンルを短い名詞句で（固定ページや比較表の注記に入る） |
| `site.url` / `site.base` | 公開URL（独自ドメインなら `base` は空） |
| `site.author` / `owner.*` | 運営者名・開設時期・紹介文・連絡先メール |
| `affiliate.amazonTag` | ⑦で作るトラッキングID |
| `analytics.gaId` | GA4 の測定ID（任意） |
| `ads.adsenseClient` | ⑨まで空のまま |
| `sisterSite` / `site.extraSitemaps` | 同じドメインに別サイトがある場合だけ |

未記入の項目があると、ビルド時に `ℹ️ src/lib/config.mjs が未設定です` と表示されます（ビルドは止まりません）。

**固定ページ**（`src/content/pages/` の運営者情報・お問い合わせ・免責事項・プライバシーポリシー）は、本文中の `{{site.name}}`・`{{site.genre}}`・`{{owner.name}}`・`{{owner.since}}`・`{{owner.profile}}` などがビルド時に config の値へ置き換わります。config に無い名前を書くとビルドが失敗します。そのほかの特殊コメント:

- `<!-- CONTACT -->` … `owner.contactFormUrl` / `contactEmail` から連絡先ブロックを出す
- `<!-- CATEGORIES -->` … `categories` からカテゴリ一覧を出す

固定ページは汎用の文面になっているので、ジャンルに合わせて加筆してください（特に運営者情報の「サイトについて」と、免責事項の「製品の購入・利用に関する責任」。危険を伴うジャンルなら注意書きを足す）。

`public/favicon.svg` は汎用アイコンです（ヘッダーのロゴにも使われる）。色は `public/styles.css` で変えられます。

### ③ `docs/editorial-policy.md` を書く

読者像・評価の軸・数字の前提（試算に使う単価など）・書かないこと・収益の考え方（Amazonの紹介料率、収益の軸になる価格帯）を書きます。「（例）」の行は見本なので書き換えて消します。
このファイルは記事の自動生成（システムプロンプトの末尾に全文追加）と、`.claude/agents/`・`/grow-revenue` の判断基準として使われます。

### ④ カテゴリを設定する

`src/lib/config.mjs` の `categories` に、ダミーの `category-1` を置き換える形で書きます。キーが URL（`/category/<キー>/`）と記事の `category:` になります。`intro` は2段落・300字以上を目安に（薄いカテゴリページは審査で不利）。
最初は3〜4カテゴリ、各カテゴリに記事が3本以上ある状態を目指します。

記事の書式は `src/content/articles/_sample-article.md` を参照してください。**ファイル名が `_` で始まる記事と `draft: true` の記事はビルドに出ません。** 公開するときは `slug.md` という名前でコピーし、`draft: true` を消します。
ビルドには品質チェックがあり、本文4,500字未満・図版なし・見出しなし・`REPLACE_ASIN` の残り・存在しない内部リンクがあると失敗します（壊れた記事が公開されるのを止めるため）。

記事ネタは `scripts/topics.txt` に1行1トピックで書きます。

### ⑤ GitHub リポジトリを作り、Pages を設定する

```bash
git init && git add . && git commit -m "init"
gh repo create <リポジトリ名> --public --source=. --push
```

- リポジトリの Settings → Pages → Source を「**GitHub Actions**」にする
- `main` に push すると `.github/workflows/deploy.yml` が走り、公開される
- `<ユーザー名>.github.io` という名前のリポジトリならルート公開。それ以外のリポジトリ名で github.io に出すなら `site.base` に `"/<リポジトリ名>"` を入れる（独自ドメインなら不要）

記事の自動生成（任意）:
- Settings → Secrets and variables → Actions に `ANTHROPIC_API_KEY` を登録
- Actions タブ →「記事の自動生成（週次）」→ Run workflow。生成記事は `draft/article-*` ブランチに入るので、確認してから `main` にマージする
- 定期実行（schedule）は**無効の状態**で入っています。有効にする方法は `auto-article.yml` 冒頭のコメントを参照。有効にしたら `watchdog.yml` の schedule も戻す

### ⑥ 独自ドメインを設定する

1. `public/CNAME` を作り、ドメイン名を1行だけ書く（例: `example.com`）。`public/` の中身はそのまま `dist/` にコピーされる
2. DNS を設定する
   - Apex ドメイン（`example.com`）: A レコードを `185.199.108.153` / `185.199.109.153` / `185.199.110.153` / `185.199.111.153` の4つ（IPv6 も使うなら AAAA を `2606:50c0:8000::153` 〜 `8003::153`）
   - サブドメイン（`www.example.com` など）: CNAME を `<ユーザー名>.github.io` に向ける
3. リポジトリの Settings → Pages → Custom domain にドメインを入れ、反映後に「Enforce HTTPS」をオンにする
4. `src/lib/config.mjs` の `site.url` を `https://example.com`、`site.base` を `""` にして push

最新の IP アドレスは GitHub Docs の「Managing a custom domain for your GitHub Pages site」で確認してください。

### ⑦ Amazonアソシエイトにサイトを追加し、トラッキングIDを作る

1. アソシエイト・セントラル → アカウント設定 →「Webサイトおよびモバイルアプリの情報の編集」で新サイトのURLを追加
2. 「トラッキングIDの管理」でこのサイト用のIDを作る（サイトごとに分けると、どのサイトの売上か分かる）
3. `affiliate.amazonTag` に入れてビルド・push

商品リンクは、検証済みのASINだけを記事の `affiliate.amazon` に書きます。未確認の商品は `"search"`（Amazonの検索結果へのリンクになり、ボタンも「Amazonで検索」と表示）。
Amazon.co.jp は WebFetch を 503 で拒否するため、ASINの検証はブラウザで商品ページを開いて `#productTitle` を読みます（手順は `.claude/skills/grow-revenue/SKILL.md`）。

### ⑧ Search Console に登録する

1. [Search Console](https://search.google.com/search-console) でプロパティを追加
   - 独自ドメインなら「ドメイン」プロパティ（DNS の TXT レコードで確認）が楽
   - URL プレフィックスで HTML ファイル確認を使う場合は、配布された `google*.html` を `public/` に置いて push
2. サイトマップ `https://<ドメイン>/sitemap.xml` を送信（ビルドが自動生成。`robots.txt` にも記載済み）

### ⑨ AdSense（最初のサイトが審査を通過してから）

AdSense はアカウント単位の審査です。**最初のサイトが通過してから**、AdSense の「サイト」に新しいサイトを追加します。

1. AdSense 管理画面 → サイト → 新しいサイトを追加
2. `ads.adsenseClient` に `ca-pub-...` を入れてビルド・push（審査用のタグと `ads.txt` が自動で出る）
3. 審査を申請。審査中は大量の記事追加や構成の大きな変更を避け、`docs/revenue-log.md` の「次回への申し送り」に審査中である旨を書いておく
4. 通過後、広告ユニットを作り `ads.slots.inArticle` などにスロットIDを入れる（スロットが空のうちは広告枠を一切出さない）

審査前に揃えておくもの: 固定ページ4枚（運営者情報・お問い合わせ・免責事項・プライバシーポリシー）、連絡先メール、各カテゴリに十分な記事。

---

## ファイルの場所

| やりたいこと | 触るファイル |
|---|---|
| サイト名・URL・ID・連絡先・カテゴリ | `src/lib/config.mjs` |
| ジャンル固有の編集方針 | `docs/editorial-policy.md` |
| 全サイト共通の編集ルール | `scripts/generate-article.mjs` の `SYSTEM` |
| 固定ページの文面 | `src/content/pages/*.md` |
| 記事 | `src/content/articles/*.md`（書式見本は `_sample-article.md`） |
| 見た目 | `public/styles.css`・`public/favicon.svg` |
| 記事ネタ | `scripts/topics.txt` |
| 売上と施策の記録 | `docs/revenue-log.md` |
| 収益化サイクル（Claude Code） | `/grow-revenue`（`.claude/skills/grow-revenue/SKILL.md`、`.claude/agents/*`） |

## コマンド

```bash
npm run build      # dist/ を生成（品質チェック付き）
npm run serve      # dist/ を http://localhost:4321 で配信
npm run dev        # build + serve
npm run new -- "トピック"          # Claude API で記事を1本生成（ANTHROPIC_API_KEY が必要）
npm run new-site -- <フォルダ名>   # このひな形を新しいフォルダにコピー
```
