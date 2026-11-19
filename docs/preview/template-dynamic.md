# テンプレート（動的）

テンプレートの HTML を**返す関数**を渡す方式。Editor は開くときにこの関数を 1 回呼び、
返った HTML を [静的HTML](/preview/template-static) と同じく `srcdoc` で読み込む。
関数は Promise を返してもよいので、API から取ったり、ページの種類や日付で作り分けたりできる。

デモでは、テンプレートのページの「キャンペーンのテンプレートで編集」のボタンがこの方式で、開いた月で色の変わるキャンペーンの器を作る。

## しくみ

```
Editor を開く
  └─ html() を呼ぶ（await する）
       └─ 返った HTML に stylesheets・scripts のタグを足す
            └─ srcdoc でプレビュー iframe に読み込む
                 └─ Preview Agent が data-tajushin-root の要素に描く
```

`stylesheets`・`scripts` の扱いと、足されるタグの位置は [静的HTML](/preview/template-static#足されるタグの位置) と同じ。

## コード例

### Editor を開く

```ts
/** サイトの CSS の URL（静的HTML と同じ求め方） */
const siteCssUrl = new URL("./site.css", import.meta.url).href;

async function openEditor(): Promise<void> {
  const [{ mountEditor }, { PREVIEW_SCRIPT_URL }] = await Promise.all([
    import("tajushin/editor"),
    import("./preview-entry"),
  ]);
  await mountEditor({
    container: document.querySelector<HTMLElement>("#tajushin-editor")!,
    registry,
    storage,
    rootId: "home",
    preview: {
      html: buildCampaignTemplate, // 呼ばずに関数のまま渡す
      stylesheets: [siteCssUrl],
      scripts: [PREVIEW_SCRIPT_URL],
    },
    template: "campaign", // このテンプレートのテンプレート固有ブロックを表示する
  });
}
```

### HTML を作る関数（デモ）

開いた月によって色と見出しを変える。`<!doctype html>` から始まる 1 つの文書を返してもよい
（足すタグは `<!doctype>` の後ろに入る）。

<<< @/../demo/site/main.ts#buildCampaignTemplate

### API から取る例

サーバでテンプレートを管理しているなら、関数の中で取ってくる。

```ts
preview: {
  html: async () => {
    const res = await fetch(`/api/templates/${encodeURIComponent(templateName)}`);
    if (!res.ok) throw new Error(`テンプレートを読み込めませんでした: ${res.status}`);
    return res.text();
  },
  stylesheets: [siteCssUrl],
  scripts: [PREVIEW_SCRIPT_URL],
},
```

関数が例外を投げる（Promise が reject される）と、`mountEditor` も reject される。
デモの `openEditor` は、そのときに「編集画面を開けませんでした」と知らせている。

## 気をつけること

- HTML に値を埋め込むときは、文字列を `escapeHtml`（`tajushin/renderer`）でエスケープする。
  デモの例は数値と日付だけを埋め込んでいる。
- 関数は Editor を開くたびに呼ばれる。開いているあいだは作り直さない。
- そのほかは [静的HTML](/preview/template-static#気をつけること) と同じ（同じオリジンでだけ動く、相対 URL の基準など）。
