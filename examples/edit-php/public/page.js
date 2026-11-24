// page.js — 公開ページ（index.php）のスクリプト。
// ふだんは、書き出した HTML に残った表示条件を評価し、ブロックに動き（開閉・タブ）を付ける（tajushin-client.min.js だけを読む）。
// ?tajushin=preview を付けて開かれたら（編集画面のプレビュー）、Preview Agent を起動し、編集中の内容を #content に描く
import { enableBlocks } from "tajushin/blocks/client";
import { applyConditions } from "tajushin/client";

const content = document.querySelector("#content");

if (new URLSearchParams(location.search).get("tajushin") === "preview") {
  const [{ startPreviewAgent }, { createRichTextEditors }, { renderer }] = await Promise.all([
    import("tajushin/preview"),
    import("tajushin/richtext"),
    import("./site.js"),
  ]);
  startPreviewAgent({ container: content, renderer, editors: createRichTextEditors() });
} else {
  // 表示条件（端末・期間）は、今の端末と日時で評価する。幅 600px 以下をスマートフォン（sp）とみなす
  applyConditions(content, { context: { device: matchMedia("(max-width: 600px)").matches ? "sp" : "pc" } });
  enableBlocks(content);
}
