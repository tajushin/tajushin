import { cp, readFile, rm } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { join, sep } from "node:path";
import { PACKAGE_DIR, ROOT, RUNTIME, assertPackageBuilt, importMapImports } from "./package-layout.ts";

// npm run build の最後。写して使う例（examples/。ドキュメントが中身を読み込む）を、配布物と一緒に dist/<名前>/ に出す。
// ドキュメントのとおりに置いたサイトになるので、そのまま動く

interface Example {
  /** examples/ の下のフォルダの名前。dist/ の下にも同じ名前で出す */
  name: string;
  /** import map を書いたファイル（例のフォルダからのパス）。配布物を置く場所は、ここから求める */
  importMap: string;
  /** 公開ディレクトリ（例のフォルダからのパス）。配布物は、この下に置く */
  publicDir: string;
  /** 写さないもの（例を動かすと作られるもの。例のフォルダからのパス） */
  exclude?: readonly string[];
  /** 動かし方（ビルドの最後に出す）。dir は、出した例の公開ディレクトリ（"dist/<名前>/<publicDir>"） */
  run: (dir: string) => string;
}

const EXAMPLES: readonly Example[] = [
  { name: "quick-start", importMap: "index.html", publicDir: "", run: (dir) => `python3 -m http.server -d ${dir}` },
  {
    name: "tajushin-php",
    importMap: "public/tajushin-head.html",
    publicDir: "public",
    exclude: ["data", "public/content", "public/media"],
    run: (dir) => `php -S localhost:8000 -t ${dir}`,
  },
];

assertPackageBuilt();

for (const example of EXAMPLES) {
  const sourceDir = join(ROOT, "examples", example.name);
  const outDir = join(ROOT, "dist", example.name);
  const base = await packageBase(join(sourceDir, example.importMap), `examples/${example.name}/${example.importMap}`);
  const excluded = (example.exclude ?? []).map((path) => join(sourceDir, path));
  await rm(outDir, { recursive: true, force: true });
  await cp(sourceDir, outDir, {
    recursive: true,
    filter: (path) => !excluded.some((dir) => path === dir || path.startsWith(dir + sep)),
  });
  await cp(join(ROOT, "dist", PACKAGE_DIR), join(outDir, example.publicDir, base), { recursive: true });
  const servedDir = ["dist", example.name, example.publicDir].filter(Boolean).join("/");
  console.log(`例 ${example.name} を dist/${example.name}/ に出した（${example.run(servedDir)} で開ける）`);
}

/**
 * 配布物を置く場所（"/tajushin/0.1.0/" など）。例の import map が tajushin.min.js を読む URL から求める。
 * import map が配布物の名前とずれていたら（名前を足したのに、例とドキュメントを直し忘れる）失敗にする
 */
async function packageBase(file: string, label: string): Promise<string> {
  const html = await readFile(file, "utf8");
  const json = /<script type="importmap">([\s\S]*?)<\/script>/.exec(html)?.[1];
  if (json === undefined) throw new Error(`${label} に import map が無い`);
  const imports = (JSON.parse(json) as { imports: Record<string, string> }).imports;
  const base = imports["tajushin/core"]?.slice(0, -RUNTIME.length) ?? "";
  if (!base.startsWith("/") || !isDeepStrictEqual(imports, importMapImports(base))) {
    throw new Error(`${label} の import map が、配布物の名前（package-layout.ts の importMapImports）と違う`);
  }
  return base;
}
