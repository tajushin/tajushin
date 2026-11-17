import { defineConfig } from "vitest/config";
import { tajushinAliases } from "./vite.config.ts";

export default defineConfig({
  resolve: { alias: tajushinAliases },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
