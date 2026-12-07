import { expect, test, type Locator, type Page } from "@playwright/test";

// デモのサイト（demo/）が、保存した内容を描き、編集画面を開けること。E2E の仕組みが動いているかの確かめを兼ねる。
// 編集画面の置き方は 2 通り。「ページの中で編集」はページに重ね（placement: "overlay"。CORE_DESIGN.md 13.4）、
// 「全画面で編集」は道具の間にプレビューを描く（"dialog"）。どちらも Shadow DOM の中の <dialog> で開く
// （Playwright のロケータは開いた Shadow DOM の中も探す）

/** 編集画面（"overlay" も "dialog" も、名前の付いた dialog） */
function editorDialog(page: Page): Locator {
  return page.getByRole("dialog", { name: "tajushin の編集画面" });
}

/** 要素（と中の要素）の動き（CSS の transition）が終わるのを待つ。位置を測る前に呼ぶ */
async function settled(locator: Locator): Promise<void> {
  await locator.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
}

/** 編集画面の中の、見せているプレビューの iframe（プレビューが 1 つ目のもの） */
function previewIframe(page: Page): Locator {
  return page.locator(".tajushin-editor iframe").first();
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
  const dialog = editorDialog(page);
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "閉じる" }).click();
  await expect(dialog).toBeHidden();
});

test("「ページの中で編集」で、ページと同じ大きさ・同じスクロール位置のプレビューを重ね、閉じるとプレビューの位置へページを戻す @smoke", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/blocks.html");
  await expect(page.locator("#content .tajushin-block").first()).toBeVisible();
  await page.evaluate(() => scrollTo(0, 600));
  const open = page.getByRole("button", { name: "ページの中で編集" });
  await open.click();

  const dialog = editorDialog(page);
  await expect(dialog).toBeVisible();
  // プレビューはウィンドウと同じ大きさで、ページと同じ位置までスクロールしてある
  expect(await previewIframe(page).boundingBox()).toEqual({ x: 0, y: 0, width: 1280, height: 800 });
  const preview = previewIframe(page).contentFrame().locator("html");
  await expect.poll(() => preview.evaluate(() => scrollY)).toBe(600);
  // ツールバーは上に重なる
  expect((await dialog.locator(".toolbar").boundingBox())!.y).toBe(0);

  // パレットとインスペクタは、広い画面でもドロワー。幕は出さない
  const palette = dialog.locator(".palette");
  await expect(palette).toBeHidden();
  await dialog.locator(".palette-toggle").click();
  await expect(palette).toBeVisible();
  await expect(palette.locator(":focus")).toHaveCount(1); // 開いたら中へフォーカスを移す
  await expect(dialog.locator(".scrim")).toBeHidden();
  // 広いときは、パレットとインスペクタを同時に開ける
  await dialog.locator(".inspector-toggle").click();
  await expect(dialog.locator(".inspector")).toBeVisible();
  await expect(palette).toBeVisible();

  // プレビューをスクロールしてから閉じると、ページをその位置へスクロールさせる（ページの端を超えるなら端まで）
  await preview.evaluate(() => scrollTo(0, 900));
  await expect.poll(() => preview.evaluate(() => scrollY)).toBe(900);
  await page.keyboard.press("Escape"); // 開いているドロワーをすべて閉じる
  await expect(dialog.locator(".inspector")).toBeHidden();
  await expect(palette).toBeHidden();
  await dialog.getByRole("button", { name: "閉じる" }).click();
  await expect(dialog).toBeHidden();
  const expected = await page.evaluate(() => Math.min(900, document.documentElement.scrollHeight - innerHeight));
  expect(await page.evaluate(() => scrollY)).toBe(expected);
  await expect(open).toBeFocused();
});

