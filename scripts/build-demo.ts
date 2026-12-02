import { existsSync } from "node:fs";
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import { parseSync, transformWithOxc } from "vite";
import { CSS_FILES, PACKAGE_DIR, ROOT, assertPackageBuilt, importMapImports } from "./package-layout.ts";

// npm run build の最後。デモ（demo/）を、バンドラを使わずに動く静的なサイトにして dist/ に出す。
// tajushin は配布物（dist/tajushin/。build-lib.ts が先に作る）を import map で読む。
// サイトのコードはバンドルも圧縮もせず、1 ファイルずつ次のように直すだけ:
// - .ts は型を取り除いて .js にする
// - 相対の import に拡張子を付ける（"./renderer" → "./renderer.js"）。ブラウザは拡張子を補わない
// - CSS の @import "tajushin/blocks/blocks.css" を、配布物の tajushin.css への相対の URL にする（CSS は import map を使わない）
// - HTML の .ts のスクリプトを .js にし、import map を足す
// - demo/public/（使い方のドキュメント・Service Worker）はそのまま写す
// 配布物を指す URL は、どれもそのファイルから見た相対の URL にする。デモはサイトの一番上に置くとは限らない
// （GitHub Pages では /tajushin/ の下）ので、"/" から書くと置いた場所で動かない
// 開発（npm run dev）は、Vite が demo/ をそのまま動かす

const demoDir = join(ROOT, "demo");
const outDir = join(ROOT, "dist");

const path = (file: string): string => relative(ROOT, file);

/** dist/ に出すファイルから、配布物（dist/tajushin/）の中のファイルを指す相対の URL（"../tajushin/tajushin.css" など） */
function packageUrl(outFile: string, name: string): string {
  const url = relative(dirname(outFile), join(outDir, PACKAGE_DIR, name)).split(sep).join("/");
  return url.startsWith(".") ? url : `./${url}`;
}

/** import する名前（tajushin/core など）→ 配布物の URL。outFile（dist/ に出す HTML）から見た相対の URL にする */
const importsFor = (outFile: string): Record<string, string> => importMapImports(packageUrl(outFile, "").replace(/\/?$/, "/"));

/** import map で読む名前（tajushin/core など） */
const importNames = new Set(Object.keys(importMapImports("")));

/** 型を取り除き、import の名前をブラウザが読める URL にする */
async function buildScript(file: string): Promise<string> {
  const { code } = await transformWithOxc(await readFile(file, "utf8"), file, { lang: "ts" });
  const { module } = parseSync(file, code);
  // import 文・export … from・import() の名前の文字列（位置は引用符を含む）。export { a, b } from は名前ごとに同じ位置が出る
  const requests = new Map<number, { end: number; value: string }>();
  for (const { moduleRequest: r } of module.staticImports) requests.set(r.start, r);
  for (const { moduleRequest: r } of module.staticExports.flatMap((e) => e.entries)) if (r) requests.set(r.start, r);
  for (const { moduleRequest: r } of module.dynamicImports) {
    const text = code.slice(r.start, r.end);
    if (!/^"[^"\\]*"$/.test(text)) throw new Error(`${path(file)}: import() の引数が文字列ではない（${text}）`);
    requests.set(r.start, { end: r.end, value: text.slice(1, -1) });
  }
  let out = code;
  for (const [start, { end, value }] of [...requests].sort(([a], [b]) => b - a)) {
    const resolved = resolveSpecifier(value, file);
    if (resolved !== value) out = out.slice(0, start) + JSON.stringify(resolved) + out.slice(end);
  }
  return `// ${path(file)} の型を取り除き、import に拡張子を付けたもの（npm run build が作る。バンドルはしていない）\n${out}`;
}

function resolveSpecifier(spec: string, file: string): string {
  if (importNames.has(spec)) return spec; // import map で読む
  if (spec.startsWith("./") || spec.startsWith("../")) {
    const base = join(dirname(file), spec);
    if (existsSync(`${base}.ts`)) return `${spec}.js`;
    if (existsSync(join(base, "index.ts"))) return `${spec}/index.js`;
  }
  // ?url・CSS の import など、バンドラが無いと読めないもの
  throw new Error(`${path(file)}: "${spec}" はバンドラ無しでは読めない（import map にも、demo/ の .ts にも無い）`);
}

/**
 * CSS の @import（"…"・'…'・url(…) のどれでも）を直す。"tajushin/…" は配布物の URL（outFile から見た相対の URL）にし
 * （CSS は import map を使わない）、相対・絶対の URL はそのまま。それ以外の名前（バンドラが node_modules から探すもの）は、
 * バンドラ無しでは読めないので失敗にする。コメントの中は見ない
 */
