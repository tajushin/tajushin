// npm run typecheck の最後。Svelte の LP（demo/svelte-lp/）と tajushin/svelte（src/svelte/）の .svelte と .ts を svelte-check で型検査する。
// svelte-check は TypeScript 7 では動かない（7 には svelte-check が使う JS の API が無い）ので、vue-tsc と同じく TypeScript 6 と一緒に
// ここに分けて入れる（tools/vue-tsc/check.mjs）
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const bin = join(here, "node_modules", ".bin", "svelte-check");
if (!existsSync(bin)) {
  console.error("svelte-check が入っていない。先に npm --prefix tools/svelte-check install を実行する");
  process.exit(1);
}
const result = spawnSync(
  bin,
  ["--workspace", root, "--tsconfig", join(root, "demo", "svelte-lp", "tsconfig.json"), "--fail-on-warnings", "--output", "human"],
  { stdio: "inherit" },
);
process.exit(result.status ?? 1);
