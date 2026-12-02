import { expect, test } from "@playwright/test";

// デモのサイト（demo/）が、保存した内容を描き、編集画面を開けること。E2E の仕組みが動いているかの確かめを兼ねる

test("トップに、保存した内容（初めは初期の内容）が描かれる @smoke", async ({ page }) => {
  await page.goto("/");
  const blocks = page.locator("#content .tajushin-block");
  await expect(blocks.first()).toBeVisible();
  expect(await blocks.count()).toBeGreaterThan(0);
});

test("基本ブロックのページに、タブのブロックが描かれ、切り替えられる", async ({ page }) => {
  await page.goto("/blocks.html");
  const tab = page.getByRole("tab").nth(1);
  await expect(tab).toBeVisible();
  await tab.click();
  await expect(tab).toHaveAttribute("aria-selected", "true");
});

test("「このページを編集」で編集画面が開き、閉じられる @smoke", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "このページを編集" }).click();
  // 編集画面は Shadow DOM の中の <dialog>（Playwright のロケータは開いた Shadow DOM の中も探す）
  const close = page.getByRole("button", { name: "閉じる" });
  await expect(close).toBeVisible();
  await close.click();
  await expect(close).toBeHidden();
});
