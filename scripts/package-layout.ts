import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// 配布物（dist/tajushin/）のファイルの割り当て。scripts/build-lib.ts（ビルド）と scripts/build-demo.ts
// （デモの import map）が使う。
//
// 役割ごとに 1 ファイルにし、並べた順にビルドする。前のファイルに入ったソースは後のファイルに入れず、
// そのファイルを相対 URL（"./tajushin.min.js"）で import する。2 つのファイルに写しが入ると、Registry や
// SafeHtml などのクラスが二重になり、instanceof が崩れる

export interface PackageFile {
  /** ファイル名 */
  file: string;
  /** 入る入口（import する名前 "tajushin/<name>" の <name>） */
  names: readonly string[];
  /** import してよいファイル（前に並べたもの）。これ以外を読んでいたらビルドを失敗にする */
  imports: readonly string[];
}

/** リポジトリのルート */
export const ROOT = fileURLToPath(new URL("..", import.meta.url));
/** 配布物のフォルダの名前（dist/ の下）。デモはサイトの一番上の tajushin/ に置き、各ページから相対の URL で読む */
export const PACKAGE_DIR = "tajushin";

export const RUNTIME = "tajushin.min.js";
const CLIENT = "tajushin-client.min.js";
const EDITOR = "tajushin-editor.min.js";

/** 配布物（dist/tajushin/）を読むビルドの前に呼ぶ。build-lib.ts がまだ作っていなければ失敗にする */
export function assertPackageBuilt(): void {
  if (!existsSync(join(ROOT, "dist", PACKAGE_DIR, RUNTIME))) {
    throw new Error(`dist/${PACKAGE_DIR}/ が無い。先に npm run build:lib で配布物を作る`);
  }
}

export const PACKAGE_FILES: readonly PackageFile[] = [
  // 公開ページで、描いた HTML の表示条件を評価し、動きを付ける。公開ページはこれだけ読めばよい（SSR のとき）。
  // 表示条件の評価関数（core/condition.ts）もここに入り、runtime がこれを読む（公開ページと Resolve で同じ評価を使う）
  { file: CLIENT, names: ["client", "blocks/client"], imports: [] },
  // 保存した JSON を HTML にする。DOM を使わないので、サーバ（SSR）でも動く
  { file: RUNTIME, names: ["core", "renderer", "blocks", "blocks/html", "storage"], imports: [CLIENT] },
  // 管理画面の編集画面と、プレビューの Preview Agent
  { file: EDITOR, names: ["editor", "preview"], imports: [RUNTIME] },
  // プレビューでのその場の編集。ProseMirror を含み大きいので、管理画面では読まない
  { file: "tajushin-richtext.min.js", names: ["richtext"], imports: [RUNTIME, EDITOR] },
];

/** CSS: import する名前（Vite で src/ を読むときのもの）→ 配布物のファイル。@import を 1 ファイルにまとめる */
export const CSS_FILES: Readonly<Record<string, string>> = { "tajushin/blocks/blocks.css": "tajushin.css" };

/** import map の imports。base は配布物を置いた URL（"/tajushin/" など。"/" で終わる） */
export function importMapImports(base: string): Record<string, string> {
  return Object.fromEntries(PACKAGE_FILES.flatMap(({ file, names }) => names.map((name) => [`tajushin/${name}`, `${base}${file}`])));
}
