import { Registry, defineType } from "tajushin/core";
import { templateBlocks } from "./template-blocks";

// サイトが用意する Definition。極小構成なのでページ・見出し・テキスト・ボタン・画像の 5 つと、
// テンプレート固有ブロック（template-blocks.ts）だけ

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

export const heading = defineType({
  type: "demo:heading",
  version: 1,
  groups: ["block"],
  props: {
    // 改行・太字・斜体・色・背景色を持てる HTML（大きさとリンクは無い）。プレビューで直接編集する
    text: { kind: "richText", format: "html-inline", label: "見出し", default: "見出し" },
    level: {
      kind: "enum",
      label: "レベル",
      options: [1, 2, 3, 4, 5, 6].map((n) => ({ value: `h${n}`, label: `H${n}` })),
      default: "h2",
    },
  },
  slots: {},
  editor: { label: "見出し" },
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
    // 装飾の無い文字。インスペクタでも、プレビューで直接でも編集できる
    label: { kind: "string", label: "ラベル", default: "ボタン", inline: true },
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

// #region image
export const image = defineType({
  type: "demo:image",
  version: 1,
  groups: ["block"],
  props: {
    // 値は公開する URL。編集中に選んだ画像は、保存するときに mountEditor の assets で公開する URL に置かれる
    src: { kind: "image", label: "画像", default: "" },
    alt: { kind: "string", label: "代替テキスト", default: "" },
    // 本文の幅に対する %（の上限）。画面の幅が変わっても同じ比率で収まる。元の画像より大きくはしない
    width: { kind: "number", label: "横幅", default: 100, min: 10, max: 100, step: 5, unit: "%", slider: true },
    // 本文の幅より狭いときに、どちらに寄せるか
    align: {
      kind: "enum",
      label: "配置",
      options: [
        { value: "left", label: "左" },
        { value: "center", label: "中央" },
        { value: "right", label: "右" },
      ],
      default: "left",
    },
    // 改行・太字・斜体・色・背景色を持てる HTML（リンクは無い）。プレビューで直接編集する
    caption: { kind: "richText", format: "html-inline", label: "キャプション", default: "" },
  },
  slots: {},
  editor: { label: "画像" },
});
// #endregion image

export const registry = new Registry([page, heading, text, button, image, ...templateBlocks]);
