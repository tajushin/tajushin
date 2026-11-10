import type { Registry, RootId, RootSnapshot } from "tajushin/core";

/** 保存されたデータが無いときの初期内容 */
export function createSeed(registry: Registry, id: RootId): RootSnapshot {
  const page = registry.createNode("demo:page");
  page.slots!.main!.push(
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
    registry.createNode("demo:button", { label: "詳しく見る", href: "#" }),
  );
  return { format: "tajushin/1", id, kind: "page", revision: 0, node: page };
}
