import { join } from "node:path";
import vue from "@vitejs/plugin-vue";
import { build, type PluginOption } from "vite";
import { sveltePlugin, tajushinAliases } from "../vite.config.ts";
import { ROOT } from "./package-layout.ts";

// npm run build:lp。npm run build と E2E の build モードで、build:site の後に流す（build-demo.ts は dist/ の中を作り直すため）。
// LP は GitHub Pages には出さない（開発サーバで見る）。バンドルしても Adapter が動くかを E2E で確かめるために作る。フレームワークで作った LP
// （demo/vue-lp/・demo/react-lp/・demo/svelte-lp/）を Vite でビルドして dist/vue-lp/・dist/react-lp/・dist/svelte-lp/ に出す。
// ほかのデモと違い .vue・.tsx・.svelte の変換が要るので、バンドルする（tajushin も配布物の import map ではなく、src/ から一緒に入れる）。
// .tsx は Vite が tsconfig.json の jsx（react-jsx）で変換するので、React のプラグインは使わない

const LPS: readonly { name: string; plugins: PluginOption[]; external?: string[] }[] = [
  { name: "vue-lp", plugins: [vue()] },
  { name: "react-lp", plugins: [] },
  {
    name: "svelte-lp",
    // tajushin/svelte の部品（src/svelte/*.svelte）も、このプラグインでコンパイルする
    plugins: [sveltePlugin()],
    // renderToString が読む svelte/server は、ブラウザでは使わない（ブラウザ用にコンパイルした部品は文字列に描けない）。
    // バンドルに入れると、使わないサーバ用のランタイムが入り、それが読む node:async_hooks の警告も出る
    external: ["svelte/server"],
  },
];

for (const { name, plugins, external } of LPS) {
  await build({
    configFile: false,
    root: join(ROOT, "demo", name),
    // 相対の URL で出す。デモはサイトの一番上に置くとは限らない（GitHub Pages では /tajushin/ の下）ので、
    // "/vue-lp/" のように "/" から書くと、置いた場所で JS と CSS を読めない
    base: "./",
    publicDir: false,
    logLevel: "warn",
    resolve: { alias: tajushinAliases },
    plugins,
    build: { outDir: join(ROOT, "dist", name), emptyOutDir: true, rolldownOptions: { external } },
  });
  console.log(`${name} を dist/${name}/ に出した（Vite でバンドルした）`);
}
