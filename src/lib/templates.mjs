import { site, affiliate, ads, analytics, categories, owner, sisterSite } from "./config.mjs";

// ベースパス付きの内部リンク（例: "/articles/x/" -> "/repo-name/articles/x/"）
export const withBase = (p = "/") => (site.base || "") + p;
// 絶対URL（canonical / OGP / sitemap / rss 用）
export const absUrl = (p = "/") => site.url + (site.base || "") + p;

const esc = (s = "") =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

// ---- アフィリンク生成 -------------------------------------------------
// frontmatter の product.affiliate.amazon などが「ASIN」または「URL」でも動くようにする。
// ref が実在ASIN/URLでない（＝検索結果へのフォールバック）かを判定する。
// リンク先が商品ページなのか検索結果なのかでボタン表記を変え、
// 読者に「どこへ飛ぶか」を正しく伝えるために使う。
export function isAmazonSearchFallback(ref) {
  return !(ref && (/^https?:\/\//.test(ref) || !/^(REPLACE|search$)/i.test(ref)));
}

function amazonUrl(ref, name) {
  // frontmatter に affiliate.amazon の指定がなければ、リンクそのものを作らない。
  // 無料ソフトのように「Amazonで売っていないもの」に検索リンクが付くのを防ぐ。
  if (!ref) return null;
  let url;
  if (ref && /^https?:\/\//.test(ref)) {
    url = ref; // フルURL指定
  } else if (ref && !/^(REPLACE|search$)/i.test(ref)) {
    url = `https://www.amazon.co.jp/dp/${encodeURIComponent(ref)}`; // 実在ASIN
  } else if (name) {
    // amazon: "search"（ASIN未確認）/プレースホルダ時は製品名の検索リンクにフォールバック。
    // 常に有効なリンクになり、誤った商品ページへ飛ぶ事故を防げる。
    url = `https://www.amazon.co.jp/s?k=${encodeURIComponent(name)}`;
  } else {
    return null;
  }
  if (affiliate.amazonTag) {
    const sep = url.includes("?") ? "&" : "?";
    url += `${sep}tag=${affiliate.amazonTag}`;
  }
  return url;
}

function rakutenUrl(ref) {
  if (!ref) return null;
  return ref; // 楽天は生成URLをそのまま貼る運用
}

// ---- 広告スロット ----------------------------------------------------
export function adSlot(kind = "inArticle") {
  const slotId = ads.slots[kind];
  if (ads.adsenseClient && slotId) {
    return `
<div class="ad-slot">
  <span class="ad-label">スポンサーリンク</span>
  <ins class="adsbygoogle"
       style="display:block"
       data-ad-client="${esc(ads.adsenseClient)}"
       data-ad-slot="${esc(slotId)}"
       data-ad-format="auto"
       data-full-width-responsive="true"></ins>
  <script>(adsbygoogle = window.adsbygoogle || []).push({});</script>
</div>`;
  }
  // スロット未設定時は「何も出力しない」。
  // 空の広告枠プレースホルダを並べると、AdSense審査で
  // 「広告のための箱だけが用意された未完成サイト」と見なされ減点される。
  return "";
}

// ---- お問い合わせブロック --------------------------------------------
// 固定ページ内の <!-- CONTACT --> を、設定に応じたフォーム/メール表示に置換。
export function contactBlock() {
  if (owner.contactFormUrl) {
    return `<p><a class="btn" href="${esc(
      owner.contactFormUrl
    )}" target="_blank" rel="noopener">お問い合わせフォームを開く</a></p>`;
  }
  if (owner.contactEmail && !/^REPLACE/i.test(owner.contactEmail)) {
    const e = esc(owner.contactEmail);
    return `<p>メールでのお問い合わせは下記アドレスまでお願いいたします。</p>
<p class="contact-email"><a href="mailto:${e}">${e}</a></p>`;
  }
  return `<p class="empty">現在、お問い合わせ先を準備中です。近日中に公開いたします。</p>`;
}

// ---- 商品カード ------------------------------------------------------
export function productCard(p, rank) {
  const amazon = amazonUrl(p.affiliate?.amazon, p.name);
  const rakuten = rakutenUrl(p.affiliate?.rakuten);
  const stars =
    p.rating != null
      ? `<span class="stars" title="編集部スコア ${p.rating} / 5.0（公開スペック・価格・入手性から編集部が採点した用途適合度の目安です）">${"★".repeat(
          Math.round(p.rating)
        )}${"☆".repeat(5 - Math.round(p.rating))} <b>${p.rating}</b><small class="stars-note">編集部スコア</small></span>`
      : "";
  const pros = (p.pros || [])
    .map((x) => `<li class="pro">${esc(x)}</li>`)
    .join("");
  const cons = (p.cons || [])
    .map((x) => `<li class="con">${esc(x)}</li>`)
    .join("");

  const buttons = [];
  if (amazon) {
    // 検索結果に飛ぶ場合は「Amazonで検索」と正直に表示する。
    const label = isAmazonSearchFallback(p.affiliate?.amazon)
      ? "Amazonで検索"
      : "Amazonで見る";
    buttons.push(
      `<a class="btn btn-amazon" href="${esc(
        amazon
      )}" rel="${affiliate.rel}" target="_blank">${label}</a>`
    );
  }
  if (p.official)
    buttons.push(
      `<a class="btn btn-official" href="${esc(
        p.official
      )}" rel="nofollow noopener" target="_blank">公式サイト</a>`
    );
  if (rakuten)
    buttons.push(
      `<a class="btn btn-rakuten" href="${esc(
        rakuten
      )}" rel="${affiliate.rel}" target="_blank">楽天で見る</a>`
    );
  // 購入リンクがない項目（自作構成など）では、CTA自体を出さない。
  // 「リンク準備中」のような空ボタンは未完成のサイトに見えるため置かない。
  const btnHtml = buttons.join("");

  return `
<div class="product-card" id="p-${rank}">
  <div class="pc-rank">${rank}</div>
  <div class="pc-body">
    <h3 class="pc-name">${esc(p.name)}</h3>
    ${
      stars || p.price
        ? `<div class="pc-meta">${stars}${p.price ? ` <span class="price">${esc(p.price)}</span>` : ""}</div>`
        : ""
    }
    ${
      p.spec
        ? `<p class="pc-spec">${esc(p.spec)}</p>`
        : ""
    }
    <div class="pc-proscons">
      <ul class="proscons-list">${pros}${cons}</ul>
    </div>
    ${btnHtml ? `<div class="pc-cta">${btnHtml}</div>` : ""}
  </div>
</div>`;
}

// ---- 比較表 ----------------------------------------------------------
export function comparisonTable(products, priceCheckedOn = "") {
  if (!products || products.length === 0) return "";
  const rows = products
    .map((p) => {
      const amazon = amazonUrl(p.affiliate?.amazon, p.name);
      const link = amazon
        ? `<a href="${esc(amazon)}" rel="${affiliate.rel}" target="_blank">${
            isAmazonSearchFallback(p.affiliate?.amazon) ? "検索" : "商品ページ"
          }</a>`
        : p.official
        ? `<a href="${esc(
            p.official
          )}" rel="nofollow noopener" target="_blank">公式サイト</a>`
        : "—";
      return `<tr>
  <td class="ct-name">${esc(p.name)}</td>
  <td>${esc(p.price || "—")}</td>
  <td>${p.rating != null ? esc(p.rating) : "—"}</td>
  <td>${esc(p.spec || "—")}</td>
  <td>${link}</td>
</tr>`;
    })
    .join("");
  return `
<div class="table-wrap">
<table class="compare-table">
  <thead><tr><th>製品</th><th>価格目安</th><th>編集部スコア</th><th>主要スペック</th><th>リンク</th></tr></thead>
  <tbody>${rows}</tbody>
</table>
</div>
<p class="table-note">※「編集部スコア」は各メーカーの公開仕様・実売価格・入手性・用途への適合度をもとに、当サイト編集部が5点満点で採点した<strong>相対的な目安</strong>です。第三者機関による測定値ではありません。${priceCheckedOn ? `価格は<strong>${esc(priceCheckedOn)}</strong>時点の Amazon.co.jp の実売価格の目安で、その後変動します。` : "価格は執筆時点の参考目安で、実売価格とは異なる場合があります。"}購入前にリンク先で必ず現在の価格をご確認ください。</p>`;
}


// ---- 図版（横棒グラフ）----------------------------------------------
// frontmatter の chart: から、記事内に置くオリジナルの図版を組み立てる。
// 自動生成した記事にも必ず図版が1点入るようにするための仕組み。
//   chart:
//     title: グラフの見出し
//     rows: [{ label, value, display, highlight }]
//     caption: 図の下に置く説明文
//     note: 数値の出どころ・前提条件
export function chartFigure(chart) {
  if (!chart || !Array.isArray(chart.rows) || chart.rows.length === 0) return "";

  const rows = chart.rows.filter((r) => r && r.label != null);
  const max = Math.max(...rows.map((r) => Number(r.value) || 0), 1);
  const rowH = 34;
  const top = chart.title ? 46 : 16;
  const barMaxW = 520;
  const labelX = 148;
  const barX = 156;
  const bottom = (chart.note ? 26 : 0) + 14;
  const height = top + rows.length * rowH + bottom;

  const bars = rows
    .map((r, i) => {
      const y = top + i * rowH;
      const w = Math.max(4, Math.round(((Number(r.value) || 0) / max) * barMaxW));
      const color = r.highlight ? "#f6ad55" : i < rows.length / 2 ? "#4fd1c5" : "#63b3ed";
      const text = esc(r.display != null ? String(r.display) : String(r.value));
      // 棒が長いときは値を棒の中に、短いときは棒の右に置く（文字が図からはみ出さないように）
      const inside = w > barMaxW * 0.72;
      const valueX = inside ? barX + 10 : barX + w + 10;
      const valueFill = inside ? "#181d24" : "#e6e9ee";
      const anchor = inside ? "start" : "start";
      return `    <text x="${labelX}" y="${y + 14}" text-anchor="end" font-size="11.5" fill="#9aa4b2">${esc(
        String(r.label)
      )}</text>
    <rect x="${barX}" y="${y}" width="${w}" height="20" rx="3" fill="${color}" opacity="0.85"/>
    <text x="${valueX}" y="${y + 14}" text-anchor="${anchor}" font-size="11.5" fill="${valueFill}">${text}</text>`;
    })
    .join("\n");

  const titleLine = chart.title
    ? `    <text x="12" y="22" font-size="13" fill="#4fd1c5">${esc(chart.title)}</text>`
    : "";
  const noteLine = chart.note
    ? `    <text x="12" y="${height - 10}" font-size="10.5" fill="#9aa4b2">${esc(chart.note)}</text>`
    : "";
  const id = "chart-" + Math.abs(hashString(chart.title || rows[0].label)).toString(36);

  return `<figure class="figure">
<svg viewBox="0 0 720 ${height}" role="img" aria-labelledby="${id}-t" xmlns="http://www.w3.org/2000/svg">
  <title id="${id}-t">${esc(chart.title || "比較グラフ")}</title>
  <g font-family="sans-serif">
${titleLine}
${bars}
${noteLine}
  </g>
</svg>
${chart.caption ? `<figcaption>${esc(chart.caption)}</figcaption>` : ""}
</figure>`;
}

// 図版のIDを安定させるための簡易ハッシュ。
function hashString(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}

// =============================================================
//  読みやすさのための部品（2026-12 追加）
//  文字ばかりで疲れる記事にならないよう、結論・判断の流れ・注意点を
//  ひと目で分かる形にする。どれも frontmatter か本文の短い記法で書く。
// =============================================================

// 商品の指定（1始まりの番号 or 商品名）から products の要素を探す。
function findProduct(products = [], ref) {
  if (ref == null || ref === "") return { p: null, rank: null };
  if (typeof ref === "number") {
    const p = products[ref - 1];
    return { p: p || null, rank: p ? ref : null };
  }
  const i = products.findIndex((x) => x.name === ref);
  return i >= 0 ? { p: products[i], rank: i + 1 } : { p: null, rank: null };
}

// 商品へのボタン（記事内の商品カードへのジャンプと、Amazon）
// cards: 本文に商品カード（<!-- PRODUCTS -->）があるか。ない記事では飛び先がないので「詳しく見る」を出さない。
function productButtons(p, rank, { small = false, cards = true } = {}) {
  const out = [];
  const cls = small ? " btn-sm" : "";
  if (rank && cards) out.push(`<a class="btn btn-ghost${cls}" href="#p-${rank}">詳しく見る</a>`);
  const amazon = p ? amazonUrl(p.affiliate?.amazon, p.name) : null;
  if (amazon) {
    const label = isAmazonSearchFallback(p.affiliate?.amazon) ? "Amazonで検索" : "Amazonで見る";
    out.push(`<a class="btn btn-amazon${cls}" href="${esc(amazon)}" rel="${affiliate.rel}" target="_blank">${label}</a>`);
  }
  return out.join("");
}

// ---- 結論ボックス -----------------------------------------------------
// 記事の冒頭に「急ぐ人はこれ」を3行前後で示す。長文を読まなくても選べるように。
//   quickPicks:
//     - label: 迷ったらこれ        # 誰向けか（短く）
//       product: 1                 # products の番号（1始まり）か商品名。省略可
//       name: 表示名               # product を指定しない場合だけ
//       reason: 選ぶ理由を1文で
export function quickPicksBox(picks, products = [], { cards = true } = {}) {
  if (!Array.isArray(picks) || picks.length === 0) return "";
  const rows = picks
    .map((q) => {
      const { p, rank } = findProduct(products, q.product);
      const name = q.name || p?.name || "";
      return `<li class="qp-row">
  <span class="qp-label">${esc(q.label || "")}</span>
  <div class="qp-main">
    <strong class="qp-name">${esc(name)}</strong>
    ${q.reason ? `<span class="qp-reason">${esc(q.reason)}</span>` : ""}
  </div>
  <div class="qp-cta">${productButtons(p, rank, { small: true, cards })}</div>
</li>`;
    })
    .join("\n");
  return `<aside class="quick-picks" aria-label="この記事の結論">
<p class="qp-title">⏱ 先に結論（忙しい人向け）</p>
<ul class="qp-list">
${rows}
</ul>
<p class="qp-foot">理由や比較の詳細は、このあとの本文で説明しています。</p>
</aside>`;
}

// ---- 選び方フローチャート ----------------------------------------------
// 質問に答えていくと、合う商品にたどり着く図。本文の <!-- FLOW --> に置く。
// JS が動く環境では1問ずつ答える形式、動かない環境でも全体図（ツリー）が読める。
//   flow:
//     title: あなたに合うのはどれ？
//     start: q1
//     nodes:
//       q1: { q: "マンションの2階以上で使う？", yes: q2, no: r1 }
//       q2: { q: "予算は？", options: [{ label: "10万円まで", next: r2 }, { label: "それ以上", next: r3 }] }
//       r1: { result: "結論の見出し", product: 1, text: "補足を1〜2文" }
//       r9: { label: "この使い方では", result: "○○は向きません", text: "代わりの考え方" }  # label で前置きを変えられる
//     note: 図の前提（任意）
function flowOptions(node) {
  if (Array.isArray(node.options)) return node.options.map((o) => ({ label: o.label, next: o.next }));
  const opts = [];
  if (node.yes) opts.push({ label: "はい", next: node.yes });
  if (node.no) opts.push({ label: "いいえ", next: node.no });
  return opts;
}
const isResultNode = (n) => n.result != null || (n.product != null && !n.q);

export function flowChart(flow, products = [], { cards = true } = {}) {
  if (!flow || !flow.nodes || !flow.start || !flow.nodes[flow.start]) return "";
  const nodes = flow.nodes;
  const fid = "flow-" + Math.abs(hashString((flow.title || "") + Object.keys(nodes).join())).toString(36);

  // product は番号1つ、または [1, 3] のような複数指定（候補が2つある結論）
  const resultHtml = (n) => {
    const refs = Array.isArray(n.product) ? n.product : [n.product];
    const found = refs.map((r) => findProduct(products, r));
    const first = found[0]?.p;
    const multi = found.filter((f) => f.p).length > 1;
    const cta = found
      .map(({ p, rank }) =>
        multi && p
          ? `<div class="flow-cta-item"><span class="flow-cta-name">${esc(p.name)}</span>${productButtons(p, rank, { small: true, cards })}</div>`
          : productButtons(p, rank, { small: true, cards })
      )
      .join("");
    return `<div class="flow-result">
  <p class="flow-result-label">${esc(n.label || "あなたに合いそうなのは")}</p>
  <p class="flow-result-title">${esc(n.result || first?.name || "")}</p>
  ${n.text ? `<p class="flow-result-text">${esc(n.text)}</p>` : ""}
  <div class="flow-cta${multi ? " flow-cta-multi" : ""}">${cta}</div>
</div>`;
  };

  // 1問ずつ表示する版（JSで切り替え）
  const steps = Object.entries(nodes)
    .map(([id, n]) => {
      if (isResultNode(n)) return `<div class="flow-step" data-node="${esc(id)}" hidden>${resultHtml(n)}</div>`;
      const btns = flowOptions(n)
        .map((o) => `<button type="button" class="flow-btn" data-next="${esc(o.next)}">${esc(o.label)}</button>`)
        .join("");
      return `<div class="flow-step" data-node="${esc(id)}" hidden><p class="flow-q">${esc(n.q || "")}</p><div class="flow-btns">${btns}</div></div>`;
    })
    .join("\n");

  // 全体図（ツリー）。循環があっても止まるよう、たどった節点は再訪しない。
  const tree = (id, seen = new Set()) => {
    const n = nodes[id];
    if (!n || seen.has(id)) return "";
    seen = new Set(seen).add(id);
    if (isResultNode(n)) {
      const { p } = findProduct(products, Array.isArray(n.product) ? n.product[0] : n.product);
      return `<span class="ft-node ft-result">${esc(n.result || p?.name || "")}</span>`;
    }
    const kids = flowOptions(n)
      .map((o) => `<li><span class="ft-edge">${esc(o.label)}</span>${tree(o.next, seen)}</li>`)
      .join("");
    return `<span class="ft-node ft-q">${esc(n.q || "")}</span><ul>${kids}</ul>`;
  };

  const script = `(function(){var r=document.getElementById(${JSON.stringify(fid)});if(!r)return;var play=r.querySelector('.flow-play'),path=r.querySelector('.flow-path'),reset=r.querySelector('.flow-reset'),start=r.dataset.start;play.hidden=false;function show(id){r.querySelectorAll('.flow-step').forEach(function(s){s.hidden=s.dataset.node!==id});reset.hidden=id===start;}r.addEventListener('click',function(e){var b=e.target.closest('.flow-btn');if(b){var q=b.closest('.flow-step').querySelector('.flow-q');var li=document.createElement('li');li.textContent=q.textContent+' → '+b.textContent;path.appendChild(li);show(b.dataset.next);return;}if(e.target.closest('.flow-reset')){path.innerHTML='';show(start);}});show(start);})();`;

  return `<section class="flow" id="${fid}" data-start="${esc(flow.start)}">
<p class="flow-title">🧭 ${esc(flow.title || "あなたに合うのはどれ？")}</p>
<div class="flow-play" hidden>
<ol class="flow-path" aria-label="これまでの回答"></ol>
${steps}
<button type="button" class="flow-reset" hidden>↺ 最初からやり直す</button>
</div>
<details class="flow-all">
<summary>全体の流れを図で見る</summary>
<div class="flow-tree"><ul><li>${tree(flow.start)}</li></ul></div>
</details>
${flow.note ? `<p class="flow-note">${esc(flow.note)}</p>` : ""}
</section>
<script>${script}</script>`;
}

// ---- 囲み枠・折りたたみ（本文の ::: 記法）------------------------------
//   :::point / :::warning / :::note / :::check  … 色付きの囲み枠（続けて見出しも書ける）
//   :::details 見出し                           … 押すと開く折りたたみ（計算の過程など）
//   :::                                          … 閉じる
const CALLOUTS = {
  point: { icon: "💡", title: "ポイント" },
  warning: { icon: "⚠️", title: "注意" },
  note: { icon: "📝", title: "メモ" },
  check: { icon: "✅", title: "購入前のチェック" },
};
export function expandBlocks(md, onProblem = () => {}) {
  const lines = md.split(/\r?\n/);
  const out = [];
  const stack = [];
  for (const line of lines) {
    const open = line.match(/^:::\s*(point|warning|note|check|details)\b\s*(.*)$/);
    if (open) {
      const [, kind, rest] = open;
      stack.push(kind);
      if (kind === "details") {
        out.push("", `<details class="more"><summary>${esc(rest.trim() || "詳しく見る")}</summary>`, "");
      } else {
        const c = CALLOUTS[kind];
        out.push("", `<div class="callout callout-${kind}"><p class="callout-title">${c.icon} ${esc(rest.trim() || c.title)}</p>`, "");
      }
      continue;
    }
    if (/^:::\s*$/.test(line) && stack.length) {
      const kind = stack.pop();
      out.push("", kind === "details" ? "</details>" : "</div>", "");
      continue;
    }
    out.push(line);
  }
  if (stack.length) onProblem(`::: の閉じ忘れが ${stack.length} 個あります（${stack.join(", ")}）`);
  return out.join("\n");
}

// ---- ページ全体レイアウト -------------------------------------------
// breadcrumbs: [{ name, path }] … 画面のパンくずと同じ順・同じ名前・同じURLで渡す（BreadcrumbList になる）
// isHome: トップページだけ true（WebSite の構造化データを出す。検索結果のサイト名の手がかり）
export function layout({ title, description, canonical, body, article, breadcrumbs, isHome = false, noindex = false }) {
  const adsenseHead = ads.adsenseClient
    ? `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${esc(
        ads.adsenseClient
      )}" crossorigin="anonymous"></script>`
    : "";

  // Google Analytics 4（測定タグ）。gaId 未設定なら何も出力しない。
  const analyticsHead = analytics.gaId
    ? `<script async src="https://www.googletagmanager.com/gtag/js?id=${esc(
        analytics.gaId
      )}"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${esc(
        analytics.gaId
      )}');</script>`
    : "";

  // 姉妹サイトの紹介（config の sisterSite に name と url があるときだけ出す）
  const sisterHtml =
    sisterSite.name && sisterSite.url
      ? `<p class="sister-site">
      姉妹サイト:
      <a href="${esc(sisterSite.url)}">${esc(sisterSite.name)}</a>${
          sisterSite.description ? ` — ${esc(sisterSite.description)}` : ""
        }
    </p>`
      : "";

  const nav = Object.entries(categories)
    .map(
      ([slug, c]) =>
        `<a href="/category/${slug}/">${c.emoji} ${esc(c.label)}</a>`
    )
    .join("");

  // 構造化データ（SEO）。評価・レビュー・価格・FAQ は、実際のレビューがないため出さない。
  const ldList = [];
  if (isHome) {
    ldList.push({
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: site.name,
      url: absUrl("/"),
    });
  }
  if (article) {
    ldList.push({
      "@context": "https://schema.org",
      "@type": "Article",
      headline: article.title,
      description: article.description,
      ...(site.ogImage ? { image: absUrl(site.ogImage) } : {}),
      datePublished: article.date,
      dateModified: article.updated || article.date,
      author: { "@type": "Organization", name: site.author },
      publisher: { "@type": "Organization", name: site.name },
    });
  }
  if (breadcrumbs && breadcrumbs.length) {
    ldList.push({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: breadcrumbs.map((b, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: b.name,
        item: absUrl(b.path),
      })),
    });
  }
  const jsonLd = ldList
    .map((o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`)
    .join("\n");

  return `<!doctype html>
<html lang="${site.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description || site.description)}">
${canonical ? `<link rel="canonical" href="${esc(canonical)}">` : ""}
${noindex ? `<meta name="robots" content="noindex">` : ""}
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description || site.description)}">
<meta property="og:type" content="${article ? "article" : "website"}">
<meta property="og:site_name" content="${esc(site.name)}">
${canonical ? `<meta property="og:url" content="${esc(canonical)}">` : ""}
${
  site.ogImage
    ? `<meta property="og:image" content="${esc(absUrl(site.ogImage))}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(site.name)}">
<meta name="twitter:card" content="summary_large_image">`
    : ""
}
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="stylesheet" href="/styles.css">
<link rel="alternate" type="application/rss+xml" title="${esc(site.name)}" href="/rss.xml">
${adsenseHead}
${analyticsHead}
${jsonLd}
</head>
<body>
<header class="site-header">
  <div class="container header-inner">
    <a class="brand" href="/">
      <img class="brand-mark" src="/favicon.svg" width="26" height="26" alt="">
      <span>${esc(site.name)}</span>
    </a>
    <nav class="main-nav">${nav}</nav>
  </div>
</header>
<main class="container">
${body}
</main>
<footer class="site-footer">
  <div class="container">
    <nav class="footer-nav">
      <a href="/about/">運営者情報・編集ポリシー</a>
      <a href="/privacy/">プライバシーポリシー</a>
      <a href="/disclaimer/">免責事項</a>
      <a href="/contact/">お問い合わせ</a>
    </nav>
    ${sisterHtml}
    <p class="disclosure">※当サイトはアフィリエイトプログラム（Amazonアソシエイト等）を利用しています。商品リンク経由の購入で当サイトが収益を得る場合があります。Amazonのアソシエイトとして、当サイトは適格販売により収入を得ています。掲載している価格は目安で、その後変動します。最新の価格・在庫は各販売ページでご確認ください。</p>
    <p>&copy; ${new Date().getFullYear()} ${esc(site.name)} — ${esc(site.tagline)}</p>
  </div>
</footer>
</body>
</html>`;
}
