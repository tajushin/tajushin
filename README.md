# tajushin
Framework-agnostic visual editing for existing web applications.

設計は `DESIGN_PLAN.md`（コンセプト）と `CORE_DESIGN.md`（Core の設計）にある。

## 開発

```sh
npm install
npm run dev      # http://localhost:5173/
```

デモの「既存サイト」が開く。右上の「編集」で tajushin の編集画面が開き、
テキストとボタンを追加・選択・編集・並べ替え・削除して保存できる。
テキストの本文はプレビューの中でその場で（ProseMirror で）編集する。ブロックを選んでから文字をもう一度
クリックするか Enter で編集が始まり、Esc かほかの場所のクリックで終わる。太字（Ctrl+B）・斜体（Ctrl+I）・
リンク（Ctrl+K）・段落内の改行（Shift+Enter）のほか、ツールバーで文字の大きさ（小・中・大）・文字の色・
背景色（塗る高さは細線・太線・半分・全体）を付けられる。色は基本色かカラーピッカーで選ぶ。
色のパネルは、選んでいる色をもう一度押すか、色と高さ以外の場所を押すと閉じる。
書式の取り消し（Ctrl+\）で太字・斜体・大きさ・色・背景色を外せる（リンクは残る）。
保存先はブラウザの localStorage。ページ下の「初期の内容に戻す」で消える。

| コマンド | 内容 |
|---|---|
| `npm run dev` | 開発サーバ（HMR） |
| `npm run check` | 型検査と単体テスト |
| `npm run typecheck` | 型検査。Core が DOM に依存していないことも `tsconfig.core.json` で検査する |
| `npm test` | 単体テスト（Vitest） |
| `npm run build` | `dist/` にデモをビルドする |

### HMR

- `demo/site/renderer.ts`（サイトの Renderer）と `demo/site/site.css` を保存すると、
  公開ページと編集画面のプレビューの両方が描き直される。編集中の内容（未保存のものも）は残る。
- それ以外（`src/` の本体、`demo/site/definitions.ts` など）を保存すると、ページ全体が再読み込みされ、
  未保存の編集内容は失われる。

## 構成

```
src/            tajushin 本体（"tajushin/<名前>" で import する）
  core/         Node・Definition・Registry・Session（Operation と undo）・Resolve。DOM に依存しない
  renderer/     Renderer の契約と、HTML 文字列で描く Adapter（編集時はコメントのマーカーを出す）
  editor/       管理画面に組み込む Editor（Shadow DOM の中に UI を作る）
  preview/      プレビュー iframe の中で動く Preview Agent と、親とのメッセージ。Part 編集 UI の契約もここ
  richtext/     リッチテキスト（形式 "html-block"）を ProseMirror で編集する Part 編集 UI
  storage/      Storage の契約と localStorage 版
demo/           「既存サイト」役のデモ
  index.html    サイトのページ。?tajushin=preview を付けるとプレビュー iframe として動く
  site/         サイトが用意するもの（Definition・Renderer・CSS・起動処理）
```

プレビューはデモでは同じオリジン（同じページに `?tajushin=preview` を付けたもの）で動かしている。
Editor とプレビューのやり取りは postMessage だけで行うので、別オリジンにするときは
`mountEditor` の `previewUrl` と `startPreviewAgent` の `parentOrigin` を変えればよい。
