import "../lp/lp.css";
import { createApp, h, shallowRef } from "vue";
import type { ResolvedNode } from "tajushin/core";
import { createLpHost } from "../lp/host";
import App from "./App.vue";
import { renderer } from "./renderer";

// Vue で作った LP に、tajushin を後付けする部分。LP の外枠（App.vue）を Vue のアプリで作り、
// 公開ページでは renderer.Content で、プレビューでは Preview Agent（renderer.mount）で本文を描く。
// フレームワークに依らない部分（保存先・編集画面・プレビューの起動）は demo/lp/host.ts

const host = createLpHost("vue-lp", "Vue 3");
/** 公開ページで描く内容（表示条件は今の端末と日時で評価済み） */
const tree = shallowRef<ResolvedNode | null>(null);
createApp({
  render: () => h(App, { renderer, tree: tree.value, preview: host.isPreview, onEdit: host.openEditor, onReset: host.reset }),
}).mount("#app");
const root = document.querySelector<HTMLElement>(".lp-root")!;

if (host.isPreview) {
  const agent = await host.startPreview(root, renderer);
  // renderer.ts を保存したら、編集中の内容を保ったまま描き直す（.vue を保存したときは、Vue の HMR が部品を差し替える）
  if (import.meta.hot) {
    import.meta.hot.accept("./renderer", (mod) => {
      if (mod) agent.setRenderer(mod.renderer);
    });
  }
} else {
  await host.startPublish(root, (next) => {
    tree.value = next;
  });
}
