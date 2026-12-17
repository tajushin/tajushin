// page.js — 公開ページ（index.html。static 版）のスクリプト。
// 編集できる区画（#alert-content・#news-content）の中身は、tajushin.php が保存のたびに index.html に埋め込んである。
// ふだんは、埋め込んだ HTML に残った表示条件（期間・端末）を評価する（tajushin-client.min.js だけを読む）。
// ?tajushin=preview&area=<区画> を付けて開かれたら（編集画面のプレビュー）、Preview Agent を起動し、編集中の内容をその区画に描く
// （ほかの区画は、埋め込んである保存した内容のまま見せる）。
// tajushin-php-0.1.0.zip の page.js を元に、区画を 2 つにした。開閉・タブのある基本ブロックを使わないので、enableBlocks は呼ばない
import { applyConditions } from "tajushin/client";

/** 編集できる区画。config.php の pages の ID・site.js の areas のキーと同じ。描く場所は index.html の #<区画>-content */
const AREAS = ["alert", "news"];
const params = new URLSearchParams(location.search);
const previewArea = params.get("tajushin") === "preview" ? params.get("area") : null;
// 表示条件の端末は、ページの CSS と同じく、幅 639px 以下をスマートフォン（sp）とみなす
const device = matchMedia("(max-width: 639px)").matches ? "sp" : "pc";

for (const area of AREAS) {
  // プレビューで編集している区画は Preview Agent が描くので、評価しない
  if (area === previewArea) continue;
  const container = document.querySelector(`#${area}-content`);
  if (container) applyConditions(container, { context: { device } });
}

if (previewArea !== null) {
  const container = AREAS.includes(previewArea) ? document.querySelector(`#${previewArea}-content`) : null;
  if (!container) throw new Error(`プレビューで描く区画（area=${previewArea}）が見つかりません`);
  // index.html の CSS が、編集している区画を見分ける（特別なお知らせ欄は、文が無くても編集中は出す）
  document.documentElement.dataset.tajushinPreview = previewArea;
  const [{ startPreviewAgent }, { createRichTextEditors }, { renderer }] = await Promise.all([
    import("tajushin/preview"),
    import("tajushin/richtext"),
    import("./site.js"),
  ]);
  startPreviewAgent({ container, renderer, editors: createRichTextEditors() });
}
