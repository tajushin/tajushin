import { defineType } from "../../core/index";
import { alignProp } from "../shared/choices";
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
    // 本文の幅の中で、ボタンをどちらに寄せるか。値は tajushin-button--{値} のクラスになる。
    // 既定の「指定なし」（auto）は周りの文字寄せに従う（配置を足す前のボタンと同じ見た目）
    align: alignProp({ auto: true }),
    ...marginProps(),
  },
  slots: {},
  editor: { label: "ボタン" },
});
