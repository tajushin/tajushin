// page.js — 公開ページ（index.html。static 版）のスクリプト。
// 編集できる区画（#alert-content・#news-content）の中身は、tajushin.php が index.html に埋め込んである。
// 埋め込んだのは、今の日時の期間で出し分けたもの（期間の外のブロックは入っていない）なので、ふだんは何もしない
// （表示条件を評価する tajushin の JS も読まない）。期間の始まり・終わりを過ぎたら、tajushin.php（cron の tick）が index.html を作り直す。
// ?tajushin=preview&area=<区画> を付けて開かれたら（編集画面のプレビュー）、Preview Agent を起動し、編集中の内容をその区画に描く
// （ほかの区画は、埋め込んである公開中の内容のまま見せる）。
// tajushin-php-0.1.0.zip の page.js を元に、区画を 2 つにした。開閉・タブのある基本ブロックを使わないので、enableBlocks は呼ばない

/** 編集できる区画。config.php の pages の ID・site.js の areas のキーと同じ。描く場所は index.html の #<区画>-content */
const AREAS = ["alert", "news"];
const params = new URLSearchParams(location.search);
const previewArea = params.get("tajushin") === "preview" ? params.get("area") : null;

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
