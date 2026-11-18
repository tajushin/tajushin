import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "lightningcss";
import { defineConfig, type Plugin } from "vite";

/**
 * 配布物のビルド（npm run build:lib。npm run build も最初に実行する）。バンドラを使わないサイトが
 * <script type="module"> と import map で読む ES モジュールを dist/tajushin/ に出す。
 * - 入口（import する名前）ごとに 1 ファイル: tajushin/core → core.js、tajushin/blocks/html → blocks/html.js
 * - 入口どうしで共有するコードは chunks/ に 1 つだけ置く。入口ごとに別々にバンドルすると、SafeHtml などの
 *   クラスが二重に入り、instanceof が崩れる
 * - ProseMirror も中に含める（サイトの側に node_modules が無い）
 * - 基本ブロックセットの CSS は、@import を 1 ファイルにまとめて blocks/blocks.css に出す
 * - package.json（exports）を置く。Node は import map を読まないので、サーバで描く（SSR）ときは
 *   npm install dist/tajushin でこれを入れ、ブラウザと同じ tajushin/core などの名前で読む
 * - LICENSE と、中に含めたパッケージ（ProseMirror など）のライセンスを置く（MIT は写しに表示を含めることを求める）
 *
 * ブロックごとの入口（tajushin/blocks/frame など）は出さない。バンドラが使うブロックだけを読むためのもので、
 * 中身は tajushin/blocks・tajushin/blocks/html からすべて読める
 */
const src = (path: string): string => fileURLToPath(new URL(`./src/${path}`, import.meta.url));

export const libEntries = {
  core: src("core/index.ts"),
  renderer: src("renderer/index.ts"),
  blocks: src("blocks/index.ts"),
  "blocks/html": src("blocks/html.ts"),
  "blocks/client": src("blocks/client.ts"),
  editor: src("editor/index.ts"),
  preview: src("preview/index.ts"),
  richtext: src("richtext/index.ts"),
  storage: src("storage/index.ts"),
};

/** 基本ブロックセットの CSS を、@import を中に展開して 1 ファイルにする */
const blocksCss: Plugin = {
  name: "tajushin:blocks-css",
  apply: "build",
  generateBundle() {
    const { code } = bundle({ filename: src("blocks/blocks.css"), minify: true });
    this.emitFile({ type: "asset", fileName: "blocks/blocks.css", source: code });
  },
};

const root = fileURLToPath(new URL(".", import.meta.url));
const rootPackage = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { version: string };

/** 配布物の package.json。exports は入口と同じ名前（tajushin/core → ./core.js） */
const packageJson: Plugin = {
  name: "tajushin:package-json",
  apply: "build",
  generateBundle() {
    const exports = Object.fromEntries([
      ...Object.keys(libEntries).map((name) => [`./${name}`, `./${name}.js`]),
      ["./blocks/blocks.css", "./blocks/blocks.css"],
      ["./package.json", "./package.json"],
    ]);
    const pkg = {
      name: "tajushin",
      version: rootPackage.version,
      description: "既存の Web アプリケーションに後付けするビジュアル編集",
      license: "MIT",
      // npm にはまだ公開しない（dist/tajushin/ で npm publish してしまわないように）
      private: true,
      type: "module",
      exports,
    };
    this.emitFile({ type: "asset", fileName: "package.json", source: `${JSON.stringify(pkg, null, 2)}\n` });
  },
};

/** tajushin の LICENSE と、中に含めた node_modules のパッケージのライセンス（THIRD_PARTY_LICENSES.md） */
const licenses: Plugin = {
  name: "tajushin:licenses",
  apply: "build",
  generateBundle(_options, bundle) {
    this.emitFile({ type: "asset", fileName: "LICENSE", source: readFileSync(join(root, "LICENSE"), "utf8") });
    const dirs = new Set<string>();
    for (const chunk of Object.values(bundle)) {
      if (chunk.type !== "chunk") continue;
      for (const id of chunk.moduleIds) {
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
    const source = ["# 配布物に含めたパッケージのライセンス\n", ...sections].join("\n");
    this.emitFile({ type: "asset", fileName: "THIRD_PARTY_LICENSES.md", source });
  },
};

export default defineConfig({
  publicDir: false,
  plugins: [blocksCss, packageJson, licenses],
  build: {
    outDir: "dist/tajushin",
    emptyOutDir: true,
    target: "es2022",
    sourcemap: true,
    lib: {
      entry: libEntries,
      formats: ["es"],
      fileName: (_format, name) => `${name}.js`,
    },
    rolldownOptions: {
      // ES 形式のライブラリビルドは、既定では空白を消さない（バンドラが後で圧縮する前提）。ブラウザが直接読むので消す
      output: { chunkFileNames: "chunks/[name]-[hash].js", minify: true },
    },
  },
});
