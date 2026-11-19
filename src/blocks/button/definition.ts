import { defineType } from "../../core/index";
import { marginProps } from "../shared/margin";

/** ボタン（リンク）。ラベルはインスペクタでも、プレビューで直接でも編集できる */
export const button = defineType({
  type: "tajushin:button",
  version: 1,
  groups: ["block"],
  props: {
    // 装飾の無い文字
    label: { kind: "string", label: "ラベル", default: "ボタン", inline: true },
    href: { kind: "url", label: "リンク先", default: "#" },
    // 選んだ値は tajushin-button__link--{値} のクラスになる。派生のブロックで選択肢を足せば、そのクラスの CSS で見た目を足せる
    variant: {
      kind: "enum",
      label: "見た目",
      options: [
        { value: "primary", label: "メイン" },
        { value: "secondary", label: "サブ" },
      ],
      default: "primary",
    },
    // 本文の幅の中で、ボタンをどちらに寄せるか。値は tajushin-button--{値} のクラスになる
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
    ...marginProps(),
  },
  slots: {},
  editor: { label: "ボタン" },
});
