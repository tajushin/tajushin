import { basicBlockSet } from "tajushin/blocks";
import { alertDialog, mountEditor } from "tajushin/editor";
import { createLocalStorageAdapter, loadOrCreate } from "tajushin/storage";
import { registry, siteBlockSet } from "./definitions";
import { createMediaDriver, startMediaServer } from "./media";
import { DEMO_STORAGE_PREFIX } from "./reset";
import { createHomeSeed } from "./seed";

// 管理画面の例（admin.html。CORE_DESIGN.md 13.3）。ページの設定の欄と一緒に、本文をこの画面の枠の中で編集する
// （mountEditor の placement: "inline"）。本文は、サイトのホーム（index.html の data-root="home"）と同じ Root

/** デモのサイトの一番上（このファイル site/admin.ts の 1 つ上）。main.ts と同じく、ここからプレビュー・画像の URL を求める */
const siteRoot = new URL("../", import.meta.url);
const storage = createLocalStorageAdapter({ prefix: DEMO_STORAGE_PREFIX });
const ROOT_ID = "home";
/** 本文のプレビュー。サイトのホームを、PC と SP（幅 375px）で読み込む（main.ts の「このページを編集」と同じ） */
const previewUrl = new URL("./?tajushin=preview", siteRoot).href;

const frame = document.querySelector<HTMLElement>("#body-frame")!;
const placeholder = document.querySelector<HTMLElement>("#body-placeholder")!;
const editButton = document.querySelector<HTMLButtonElement>("#edit-body")!;

async function openEditor(): Promise<void> {
  editButton.disabled = true;
  placeholder.hidden = true;
  const reopen = (): void => {
    editButton.disabled = false;
    placeholder.hidden = false;
  };
  try {
    await mountEditor({
      container: frame,
      placement: "inline",
      registry,
      storage,
      rootId: ROOT_ID,
      previews: [
        { name: "pc", label: "PC", url: previewUrl, context: { device: "pc" } },
        { name: "sp", label: "SP", url: previewUrl, width: 375, context: { device: "sp" } },
      ],
      blockSets: [siteBlockSet, basicBlockSet],
      assets: createMediaDriver("either", siteRoot),
      onClose: reopen,
    });
  } catch (err) {
    reopen();
    console.error(err);
    const message = err instanceof Error ? err.message : String(err);
    await alertDialog({ title: "編集画面を開けませんでした", message, error: true });
  }
}

try {
  await startMediaServer(siteRoot); // 画像を返す Service Worker（プレビューに画像を出す）
} catch (err) {
  console.warn("画像を返す Service Worker を起動できませんでした", err);
}
// サイトのホームを開く前でも編集できるよう、保存が無ければ初期の内容で作っておく
await loadOrCreate(storage, ROOT_ID, () => createHomeSeed(registry));
editButton.addEventListener("click", () => void openEditor());
editButton.disabled = false;
