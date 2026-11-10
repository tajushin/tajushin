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
    // 段落・改行・太字・斜体・リンクを持てる HTML。プレビューで直接（ProseMirror で）編集する
    text: { kind: "richText", format: "html-block", label: "本文", default: "<p>テキストを入力してください</p>" },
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
