import type { Registry, RootId, RootSnapshot } from "tajushin/core";

/** 保存されたデータが無いときの初期内容 */
export function createSeed(registry: Registry, id: RootId): RootSnapshot {
  const page = registry.createNode("demo:page");
  page.slots!.main!.push(
    registry.createNode("demo:text", {
      text: "tajushin のデモページです。\n右上の「編集」から、このページの内容を変更できます。",
    }),
    registry.createNode("demo:button", { label: "詳しく見る", href: "#" }),
  );
  return { format: "tajushin/1", id, kind: "page", revision: 0, node: page };
}
