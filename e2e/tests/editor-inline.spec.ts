import { expect, test, type Page } from "@playwright/test";

// 管理画面の枠の中で編集する（CORE_DESIGN.md 13.3）。デモの管理画面の例（admin.html）は、左にページの設定の欄、右に本文の枠を置く。
// 枠には本文を見るだけのプレビューを出し（mountPreview）、「本文を編集」で同じ枠に編集画面を開く
// （PreviewHandle の edit()。編集画面は mountEditor の placement: "inline" で置く）

async function openInlineEditor(page: Page): Promise<void> {
  // 画面は 960px より広いが、本文の枠（編集画面）は 960px より狭い
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/admin.html");
  await page.getByRole("button", { name: "本文を編集" }).click();
  await expect(page.getByRole("region", { name: "tajushin の編集画面" })).toBeVisible();
}

test("枠の中に編集画面を開き、開いている間も管理画面の欄を使える", async ({ page }) => {
  await openInlineEditor(page);
  const editor = page.getByRole("region", { name: "tajushin の編集画面" });

  // 本文の枠の中に収まる
  const frame = (await page.locator("#body-frame").boundingBox())!;
  const box = (await editor.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(frame.x);
  expect(box.y).toBeGreaterThanOrEqual(frame.y);
  expect(box.x + box.width).toBeLessThanOrEqual(frame.x + frame.width);
  expect(box.y + box.height).toBeLessThanOrEqual(frame.y + frame.height);

  // ページのスクロールを止めず、管理画面の欄に入力できる
  expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe("");
  const title = page.getByLabel("タイトル");
  await title.fill("新しいタイトル");
  await expect(title).toHaveValue("新しいタイトル");

  // ドロワーにするかは、画面ではなく編集画面の幅で決める
  const paletteToggle = page.locator(".palette-toggle");
  await expect(paletteToggle).toBeVisible();

  // Esc はドロワーを閉じるだけで、編集画面は閉じない
  await paletteToggle.click();
  await expect(paletteToggle).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(paletteToggle).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("Escape");
  await expect(editor).toBeVisible();

  await page.getByRole("button", { name: "閉じる" }).click();
  await expect(editor).toBeHidden();
  await expect(page.getByRole("button", { name: "本文を編集" })).toBeEnabled();
});

test("管理画面の「保存する」で、反映していない本文も一緒に保存する（EditorHandle の save）", async ({ page }) => {
  // サイトのホームの、今のブロックの数
  await page.goto("/");
  const blocks = page.locator("#content .tajushin-block");
  await expect(blocks.first()).toBeVisible();
  const before = await blocks.count();

  await openInlineEditor(page);
  await page.locator(".palette-toggle").click();
  await page.getByRole("button", { name: "＋ ボタン", exact: true }).click();
  // 編集画面は「反映」の使い方（saveMode: "apply"）。まだ反映していない
  const apply = page.getByRole("button", { name: "反映", exact: true });
  await expect(apply).toBeEnabled();

  // 「反映」を押さずに、管理画面の「保存する」を押す
  await page.getByRole("button", { name: "保存する" }).click();
  await expect(page.locator("#save-status")).toHaveText("保存しました");
  await expect(apply).toBeDisabled();

  await page.goto("/");
  await expect(blocks).toHaveCount(before + 1);
});

test("見るだけのプレビューで見せていた SP のまま編集画面を開き、閉じたら反映した本文を描き直す（PreviewHandle の edit）", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/admin.html");
  await page.getByRole("group", { name: "本文のプレビュー" }).getByRole("button", { name: "SP" }).click();
  // 見るだけのプレビュー（編集画面を開いている間は、編集画面の iframe も同じ名前で並ぶので、開く前と閉じた後にだけ見る）
  const viewBlocks = page.frameLocator('.tajushin-preview iframe[title="プレビュー「SP」"]').locator(".tajushin-block");
  await expect(viewBlocks.first()).toBeVisible();
  const before = await viewBlocks.count();

  await page.getByRole("button", { name: "本文を編集" }).click();
  const editor = page.getByRole("region", { name: "tajushin の編集画面" });
  await expect(editor).toBeVisible();
  await expect(editor).toBeFocused();
  // 見せていたプレビューを、編集画面でも見せる
  const editorSwitch = editor.getByRole("group", { name: "プレビュー", exact: true });
  await expect(editorSwitch.getByRole("button", { name: "SP" })).toHaveAttribute("aria-pressed", "true");

  await page.locator(".palette-toggle").click();
  await page.getByRole("button", { name: "＋ ボタン", exact: true }).click();
  await page.getByRole("button", { name: "反映", exact: true }).click();
  await page.getByRole("button", { name: "閉じる" }).click();
  await expect(editor).toHaveCount(0);
  await expect(page.getByRole("button", { name: "本文を編集" })).toBeFocused();
  // 管理画面が show を呼び直さなくても、見るだけのプレビューに反映した本文が出る
  await expect(viewBlocks).toHaveCount(before + 1);
});

test("編集画面のプレビューが描けるまでは、見るだけのプレビューを見せておく", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/admin.html");
  const viewFrame = page.locator('.tajushin-preview iframe[title="プレビュー「PC」"]').first();
  await expect(page.frameLocator('.tajushin-preview iframe[title="プレビュー「PC」"]').locator(".tajushin-block").first()).toBeVisible();

  // ここからのプレビューのページ（編集画面のもの）の読み込みを遅らせる
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route(
    (url) => url.searchParams.get("tajushin") === "preview",
    async (route) => {
      await released;
      await route.continue();
    },
  );
  await page.getByRole("button", { name: "本文を編集" }).click();
  // 隠している間は読み上げにも出ないので、隠れたものも含めて探す
  const editor = page.getByRole("region", { name: "tajushin の編集画面", includeHidden: true });
  await expect(editor).toBeAttached();
  await expect(editor).toBeHidden();
  await expect(viewFrame).toBeVisible();

  release();
  await expect(editor).toBeVisible();
  await expect(editor).toBeFocused();
  await expect(viewFrame).toBeHidden();
});

test("Ctrl+Z は、編集画面の中にフォーカスがあるときだけ受ける", async ({ page }) => {
  await openInlineEditor(page);
  const editor = page.getByRole("region", { name: "tajushin の編集画面" });
  const undo = page.getByRole("button", { name: "元に戻す" });

  // パレットからブロックを足して、取り消せる変更を作る
  await page.locator(".palette-toggle").click();
  await page.getByRole("button", { name: "＋ ボタン", exact: true }).click();
  await expect(undo).toBeEnabled();

  // 管理画面の側（編集画面の外）で押しても取り消さない
  await page.getByRole("heading", { name: "ページの設定" }).click();
  await page.keyboard.press("Control+z");
  await expect(undo).toBeEnabled();

  // 編集画面の中（ツールバーの余白）を押してから押すと取り消す
  await editor.click({ position: { x: 4, y: 4 } });
  await page.keyboard.press("Control+z");
  await expect(undo).toBeDisabled();
});
