import { Registry, defineType } from "tajushin/core";

// サイトが用意する Definition。極小構成なのでページ・テキスト・ボタンの 3 つだけ

export const page = defineType({
  type: "demo:page",
  version: 1,
  groups: [],
  props: {},
  slots: {
    main: { kind: "blocks", accept: { groups: ["block"] }, label: "本文" },
  },
  editor: { label: "ページ" },
});

export const text = defineType({
  type: "demo:text",
  version: 1,
  groups: ["block"],
  props: {
    text: { kind: "string", multiline: true, label: "本文", default: "テキストを入力してください" },
  },
  slots: {},
  editor: { label: "テキスト" },
});

export const button = defineType({
  type: "demo:button",
  version: 1,
  groups: ["block"],
  props: {
    label: { kind: "string", label: "ラベル", default: "ボタン" },
    href: { kind: "url", label: "リンク先", default: "#" },
    variant: {
      kind: "enum",
      label: "見た目",
      options: [
        { value: "primary", label: "メイン" },
        { value: "secondary", label: "サブ" },
      ],
      default: "primary",
    },
  },
  slots: {},
  editor: { label: "ボタン" },
});

export const registry = new Registry([page, text, button]);
