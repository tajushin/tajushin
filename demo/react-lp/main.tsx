import "../lp/lp.css";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type { ResolvedNode } from "tajushin/core";
import { createLpHost } from "../lp/host";
import { App } from "./App";
import { renderer } from "./renderer";

// React で作った LP に、tajushin を後付けする部分。LP の外枠（App.tsx）を React で描き、
// 公開ページでは renderer.Content で、プレビューでは Preview Agent（renderer.mount）で本文を描く。
// フレームワークに依らない部分（保存先・編集画面・プレビューの起動）は demo/lp/host.ts

const host = createLpHost("react-lp", "React");
const app = createRoot(document.querySelector("#app")!);
/** 外枠を描く。tree は公開ページで描く内容（表示条件は今の端末と日時で評価済み） */
const show = (tree: ResolvedNode | null): void =>
  app.render(<App tree={tree} preview={host.isPreview} onEdit={(placement) => void host.openEditor(placement)} onReset={() => void host.reset()} />);
// 本文の場所（.lp-root）を使うので、外枠は同期に描いておく
flushSync(() => show(null));
const root = document.querySelector<HTMLElement>(".lp-root")!;

if (host.isPreview) {
  const agent = await host.startPreview(root, renderer);
  // renderer.ts を保存したら、編集中の内容を保ったまま描き直す
  if (import.meta.hot) {
    import.meta.hot.accept("./renderer", (mod) => {
      if (mod) agent.setRenderer(mod.renderer);
    });
  }
} else {
  await host.startPublish(root, show);
}
