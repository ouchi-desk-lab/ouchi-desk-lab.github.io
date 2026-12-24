// =============================================================
//  静的サイトビルド
//  src/content/articles/*.md  ->  dist/**/index.html
//  Markdown記事を追加するだけでサイトが増える設計。
// =============================================================
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import matter from "gray-matter";
import { marked } from "marked";
import * as config from "../src/lib/config.mjs";
const { site, categories, ads, sisterSite } = config;
import {
  layout,
  productCard,
  comparisonTable,
  adSlot,
  absUrl,
  contactBlock,
  chartFigure,
  quickPicksBox,
  flowChart,
  expandBlocks,
  amazonTextLink,
} from "../src/lib/templates.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const articlesDir = path.join(root, "src", "content", "articles");
const pagesDir = path.join(root, "src", "content", "pages");
const distDir = path.join(root, "dist");
const publicDir = path.join(root, "public");

// ---- ユーティリティ --------------------------------------------------
function rmrf(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}
function ensure(dir) {
  fs.mkdirSync(dir, { recursive: true });
}
// 内部の絶対リンク（href="/..." src="/...")にベースパスを付与する。
// 外部リンク(http/https)や #アンカーは対象外。
function applyBase(html) {
  const base = site.base || "";
  if (!base) return html;
  return html.replace(/(href|src)="\/(?!\/)/g, `$1="${base}/`);
}
// 「#」で始まるリンクの飛び先が、同じページの中にあるか（押しても動かないボタンを公開しない）。
function checkAnchors(where, html) {
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  const missing = new Set();
  for (const [, id] of html.matchAll(/\shref="#([^"]*)"/g)) {
    if (!ids.has(id) && !ids.has(safeDecode(id))) missing.add("#" + id);
  }
  if (missing.size) {
    buildProblems++;
    console.warn(`⚠️  ${where}: ページ内リンクの飛び先がありません: ${[...missing].join(", ")}`);
  }
}
function safeDecode(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
// 本文の URL に全角文字が続いていないか。「（https://…）は」と裸で書くと、
// 後ろの日本語までリンク先に含まれて 404 になる。[名前](URL) の形で書く。
function checkUrls(where, md) {
  const text = (md || "").replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "");
  const bad = text.match(/https?:\/\/[^\s<>"')\]]*[^\x00-\x7F]/g);
  if (bad) {
    buildProblems++;
    console.warn(`⚠️  ${where}: URL に全角文字が入っています。[名前](URL) の形にしてください → ${bad.join(" / ")}`);
  }
}
function writePage(relPath, html) {
  const out = path.join(distDir, relPath, "index.html");
  ensure(path.dirname(out));
  checkAnchors(relPath || "/", html);
  fs.writeFileSync(out, applyBase(html), "utf8");
}
function copyDir(src, dest) {
  if (!fs.existsSync(src)) return;
  ensure(dest);
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}
const fmtDate = (d) =>
  new Date(d).toLocaleDateString("ja-JP", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

// ---- 記事の読み込み --------------------------------------------------
// 下書きはビルドに出さない:
//   - ファイル名が "_" で始まるもの（例: _sample-article.md。書式見本）
//   - frontmatter に draft: true があるもの
let draftCount = 0;
function loadArticles() {
  if (!fs.existsSync(articlesDir)) return [];
  const files = fs
    .readdirSync(articlesDir)
    .filter((f) => f.endsWith(".md"));
  const articles = [];
  for (const file of files) {
    if (file.startsWith("_")) {
      draftCount++;
      continue;
    }
    const raw = fs.readFileSync(path.join(articlesDir, file), "utf8");
    // 下書きの末尾の社内メモが残ったまま公開しない（2026-12-25）
    if (/ここから下は社内メモ|<!--\s*社内メモ|社内メモ（公開時に消す）/.test(raw)) throw new Error(`${file}: 「ここから下は社内メモ」が残っています。公開の前に、その行から最後まで消してください。`);
    // 画面に出る所に、社内の言い方やファイル名が残っていたら止める（2026-12-25）。リンク先・コメント・slug は画面に出ないので見ない
    { const seen = raw.replace(/<!--[\s\S]*?-->/g, "").replace(/\]\([^)]*\)/g, "]").replace(/^slug:.*$/m, "");
      const hit = seen.match(/既存記事|当社は(?:公式|確認|未確認)|社内(?:メモ|の言い方|向け)|[A-Za-z0-9_-]+\.md\b/);
      if (hit) throw new Error(`${file}: 画面に出る所に「${hit[0]}」があります（社内の言い方・ファイル名）。読む人向けの言い方に直してください。`); }
    const { data, content } = matter(raw);
    if (data.draft === true) {
      draftCount++;
      continue;
    }
    const slug = data.slug || file.replace(/\.md$/, "");
    articles.push({ ...data, slug, markdown: content });
  }
  // 新しい順
  articles.sort((a, b) => new Date(b.date) - new Date(a.date));
  return articles;
}

// ---- 設定値の差し込み ----------------------------------------------
// 固定ページの本文と title / description に書いた {{site.name}} や
// {{owner.contactEmail}} を、src/lib/config.mjs の値に置き換える。
// 書ける名前は config.mjs が export しているもの（site / owner / affiliate /
// analytics / ads / sisterSite …）とそのプロパティ。
// 存在しない名前を書いた場合はビルドを失敗させる（置換漏れの公開を防ぐ）。
function fillPlaceholders(text, where) {
  if (typeof text !== "string") return text;
  return text.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (m, key) => {
    const value = key.split(".").reduce((o, k) => (o == null ? undefined : o[k]), config);
    if (value == null || typeof value === "object") {
      buildProblems++;
      console.warn(`⚠️  ${where}: {{${key}}} は src/lib/config.mjs にありません。`);
      return m;
    }
    return String(value);
  });
}

// ---- 固定ページの読み込み（運営者情報・プライバシー・お問い合わせ等）---
function loadPages() {
  if (!fs.existsSync(pagesDir)) return [];
  const files = fs.readdirSync(pagesDir).filter((f) => f.endsWith(".md"));
  return files.map((file) => {
    const raw = fs.readFileSync(path.join(pagesDir, file), "utf8");
    const { data, content } = matter(raw);
    const slug = data.slug || file.replace(/\.md$/, "");
    const where = `pages/${file}`;
    return {
      ...data,
      title: fillPlaceholders(data.title, where),
      description: fillPlaceholders(data.description, where),
      slug,
      markdown: fillPlaceholders(content, where),
    };
  });
}

// ---- 記事本文レンダリング -------------------------------------------
// Markdown中に置いた特殊コメントを部品に置換する:
//   <!-- PRODUCTS -->    -> 商品カード一覧
//   <!-- COMPARE -->     -> 比較表
//   <!-- AD -->          -> 記事内広告
//   <!-- FIGURE -->      -> frontmatter の chart: から作る図版
//   <!-- FLOW -->        -> frontmatter の flow: から作る選び方フローチャート
//   <!-- QUICKPICKS -->  -> frontmatter の quickPicks: の結論ボックス
//                           （置かなければ本文の先頭に自動で入る）
//   :::point など        -> 囲み枠・折りたたみ（templates.mjs の expandBlocks 参照）
// ビルド中に見つかった品質上の問題の数。1件でもあればビルドを失敗させ、
// 壊れたページや薄い記事が自動デプロイで公開されるのを止める。
let buildProblems = 0;
let knownSlugs = new Set();

// 部品のHTMLから空白だけの行を取り除く。
// Markdown は空白行で HTML のかたまりを終わりとみなすため、値段や理由が空のときに
// できる空白行が残っていると、続きのHTMLがコードとして文字のまま表示されてしまう。
const compact = (h) => h.replace(/\n[ \t]*(?=\r?\n)/g, "");

function renderArticleBody(article) {
  let md = article.markdown;
  checkUrls(article.slug, md);
  const cards = /<!--\s*PRODUCTS\s*-->/.test(md) && (article.products || []).length > 0;

  const cardsHtml = (article.products || [])
    .map((p, i) => compact(productCard(p, i + 1, article.priceCheckedOn)))
    .join("\n");
  const tableHtml = compact(comparisonTable(article.products, article.priceCheckedOn));

  md = md
    .replace(/<!--\s*PRODUCTS\s*-->/g, `\n<div class="products">${cardsHtml}</div>\n`)
    .replace(/<!--\s*COMPARE\s*-->/g, `\n${tableHtml}\n`)
    .replace(/<!--\s*AD\s*-->/g, `\n${adSlot("inArticle")}\n`)
    .replace(/<!--\s*FIGURE\s*-->/g, `\n${compact(chartFigure(article.chart))}\n`);

  // 選び方フローチャート
  if (article.flow) {
    if (!/<!--\s*FLOW\s*-->/.test(md)) {
      buildProblems++;
      console.warn(`⚠️  ${article.slug}: frontmatter に flow: がありますが、本文に <!-- FLOW --> がありません。`);
    }
    const missing = Object.values(article.flow.nodes || {})
      .flatMap((n) => [n.yes, n.no, ...(n.options || []).map((o) => o.next)])
      .filter((id) => id && !(article.flow.nodes || {})[id]);
    if (!article.flow.nodes?.[article.flow.start] || missing.length) {
      buildProblems++;
      console.warn(`⚠️  ${article.slug}: flow の行き先が見つかりません: ${[article.flow.start, ...missing].filter((id) => !article.flow.nodes?.[id]).join(", ")}`);
    }
  }
  md = md.replace(/<!--\s*FLOW\s*-->/g, `\n${compact(flowChart(article.flow, article.products, { cards }))}\n`);

  // 結論ボックス（置き場所の指定がなければ本文の先頭）
  if (article.quickPicks) {
    const box = `\n${compact(quickPicksBox(article.quickPicks, article.products, { cards }))}\n`;
    md = /<!--\s*QUICKPICKS\s*-->/.test(md)
      ? md.replace(/<!--\s*QUICKPICKS\s*-->/g, box)
      : box + "\n" + md;
  }

  // 囲み枠・折りたたみ
  md = expandBlocks(md, (msg) => {
    buildProblems++;
    console.warn(`⚠️  ${article.slug}: ${msg}`);
  });

  // 本文中の商品リンク [商品名](amazon:ASIN)
  md = md.replace(/\[([^\]\n]+)\]\(amazon:([A-Z0-9]{10})\)/g, (m, text, asin) => amazonTextLink(text, asin));
  if (/\]\(amazon:/.test(md)) {
    buildProblems++;
    console.warn(`⚠️  ${article.slug}: [商品名](amazon:ASIN) の書き方が正しくありません（ASIN は英大文字と数字の10桁）。`);
  }

  let html = marked.parse(md);

  // 図版のSVGを横スクロール用のコンテナで包む。
  // スマートフォンの幅に合わせて縮小すると図の中の文字が5px前後になり読めないため、
  // 縮小せずに横スクロールさせる（説明文は折り返したままにしたいのでSVGだけを包む）。
  html = html.replace(
    /(<figure class="figure">\s*)(<svg[\s\S]*?<\/svg>)/g,
    (m, head, svg) => `${head}<div class="figure-scroll">${svg}</div>`
  );

  // Markdownの取りこぼし検出。日本語では「**強調（かっこ）**」のように
  // 閉じ記号の直前が全角句読点だと marked が強調と解釈せず、
  // アスタリスクがそのまま本文に残ってしまう。ビルド時に警告する。
  // タグを外した本文（コードは除く）で探す。リンクなどのタグが間に入っても見落とさない。
  const plainText = html
    .replace(/<(pre|code|script|style)[\s\S]*?<\/\1>/g, "")
    .replace(/<[^>]+>/g, "");
  const leftovers = plainText.match(/.{0,20}\*\*.{0,20}/g);
  if (leftovers) {
    buildProblems++;
    console.warn(
      `⚠️  ${article.slug}: Markdownの強調が変換されていません → ${leftovers.join(" / ")}`
    );
  }

  // 囲み枠の記法（:::）が変換されずに本文へ残っていないか。
  // 段落の途中に :::point などを書くと行頭にならず、そのまま表示されてしまう。
  if (/(^|>|\n)\s*:::/.test(html.replace(/<pre[\s\S]*?<\/pre>/g, ""))) {
    buildProblems++;
    console.warn(`⚠️  ${article.slug}: ::: が変換されずに残っています。::: は前後に空行を入れ、行頭に書いてください。`);
  }

  // 埋め込んだHTML（インラインSVGなど）がエスケープされて本文に出ていないか。
  // ブロック内に空行があると marked がHTMLブロックを打ち切り、
  // 続きがそのままコードとして表示されてしまう（＝図版内は空行禁止）。
  const escaped = html.match(new RegExp("&lt;(svg|g|rect|text|line|path)\\b", "g"));
  if (escaped) {
    buildProblems++;
    console.warn(
      `⚠️  ${article.slug}: 埋め込みHTMLがエスケープされています（${escaped.length}箇所）。図版ブロック内の空行を削除してください。`
    );
  }

  // 商品カードなどの部品のHTMLタグが、文字のまま本文に出ていないか。
  const escapedTags = html.match(
    /&lt;\/?(div|p|ul|ol|li|span|a|h[1-6]|strong|small|table|thead|tbody|tr|td|th|aside|section|details|summary|button|figure|figcaption)\b/g
  );
  if (escapedTags) {
    buildProblems++;
    console.warn(
      `⚠️  ${article.slug}: 部品のHTMLが文字として表示されています（${escapedTags.length}箇所）。部品の中の空白行を確認してください。`
    );
  }

  return html;
}

// 記事1本ごとの最低ラインを確認する。
// 自動生成された記事がそのまま公開されると、
// 薄い記事・図版なしの記事が積み上がってサイト全体の評価を下げるため、
// ここで止めて人が手を入れるきっかけにする。
function checkArticleQuality(article) {
  const md = article.markdown || "";
  // 図版・コードブロックを除いた地の文の分量で判定する。
  const prose = md
    .replace(/<figure[\s\S]*?<\/figure>/g, "")
    .replace(/```[\s\S]*?```/g, "");
  // 比較記事は商品カードの本文が frontmatter 側にあるため、そのぶんも数える。
  const productText = (article.products || [])
    .map((p) => [p.name, p.spec, p.price, ...(p.pros || []), ...(p.cons || [])].join(""))
    .join("");
  const chars = (prose + productText).replace(/\s/g, "").length;

  if (chars < 4500) {
    buildProblems++;
    console.warn(
      `⚠️  ${article.slug}: 本文が ${chars} 字しかありません（図版・コード除く。最低4,500字）。加筆してください。`
    );
  }
  if (!md.includes("<figure") && !article.chart) {
    buildProblems++;
    console.warn(
      `⚠️  ${article.slug}: 図解（<figure>）がありません。オリジナルの図版を最低1点入れてください。`
    );
  }
  if (!/^##\s/m.test(md.split("\n").slice(1).join("\n"))) {
    buildProblems++;
    console.warn(`⚠️  ${article.slug}: 見出し（##）がありません。`);
  }
  // ASINプレースホルダが残ったまま公開しない（人のレビューを必須にする）。
  const hasPlaceholder =
    /REPLACE_ASIN/.test(md) ||
    (article.products || []).some((p) => /REPLACE_ASIN/.test(p.affiliate?.amazon || ""));
  if (hasPlaceholder) {
    buildProblems++;
    console.warn(`⚠️  ${article.slug}: REPLACE_ASIN が残っています。実在するASINに差し替えるか、affiliate.amazon を空にしてください。`);
  }
  // 存在しない記事への内部リンク（404）を公開しない。
  for (const m of md.matchAll(/\]\((\/[^)\s#]*)\)/g)) {
    const href = m[1];
    const am = href.match(/^\/articles\/([^/]+)\/?$/);
    const known =
      (am && knownSlugs.has(am[1])) ||
      /^\/(category\/[^/]+|about|privacy|disclaimer|contact)\/?$/.test(href) ||
      href === "/" ||
      (sisterSite.url && sisterSite.url.startsWith("/") && href.startsWith(sisterSite.url));
    if (!known) {
      buildProblems++;
      console.warn(`⚠️  ${article.slug}: 存在しないページへの内部リンクがあります: ${href}`);
    }
  }
}

// ---- 各ページ生成 ----------------------------------------------------
function buildArticlePage(article) {
  const cat = categories[article.category];
  const bodyHtml = renderArticleBody(article);
  const canonical = absUrl(`/articles/${article.slug}/`);
  const body = `
<article class="article">
  <nav class="breadcrumb"><a href="/">ホーム</a> › ${
    cat ? `<a href="/category/${article.category}/">${cat.label}</a> › ` : ""
  }<span>${article.title}</span></nav>
  <header class="article-head">
    <div class="badges">
      ${cat ? `<span class="badge">${cat.emoji} ${cat.label}</span>` : ""}
      <span class="date">公開: ${fmtDate(article.date)}</span>
      ${
        article.updated && article.updated !== article.date
          ? `<span class="date">更新: ${fmtDate(article.updated)}</span>`
          : ""
      }
    </div>
    <h1>${article.title}</h1>
    <p class="pr-note">【PR】本記事にはアフィリエイト広告（Amazonアソシエイト等）が含まれています。</p>
    <p class="lead">${article.description || ""}</p>
  </header>
  <div class="article-body">
    ${bodyHtml}
  </div>
  <div class="article-foot">
    ${adSlot("inArticle")}
  </div>
</article>`;
  writePage(`articles/${article.slug}`, layout({
    title: `${article.title} | ${site.name}`,
    description: article.description,
    canonical,
    body,
    article,
    breadcrumbs: [
      { name: "ホーム", path: "/" },
      ...(cat ? [{ name: cat.label, path: `/category/${article.category}/` }] : []),
      { name: article.title, path: `/articles/${article.slug}/` },
    ],
  }));
}

function articleCard(a) {
  const cat = categories[a.category];
  return `
<a class="card" href="/articles/${a.slug}/">
  <div class="card-body">
    ${cat ? `<span class="badge small">${cat.emoji} ${cat.label}</span>` : ""}
    <h3>${a.title}</h3>
    <p>${a.description || ""}</p>
    <span class="card-date">${fmtDate(a.date)}</span>
  </div>
</a>`;
}

function buildHome(articles) {
  const cards = articles.length
    ? articles.map(articleCard).join("\n")
    : `<p class="empty">記事はまだありません。</p>`;
  const body = `
<section class="hero">
  <h1>${site.tagline}</h1>
  <p>${site.description}</p>
</section>
<section class="latest">
  <h2>新着・注目の比較記事</h2>
  <div class="card-grid">${cards}</div>
</section>`;
  writePage("", layout({
    title: `${site.name} — ${site.tagline}`,
    description: site.description,
    canonical: absUrl("/"),
    body,
    isHome: true,
  }));
}

function buildCategoryPages(articles) {
  for (const [slug, cat] of Object.entries(categories)) {
    const list = articles.filter((a) => a.category === slug);
    const cards = list.length
      ? list.map(articleCard).join("\n")
      : `<p class="empty">このカテゴリの記事はまだありません。</p>`;
    const body = `
<nav class="breadcrumb"><a href="/">ホーム</a> › <span>${cat.label}</span></nav>
<section class="cat-head">
  <h1>${cat.emoji} ${cat.label} の記事</h1>
  ${cat.intro ? cat.intro.split(/\n{2,}/).map((s) => `<p class="cat-intro">${s.trim()}</p>`).join("") : ""}
</section>
<div class="card-grid">${cards}</div>`;
    writePage(`category/${slug}`, layout({
      title: `${cat.label}の比較記事 | ${site.name}`,
      // 紹介文（intro）は長いので使わない。検索結果用の短い文を config の metaDescription に書く。
      description: cat.metaDescription || `${cat.label}に関する${site.genre}の比較記事一覧。`,
      canonical: absUrl(`/category/${slug}/`),
      body,
      breadcrumbs: [
        { name: "ホーム", path: "/" },
        { name: cat.label, path: `/category/${slug}/` },
      ],
    }));
  }
}

// 固定ページ生成。Markdown中の特殊コメントを置換する:
//   <!-- CONTACT -->     -> 連絡先ブロック（config の owner から）
//   <!-- CATEGORIES -->  -> カテゴリ一覧（config の categories から）
function categoryList() {
  return Object.entries(categories)
    .map(([slug, c]) => `- [${c.emoji} ${c.label}](/category/${slug}/)`)
    .join("\n");
}
function buildStaticPage(page) {
  const canonical = absUrl(`/${page.slug}/`);
  checkUrls(page.slug, page.markdown);
  let md = page.markdown
    .replace(/<!--\s*CONTACT\s*-->/g, contactBlock())
    .replace(/<!--\s*CATEGORIES\s*-->/g, `\n${categoryList()}\n`);
  const html = marked.parse(md);
  const body = `
<article class="page">
  <nav class="breadcrumb"><a href="/">ホーム</a> › <span>${page.title}</span></nav>
  <h1>${page.title}</h1>
  <div class="article-body">
    ${html}
  </div>
</article>`;
  writePage(page.slug, layout({
    title: `${page.title} | ${site.name}`,
    description: page.description,
    canonical,
    body,
  }));
}

function buildSitemap(articles, pages) {
  // 記事の最終更新日（updated があればそれ、なければ公開日）を lastmod に出す。
  const iso = (d) => new Date(d).toISOString().slice(0, 10);
  // トップとカテゴリーは記事の一覧なので、中身が変わるのは新しい記事を出した日だけ。
  // 一覧に載る記事のうち、いちばん新しい公開日を出す（記事を直しただけでは動かさない）。
  const newest = (list) =>
    list.length ? iso(Math.max(...list.map((a) => new Date(a.date).getTime()))) : null;

  const urls = [
    { loc: absUrl("/"), lastmod: newest(articles) },
    ...Object.keys(categories).map((s) => ({
      loc: absUrl(`/category/${s}/`),
      lastmod: newest(articles.filter((a) => a.category === s)),
    })),
    ...articles.map((a) => ({
      loc: absUrl(`/articles/${a.slug}/`),
      lastmod: iso(a.updated || a.date),
    })),
    ...pages.map((p) => ({ loc: absUrl(`/${p.slug}/`), lastmod: null })),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) =>
      `  <url><loc>${u.loc}</loc>${
        u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ""
      }</url>`
  )
  .join("\n")}
</urlset>`;
  fs.writeFileSync(path.join(distDir, "sitemap.xml"), xml, "utf8");
}

function buildRss(articles) {
  const items = articles
    .slice(0, 20)
    .map(
      (a) => `  <item>
    <title>${a.title}</title>
    <link>${absUrl(`/articles/${a.slug}/`)}</link>
    <guid>${absUrl(`/articles/${a.slug}/`)}</guid>
    <pubDate>${new Date(a.date).toUTCString()}</pubDate>
    <description><![CDATA[${a.description || ""}]]></description>
  </item>`
    )
    .join("\n");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
<channel>
  <title>${site.name}</title>
  <link>${absUrl("/")}</link>
  <description>${site.description}</description>
${items}
</channel>
</rss>`;
  fs.writeFileSync(path.join(distDir, "rss.xml"), xml, "utf8");
}

