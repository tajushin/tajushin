import { defineType } from "../../core/index";
import { lineProps, lineTitleProp } from "../shared/lines";
import { marginProps } from "../shared/margin";

/** 区切り線。見出しを書くと線に重ねて出す。上下の余白は、ほかのブロックと同じ余白の設定で指定する */
export const divider = defineType({
  type: "tajushin:divider",
  version: 1,
  groups: ["block"],
  props: {
    // 改行・太字・斜体・色・背景色を持てる HTML（リンクは無い）。プレビューで直接編集する。空なら出さない
    title: lineTitleProp,
    ...lineProps({ style: "dotted", width: 2 }),
    ...marginProps(),
  },
  slots: {},
  editor: { label: "区切り線" },
});
