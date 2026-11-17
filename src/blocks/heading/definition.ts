import { defineType } from "../../core/index";
import { marginProps } from "../shared/margin";

/** 見出し。文字はプレビューで直接編集する */
export const heading = defineType({
  type: "tajushin:heading",
  version: 1,
  groups: ["block"],
  props: {
    // 改行・太字・斜体・色・背景色を持てる HTML（大きさとリンクは無い）
    text: { kind: "richText", format: "html-inline", label: "見出し", default: "見出し" },
    level: {
      kind: "enum",
      label: "レベル",
      options: [1, 2, 3, 4, 5, 6].map((n) => ({ value: `h${n}`, label: `H${n}` })),
      default: "h2",
    },
    // 見出しの上の余白は、型ごとの既定（1.5rem）。前のブロックとの区切りを付ける
    ...marginProps({ marginTop: 1.5 }),
  },
  slots: {},
  editor: { label: "見出し" },
});
