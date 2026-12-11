import { expect, test, type Page } from "@playwright/test";

// 編集画面の幅で、パレット・インスペクタをドロワーにし、倍率の操作を隠す（CORE_DESIGN.md 13.3.2）。
// パレットは 960px 以下、インスペクタは 640px 以下でドロワーになる。境目をまたいだら開いているドロワーを閉じ、
// 640px 以下になったら倍率を幅に合わせ直す

async function openEditor(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "全画面で編集" }).click();
  await expect(page.getByRole("button", { name: "閉じる" })).toBeVisible();
}

test("狭いとパレットとインスペクタがドロワーになり、境目をまたぐと開いているドロワーを閉じる", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 720 });
  await openEditor(page);
  // Playwright の CSS のロケータは、開いた Shadow DOM の中も探す
  const paletteToggle = page.locator(".palette-toggle");
  const inspectorToggle = page.locator(".inspector-toggle");
  await expect(paletteToggle).toBeVisible();
  await expect(inspectorToggle).toBeHidden();

  await paletteToggle.click();
  await expect(paletteToggle).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("heading", { name: "ブロックを追加" })).toBeVisible();
  // 開いたら、ドロワーの中へフォーカスを移す
  await expect(page.locator(".palette :focus")).toHaveCount(1);

  // 広くすると、パレットは横に並び、開いていたドロワーは閉じる
  await page.setViewportSize({ width: 1200, height: 720 });
  await expect(paletteToggle).toBeHidden();
  await expect(paletteToggle).toHaveAttribute("aria-expanded", "false");

  // 640px 以下では、インスペクタもドロワーになり、倍率の操作を出さない
  await page.setViewportSize({ width: 600, height: 720 });
  await expect(inspectorToggle).toBeVisible();
  await expect(page.locator(".zoom")).toBeHidden();
});

test("640px 以下になったら、倍率を幅に合わせ直す", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 720 });
  await openEditor(page);
  const fitToggle = page.locator(".fit-toggle");
  await expect(fitToggle).toHaveAttribute("aria-pressed", "true");

  // 今の倍率の表示を押すと 100% にする（幅に合わせるのをやめる）
  await page.locator(".zoom-value").click();
  await expect(fitToggle).toHaveAttribute("aria-pressed", "false");

  await page.setViewportSize({ width: 600, height: 720 });
  await expect(fitToggle).toHaveAttribute("aria-pressed", "true");
});
