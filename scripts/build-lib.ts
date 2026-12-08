import { execFile, execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { copyFile, cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { promisify } from "node:util";
import { bundle } from "lightningcss";
import { build, parseSync, type Plugin, type Rolldown } from "vite";
import { tajushinAliases } from "../vite.config.ts";
import { CSS_FILES, PACKAGE_DIR, PACKAGE_FILES, ROOT, type PackageFile } from "./package-layout.ts";

// npm run build:lib（npm run build も最初に実行する）。配布物を dist/tajushin/ に出す。
// バンドラを使わないサイトが <script type="module"> と import map で読む、役割ごとの ES モジュール
// （割り当ては package-layout.ts）と、基本ブロックセットの CSS・package.json・ライセンス。
// - 入口は import する名前（tajushin/core など）で書き、vite.config.ts の tajushinAliases で src/ を読む
// - ProseMirror も中に含める（サイトの側に node_modules が無い）
// - ブラウザが直接読むので圧縮する（ES 形式のライブラリビルドは、既定では空白を消さない）
// - package.json の exports は import map と同じ名前にする。Node は import map を読まないので、サーバで描く
//   （SSR）ときは npm install dist/tajushin でこれを入れ、ブラウザと同じ名前で読む
// - npm のページに出る README.md を置く（scripts/package-readme.md。リポジトリの README は開発する人向けなので使わない）
// - LICENSE と、中に含めたパッケージのライセンスを置く（MIT は写しに表示を含めることを求める）
// - AI エージェントが読む組み込みの手引き（docs/public/llms-full.txt）を置く。写した先でも、配布物と同じ版の手引きを読める
// - 変更の記録（CHANGELOG.md）を置く。版を上げる人が、写した配布物の中で何が変わったかと移り方を読める
// - 型（.d.ts）を types/ に置き、package.json の exports の types から import する名前ごとに指す（tsconfig.types.json）
// - 版（ルートの package.json の version）と、作ったコミットを入れる（package.json の version・build と、各ファイルの先頭のコメント）。
//   写した配布物がどの版・どのコミットのものかを、写した先で分かるようにする
//
// 最後に割り当てが守られているかを検査し、崩れていれば失敗にする（どれも、崩れても動いて見えるもの）:
// - どのソースも 1 つのファイルにだけ入っている（2 つに写しが入ると、クラスが二重になる）
// - import するのは許したファイルだけで、import する名前はそのファイルが export している
// - Rolldown の警告が無い（入口を export * でまとめたとき、ぶつかった名前は警告を出して消える）
// - process.env が残っていない（ブラウザには無い）
// - 配布物だけを置いた、リポジトリの外のプロジェクトで、import する名前ごとに型が付く（scripts/package-types-check.ts）

const outDir = join(ROOT, "dist", PACKAGE_DIR);
/** 入口のモジュール（ファイルごとに、そのファイルの入口を export * でまとめたもの）を書く場所 */
const entryDir = join(ROOT, "node_modules", ".cache", "tajushin-build");
/** ほかのファイルのソースを import するときの、外部モジュールの id（出力では "./<ファイル>" になる） */
const EXTERNAL_PREFIX = "tajushin-file:";

/** Vite の build.license が出す、中に含めたパッケージのライセンス */
interface License {
  name: string;
  version: string;
  identifier?: string;
  text?: string;
}

interface BuiltFile {
  file: PackageFile;
  code: string;
  exports: string[];
  /** 中に入ったソース */
  moduleIds: string[];
  warnings: string[];
  licenses: License[];
}

const rootPackage = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
  name: string;
  version: string;
  repository: { type: string; url: string };
  dependencies: Record<string, string>;
};

/**
 * 型（types/richtext/）が参照する ProseMirror のパッケージ。JS は中に含めるので実行には要らないが、型は ProseMirror の型を
 * import する。npm から入れた人が、型を引けるように任意の peerDependencies にする（skipLibCheck を切ったときだけ要る）
 */
const TYPE_PEERS = ["prosemirror-model", "prosemirror-state", "prosemirror-view"];

/**
 * 配布物を作ったコミット。dirty は、作業ツリーにコミットしていない変更があったか（追跡していないファイルは見ない）。
 * git が無い・リポジトリでない（展開したアーカイブで作った）ときは null
 */
function buildCommit(): { commit: string; dirty: boolean } | null {
  const git = (...args: string[]): string => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  try {
    return { commit: git("rev-parse", "HEAD"), dirty: git("status", "--porcelain", "--untracked-files=no") !== "" };
  } catch {
    return null;
  }
}

const builtFrom = buildCommit();
/** 各ファイル（JS・CSS）の先頭に入れるコメント。圧縮しても残る形（/*!）にする */
const banner = `/*! ${rootPackage.name} ${rootPackage.version}${
  builtFrom ? ` (${builtFrom.commit.slice(0, 12)}${builtFrom.dirty ? "-dirty" : ""})` : ""
} | MIT License */`;

/** 前に並べたファイルに入ったソース → そのファイル */
const ownerOf = new Map<string, string>();

/** 前のファイルに入ったソースを、そのファイルの import にする */
const layoutPlugin: Plugin = {
  name: "tajushin:layout",
  enforce: "pre",
  async resolveId(source, importer, options) {
    if (!importer || source.startsWith(EXTERNAL_PREFIX)) return null;
    // 受け取った解決の条件（import か require か・custom など）はそのまま渡す
    const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
    const owner = resolved && !resolved.external ? ownerOf.get(resolved.id) : undefined;
    return owner ? { id: `${EXTERNAL_PREFIX}${owner}`, external: true } : resolved;
  },
};

/** import する名前の型（.d.ts）の、配布物の中の場所（"./types/core/index.d.ts" など）。ソースと同じ並びに書き出す */
function typesOf(name: string): string {
  return `./types/${relative(join(ROOT, "src"), sourceOf(`tajushin/${name}`)).replace(/\.ts$/, "")}.d.ts`;
}

/** import する名前のソース（vite.config.ts の tajushinAliases で解決する） */
function sourceOf(name: string): string {
  for (const { find, replacement } of tajushinAliases) if (find.test(name)) return name.replace(find, replacement);
  throw new Error(`${name}: ソースが見つからない（vite.config.ts の tajushinAliases）`);
}

async function buildFile(file: PackageFile): Promise<BuiltFile> {
  const entry = join(entryDir, `${file.file}.ts`);
  await writeFile(entry, file.names.map((name) => `export * from "tajushin/${name}";\n`).join(""));
  const warnings: string[] = [];
  const licenseFile = `.licenses/${file.file}.json`;
  const output = await build({
    configFile: false,
    root: ROOT,
    publicDir: false,
    logLevel: "warn",
    resolve: { alias: tajushinAliases },
    plugins: [layoutPlugin],
    build: {
      outDir,
      emptyOutDir: false,
      target: "es2022",
      sourcemap: true,
      license: { fileName: licenseFile },
      lib: { entry, formats: ["es"], fileName: () => file.file },
      rolldownOptions: {
        onLog(level, log, handler) {
          if (level === "warn") warnings.push(`${file.file}: ${log.message}`);
          handler(level, log);
        },
        output: {
          postBanner: banner, // 圧縮の後に入れる（banner は圧縮で落ちる）
          minify: true,
          paths: Object.fromEntries(PACKAGE_FILES.map((f) => [`${EXTERNAL_PREFIX}${f.file}`, `./${f.file}`])),
        },
      },
    },
  });
  // 出力の形式は 1 つだけなので、配列でも 1 つ目だけを見る
  const result = [output].flat()[0] as Rolldown.RolldownOutput;
  const chunks = result.output.filter((o): o is Rolldown.OutputChunk => o.type === "chunk");
  const chunk = chunks[0];
  if (chunks.length !== 1 || chunk?.fileName !== file.file) {
    throw new Error(`${file.file}: 1 つのファイルにならなかった（${chunks.map((c) => c.fileName).join("・")}）`);
  }
  const moduleIds = chunk.moduleIds.filter((id) => !id.startsWith("\0") && id !== entry);
  for (const id of moduleIds) if (!ownerOf.has(id)) ownerOf.set(id, file.file);
  const license = result.output.find((o) => o.type === "asset" && o.fileName === licenseFile);
  const licenses = license?.type === "asset" ? (JSON.parse(String(license.source)) as License[]) : [];
  return { file, code: chunk.code, exports: chunk.exports, moduleIds, warnings, licenses };
}

/** 割り当てが守られているか。崩れていれば理由を返す */
function checkLayout(built: BuiltFile[]): string[] {
  const errors = built.flatMap((b) => b.warnings);
  const where = new Map<string, string[]>();
  for (const { file, moduleIds } of built) for (const id of moduleIds) where.set(id, [...(where.get(id) ?? []), file.file]);
  for (const [id, files] of where) {
    if (files.length > 1) errors.push(`${id.replace(ROOT, "")} が ${files.join("・")} の両方に入っている`);
  }
  const exportsOf = new Map(built.map((b) => [b.file.file, new Set(b.exports)]));
  for (const { file, code } of built) {
    if (code.includes("process.env")) errors.push(`${file.file}: process.env が残っている`);
    const { module } = parseSync(file.file, code);
    if (module.dynamicImports.length) errors.push(`${file.file}: import() が残っている（読むファイルを確かめられない）`);
    const reads = [
      ...module.staticImports.map((i) => ({ source: i.moduleRequest.value, names: i.entries.map((e) => e.importName) })),
      ...module.staticExports.flatMap((e) => e.entries).flatMap((e) => (e.moduleRequest ? [{ source: e.moduleRequest.value, names: [e.importName] }] : [])),
    ];
    for (const { source, names } of reads) {
      const target = source.replace(/^\.\//, "");
      if (!file.imports.includes(target)) {
        errors.push(`${file.file}: 許していない "${source}" を読んでいる（package-layout.ts の imports）`);
        continue;
      }
      for (const { kind, name } of names) {
        if (kind !== "Name" || !name) errors.push(`${file.file}: "${source}" を名前を指定せずに読んでいる`);
        else if (!exportsOf.get(target)?.has(name)) errors.push(`${file.file}: ${target} は ${name} を export していない`);
      }
    }
  }
  return errors;
}

/** 中に含めたパッケージのライセンス（ファイルごとの build.license をまとめる。src/ の分、つまり tajushin 自身は外す） */
function thirdPartyLicenses(built: BuiltFile[]): string {
  const own = rootPackage.name;
  const licenses = new Map(built.flatMap((b) => b.licenses.filter((l) => l.name !== own)).map((l) => [`${l.name}@${l.version}`, l]));
  const sections = [...licenses].sort(([a], [b]) => a.localeCompare(b)).map(([key, l]) => {
    if (!l.text) throw new Error(`${key}: LICENSE が見つからない（配布物に含められない）`);
    return `## ${key}（${l.identifier ?? "ライセンスの表記なし"}）\n\n\`\`\`\n${l.text}\n\`\`\`\n`;
  });
  return ["# 配布物に含めたパッケージのライセンス\n", ...sections].join("\n");
}

function packageJson(): string {
  const exports = Object.fromEntries([
    ...PACKAGE_FILES.flatMap(({ file, names }) => names.map((name) => [`./${name}`, { types: typesOf(name), default: `./${file}` }])),
    ...Object.entries(CSS_FILES).flatMap(([name, file]) => [[`./${file}`, `./${file}`], [name.replace(/^tajushin\//, "./"), `./${file}`]]),
    ["./package.json", "./package.json"],
  ]);
  const pkg = {
    name: rootPackage.name,
    version: rootPackage.version,
    description: "既存の Web サイトに後付けするビジュアル編集",
    keywords: ["visual-editor", "page-builder", "cms", "wysiwyg", "editor"],
    license: "MIT",
    // ソースのリポジトリ。ルートの package.json と同じにする
    repository: rootPackage.repository,
    homepage: "https://tajushin.github.io/tajushin/docs/",
    bugs: "https://github.com/tajushin/tajushin/issues",
    type: "module",
    // CSS は import するだけで効く（バンドラが使っていないとみなして消さないように）
    sideEffects: ["*.css"],
    exports,
    peerDependencies: Object.fromEntries(TYPE_PEERS.map((name) => [name, rootPackage.dependencies[name]])),
    peerDependenciesMeta: Object.fromEntries(TYPE_PEERS.map((name) => [name, { optional: true }])),
    // 作ったコミット。dirty が true なら、コミットしていない変更を含む
    ...(builtFrom ? { build: builtFrom } : {}),
  };
  return `${JSON.stringify(pkg, null, 2)}\n`;
}

await rm(outDir, { recursive: true, force: true });
await mkdir(entryDir, { recursive: true });
// 型（.d.ts）の書き出しは JS のビルドに依らないので、並べて走らせる
const declarations = tsc("-p", join(ROOT, "tsconfig.types.json"));
declarations.catch(() => {}); // 待つのは後（ここで失敗しても、後の await で例外になる）

// 並べた順にビルドする（前のファイルに入ったソースを、後のファイルの import にする）
const built: BuiltFile[] = [];
for (const file of PACKAGE_FILES) built.push(await buildFile(file));
await rm(join(outDir, ".licenses"), { recursive: true, force: true });

const errors = checkLayout(built);
if (errors.length) throw new Error(`配布物の割り当てが崩れている:\n- ${errors.join("\n- ")}`);

for (const [name, file] of Object.entries(CSS_FILES)) {
  await writeFile(join(outDir, file), `${banner}\n${bundle({ filename: sourceOf(name), minify: true }).code}`);
}
/** tsc を動かす（リポジトリの typescript を、いま動いている Node で）。エラーは tsc の出力ごと例外にする */
async function tsc(...args: string[]): Promise<void> {
  try {
    await promisify(execFile)(process.execPath, [join(ROOT, "node_modules", "typescript", "bin", "tsc"), ...args]);
  } catch (err) {
    const { stdout = "", stderr = "" } = err as { stdout?: string; stderr?: string };
    throw new Error(`tsc ${args.join(" ")} が失敗した\n${stdout}${stderr}`);
  }
}

/** 型（.d.ts）の相対 import の指す先（"../core/index"） */
const RELATIVE_SPECIFIER = /(\bfrom\s*|\bimport\()"(\.{1,2}\/[^"]+)"/g;

/**
 * 書き出した型の相対 import に .js を付ける（"../core/index" → "../core/index.js"）。moduleResolution が NodeNext の
 * プロジェクトは、拡張子の無い相対 import を引けないため（Bundler は .js 付きも引ける）。指す先の .d.ts が無ければ失敗にする
 */
async function addTypeExtensions(): Promise<void> {
  const typesDir = join(outDir, "types");
  for (const file of await readdir(typesDir, { recursive: true })) {
    if (!file.endsWith(".d.ts")) continue;
    const path = join(typesDir, file);
    const source = await readFile(path, "utf8");
    const rewritten = source.replace(RELATIVE_SPECIFIER, (_, head: string, specifier: string) => {
      if (!existsSync(join(dirname(path), `${specifier}.d.ts`))) {
        throw new Error(`types/${file}: "${specifier}" の型が無い（相対 import はファイルを指す。フォルダは指さない）`);
      }
      return `${head}"${specifier}.js"`;
    });
    if (rewritten !== source) await writeFile(path, rewritten);
  }
}

/**
 * 配布物だけを node_modules/tajushin に置いた、リポジトリの外（一時フォルダ）のプロジェクトで型検査する。
 * moduleResolution の Bundler（Vite など）と NodeNext（サーバの TypeScript）の両方で確かめる。
 * リポジトリの node_modules が見えないので、配布物の型が node・Vite の型やソースを指していれば失敗する。
 * richtext の型は ProseMirror の型を参照するので、それだけはリポジトリの node_modules から読ませる
 */
async function checkTypes(): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "tajushin-types-"));
  try {
    await cp(outDir, join(dir, "node_modules", PACKAGE_DIR), { recursive: true });
    await copyFile(join(ROOT, "scripts", "package-types-check.ts"), join(dir, "check.ts"));
    await writeFile(join(dir, "package.json"), `${JSON.stringify({ type: "module" })}\n`);
    // Bundler と NodeNext の検査は互いに依らないので、並べて走らせる
    const checks = ["Bundler", "NodeNext"].map(async (resolution) => {
      const tsconfig = {
        compilerOptions: {
          strict: true,
          noEmit: true,
          target: "ES2022",
          module: resolution === "Bundler" ? "ESNext" : "NodeNext",
          moduleResolution: resolution,
          lib: ["ES2023", "DOM", "DOM.Iterable"],
          types: [],
          skipLibCheck: false,
          // NodeNext はパッケージのフォルダを指しても型を引かないので、型のファイルを指す（どのパッケージも dist/index.d.ts）
          paths: { "prosemirror-*": [join(ROOT, "node_modules", "prosemirror-*", "dist", "index.d.ts")] },
        },
        files: ["check.ts"],
      };
      const file = join(dir, `tsconfig.${resolution.toLowerCase()}.json`);
      await writeFile(file, JSON.stringify(tsconfig, null, 2));
      await tsc("-p", file);
    });
    await Promise.all(checks);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

await declarations;
await addTypeExtensions();
await writeFile(join(outDir, "package.json"), packageJson());
await copyFile(join(ROOT, "LICENSE"), join(outDir, "LICENSE"));
await copyFile(join(ROOT, "scripts", "package-readme.md"), join(outDir, "README.md"));
await copyFile(join(ROOT, "docs", "public", "llms-full.txt"), join(outDir, "llms-full.txt"));
await copyFile(join(ROOT, "CHANGELOG.md"), join(outDir, "CHANGELOG.md"));
await writeFile(join(outDir, "THIRD_PARTY_LICENSES.md"), thirdPartyLicenses(built));
await checkTypes();

console.log(`配布物を dist/${PACKAGE_DIR}/ に出した（${[...PACKAGE_FILES.map((f) => f.file), ...Object.values(CSS_FILES)].join("・")}）`);