function buildRobots() {
  // 同じドメインの別プロジェクト（姉妹サイトなど）のサイトマップは
  // config の site.extraSitemaps に書く。robots.txt はサイトルートのものしか
  // 読まれないため、サブディレクトリ側に置いた robots.txt はクローラに無視される。
  const sitemaps = [absUrl("/sitemap.xml"), ...(site.extraSitemaps || [])];
  const txt =
    `User-agent: *\nAllow: /\n` +
    sitemaps.map((s) => `Sitemap: ${s}\n`).join("");
  fs.writeFileSync(path.join(distDir, "robots.txt"), txt, "utf8");
}

// AdSense審査・広告配信に必要な ads.txt。
// adsenseClient が空のうちは生成しない（no-op）。
function buildAdsTxt() {
  if (!ads.adsenseClient) return;
  const pubId = ads.adsenseClient.replace(/^ca-/, "");
  const txt = `google.com, ${pubId}, DIRECT, f08c47fec0942fa0\n`;
  fs.writeFileSync(path.join(distDir, "ads.txt"), txt, "utf8");
}

// ---- 実行 ------------------------------------------------------------
// GitHub Pages は dist/404.html を存在しないURLの応答に使う。
function build404() {
  const links = Object.entries(categories)
    .map(([slug, c]) => `<li><a href="/category/${slug}/">${c.emoji} ${c.label}</a></li>`)
    .join("");
  const html = layout({
    title: `ページが見つかりません | ${site.name}`,
    description: "お探しのページは見つかりませんでした。",
    canonical: "",
    noindex: true,
    body: `
<section class="cat-head">
  <h1>ページが見つかりません</h1>
  <p>お探しのページは移動または削除された可能性があります。<a href="/">トップページ</a>または各カテゴリからお探しください。</p>
  <ul>${links}</ul>
</section>`,
  });
  fs.writeFileSync(path.join(distDir, "404.html"), applyBase(html), "utf8");
}

