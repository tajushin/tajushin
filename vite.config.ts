import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

/** "tajushin/core" などを src/core/index.ts に向ける（パッケージに分ける前の仮の境界） */
export const tajushinAlias = {
  find: /^tajushin\/([a-z-]+)$/,
  replacement: fileURLToPath(new URL("./src/$1/index.ts", import.meta.url)),
};

export default defineConfig({
  // デモの「既存サイト」を開発サーバのルートにする
  root: "demo",
  resolve: { alias: [tajushinAlias] },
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
