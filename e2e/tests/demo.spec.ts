import { expect, test, type Locator, type Page } from "@playwright/test";

// デモのサイト（demo/）が、保存した内容を描き、編集画面を開けること。E2E の仕組みが動いているかの確かめを兼ねる。
// 編集画面の置き方は 2 通り。「ページの中で編集」は上メニューの下に置き（placement: "inline"）、「全画面で編集」は画面全体を覆う

/** ページの中に置いた編集画面（領域）。全画面のものは dialog */
function editorRegion(page: Page): Locator {
  return page.getByRole("region", { name: "tajushin の編集画面" });
}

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

test("「全画面で編集」で編集画面が開き、閉じられる @smoke", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "全画面で編集" }).click();
  // 編集画面は Shadow DOM の中の <dialog>（Playwright のロケータは開いた Shadow DOM の中も探す）
  const dialog = page.getByRole("dialog", { name: "tajushin の編集画面" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "閉じる" }).click();
  await expect(dialog).toBeHidden();
});

test("「ページの中で編集」で、上メニューの下に編集画面が開き、閉じるとページの内容に戻る @smoke", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  const content = page.locator("#content");
  await expect(content.locator(".tajushin-block").first()).toBeVisible();
  const open = page.getByRole("button", { name: "ページの中で編集" });
  await open.click();

  // 上メニューは残り、その下から画面の下端までを編集画面が埋める。ページの内容は隠す
  const editor = editorRegion(page);
  await expect(editor).toBeVisible();
  await expect(content).toBeHidden();
  const header = (await page.locator(".site-header").boundingBox())!;
  const box = (await editor.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(header.y + header.height - 1);
  expect(Math.round(box.y + box.height)).toBe(800);

  // 開いている間は、編集のボタンと「初期の内容に戻す」を押せない（上メニューのリンクは使える）
  await expect(open).toBeDisabled();
  await expect(page.getByRole("button", { name: "全画面で編集" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "初期の内容に戻す" })).toBeDisabled();
  await expect(page.getByRole("link", { name: "基本ブロック" })).toBeEnabled();

  await editor.getByRole("button", { name: "閉じる" }).click();
  await expect(editor).toBeHidden();
  await expect(content).toBeVisible();
  await expect(open).toBeEnabled();
  await expect(open).toBeFocused();
  await expect(page.getByRole("button", { name: "初期の内容に戻す" })).toBeEnabled();
});

test("テンプレートのページでは、ページの編集のボタンは押せないままで、テンプレートごとのボタンで開ける", async ({ page }) => {
  await page.goto("/layouts.html");
  await expect(page.getByRole("button", { name: "ページの中で編集" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "全画面で編集" })).toBeDisabled();
  await page.getByRole("button", { name: "お知らせのテンプレートで編集" }).click();
  const dialog = page.getByRole("dialog", { name: "tajushin の編集画面" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "閉じる" }).click();
  await expect(dialog).toBeHidden();
  // 閉じても、ページの編集のボタンは押せないまま
  await expect(page.getByRole("button", { name: "ページの中で編集" })).toBeDisabled();
});

for (const lp of ["vue-lp", "react-lp", "svelte-lp"]) {
  test(`${lp} の「ページの中で編集」で、ヘッダーの下に編集画面が開き、閉じると LP に戻る`, async ({ page }) => {
    await page.goto(`/${lp}/`);
    const content = page.locator(".lp-content");
    await expect(content.locator(".tajushin-block").first()).toBeVisible();
    const open = page.getByRole("button", { name: "ページの中で編集" });
    await open.click();

    const editor = editorRegion(page);
    await expect(editor).toBeVisible();
    await expect(content).toBeHidden();
    await expect(page.locator(".lp-footer")).toBeHidden();
    await expect(page.locator(".lp-header")).toBeVisible();
    await expect(open).toBeDisabled();
    await expect(page.getByRole("button", { name: "全画面で編集" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "初期の内容に戻す" })).toBeDisabled();

    await editor.getByRole("button", { name: "閉じる" }).click();
    await expect(editor).toBeHidden();
    await expect(content).toBeVisible();
    // 押せるように戻してから、編集画面がフォーカスを戻す（フレームワークの描き直しを待たない）
    await expect(open).toBeFocused();

    await page.getByRole("button", { name: "全画面で編集" }).click();
    const dialog = page.getByRole("dialog", { name: "tajushin の編集画面" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "閉じる" }).click();
    await expect(dialog).toBeHidden();
  });
}

