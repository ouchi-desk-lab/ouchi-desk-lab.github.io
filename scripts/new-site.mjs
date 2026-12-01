// =============================================================
//  このひな形（site-template）を新しいフォルダにコピーする
//
//  使い方（site-template フォルダで実行）:
//    node scripts/new-site.mjs camp-lab          → ../camp-lab に作る（隣のフォルダ）
//    node scripts/new-site.mjs D:/sites/camp-lab → 指定したパスに作る
//    npm run new-site -- camp-lab                 （同じ）
//
//  フォルダ名だけを渡すと、site-template と同じ階層に作る。
//  node_modules・dist・.git はコピーしない。
//  コピー先がすでに存在して空でない場合は何もしない（上書き事故の防止）。
// =============================================================
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const templateDir = path.resolve(__dirname, "..");
const SKIP = new Set(["node_modules", "dist", ".git"]);

const arg = process.argv[2];
if (!arg) {
  console.error("コピー先のフォルダ名を指定してください。例: node scripts/new-site.mjs camp-lab");
  process.exit(1);
}

// 区切り文字を含まない名前だけなら、テンプレートの隣に作る
const dest = /[\\/]/.test(arg)
  ? path.resolve(process.cwd(), arg)
  : path.resolve(templateDir, "..", arg);

if (dest === templateDir || dest.startsWith(templateDir + path.sep)) {
  console.error("コピー先にテンプレート自身（またはその中）は指定できません。");
  process.exit(1);
}
if (fs.existsSync(dest) && fs.readdirSync(dest).length > 0) {
  console.error(`コピー先が空ではありません: ${dest}`);
  process.exit(1);
}

function copyDir(src, out) {
  fs.mkdirSync(out, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const s = path.join(src, entry.name);
    const d = path.join(out, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

copyDir(templateDir, dest);

// package.json / package-lock.json の name をフォルダ名にそろえる
const name = path.basename(dest).toLowerCase().replace(/[^a-z0-9._-]/g, "-");
for (const file of ["package.json", "package-lock.json"]) {
  const p = path.join(dest, file);
  if (!fs.existsSync(p)) continue;
  const json = JSON.parse(fs.readFileSync(p, "utf8"));
  json.name = name;
  if (json.packages && json.packages[""]) json.packages[""].name = name;
  fs.writeFileSync(p, JSON.stringify(json, null, 2) + "\n", "utf8");
}

console.log(`✅ 新しいサイトを作成しました: ${dest}`);
console.log(`
次にやること（詳しくは README.md）:
  1. cd "${dest}"
  2. npm install
  3. src/lib/config.mjs を埋める（サイト名・URL・カテゴリ・連絡先など）
  4. docs/editorial-policy.md を書く
  5. npm run dev で http://localhost:4321 を確認`);
