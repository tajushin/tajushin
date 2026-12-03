import { enableBlocks } from "tajushin/blocks/client";
import { renderer } from "./renderer";

// プレビュー iframe の中で Preview Agent を起動する。サイトのページ（?tajushin=preview）からも、
// テンプレート（preview-entry.ts）からも使う。重いもの（Agent・ProseMirror）は起動するときに読み込む

/** container を省くと、テンプレートの data-tajushin-root の要素に描く */
export async function startPreview(container?: HTMLElement): Promise<void> {
  // ProseMirror は大きいので、読み込みを待たずに描き始め、読み込めたらその場の編集を足す
  const richtext = import("tajushin/richtext");
  const { startPreviewAgent } = await import("tajushin/preview");
  const agent = startPreviewAgent({
    container,
    renderer,
    // 並べ替えは、OS でアニメーションを減らす設定にしていても動かして見せる（既定の "auto" はその設定に従う）
    moveAnimation: "always",
    // 見るだけのプレビュー（mountPreview）として開かれたら、公開ページと同じ動き（開閉・タブ）を付ける（返した関数で片付く）
    onViewStart: (root) => enableBlocks(root),
  });
  for (const editor of (await richtext).createRichTextEditors()) agent.addEditor(editor);
  // renderer.ts を保存したら、編集中の内容を保ったまま描き直す
  if (import.meta.hot) {
    import.meta.hot.accept("./renderer", (mod) => {
      if (mod) agent.setRenderer(mod.renderer);
    });
  }
}
