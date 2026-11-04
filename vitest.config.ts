import { defineConfig } from "vitest/config";
import { tajushinAlias } from "./vite.config.ts";

export default defineConfig({
  resolve: { alias: [tajushinAlias] },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