function buildCss(css: string, file: string, outFile: string): string {
  const pattern = /\/\*[\s\S]*?\*\/|@import\s+(?:url\(\s*(["']?)([^"')\s]+)\1\s*\)|(["'])(.+?)\3)/g;
  return css.replace(pattern, (whole: string, _q1?: string, inUrl?: string, _q2?: string, inQuotes?: string) => {
    const url = inUrl ?? inQuotes;
    if (url === undefined || /^(?:\.{0,2}\/|[a-z][a-z\d+.-]*:)/i.test(url)) return whole; // コメント・URL
    const target = CSS_FILES[url];
    if (!target) throw new Error(`${path(file)}: @import "${url}" はバンドラ無しでは読めない（package-layout.ts の CSS_FILES に無い）`);
    return `@import "${packageUrl(outFile, target)}"`;
  });
}

/**
 * .ts のスクリプトを .js にし、import map を、最初の <link>・<script>（無ければ </head>）の前に足す。
 * import map の URL は、outFile（dist/ に出す HTML）から見た相対の URL にする
 */
function buildHtml(html: string, file: string, outFile: string): string {
  const out = html.replace(/(<script\b[^>]*\bsrc=")([^":]+)\.ts(")/g, "$1$2.js$3");
  // コメントの中は見ない（位置が変わらないよう、空白に置き換えたもので探す）
  const visible = out.replace(/<!--[\s\S]*?-->/g, (comment) => " ".repeat(comment.length));
  // 書き換えられない形（' で囲んだ src・<link rel="modulepreload"> など）で .ts を読んでいたら、ブラウザで 404 になる
  const left = /\b(?:src|href)=["']?([^"'\s>]+\.ts)\b/i.exec(visible);
  if (left) throw new Error(`${path(file)}: ${left[1]} を読んでいる（.js に書き換えられなかった）`);
  const head = visible.search(/<head\b/i);
  const offset = head < 0 ? -1 : visible.slice(head).search(/<link\b|<script\b|<\/head>/i);
  if (offset < 0) throw new Error(`${path(file)}: import map を足す場所（<head> の中）が無い`);
  const at = head + offset;
  const indent = /[ \t]*$/.exec(out.slice(0, at))?.[0] ?? "";
  const json = JSON.stringify({ imports: importsFor(outFile) }, null, 2).replaceAll("\n", `\n${indent}`);
  const tags = [
    `<!-- tajushin は、配布物（dist/tajushin/）をサイトの ${PACKAGE_DIR}/ に置き、この import map で読む（npm run build が足した） -->`,
    `<script type="importmap">`,
    json,
    `</script>`,
  ].join(`\n${indent}`);
  return `${out.slice(0, at)}${tags}\n${indent}${out.slice(at)}`;
}

async function writeOut(file: string, content: string): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, content);
}

assertPackageBuilt();
if (!existsSync(join(demoDir, "public", "docs", "index.html"))) {
  throw new Error("demo/public/docs/ が無い。先に npm run docs:build で使い方のドキュメントを作る");
}

// 前のビルドの残りを消す（配布物は残す）
for (const name of await readdir(outDir)) if (name !== PACKAGE_DIR) await rm(join(outDir, name), { recursive: true, force: true });

await cp(join(demoDir, "public"), outDir, { recursive: true });

for (const name of await readdir(join(demoDir, "site"), { recursive: true })) {
  const file = join(demoDir, "site", name);
  const out = join(outDir, "site", name);
  if (name.endsWith(".ts")) await writeOut(out.replace(/\.ts$/, ".js"), await buildScript(file));
  else if (name.endsWith(".css")) await writeOut(out, buildCss(await readFile(file, "utf8"), file, out));
  else if (/\.\w+$/.test(name)) throw new Error(`${path(file)}: 扱い方を決めていないファイル`);
}

// サイトのページ（demo/ 直下の .html）と、テンプレートのページ。.html でないもの（site/ など）は下の判定で飛ばす
for (const name of [...(await readdir(demoDir)), ...(await readdir(join(demoDir, "templates"))).map((n) => `templates/${n}`)]) {
  const file = join(demoDir, name);
  const out = join(outDir, name);
  if (name.endsWith(".html")) await writeOut(out, buildHtml(await readFile(file, "utf8"), file, out));
}

console.log(`バンドラ無しのデモを dist/ に出した（tajushin は dist/${PACKAGE_DIR}/ を import map で読む）`);
