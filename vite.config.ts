import type { IncomingMessage, ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import vue from "@vitejs/plugin-vue";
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
 * .svelte をコンパイルするプラグイン（tajushin/svelte の部品と、Svelte の LP・テストの部品）。開発サーバ・テスト・LP のビルドで同じ設定にする。
 * svelte.config.js は使わない（探さない）。プラグインはビルドごとに作る
 */
export const sveltePlugin = (): Plugin[] => svelte({ configFile: false });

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
  // Vue の LP（demo/vue-lp/）の .vue と、Svelte の LP（demo/svelte-lp/）と tajushin/svelte（src/svelte/）の .svelte を読む
  plugins: [docsIndex, vue(), sveltePlugin()],
  resolve: { alias: tajushinAliases },
  // allowedHosts は、E2E の Playwright がコンテナのネットワークから開く名前（e2e/e2e-cli.sh・docker/e2e-app/）。
  // Vite は知らない Host の要求を 403 にする（DNS rebinding への備え）。localhost と *.localhost は既定で通る
  server: { port: 5173, allowedHosts: ["app.test"] },
  preview: { allowedHosts: ["preview.test"] },
  // デモは Vite ではビルドしない。npm run build が dist/ に出す、バンドラ無しで動くデモと配布物を、
  // vite preview（npm run preview）で配信するための指定
  build: { outDir: "../dist" },
});
