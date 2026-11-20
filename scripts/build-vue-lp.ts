import { join } from "node:path";
import vue from "@vitejs/plugin-vue";
import { build } from "vite";
import { tajushinAliases } from "../vite.config.ts";
import { ROOT } from "./package-layout.ts";

// npm run build の最後（build-demo.ts の後。build-demo.ts は dist/ の中を作り直すため）。Vue の LP（demo/vue-lp/）を
// Vite でビルドして dist/vue-lp/ に出す。ほかのデモと違い .vue のコンパイルが要るので、バンドルする
// （tajushin も配布物の import map ではなく、src/ から一緒に入れる）

await build({
  configFile: false,
  root: join(ROOT, "demo", "vue-lp"),
  base: "/vue-lp/",
  publicDir: false,
  logLevel: "warn",
  resolve: { alias: tajushinAliases },
  plugins: [vue()],
  build: { outDir: join(ROOT, "dist", "vue-lp"), emptyOutDir: true },
});

console.log("Vue の LP を dist/vue-lp/ に出した（Vite でバンドルした）");
