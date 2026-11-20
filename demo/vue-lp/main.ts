import "./lp.css";
import { createApp, h, shallowRef } from "vue";
import { basicBlockSet } from "tajushin/blocks";
import { enableBlocks } from "tajushin/blocks/client";
import { resolve, type ResolvedNode } from "tajushin/core";
import { createLocalStorageAdapter, loadOrCreate } from "tajushin/storage";
import { clearMedia, createMediaDriver, startMediaServer } from "../site/media";
import App from "./App.vue";
import { lpBlockSet, registry } from "./definitions";
import { renderer } from "./renderer";
import { createLpSeed } from "./seed";

// Vue で作った LP に、tajushin を後付けする部分。同じページが 2 通りに動く:
//   通常              … 保存した内容を Vue のアプリの中で描き（renderer.Content）、「このページを編集」で Editor を開く
//   ?tajushin=preview … Editor のプレビュー iframe として、Preview Agent を起動する（renderer.mount で、Vue の部品のまま描く）

/** この LP の内容を保存する単位（Root）。保存先はほかのデモのページと同じ localStorage */
const ROOT_ID = "vue-lp";
const storage = createLocalStorageAdapter({ prefix: "tajushin-demo:" });
const isPreview = new URLSearchParams(location.search).get("tajushin") === "preview";
/** 端末の見分け方（基本ブロックセットの CSS と同じ 600px を境にする） */
const spQuery = matchMedia("(max-width: 600px)");

/** 公開ページで描く内容（表示条件は今の端末と日時で評価済み） */
const tree = shallowRef<ResolvedNode | null>(null);
createApp({
  render: () => h(App, { tree: tree.value, preview: isPreview, onEdit: openEditor, onReset: reset }),
}).mount("#app");
const root = document.querySelector<HTMLElement>(".lp-root")!;

let renderCount = 0;
async function renderPage(): Promise<void> {
  const count = ++renderCount;
  const snapshot = await loadOrCreate(storage, ROOT_ID, () => createLpSeed(registry));
  // Vue の部品で描くので、表示条件は Resolve で評価しておく（評価しなかった条件のブロックは、renderer.Content が描かない）
  const context = { device: spQuery.matches ? "sp" : "pc", now: new Date().toISOString() };
  if (count === renderCount) tree.value = resolve(snapshot.node, { registry, context });
}

let editorOpen = false;
async function openEditor(): Promise<void> {
  if (editorOpen) return;
  editorOpen = true;
  try {
    const { mountEditor } = await import("tajushin/editor");
    await mountEditor({
      container: document.querySelector<HTMLElement>("#tajushin-editor")!,
      registry,
      storage,
      rootId: ROOT_ID,
      // このページそのものをプレビューに使う
      preview: { url: `${location.pathname}?tajushin=preview` },
      // パレットは、LP のカード → 基本ブロックセットの順
      blockSets: [lpBlockSet, basicBlockSet],
      assets: createMediaDriver("either"),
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
}

async function reset(): Promise<void> {
  const { confirmDialog } = await import("tajushin/editor");
  const ok = await confirmDialog({
    title: "初期の内容に戻しますか？",
    message: "この LP の保存した内容を消して、デモの初期の内容に戻します。画像はほかのデモのページと共通の保存先にあり、一緒に消えます。",
    confirmLabel: "初期の内容に戻す",
    danger: true,
  });
  if (!ok) return;
  const results = await Promise.allSettled([storage.remove(ROOT_ID), clearMedia()]);
  for (const result of results) if (result.status === "rejected") console.error(result.reason);
  await renderPage();
}

if (isPreview) {
  // ProseMirror は大きいので、読み込みを待たずに描き始め、読み込めたらその場の編集を足す
  const richtext = import("tajushin/richtext");
  const { startPreviewAgent } = await import("tajushin/preview");
  const agent = startPreviewAgent({ container: root, renderer, moveAnimation: "always" });
  for (const editor of (await richtext).createRichTextEditors()) agent.addEditor(editor);
  // renderer.ts を保存したら、編集中の内容を保ったまま描き直す（.vue を保存したときは、Vue の HMR が部品を差し替える）
  if (import.meta.hot) {
    import.meta.hot.accept("./renderer", (mod) => {
      if (mod) agent.setRenderer(mod.renderer);
    });
  }
} else {
  try {
    await startMediaServer(); // 画像を返す Service Worker。任せてから描かないと、最初の表示で画像が出ない
  } catch (err) {
    console.warn("画像を返す Service Worker を起動できませんでした", err);
  }
  await renderPage();
  enableBlocks(root); // 基本ブロックの動き（開閉・タブ）。Vue が描き直しても効く
  spQuery.addEventListener("change", () => void renderPage());
}
