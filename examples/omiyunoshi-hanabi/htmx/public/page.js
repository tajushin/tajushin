// page.js — 公開ページ（index.html。htmx 版）のスクリプト。
// 編集できる区画（#alert-content・#news-content）の断片は、htmx が content/<区画>.html から取り込む（index.html の hx-get）。
// 断片は、tajushin.php が今の日時の期間で出し分けて書いたもの（期間の外のブロックは入っていない）なので、ふだんは何もしない
// （表示条件を評価する tajushin の JS も読まない）。
// ?tajushin=preview&area=<区画> を付けて開かれたら（編集画面のプレビュー）、その区画だけは htmx に取り込ませず、
// Preview Agent を起動して編集中の内容を描く（ほかの区画は、公開している断片を取り込んで見せる）。
// tajushin-php-0.1.0.zip の page.js を元にした。開閉・タブのある基本ブロックを使わないので、enableBlocks は呼ばない。
//
// htmx は DOMContentLoaded で区画を見つけて取り込み始める。このファイルは type="module" なので、それより前に動き、
// プレビューの区画から hx-get を外すことが間に合う

/** 編集できる区画。config.php の pages の ID・site.js の areas のキーと同じ。描く場所は index.html の #<区画>-content */
const AREAS = ["alert", "news"];
const params = new URLSearchParams(location.search);
const previewArea = params.get("tajushin") === "preview" ? params.get("area") : null;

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
