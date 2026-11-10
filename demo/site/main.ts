import "./site.css";
import { resolve, type RootSnapshot } from "tajushin/core";
import { createLocalStorageAdapter } from "tajushin/storage";
import { registry } from "./definitions";
import { renderer as initialRenderer } from "./renderer";
import { createSeed } from "./seed";

// 既存サイトのページに tajushin を後付けする部分。
// 同じページが 2 通りに動く:
//   通常       … 保存された内容を公開モードで描き、「編集」で Editor を開く
//   ?tajushin=preview … Editor のプレビュー iframe として、Preview Agent を起動する

const ROOT_ID = "home";
const PREVIEW_URL = "/?tajushin=preview";

const storage = createLocalStorageAdapter({ prefix: "tajushin-demo:" });
const content = document.querySelector<HTMLElement>("#content")!;
const isPreview = new URLSearchParams(location.search).get("tajushin") === "preview";
let renderer = initialRenderer;

async function loadRoot(): Promise<RootSnapshot> {
  const saved = await storage.load(ROOT_ID);
  if (saved) return saved;
  await storage.save(createSeed(registry, ROOT_ID), 0);
  return (await storage.load(ROOT_ID))!;
}

async function renderPage(): Promise<void> {
  const root = await loadRoot();
  content.innerHTML = await renderer.renderToString(resolve(root.node), { mode: "publish" });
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
      previewUrl: PREVIEW_URL,
      onClose: ({ saved }) => {
        editorOpen = false;
        if (saved) void renderPage();
      },
    });
  } catch (err) {
    editorOpen = false;
    console.error(err);
    alert(`編集画面を開けませんでした: ${err instanceof Error ? err.message : String(err)}`);
  }
}

if (isPreview) {
  document.querySelector("#tajushin-edit")?.remove();
  document.querySelector(".site-footer")?.remove();
  const [{ startPreviewAgent }, { createHtmlBlockEditor }] = await Promise.all([
    import("tajushin/preview"),
    import("tajushin/richtext"),
  ]);
  const agent = startPreviewAgent({ container: content, renderer, editors: [createHtmlBlockEditor()] });
  if (import.meta.hot) {
    import.meta.hot.accept("./renderer", (mod) => {
      if (mod) agent.setRenderer(mod.renderer);
    });
  }
} else {
  await renderPage();
  document.querySelector("#tajushin-edit")!.addEventListener("click", () => void openEditor());
  document.querySelector("#reset-demo")!.addEventListener("click", async () => {
    if (!confirm("保存した内容を消して、初期の内容に戻しますか？")) return;
    await storage.remove(ROOT_ID);
    await renderPage();
  });
  if (import.meta.hot) {
    import.meta.hot.accept("./renderer", (mod) => {
      if (!mod) return;
      renderer = mod.renderer;
      void renderPage();
    });
  }
}
