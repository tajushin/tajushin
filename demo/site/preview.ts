import { renderer } from "./renderer";

// プレビュー iframe の中で Preview Agent を起動する。サイトのページ（?tajushin=preview）からも、
// テンプレート（preview-entry.ts）からも使う。重いもの（Agent・ProseMirror）は起動するときに読み込む

/** container を省くと、テンプレートの data-tajushin-root の要素に描く */
export async function startPreview(container?: HTMLElement): Promise<void> {
  const [{ startPreviewAgent }, { createHtmlBlockEditor }] = await Promise.all([
    import("tajushin/preview"),
    import("tajushin/richtext"),
  ]);
  const agent = startPreviewAgent({ container, renderer, editors: [createHtmlBlockEditor()] });
  // renderer.ts を保存したら、編集中の内容を保ったまま描き直す
  if (import.meta.hot) {
    import.meta.hot.accept("./renderer", (mod) => {
      if (mod) agent.setRenderer(mod.renderer);
    });
  }
}
