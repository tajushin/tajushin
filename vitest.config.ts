import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vitest/config";
import { tajushinAliases } from "./vite.config.ts";

export default defineConfig({
  // tajushin/svelte（src/svelte/）とそのテストの .svelte を読む（node で走らせるので、サーバ用にコンパイルされる）
  plugins: [svelte({ configFile: false })],
  resolve: { alias: tajushinAliases },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
