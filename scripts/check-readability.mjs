// 読みやすさの部品を入れた記事が、元の記事から文章・商品データを変えていないかを確かめる補助スクリプト。
// 使い方: node scripts/check-readability.mjs <元の記事があるフォルダ> [slug ...]
//   - 本文: ::: の行・<!-- FLOW -->・空白・改行を除いて、元と完全に一致するか（囲む・折りたたむ・段落分けだけなら一致する）
//   - frontmatter: updated / quickPicks / flow 以外が元と同じか
//   - 5文以上の段落が残っていないか、updated が 2026-12-01 か
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";

const [origDir, ...slugs] = process.argv.slice(2);
if (!origDir) {
  console.error("使い方: node scripts/check-readability.mjs <元の記事フォルダ> [slug ...]");
  process.exit(1);
}
const dir = path.resolve("src/content/articles");
const targets = slugs.length
  ? slugs
  : fs.readdirSync(origDir).filter((f) => f.endsWith(".md") && !f.startsWith("_")).map((f) => f.replace(/\.md$/, ""));

const normBody = (s) =>
  s
    .split(/\r?\n/)
    .filter((l) => !/^:::/.test(l) && !/^<!--\s*FLOW\s*-->$/.test(l.trim()))
    .join("")
    .replace(/\s/g, "");

let bad = 0;
for (const slug of targets) {
  const o = matter(fs.readFileSync(path.join(origDir, slug + ".md"), "utf8"));
  const n = matter(fs.readFileSync(path.join(dir, slug + ".md"), "utf8"));
  const msgs = [];
  const a = normBody(o.content), b = normBody(n.content);
  if (a !== b) {
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    msgs.push(`本文が変わっています（${i}字目付近）\n    元: …${a.slice(Math.max(0, i - 20), i + 40)}\n    新: …${b.slice(Math.max(0, i - 20), i + 40)}`);
  }
  const strip = (d) => {
    const c = { ...d };
    delete c.updated; delete c.quickPicks; delete c.flow;
    return JSON.stringify(c);
  };
  if (strip(o.data) !== strip(n.data)) msgs.push("frontmatter（quickPicks・flow・updated 以外）が変わっています");
  const upd = n.data.updated instanceof Date ? n.data.updated.toISOString().slice(0, 10) : String(n.data.updated);
  if (upd !== "2026-12-01") msgs.push(`updated が ${upd} です`);
  if (!n.data.quickPicks) msgs.push("quickPicks がありません");
  // 5文以上の段落（表・見出し・リスト・::: を除く）
  for (const para of n.content.split(/\n\s*\n/)) {
    const t = para.trim();
    if (!t || /^(\||#|-|\*\s|:::|<|\d+\.)/.test(t)) continue;
    const count = (t.match(/。/g) || []).length;
    if (count >= 5) msgs.push(`5文以上の段落: ${t.slice(0, 40)}…（${count}文）`);
  }
  // ::: の前後の空行
  const lines = n.content.split(/\r?\n/);
  lines.forEach((l, i) => {
    if (/^:::/.test(l)) {
      if (!/^:::\s*$/.test(l) && i > 0 && lines[i - 1].trim() !== "") msgs.push(`::: の前に空行がありません（${i + 1}行目）`);
      if (i < lines.length - 1 && lines[i + 1].trim() !== "" && /^:::\s*$/.test(l)) msgs.push(`::: の後に空行がありません（${i + 1}行目）`);
    }
  });
  if (msgs.length) { bad++; console.log(`✗ ${slug}\n  - ${msgs.join("\n  - ")}`); }
  else console.log(`✓ ${slug}`);
}
process.exit(bad ? 1 : 0);
