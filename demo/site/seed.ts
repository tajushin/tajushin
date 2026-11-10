import type { Registry, RootId, RootSnapshot } from "tajushin/core";

/** 保存されたデータが無いときの初期内容 */
export function createSeed(registry: Registry, id: RootId): RootSnapshot {
  const page = registry.createNode("demo:page");
  page.slots!.main!.push(
    registry.createNode("demo:heading", {
      text: 'tajushin で<span style="color: #c2410c">ページを編集</span>する',
      level: "h1",
    }),
    registry.createNode("demo:text", {
      text:
        "<p>tajushin のデモページです。<br>右上の「編集」から、このページの内容を変更できます。</p>" +
        "<p>編集画面でテキストを選び、もう一度クリックすると、その場で書き換えたり" +
        "<strong>太字</strong>・<em>斜体</em>・" +
        '<span style="color: #dc2626">文字の色</span>・' +
        '<span style="font-size: 1.25em">大きさ</span>・' +
        '<span style="background-image: linear-gradient(transparent 50%, #fff176 50%)">背景色</span>・' +
        "リンクを付けたりできます。</p>",
    }),
    registry.createNode("demo:heading", { text: "見出しとボタンも直接編集できます", level: "h2" }),
    registry.createNode("demo:text", {
      text: "<p>見出しは太字・斜体・色・背景色を、ボタンのラベルは装飾の無い文字を、その場で書き換えられます。</p>",
    }),
    registry.createNode("demo:button", { label: "詳しく見る", href: "#" }),
  );
  return { format: "tajushin/1", id, kind: "page", revision: 0, node: page };
}
