import { existsSync } from "node:fs";
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parseAst, transformWithOxc } from "vite";
import { CSS_IMPORTS, RUNTIME, importMapImports } from "./package-layout.ts";

// npm run build の最後。デモ（demo/）を、バンドラを使わずに動く静的なサイトにして dist/ に出す。
// tajushin は配布物（dist/tajushin/。build-lib.ts が先に作る）を import map で読む。
// サイトのコードはバンドルも圧縮もせず、1 ファイルずつ次のように直すだけ:
// - .ts は型を取り除いて .js にする
// - 相対の import に拡張子を付ける（"./renderer" → "./renderer.js"）。ブラウザは拡張子を補わない
// - CSS の @import "tajushin/blocks/blocks.css" を "/tajushin/tajushin.css" にする（CSS は import map を使わない）
// - HTML の .ts のスクリプトを .js にし、import map を足す
// - demo/public/（使い方のドキュメント・Service Worker）はそのまま写す
// 開発（npm run dev）は、Vite が demo/ をそのまま動かす

const root = fileURLToPath(new URL("..", import.meta.url));
const demoDir = join(root, "demo");
const outDir = join(root, "dist");
/** 配布物を置くフォルダ。サイトの /tajushin/ で配信する */
const PACKAGE_DIR = "tajushin";

/** import する名前（tajushin/core など）→ 配布物の URL */
const imports = importMapImports(`/${PACKAGE_DIR}/`);

const path = (file: string): string => relative(root, file);

/** 型を取り除き、import の名前をブラウザが読める URL にする */
async function buildScript(file: string): Promise<string> {
  const { code } = await transformWithOxc(await readFile(file, "utf8"), file, { lang: "ts" });
  const edits: { start: number; end: number; text: string }[] = [];
  visitImports(parseAst(code), (source) => {
    const spec = source.value;
    if (typeof spec !== "string" || code.slice(source.start, source.end) !== source.raw) {
      throw new Error(`${path(file)}: import の位置を読み取れなかった`);
    }
    const resolved = resolveSpecifier(spec, file);
    if (resolved !== spec) edits.push({ start: source.start, end: source.end, text: JSON.stringify(resolved) });
  });
  let out = code;
  for (const { start, end, text } of edits.sort((a, b) => b.start - a.start)) out = out.slice(0, start) + text + out.slice(end);
  return `// ${path(file)} の型を取り除き、import に拡張子を付けたもの（npm run build が作る。バンドルはしていない）\n${out}`;
}

interface Literal {
  type: string;
  value: unknown;
  raw?: string;
  start: number;
  end: number;
}

/** import 文・export … from・import() の、名前の文字列を順に渡す */
function visitImports(node: unknown, visit: (source: Literal) => void): void {
  if (Array.isArray(node)) {
    for (const child of node) visitImports(child, visit);
    return;
  }
  if (!node || typeof node !== "object") return;
  const { type, source } = node as { type?: string; source?: Literal };
  const isImport = type === "ImportDeclaration" || type === "ExportNamedDeclaration" || type === "ExportAllDeclaration" || type === "ImportExpression";
  if (isImport && source) {
    if (source.type !== "Literal") throw new Error(`import の名前が文字列ではない（${source.type}）`);
    visit(source);
  }
  for (const [key, child] of Object.entries(node)) if (key !== "source") visitImports(child, visit);
}

function resolveSpecifier(spec: string, file: string): string {
  if (spec in imports) return spec; // import map で読む
  if (spec.startsWith("./") || spec.startsWith("../")) {
    const base = join(dirname(file), spec);
    if (existsSync(`${base}.ts`)) return `${spec}.js`;
    if (existsSync(join(base, "index.ts"))) return `${spec}/index.js`;
  }
  // ?url・CSS の import など、バンドラが無いと読めないもの
  throw new Error(`${path(file)}: "${spec}" はバンドラ無しでは読めない（import map にも、demo/ の .ts にも無い）`);
}

function buildCss(css: string, file: string): string {
  const out = css.replace(/@import\s+(["'])(tajushin\/[^"']+)\1/g, (_, quote: string, name: string) => {
    const target = CSS_IMPORTS[name];
    if (!target) throw new Error(`${path(file)}: @import "${name}" に当たる配布物のファイルが無い（package-layout.ts の CSS_IMPORTS）`);
    return `@import ${quote}/${PACKAGE_DIR}/${target}${quote}`;
  });
  const bare = /@import\s+(?:url\(\s*)?["']?(?![./]|https?:|data:)([^"')\s;]+)/.exec(out);
  if (bare) throw new Error(`${path(file)}: @import "${bare[1]}" はバンドラ無しでは読めない`);
  return out;
}

/** .ts のスクリプトを .js にし、import map を、最初の <link>・<script>（無ければ </head>）の前に足す */
function buildHtml(html: string, file: string): string {
  const out = html.replace(/(<script\b[^>]*\bsrc=")([^":]+)\.ts(")/g, "$1$2.js$3");
  const head = out.search(/<head\b/i);
  const at = out.search(/<link\b|<script\b|<\/head>/i);
  if (head < 0 || at < head) throw new Error(`${path(file)}: import map を足す場所（<head> の中）が無い`);
  const indent = /[ \t]*$/.exec(out.slice(0, at))?.[0] ?? "";
  const json = JSON.stringify({ imports }, null, 2).replaceAll("\n", `\n${indent}`);
  const tags = [
    `<!-- tajushin は、配布物（dist/tajushin/）をサイトの /${PACKAGE_DIR}/ に置き、この import map で読む（npm run build が足した） -->`,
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

if (!existsSync(join(outDir, PACKAGE_DIR, RUNTIME))) {
  throw new Error(`dist/${PACKAGE_DIR}/ が無い。先に npm run build:lib で配布物を作る`);
}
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
  else if (name.endsWith(".css")) await writeOut(out, buildCss(await readFile(file, "utf8"), file));
  else if (/\.\w+$/.test(name)) throw new Error(`${path(file)}: 扱い方を決めていないファイル`);
}

for (const name of ["index.html", ...(await readdir(join(demoDir, "templates"))).map((n) => `templates/${n}`)]) {
  const file = join(demoDir, name);
  if (name.endsWith(".html")) await writeOut(join(outDir, name), buildHtml(await readFile(file, "utf8"), file));
}

console.log(`バンドラ無しのデモを dist/ に出した（tajushin は dist/${PACKAGE_DIR}/ を import map で読む）`);