test("「ページの中で編集」のツールバーの下に、パレット・ツールバーを畳む・インスペクタの取っ手を並べる", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await page.getByRole("button", { name: "ページの中で編集" }).click();
  const dialog = editorDialog(page);
  await expect(dialog).toBeVisible();
  // ツールバーのボタンの列（header の上の段。下の段に、ツールバーを畳む取っ手が入る）
  const toolbar = (await dialog.locator(".toolbar-row").boundingBox())!;
  const paletteTab = dialog.locator(".palette-toggle");
  const inspectorTab = dialog.locator(".inspector-toggle");
  const toggle = dialog.getByRole("button", { name: "ツールバーを隠す" });

  // 左端にパレット、右端にインスペクタ、その間にツールバーを畳む取っ手。どれもツールバーのすぐ下
  const left = (await paletteTab.boundingBox())!;
  const right = (await inspectorTab.boundingBox())!;
  const middle = (await toggle.boundingBox())!;
  expect(left.x).toBe(0);
  expect(right.x + right.width).toBe(1280);
  for (const box of [left, right, middle]) expect(box.y).toBe(toolbar.y + toolbar.height);
  expect(middle.x).toBeGreaterThan(left.x + left.width);
  expect(middle.x + middle.width).toBeLessThan(right.x);
  // ツールバーの中には、ドロワーの開け閉めのボタンを置かない
  await expect(dialog.locator(".toolbar .drawer-toggle")).toHaveCount(0);

  // 真ん中の取っ手は、ツールバーを出しているときは左右の取っ手の間で動く
  await page.mouse.move(middle.x + middle.width / 2, middle.y + middle.height / 2);
  await page.mouse.down();
  await page.mouse.move(0, middle.y + middle.height / 2, { steps: 5 });
  await page.mouse.up();
  expect((await toggle.boundingBox())!.x).toBe(left.x + left.width + 8);
  await expect(dialog.locator(".toolbar-row")).toBeVisible(); // 動かしただけでは畳まない

  // パレットを開くと、パレットの取っ手はドロワーの外の端に付いて動き（文字は ◀ だけ。読み上げの名前は変えない）、
  // 真ん中の取っ手はそれを避ける
  await paletteTab.click();
  await settled(dialog.locator(".palette"));
  await settled(toggle);
  const palette = (await dialog.locator(".palette").boundingBox())!;
  const opened = (await paletteTab.boundingBox())!;
  expect(opened.x).toBe(palette.x + palette.width);
  expect((await toggle.boundingBox())!.x).toBe(opened.x + opened.width + 8);
  await expect(paletteTab).toHaveText("◀");
  await expect(paletteTab).toHaveAccessibleName("ブロックを追加");
  await inspectorTab.click();
  await expect(inspectorTab).toHaveText("▶");
  await paletteTab.click();
  await expect(paletteTab).toHaveText("ブロックを追加");
});

test("「ページの中で編集」で編集画面が狭いときは、パレットとインスペクタの一方を開くと、もう一方は閉じる", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 720 });
  await page.goto("/");
  await page.getByRole("button", { name: "ページの中で編集" }).click();
  const dialog = editorDialog(page);
  await expect(dialog).toBeVisible();
  await dialog.locator(".palette-toggle").click();
  await expect(dialog.locator(".palette")).toBeVisible();
  await dialog.locator(".inspector-toggle").click();
  await expect(dialog.locator(".inspector")).toBeVisible();
  await expect(dialog.locator(".palette")).toBeHidden();
});

test("「ページの中で編集」のツールバーは畳め、畳んだら取っ手から出せる", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "ページの中で編集" }).click();
  const dialog = editorDialog(page);
  await expect(dialog).toBeVisible();
  const toolbar = dialog.locator(".toolbar-row");
  // ドロワーを閉じているときの、ツールバーを畳む取っ手の位置と幅
  const shown = (await dialog.getByRole("button", { name: "ツールバーを隠す" }).boundingBox())!;
  await dialog.locator(".palette-toggle").click();
  await expect(dialog.locator(".palette")).toBeVisible();

  // 畳むと、開いていたドロワーも閉じ、ツールバーを出す取っ手だけが残る（パレットとインスペクタの取っ手は隠す）
  await dialog.getByRole("button", { name: "ツールバーを隠す" }).click();
  await expect(toolbar).toBeHidden();
  await expect(dialog.locator(".palette")).toBeHidden();
  await expect(dialog.locator(".palette-toggle")).toBeHidden();
  await expect(dialog.locator(".inspector-toggle")).toBeHidden();
  const handle = dialog.getByRole("button", { name: "ツールバーを出す" });
  await expect(handle).toBeFocused();
  await expect(handle.locator("svg")).toBeVisible(); // 編集中のアイコン
  await settled(dialog.locator(".toolbar"));
  // 上の端に移るだけで、横の位置と幅は変わらない（矢印が同じところに出る）
  const hiddenBox = (await handle.boundingBox())!;
  expect(hiddenBox.y).toBe(0);
  expect(hiddenBox.x).toBe(shown.x);
  expect(hiddenBox.width).toBe(shown.width);

  // 取っ手はドラッグで左右に動かせる。動かしただけでは、ツールバーを出さない
  const before = (await handle.boundingBox())!;
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
  await page.mouse.down();
  await page.mouse.move(0, before.y + before.height / 2, { steps: 5 });
  await page.mouse.up();
  // 畳んでいても、閉じた左右の取っ手の間でだけ動く（開け閉めのたびに、取っ手が横に動かないように）
  expect((await handle.boundingBox())!.x).toBe(120 + 8);
  await expect(toolbar).toBeHidden();
  // ← → でも動かせる
  await handle.focus();
  await page.keyboard.press("ArrowRight");
  await settled(handle);
  const moved = (await handle.boundingBox())!.x;
  expect(moved).toBeGreaterThan(0);

  await handle.click();
  await expect(toolbar).toBeVisible();
  await expect(dialog.locator(".palette-toggle")).toBeVisible();
  // 同じ取っ手が、ツールバーを隠す取っ手に戻る（フォーカスはそのまま）
  await expect(dialog.getByRole("button", { name: "ツールバーを隠す" })).toBeFocused();

  // 閉じて開き直しても、取っ手の位置は保つ
  await dialog.getByRole("button", { name: "閉じる" }).click();
  await page.getByRole("button", { name: "ページの中で編集" }).click();
  await dialog.getByRole("button", { name: "ツールバーを隠す" }).click();
  await settled(dialog.locator(".toolbar"));
  expect((await handle.boundingBox())!.x).toBe(moved);
});

