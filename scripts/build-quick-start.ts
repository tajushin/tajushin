import { cp, readFile, rm } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { join } from "node:path";
import { PACKAGE_DIR, ROOT, RUNTIME, assertPackageBuilt, importMapImports } from "./package-layout.ts";

// npm run build の最後。クイックスタートのサンプル（examples/quick-start/。ドキュメントのクイックスタートが中身を読み込む）を、
// 配布物と一緒に dist/quick-start/ に出す。ドキュメントのとおりに置いたサイトになるので、
// python3 -m http.server -d dist/quick-start でそのまま動く

const sourceDir = join(ROOT, "examples", "quick-start");
const outDir = join(ROOT, "dist", "quick-start");

assertPackageBuilt();

// 配布物を置く場所（"/tajushin/0.1.0/" など）は、サンプルの import map が tajushin.min.js を読む URL から求める
const html = await readFile(join(sourceDir, "index.html"), "utf8");
const json = /<script type="importmap">([\s\S]*?)<\/script>/.exec(html)?.[1];
if (json === undefined) throw new Error("examples/quick-start/index.html に import map が無い");
const imports = (JSON.parse(json) as { imports: Record<string, string> }).imports;
const base = imports["tajushin/core"]?.slice(0, -RUNTIME.length) ?? "";
// サンプルの import map が、配布物の名前とずれていないか（名前を足したのに、サンプルとドキュメントを直し忘れる）
if (!base.startsWith("/") || !isDeepStrictEqual(imports, importMapImports(base))) {
  throw new Error(`examples/quick-start/index.html の import map が、配布物の名前（package-layout.ts の importMapImports）と違う`);
}

await rm(outDir, { recursive: true, force: true });
await cp(sourceDir, outDir, { recursive: true });
await cp(join(ROOT, "dist", PACKAGE_DIR), join(outDir, base), { recursive: true });

console.log(`クイックスタートのサンプルを dist/quick-start/ に出した（python3 -m http.server -d dist/quick-start で開ける）`);
