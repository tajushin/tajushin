import { defineConfig, devices } from "@playwright/test";

// e2e-cli.sh（資産は lib/）が Docker の中で動かす。置き場所と開く URL は、compose.yml が環境変数で渡す（lib/CONTRACT.md）。
// dev モードは https://app.test/（docker/e2e-app/ の開発サーバ）、build モードは https://preview.test/（npm run build:site の dist/）。
// どちらも HTTPS にしている。localhost ではない HTTP では secure context にならず、tajushin の編集画面が開かない
export default defineConfig({
  testDir: process.env.E2E_TEST_DIR ?? "./tests",
  outputDir: process.env.E2E_OUTPUT_DIR ?? "./test-results",
  reporter: [["list"], ["html", { outputFolder: process.env.E2E_REPORT_DIR ?? "./playwright-report", open: "never" }]],
  use: {
    baseURL: process.env.BASE_URL,
    // 証明書は Caddy の内部の認証局が出す。Service Worker のスクリプトの取得も含めて受け入れる（下の --ignore-certificate-errors）
    ignoreHTTPSErrors: true,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], launchOptions: { args: ["--ignore-certificate-errors"] } },
    },
  ],
});
