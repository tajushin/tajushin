import { basicBlockSet } from "tajushin/blocks";
import { enableBlocks } from "tajushin/blocks/client";
import { resolve, type ResolvedNode } from "tajushin/core";
import type { EditorPlacement } from "tajushin/editor";
import type { PreviewAgent } from "tajushin/preview";
import type { Renderer } from "tajushin/renderer";
import { createLocalStorageAdapter, loadOrCreate } from "tajushin/storage";
import { createMediaDriver, startMediaServer } from "../site/media";
import { DEMO_STORAGE_PREFIX, resetDemo } from "../site/reset";
import { lpBlockSet, registry } from "./definitions";
import { createLpSeed } from "./seed";

// LP（Vue・React・Svelte）に tajushin を後付けする部分のうち、フレームワークに依らないもの。同じページが 2 通りに動く:
//   通常              … 保存した内容を、サイトのアプリの中で描き（Vue・React は renderer.Content、Svelte は Content）、
//                       「ページの中で編集」「全画面で編集」で Editor を開く
//   ?tajushin=preview … Editor のプレビュー iframe として、Preview Agent を起動する（renderer.mount で、部品のまま描く）
// LP のアプリ（外枠）を作るのは、それぞれの main（demo/vue-lp/main.ts・demo/react-lp/main.tsx・demo/svelte-lp/main.ts）

export interface LpHost {
  /** プレビュー iframe として開いたか（?tajushin=preview） */
  readonly isPreview: boolean;
  /**
   * 公開ページの描き方を始める。保存した内容（無ければ初期の内容）を、表示条件を今の端末と日時で評価してから show に渡す。
   * 端末の境目をまたいだら、評価し直して渡す。基本ブロックの動き（開閉・タブ）を root に付ける
   */
  startPublish(root: HTMLElement, show: (tree: ResolvedNode) => void): Promise<void>;
  /** プレビューとして、root に Preview Agent を起動する */
  startPreview(root: HTMLElement, renderer: Renderer): Promise<PreviewAgent>;
  /**
   * 編集画面を開く。"overlay" は、見ているページと同じ大きさ・同じスクロール位置のプレビューを重ね、編集の道具をその上に出す。
   * "dialog" は画面全体を覆い、プレビューを道具の間に描く
   */
  openEditor(placement: EditorPlacement): Promise<void>;
  /** デモのすべてのページの内容と画像を消して、初期の内容に戻す（確かめてから） */
  reset(): Promise<void>;
}

/** rootId は、この LP の内容を保存する単位（Root）。framework は初期の内容の本文に書く名前 */
export function createLpHost(rootId: string, framework: string): LpHost {
  const storage = createLocalStorageAdapter({ prefix: DEMO_STORAGE_PREFIX });
  /**
   * デモのサイトの一番上。LP はその 1 つ下のフォルダ（vue-lp/ など）にある。画像の置き場所（site/media.ts）に渡す。
   * site/main.ts は自分のファイルの場所から求めるが、LP はバンドルするのでファイルの場所が変わる。そのため、このページの場所から求める
   */
  const siteRoot = new URL("../", location.href);
  /** 端末の見分け方（基本ブロックセットの CSS と同じ 600px を境にする） */
  const spQuery = matchMedia("(max-width: 600px)");
  let show: ((tree: ResolvedNode) => void) | null = null;
  let renderCount = 0;
  let editorOpen = false;

  async function renderPage(): Promise<void> {
    const count = ++renderCount;
    const snapshot = await loadOrCreate(storage, rootId, () => createLpSeed(registry, framework));
    // フレームワークの部品で描くので、表示条件は Resolve で評価しておく（評価しなかった条件のブロックは、renderer.Content が描かない）
    const context = { device: spQuery.matches ? "sp" : "pc", now: new Date().toISOString() };
    if (count === renderCount) show?.(resolve(snapshot.node, { registry, context }));
  }

  return {
    isPreview: new URLSearchParams(location.search).get("tajushin") === "preview",
    async startPublish(root, callback) {
      show = callback;
      try {
        await startMediaServer(siteRoot); // 画像を返す Service Worker。任せてから描かないと、最初の表示で画像が出ない
      } catch (err) {
        console.warn("画像を返す Service Worker を起動できませんでした", err);
      }
      await renderPage();
      enableBlocks(root); // 基本ブロックの動き（開閉・タブ）。フレームワークが描き直しても効く
      spQuery.addEventListener("change", () => void renderPage());
    },
    async startPreview(root, renderer) {
      // ProseMirror は大きいので、読み込みを待たずに描き始め、読み込めたらその場の編集を足す
      const richtext = import("tajushin/richtext");
      const { startPreviewAgent } = await import("tajushin/preview");
      const agent = startPreviewAgent({ container: root, renderer, moveAnimation: "always" });
      for (const editor of (await richtext).createRichTextEditors()) agent.addEditor(editor);
      return agent;
    },
    async openEditor(placement) {
      if (editorOpen) return;
      editorOpen = true;
      try {
        const { mountEditor } = await import("tajushin/editor");
        await mountEditor({
          container: document.querySelector<HTMLElement>("#tajushin-editor")!,
          placement,
          registry,
          storage,
          rootId,
          // このページそのものをプレビューに使う。PC と SP（幅 375px。LP の CSS は 600px 以下を SP の見た目にする）を切り替える
          previews: [
            { name: "pc", label: "PC", url: `${location.pathname}?tajushin=preview`, context: { device: "pc" } },
            { name: "sp", label: "SP", url: `${location.pathname}?tajushin=preview`, width: 375, context: { device: "sp" } },
          ],
          // パレットは、LP のカード → 基本ブロックセットの順
          blockSets: [lpBlockSet, basicBlockSet],
          assets: createMediaDriver("either", siteRoot),
          onClose: ({ saved }) => {
            editorOpen = false;
            if (saved) void renderPage();
          },
        });
      } catch (err) {
        editorOpen = false;
        console.error(err);
        const { alertDialog } = await import("tajushin/editor");
        await alertDialog({ title: "編集画面を開けませんでした", message: err instanceof Error ? err.message : String(err), error: true });
      }
    },
    async reset() {
      if (await resetDemo()) await renderPage();
    },
  };
}
