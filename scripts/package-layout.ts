import { fileURLToPath } from "node:url";

// 配布物（dist/tajushin/）のファイルの割り当て。scripts/build-lib.ts（ビルド）と scripts/build-demo.ts
// （デモの import map）が使う。
//
// 役割ごとに 1 ファイルにする。ソースはどれか 1 つのファイルにだけ入れ、ほかのファイルのソースを使うときは
// そのファイルを相対 URL（"./tajushin.min.js"）で import する。2 つのファイルに写しが入ると、Registry や
// SafeHtml などのクラスが二重になり、instanceof が崩れる

export interface PackageFile {
  /** ファイル名 */
  file: string;
  /** 入る入口（import する名前 "tajushin/<name>" の <name>） */
  names: readonly string[];
  /** 入るソース（src/ からの相対パス）。ほかのファイルのソースは中に入れず、そのファイルを import する */
  owns: RegExp;
  /** import してよいファイル。これ以外を読んでいたらビルドを失敗にする */
  imports: readonly string[];
}

export const RUNTIME = "tajushin.min.js";
export const CLIENT = "tajushin-client.min.js";
export const EDITOR = "tajushin-editor.min.js";
export const RICHTEXT = "tajushin-richtext.min.js";

export const PACKAGE_FILES: readonly PackageFile[] = [
  // 保存した JSON を HTML にする。DOM を使わないので、サーバ（SSR）でも動く
  { file: RUNTIME, names: ["core", "renderer", "blocks", "blocks/html", "storage"], owns: /^(core|renderer|storage)\/|^blocks\/(?!(.+\/)?client\.ts$)/, imports: [] },
  // 描いた HTML に動きを付ける。公開ページはこれだけ読めばよい（SSR のとき）
  { file: CLIENT, names: ["blocks/client"], owns: /^blocks\/(.+\/)?client\.ts$/, imports: [] },
  // 管理画面の編集画面と、プレビューの Preview Agent
  { file: EDITOR, names: ["editor", "preview"], owns: /^(editor|preview)\//, imports: [RUNTIME] },
  // プレビューでのその場の編集。ProseMirror を含み大きいので、管理画面では読まない
  { file: RICHTEXT, names: ["richtext"], owns: /^richtext\//, imports: [RUNTIME, EDITOR] },
];

/** 基本ブロックセットの CSS（src/blocks/blocks.css の @import を 1 ファイルにまとめたもの） */
export const CSS_FILE = "tajushin.css";

/** CSS の @import の名前（Vite で src/ を読むときのもの）→ 配布物のファイル */
export const CSS_IMPORTS: Readonly<Record<string, string>> = { "tajushin/blocks/blocks.css": CSS_FILE };

export const SRC_DIR = fileURLToPath(new URL("../src/", import.meta.url));

/** 入口のソース: "core" → src/core/index.ts、"blocks/html" → src/blocks/html.ts */
export function entrySource(name: string): string {
  return `${SRC_DIR}${name.includes("/") ? `${name}.ts` : `${name}/index.ts`}`;
}

/** import map の imports。base は配布物を置いた URL（"/tajushin/" など。"/" で終わる） */
export function importMapImports(base: string): Record<string, string> {
  return Object.fromEntries(PACKAGE_FILES.flatMap(({ file, names }) => names.map((name) => [`tajushin/${name}`, `${base}${file}`])));
}