test.describe("?tour を付けて開いたときの吹き出し", () => {
  test("「ページの中で編集」を指し、「閉じる」で消えて URL から ?tour が外れる。?tour を付けて開き直すとまた出る", async ({ page }) => {
    await page.goto("/?tour");
    const tour = page.locator(".tour");
    await expect(tour).toBeVisible();
    await expect(tour).toContainText("まずはここをクリック");
    const target = page.getByRole("button", { name: "ページの中で編集" });
    await expect(target).toHaveAccessibleDescription(/このページの中に編集画面が開きます/);
    // 吹き出しはボタンの下に出る
    const button = (await target.boundingBox())!;
    const box = (await tour.boundingBox())!;
    expect(box.y).toBeGreaterThan(button.y + button.height);

    await tour.getByRole("button", { name: "閉じる" }).click();
    await expect(tour).toHaveCount(0);
    await expect(target).toBeFocused();
    // 説明は、ボタンの title に戻る
    await expect(target).toHaveAccessibleDescription("上のメニューを残したまま、このページの中に編集画面を開く");

    // URL から ?tour が外れ、読み込み直しても出ない
    await expect(page).toHaveURL((url) => !url.searchParams.has("tour") && url.pathname === "/");
    await page.reload();
    await expect(page.locator("#content .tajushin-block").first()).toBeVisible();
    await expect(page.locator(".tour")).toHaveCount(0);

    // 閉じたことは覚えないので、?tour を付けて開き直すとまた出る
    await page.goto("/?tour");
    await expect(page.locator(".tour")).toBeVisible();
  });

  test("?tour が無ければ出ない", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("#content .tajushin-block").first()).toBeVisible();
    await expect(page.locator(".tour")).toHaveCount(0);
  });

  test("出ている間は本文に幕を重ね、幕を押すと吹き出しと一緒に消える", async ({ page }) => {
    await page.goto("/?tour");
    const backdrop = page.locator(".tour-backdrop");
    await expect(backdrop).toBeVisible();
    // 本文の上を押す（上メニューのボタンが幕の上にあることは、次のテストが押して確かめる）
    const header = (await page.locator(".site-header").boundingBox())!;
    await page.mouse.click(header.x + 20, header.y + header.height + 200);
    await expect(backdrop).toHaveCount(0);
    await expect(page.locator(".tour")).toHaveCount(0);
  });

  test("編集のボタンを押しても消え、ほかのクエリとハッシュを残して ?tour だけが外れる", async ({ page }) => {
    await page.goto("/blocks.html?tour&x=1#top");
    await expect(page.locator(".tour")).toBeVisible();
    await page.getByRole("button", { name: "全画面で編集" }).click();
    await expect(page.locator(".tour")).toHaveCount(0);
    await expect(page.locator(".tour-backdrop")).toHaveCount(0);
    await expect(page).toHaveURL((url) => url.pathname === "/blocks.html" && url.search === "?x=1" && url.hash === "#top");
  });

  test("テンプレートのページには出ない（ページの編集のボタンを押せない）", async ({ page }) => {
    await page.goto("/layouts.html?tour");
    await expect(page.locator("#content .tajushin-block").first()).toBeVisible();
    await expect(page.locator(".tour")).toHaveCount(0);
  });
});
