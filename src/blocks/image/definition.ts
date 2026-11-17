import { defineType } from "../../core/index";
import { marginProps } from "../shared/margin";

/** 画像。キャプションはプレビューで直接編集する */
export const image = defineType({
  type: "tajushin:image",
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
    // 改行・太字・斜体・色・背景色を持てる HTML（リンクは無い）
    caption: { kind: "richText", format: "html-inline", label: "キャプション", default: "" },
    ...marginProps(),
  },
  slots: {},
  editor: { label: "画像" },
});
