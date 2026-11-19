import { existsSync } from "node:fs";
import { cp, readFile, rm } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { join } from "node:path";
import { PACKAGE_DIR, ROOT, RUNTIME, importMapImports } from "./package-layout.ts";

// npm run build の最後。クイックスタートのサンプル（examples/quick-start/。ドキュメントのクイックスタートが中身を読み込む）を、
// 配布物と一緒に dist/quick-start/ に出す。ドキュメントのとおりに置いたサイトになるので、
// python3 -m http.server -d dist/quick-start でそのまま動く

const sourceDir = join(ROOT, "examples", "quick-start");
const outDir = join(ROOT, "dist", "quick-start");
/** サンプルの index.html が配布物を読む場所（ドキュメントの例と同じ、版ごとのフォルダ） */
const base = `/${PACKAGE_DIR}/0.1.0/`;

if (!existsSync(join(ROOT, "dist", PACKAGE_DIR, RUNTIME))) {
  throw new Error(`dist/${PACKAGE_DIR}/ が無い。先に npm run build:lib で配布物を作る`);
}

// サンプルの import map が、配布物の名前とずれていないか（名前を足したのに、サンプルとドキュメントを直し忘れる）
const html = await readFile(join(sourceDir, "index.html"), "utf8");
const json = /<script type="importmap">([\s\S]*?)<\/script>/.exec(html)?.[1];
if (json === undefined) throw new Error("examples/quick-start/index.html に import map が無い");
if (!isDeepStrictEqual((JSON.parse(json) as { imports: unknown }).imports, importMapImports(base))) {
  throw new Error(`examples/quick-start/index.html の import map が、配布物の名前（package-layout.ts の importMapImports("${base}")）と違う`);
}

await rm(outDir, { recursive: true, force: true });
await cp(sourceDir, outDir, { recursive: true });
await cp(join(ROOT, "dist", PACKAGE_DIR), join(outDir, base), { recursive: true });

console.log(`クイックスタートのサンプルを dist/quick-start/ に出した（python3 -m http.server -d dist/quick-start で開ける）`);
