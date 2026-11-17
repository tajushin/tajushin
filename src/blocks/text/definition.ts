import { defineType } from "../../core/index";
import { marginProps } from "../shared/margin";

/** テキスト（段落のある本文）。プレビューで直接（ProseMirror で）編集する */
export const text = defineType({
  type: "tajushin:text",
  version: 1,
  groups: ["block"],
  props: {
    // 段落・改行・太字・斜体・大きさ・色・背景色・リンク・段落ごとの揃えを持てる HTML
    text: { kind: "richText", format: "html-block", label: "本文", default: "<p>テキストを入力してください</p>" },
    ...marginProps(),
  },
  slots: {},
  editor: { label: "テキスト" },
});