// config.mjs にプレースホルダが残っていないかを知らせる（公開前の確認用）。
// テンプレートのままでもビルドは通すため、ここでは警告だけでビルドは止めない。
function warnUnfilledConfig() {
  const todo = [];
  if ([site.name, site.tagline, site.description].some((v) => /^SITE_/.test(v)) || site.genre === "GENRE")
    todo.push("site（name / tagline / genre / description）");
  if (/example\.com/.test(site.url)) todo.push("site.url");
  if (!config.owner.contactEmail && !config.owner.contactFormUrl) todo.push("owner.contactEmail");
  if (!config.affiliate.amazonTag) todo.push("affiliate.amazonTag");
  if (todo.length)
    console.warn(`ℹ️  src/lib/config.mjs が未設定です（公開前に記入）: ${todo.join(" / ")}`);
}

function main() {
  warnUnfilledConfig();
  rmrf(distDir);
  ensure(distDir);

  // public/（styles.css・画像など）をそのままコピー
  copyDir(publicDir, distDir);

  const articles = loadArticles();
  const pages = loadPages();
  buildHome(articles);
  buildCategoryPages(articles);
  knownSlugs = new Set(articles.map((a) => a.slug));
  articles.forEach(checkArticleQuality);
  articles.forEach(buildArticlePage);
  pages.forEach(buildStaticPage);
  buildSitemap(articles, pages);
  buildRss(articles);
  buildRobots();
  buildAdsTxt();
  build404();

  console.log(
    `✅ ビルド完了: 記事 ${articles.length} 本（下書き ${draftCount} 本は除外） / 固定ページ ${pages.length} 枚 / 出力先 dist/`
  );
  articles.forEach((a) => console.log(`   - /articles/${a.slug}/  (${a.title})`));
  pages.forEach((p) => console.log(`   - /${p.slug}/  (${p.title})`));

  if (buildProblems > 0) {
    console.error(
      `\n❌ 品質チェックで ${buildProblems} 件の問題が見つかりました。上の警告を直してから公開してください。`
    );
    process.exitCode = 1;
  }
}

main();