test("「ページの中で編集」は、プレビューが描けるまで隠し、下のページを見せておく", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#content .tajushin-block").first()).toBeVisible();
  // プレビューのページの読み込みを止めておく
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route(
    (url) => url.searchParams.get("tajushin") === "preview",
    async (route) => {
      await released;
      await route.continue();
    },
  );
  await page.getByRole("button", { name: "ページの中で編集" }).click();
  const screen = page.locator(".tajushin-editor dialog");
  await expect(screen).toHaveAttribute("data-hidden");
  await expect(editorDialog(page)).toBeHidden();

  release();
  await expect(editorDialog(page)).toBeVisible();
  await expect(screen).not.toHaveAttribute("data-hidden");
});

test("パレットの「表示する端末を絞る」でチェックした端末にだけ出すブロックとして足せる", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto("/");
  await page.getByRole("button", { name: "全画面で編集" }).click();
  const dialog = editorDialog(page);
  await expect(dialog).toBeVisible();
  // 初めは閉じている。開くと説明と、端末（mountEditor の devices）ごとのチェックボックスが出る。初めはすべてチェックしてある
  const pc = dialog.getByRole("switch", { name: "PC" });
  const sp = dialog.getByRole("switch", { name: "スマートフォン" });
  const chosen = dialog.locator(".only-device-chosen");
  await expect(sp).toBeHidden();
  await expect(chosen).toBeHidden();
  await dialog.getByText("表示する端末を絞る").click();
  await expect(dialog.getByText("チェックした端末にだけ出すブロックとして足します。")).toBeVisible();
  await expect(pc).toBeChecked();
  await expect(sp).toBeChecked();
  // 最後の 1 つは外せない
  await pc.uncheck();
  await expect(sp).toBeDisabled();
  // 閉じると、見出しの下に絞っている端末を並べる
  await dialog.getByText("表示する端末を絞る").click();
  await expect(chosen).toHaveText("スマートフォンのみ");

  await dialog.getByRole("button", { name: "＋ テキスト", exact: true }).click();
  // PC のプレビューでは、スマートフォンにだけ出すブロックとして畳んで描く
  const preview = dialog.locator("iframe").first().contentFrame();
  await expect(preview.getByText("スマートフォンのみ")).toBeVisible();
});

test("テンプレートのページでは、ページの編集のボタンは押せないままで、テンプレートごとのボタンで開ける", async ({ page }) => {
  await page.goto("/layouts.html");
  await expect(page.getByRole("button", { name: "ページの中で編集" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "全画面で編集" })).toBeDisabled();
  await page.getByRole("button", { name: "お知らせのテンプレートで編集" }).click();
  const dialog = editorDialog(page);
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "閉じる" }).click();
  await expect(dialog).toBeHidden();
  // 閉じても、ページの編集のボタンは押せないまま
  await expect(page.getByRole("button", { name: "ページの中で編集" })).toBeDisabled();
});

for (const lp of ["vue-lp", "react-lp", "svelte-lp"]) {
  test(`${lp} の「ページの中で編集」と「全画面で編集」で編集画面が開き、閉じると押したボタンに戻る`, async ({ page }) => {
    await page.goto(`/${lp}/`);
    await expect(page.locator(".lp-content .tajushin-block").first()).toBeVisible();
    const dialog = editorDialog(page);
    for (const name of ["ページの中で編集", "全画面で編集"]) {
      const open = page.getByRole("button", { name });
      await open.click();
      await expect(dialog).toBeVisible();
      await dialog.getByRole("button", { name: "閉じる" }).click();
      await expect(dialog).toBeHidden();
      await expect(open).toBeFocused();
    }
  });
}

