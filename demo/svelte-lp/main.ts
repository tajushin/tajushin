import "../lp/lp.css";
import { mount } from "svelte";
import type { EditorPlacement } from "tajushin/editor";
import { createLpHost } from "../lp/host";
import App from "./App.svelte";
import { renderer } from "./renderer";

// Svelte で作った LP に、tajushin を後付けする部分。LP の外枠（App.svelte）を Svelte で描き、
// 公開ページでは Content で、プレビューでは Preview Agent（renderer.mount）で本文を描く。
// フレームワークに依らない部分（保存先・編集画面・プレビューの起動）は demo/lp/host.ts

const host = createLpHost("svelte-lp", "Svelte 5");
// 外枠の DOM は mount の中で作られるので、この後すぐに本文の場所（.lp-root）を使える
const app = mount(App, {
  target: document.querySelector("#app")!,
  props: {
    renderer,
    preview: host.isPreview,
    onEdit: (placement: EditorPlacement) => void host.openEditor(placement),
    onReset: () => void host.reset(),
  },
});
const root = document.querySelector<HTMLElement>(".lp-root")!;

if (host.isPreview) {
  const agent = await host.startPreview(root, renderer);
  // renderer.ts を保存したら、編集中の内容を保ったまま描き直す（.svelte を保存したときは、Svelte の HMR が部品を差し替える）
  if (import.meta.hot) {
    import.meta.hot.accept("./renderer", (mod) => {
      if (mod) agent.setRenderer(mod.renderer);
    });
  }
} else {
  await host.startPublish(root, (tree) => app.show(tree));
}
