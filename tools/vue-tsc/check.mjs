// npm run typecheck の最後。Vue の LP（demo/vue-lp/）の .vue と .ts を vue-tsc で型検査する。
// vue-tsc は TypeScript 7 では動かない（7 には vue-tsc が使う JS の API が無い）。ルートに TypeScript 6 の互換パッケージ
// （@typescript/typescript6）を入れると node_modules/.bin/tsc が 6 に差し替わるので、TypeScript 6 と vue-tsc はここに分けて入れる
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const bin = join(here, "node_modules", ".bin", "vue-tsc");
if (!existsSync(bin)) {
  console.error("vue-tsc が入っていない。先に npm --prefix tools/vue-tsc install を実行する");
  process.exit(1);
}
const result = spawnSync(bin, ["--noEmit", "-p", join(root, "demo", "vue-lp", "tsconfig.json")], { stdio: "inherit" });
process.exit(result.status ?? 1);