test.describe("?tour を付けて開いたときの吹き出し", () => {
  test("「ページの中で編集」を指し、右上の × で消えて URL から ?tour が外れる。?tour を付けて開き直すとまた出る", async ({ page }) => {
    await page.goto("/?tour");
    const tour = page.locator(".tour");
    await expect(tour).toBeVisible();
    await expect(tour).toContainText("まずはここをクリック");
    const target = page.getByRole("button", { name: "ページの中で編集" });
    await expect(target).toHaveAccessibleDescription(/見ているこのページの上に、編集の道具が重なって開きます/);
    // 吹き出しはボタンの下に出る
    const button = (await target.boundingBox())!;
    const box = (await tour.boundingBox())!;
    expect(box.y).toBeGreaterThan(button.y + button.height);

    await tour.getByRole("button", { name: "吹き出しを閉じる" }).click();
    await expect(tour).toHaveCount(0);
    await expect(target).toBeFocused();
    // 説明は、ボタンの title に戻る
    await expect(target).toHaveAccessibleDescription("このページを見ているまま、その上に編集の道具を重ねて開く");

    // URL から ?tour が外れ、読み込み直しても出ない
    await expect(page).toHaveURL((url) => !url.searchParams.has("tour") && url.pathname === "/");
    await page.reload();
    await expect(page.locator("#content .tajushin-block").first()).toBeVisible();
    await expect(page.locator(".tour")).toHaveCount(0);

    // 閉じたことは覚えないので、?tour を付けて開き直すとまた出る
    await page.goto("/?tour");
    await expect(page.locator(".tour")).toBeVisible();
  });

  test("「次へ」「戻る」で 3 つの開き方を順に指し、URL の番号も書き換える（履歴は増やさない）", async ({ page }) => {
    await page.goto("/?tour");
    const tour = page.locator(".tour");
    await expect(tour).toContainText("1 / 3");
    await expect(tour.getByRole("button", { name: "戻る" })).toBeHidden();
    const historyLength = await page.evaluate(() => history.length);

    const overlay = page.getByRole("button", { name: "ページの中で編集" });
    const dialog = page.getByRole("button", { name: "全画面で編集" });
    const admin = page.getByRole("link", { name: "管理画面の枠で編集" });
    await expect(admin).toHaveAttribute("href", "admin.html");

    await tour.getByRole("button", { name: "次へ" }).click();
    await expect(tour).toContainText("2 / 3");
    await expect(page).toHaveURL((url) => url.searchParams.get("tour") === "2");
    await expect(dialog).toHaveAttribute("data-tour-target");
    await expect(dialog).toHaveAccessibleDescription(/画面全体を覆う編集画面が開きます/);
    // 前の段のボタンからは、印と説明が外れる
    await expect(overlay).not.toHaveAttribute("data-tour-target");
    await expect(overlay).toHaveAccessibleDescription("このページを見ているまま、その上に編集の道具を重ねて開く");
    // 吹き出しは、指すボタンの下に出る
    const button = (await dialog.boundingBox())!;
    expect((await tour.boundingBox())!.y).toBeGreaterThan(button.y + button.height);

    await tour.getByRole("button", { name: "次へ" }).click();
    await expect(tour).toContainText("3 / 3");
    await expect(page).toHaveURL((url) => url.searchParams.get("tour") === "3");
    await expect(admin).toHaveAttribute("data-tour-target");
    await expect(admin).toHaveAccessibleDescription(/管理画面の中に編集画面を置いた例です/);
    // 最後の段では「次へ」が「閉じる」になる
    await expect(tour.getByRole("button", { name: "次へ" })).toHaveCount(0);
    await expect(tour.getByRole("button", { name: "閉じる", exact: true })).toBeFocused();

    await tour.getByRole("button", { name: "戻る" }).click();
    await expect(tour).toContainText("2 / 3");
    await expect(page).toHaveURL((url) => url.searchParams.get("tour") === "2");
    await expect(admin).not.toHaveAttribute("data-tour-target");
    expect(await page.evaluate(() => history.length)).toBe(historyLength);

    // 最後の段の「閉じる」で消え、指していたリンクにフォーカスが移る
    await tour.getByRole("button", { name: "次へ" }).click();
    await tour.getByRole("button", { name: "閉じる", exact: true }).click();
    await expect(tour).toHaveCount(0);
    await expect(admin).toBeFocused();
    await expect(page).toHaveURL((url) => !url.searchParams.has("tour"));
  });

  test("?tour=3 で開くとその段から始まり、範囲の外の番号なら 1 段目から始まる", async ({ page }) => {
    await page.goto("/?tour=3");
    await expect(page.locator(".tour")).toContainText("3 / 3");
    await expect(page.getByRole("link", { name: "管理画面の枠で編集" })).toHaveAttribute("data-tour-target");

    await page.goto("/?tour=9");
    await expect(page.locator(".tour")).toContainText("1 / 3");
    await expect(page).toHaveURL((url) => url.searchParams.get("tour") === "1");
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
