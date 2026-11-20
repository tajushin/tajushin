import { join } from "node:path";
import vue from "@vitejs/plugin-vue";
import { build, type PluginOption } from "vite";
import { tajushinAliases } from "../vite.config.ts";
import { ROOT } from "./package-layout.ts";

// npm run build の最後（build-demo.ts の後。build-demo.ts は dist/ の中を作り直すため）。フレームワークで作った LP
// （demo/vue-lp/・demo/react-lp/）を Vite でビルドして dist/vue-lp/・dist/react-lp/ に出す。ほかのデモと違い .vue・.tsx の
// 変換が要るので、バンドルする（tajushin も配布物の import map ではなく、src/ から一緒に入れる）。
// .tsx は Vite が tsconfig.json の jsx（react-jsx）で変換するので、React のプラグインは使わない

const LPS: readonly { name: string; plugins: PluginOption[] }[] = [
  { name: "vue-lp", plugins: [vue()] },
  { name: "react-lp", plugins: [] },
];

for (const { name, plugins } of LPS) {
  await build({
    configFile: false,
    root: join(ROOT, "demo", name),
    base: `/${name}/`,
    publicDir: false,
    logLevel: "warn",
    resolve: { alias: tajushinAliases },
    plugins,
    build: { outDir: join(ROOT, "dist", name), emptyOutDir: true },
  });
  console.log(`${name} を dist/${name}/ に出した（Vite でバンドルした）`);
}
