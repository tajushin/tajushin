// page.js — 公開ページ（index.html。htmx 版）のスクリプト。
// 編集できる区画（#alert-content・#news-content）の断片は、htmx が content/<区画>.html から取り込む（index.html の hx-get）。
// ふだんは、取り込んだ断片に残った表示条件（期間・端末）を評価する（tajushin-client.min.js だけを読む）。
// ?tajushin=preview&area=<区画> を付けて開かれたら（編集画面のプレビュー）、その区画だけは htmx に取り込ませず、
// Preview Agent を起動して編集中の内容を描く（ほかの区画は、保存してある断片を取り込んで見せる）。
// tajushin-php-0.1.0.zip の page.js を元にした。開閉・タブのある基本ブロックを使わないので、enableBlocks は呼ばない。
//
// htmx は DOMContentLoaded で区画を見つけて取り込み始める。このファイルは type="module" なので、それより前に動き、
// 取り込みのイベントを待つ用意と、プレビューの区画から hx-get を外すことが間に合う
import { applyConditions } from "tajushin/client";

/** 編集できる区画。config.php の pages の ID・site.js の areas のキーと同じ。描く場所は index.html の #<区画>-content */
const AREAS = ["alert", "news"];
const params = new URLSearchParams(location.search);
const previewArea = params.get("tajushin") === "preview" ? params.get("area") : null;
// 表示条件の端末は、ページの CSS と同じく、幅 639px 以下をスマートフォン（sp）とみなす
const device = matchMedia("(max-width: 639px)").matches ? "sp" : "pc";

/** 区画の要素なら、その区画の名前 */
function areaOf(el) {
  return el instanceof Element ? AREAS.find((area) => el.id === `${area}-content`) : undefined;
}

// 断片を取り込んだら、表示条件を評価する（条件のあるブロックは <template> に入っている）
document.addEventListener("htmx:afterSwap", (event) => {
  const target = event.detail.target;
  if (areaOf(target)) applyConditions(target, { context: { device } });
});

if (previewArea !== null) {
  const container = AREAS.includes(previewArea) ? document.querySelector(`#${previewArea}-content`) : null;
  if (!container) throw new Error(`プレビューで描く区画（area=${previewArea}）が見つかりません`);
  // この区画は Preview Agent が描く。htmx に保存してある断片を取り込ませない（描いたものを上書きされないように）
  container.removeAttribute("hx-get");
  container.removeAttribute("hx-trigger");
  // index.html の CSS が、編集している区画を見分ける（特別なお知らせ欄は、文が無くても編集中は出す）
  document.documentElement.dataset.tajushinPreview = previewArea;
  const [{ startPreviewAgent }, { createRichTextEditors }, { renderer }] = await Promise.all([
    import("tajushin/preview"),
    import("tajushin/richtext"),
    import("./site.js"),
  ]);
  startPreviewAgent({ container, renderer, editors: createRichTextEditors() });
}
