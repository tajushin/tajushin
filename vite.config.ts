import type { IncomingMessage, ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

/**
 * "tajushin/core" などを src/core/index.ts に向ける（パッケージに分ける前の仮の境界）。
 * 基本ブロックセットは、中のファイル・フォルダも読み込める（"tajushin/blocks/html"・"tajushin/blocks/blocks.css"・
 * "tajushin/blocks/frame" など）
 */
export const tajushinAliases = [
  {
    find: /^tajushin\/blocks\/(.+)$/,
    replacement: `${fileURLToPath(new URL("./src/blocks/", import.meta.url))}$1`,
  },
  {
    find: /^tajushin\/([a-z-]+)$/,
    replacement: fileURLToPath(new URL("./src/$1/index.ts", import.meta.url)),
  },
];

/**
 * 使い方のドキュメント（VitePress でビルドして demo/public/docs/ に置いたもの）の、
 * "/" で終わる URL を index.html に向ける。そうしないと開発サーバはデモの index.html を返してしまう
 */
const docsIndex: Plugin = {
  name: "tajushin:docs-index",
  configureServer(server) {
    server.middlewares.use(rewriteDocsIndex);
  },
  configurePreviewServer(server) {
    server.middlewares.use(rewriteDocsIndex);
  },
};

function rewriteDocsIndex(req: IncomingMessage, res: ServerResponse, next: () => void): void {
  const url = req.url ?? "";
  const at = url.indexOf("?");
  const path = at < 0 ? url : url.slice(0, at);
  const search = at < 0 ? "" : url.slice(at); // "?" から後ろをすべて（"?" が 2 つ以上あっても）
  if (path === "/docs") {
    // VitePress は base（/docs/）の外の URL を 404 にするので、"/" を付けた URL に移す
    res.writeHead(301, { Location: `/docs/${search}` }).end();
    return;
  }
  if (path.startsWith("/docs/") && path.endsWith("/")) req.url = `${path}index.html${search}`;
  next();
}

export default defineConfig({
  // デモの「既存サイト」を開発サーバのルートにする
  root: "demo",
  plugins: [docsIndex],
  resolve: { alias: tajushinAliases },
  server: { port: 5173 },
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    target: "esnext", // デモの main.ts で top-level await を使う
    rollupOptions: {
      // URL で渡すテンプレートのページもビルドする
      input: {
        main: fileURLToPath(new URL("./demo/index.html", import.meta.url)),
        notice: fileURLToPath(new URL("./demo/templates/notice.html", import.meta.url)),
      },
    },
  },
});
