import { readdirSync, readFileSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "lightningcss";
import { build, parseAst, type Plugin } from "vite";
import { CSS_FILE, PACKAGE_FILES, SRC_DIR, entrySource, type PackageFile } from "./package-layout.ts";

// npm run build:lib（npm run build も最初に実行する）。配布物を dist/tajushin/ に出す。
// バンドラを使わないサイトが <script type="module"> と import map で読む、役割ごとの ES モジュール
// （割り当ては package-layout.ts）と、基本ブロックセットの CSS・package.json・ライセンス。
// - ProseMirror も中に含める（サイトの側に node_modules が無い）
// - ブラウザが直接読むので圧縮する（ES 形式のライブラリビルドは、既定では空白を消さない）
// - package.json の exports は import map と同じ名前にする。Node は import map を読まないので、サーバで描く
//   （SSR）ときは npm install dist/tajushin でこれを入れ、ブラウザと同じ名前で読む
// - LICENSE と、中に含めたパッケージのライセンスを置く（MIT は写しに表示を含めることを求める）
//
// 最後に割り当てが守られているかを検査し、崩れていれば失敗にする（どれも、崩れても動いて見えるもの）:
// - どのソースも 1 つのファイルにだけ入っている（2 つに写しが入ると、クラスが二重になる）
// - import するのは許したファイルだけで、import する名前はそのファイルが export している
// - Rolldown の警告が無い（入口を export * でまとめたとき、ぶつかった名前は警告を出して消える）
// - process.env が残っていない（ブラウザには無い）

const root = fileURLToPath(new URL("..", import.meta.url));
const outDir = join(root, "dist", "tajushin");
/** 入口のモジュール（ファイルごとに、そのファイルの入口を export * でまとめたもの）を書く場所 */
const entryDir = join(root, "node_modules", ".cache", "tajushin-build");
/** ほかのファイルのソースを import するときの、外部モジュールの id（出力では "./<ファイル>" になる） */
const EXTERNAL_PREFIX = "tajushin-file:";

interface BuiltFile {
  file: PackageFile;
  code: string;
  moduleIds: string[];
  exports: string[];
}

/** ソースが入るファイル。src/ の外（node_modules）は null で、使うファイルの中に入れる */
function ownerOf(id: string): PackageFile | null {
  const path = id.replaceAll("\\", "/");
  if (!path.startsWith(SRC_DIR.replaceAll("\\", "/"))) return null;
  const rel = path.slice(SRC_DIR.length).replace(/\?.*$/, "");
  const owners = PACKAGE_FILES.filter((f) => f.owns.test(rel));
  if (owners.length !== 1) throw new Error(`src/${rel}: 入るファイルが ${owners.length} 個ある（package-layout.ts の owns を直す）`);
  return owners[0]!;
}

/** target に入らないソースを、それが入るファイルの import にする */
function layoutPlugin(target: PackageFile): Plugin {
  return {
    name: "tajushin:layout",
    enforce: "pre",
    async resolveId(source, importer) {
      if (!importer || source.startsWith(EXTERNAL_PREFIX)) return null;
      const resolved = await this.resolve(source, importer, { skipSelf: true });
      if (!resolved || resolved.external) return resolved;
      const owner = ownerOf(resolved.id);
      return owner && owner !== target ? { id: `${EXTERNAL_PREFIX}${owner.file}`, external: true } : resolved;
    },
  };
}

const warnings: string[] = [];

async function buildFile(file: PackageFile): Promise<BuiltFile> {
  const entry = join(entryDir, `${file.file}.ts`);
  await writeFile(entry, file.names.map((name) => `export * from ${JSON.stringify(entrySource(name))};\n`).join(""));
  const result = await build({
    configFile: false,
    root,
    publicDir: false,
    logLevel: "warn",
    plugins: [layoutPlugin(file)],
    build: {
      outDir,
      emptyOutDir: false,
      target: "es2022",
      sourcemap: true,
      lib: { entry, formats: ["es"], fileName: () => file.file },
      rolldownOptions: {
        onLog(level, log, handler) {
          if (level === "warn") warnings.push(`${file.file}: ${log.message}`);
          handler(level, log);
        },
        output: {
          minify: true,
          paths: Object.fromEntries(PACKAGE_FILES.map((f) => [`${EXTERNAL_PREFIX}${f.file}`, `./${f.file}`])),
        },
      },
    },
  });
  type Output = { output: { type: string; fileName: string; code?: string; moduleIds?: string[]; exports?: string[] }[] };
  const chunks = (Array.isArray(result) ? result : [result as Output]).flatMap((o: Output) => o.output).filter((o) => o.type === "chunk");
  if (chunks.length !== 1 || chunks[0]!.fileName !== file.file) {
    throw new Error(`${file.file}: 1 つのファイルにならなかった（${chunks.map((c) => c.fileName).join("・")}）`);
  }
  const chunk = chunks[0]!;
  return { file, code: chunk.code!, moduleIds: chunk.moduleIds!.filter((id) => !id.startsWith("\0") && id !== entry), exports: chunk.exports! };
}

/** 割り当てが守られているか。崩れていれば理由を返す */
function checkLayout(built: BuiltFile[]): string[] {
  const errors = [...warnings];
  const where = new Map<string, string[]>();
  for (const { file, moduleIds } of built) for (const id of moduleIds) where.set(id, [...(where.get(id) ?? []), file.file]);
  for (const [id, files] of where) {
    if (files.length > 1) errors.push(`${id.replace(root, "")} が ${files.join("・")} の両方に入っている`);
  }
  const exportsOf = new Map(built.map((b) => [b.file.file, new Set(b.exports)]));
  for (const { file, code } of built) {
    if (code.includes("process.env")) errors.push(`${file.file}: process.env が残っている`);
    for (const node of parseAst(code).body) {
      const source = "source" in node && node.source && "value" in node.source ? String(node.source.value) : null;
      if (source === null) continue;
      const target = source.replace(/^\.\//, "");
      if (!file.imports.includes(target)) {
        errors.push(`${file.file}: 許していない "${source}" を読んでいる（package-layout.ts の imports）`);
        continue;
      }
      if (node.type !== "ImportDeclaration") {
        errors.push(`${file.file}: "${source}" を ${node.type} で読んでいる（名前を確かめられない）`);
        continue;
      }
      for (const spec of node.specifiers) {
        const name = spec.type === "ImportSpecifier" ? ("name" in spec.imported ? spec.imported.name : String(spec.imported.value)) : null;
        if (name === null) errors.push(`${file.file}: "${source}" を名前を指定せずに読んでいる`);
        else if (!exportsOf.get(target)?.has(name)) errors.push(`${file.file}: ${target} は ${name} を export していない`);
      }
    }
  }
  return errors;
}

/** 中に含めた node_modules のパッケージのライセンス */
function thirdPartyLicenses(built: BuiltFile[]): string {
  const dirs = new Set<string>();
  for (const { moduleIds } of built) {
    for (const id of moduleIds) {
      const match = /^(.*[\\/]node_modules[\\/](?:@[^\\/]+[\\/])?[^\\/]+)[\\/]/.exec(id);
      if (match?.[1]) dirs.add(match[1]);
    }
  }
  const sections = [...dirs].sort().map((dir) => {
    const { name, version, license } = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as Record<string, string>;
    const file = readdirSync(dir).find((f) => /^licen[cs]e(\.(md|txt))?$/i.test(f));
    if (!file) throw new Error(`${name}: LICENSE が見つからない（配布物に含められない）`);
    return `## ${name}@${version}（${license}）\n\n\`\`\`\n${readFileSync(join(dir, file), "utf8").trim()}\n\`\`\`\n`;
  });
  return ["# 配布物に含めたパッケージのライセンス\n", ...sections].join("\n");
}

function packageJson(): string {
  const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { version: string };
  const exports = Object.fromEntries([
    ...PACKAGE_FILES.flatMap(({ file, names }) => names.map((name) => [`./${name}`, `./${file}`])),
    [`./${CSS_FILE}`, `./${CSS_FILE}`],
    ["./blocks/blocks.css", `./${CSS_FILE}`],
    ["./package.json", "./package.json"],
  ]);
  const pkg = {
    name: "tajushin",
    version,
    description: "既存の Web アプリケーションに後付けするビジュアル編集",
    license: "MIT",
    private: true, // npm にはまだ公開しない（dist/tajushin/ で npm publish してしまわないように）
    type: "module",
    exports,
  };
  return `${JSON.stringify(pkg, null, 2)}\n`;
}

await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });
await mkdir(entryDir, { recursive: true });

const built: BuiltFile[] = [];
for (const file of PACKAGE_FILES) built.push(await buildFile(file));

const errors = checkLayout(built);
if (errors.length) throw new Error(`配布物の割り当てが崩れている:\n- ${errors.join("\n- ")}`);

const css = bundle({ filename: join(SRC_DIR, "blocks", "blocks.css"), minify: true }).code;
await writeFile(join(outDir, CSS_FILE), css);
await writeFile(join(outDir, "package.json"), packageJson());
await writeFile(join(outDir, "LICENSE"), readFileSync(join(root, "LICENSE"), "utf8"));
await writeFile(join(outDir, "THIRD_PARTY_LICENSES.md"), thirdPartyLicenses(built));

console.log(`配布物を dist/tajushin/ に出した（${PACKAGE_FILES.map((f) => f.file).join("・")}・${CSS_FILE}）`);
