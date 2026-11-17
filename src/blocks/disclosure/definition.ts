import { defineType } from "../../core/index";
import { marginProps } from "../shared/margin";

/**
 * ディスクロージャー。見出しの中の開閉ボタンで、中身（ブロック 1 つ）を開け閉めする。
 * 開閉は公開ページのスクリプト（client.ts の enableDisclosures）が行い、アニメーションは CSS の grid-template-rows（0fr ↔ 1fr）で付ける
 */
export const disclosure = defineType({
  type: "tajushin:disclosure",
  version: 1,
  groups: ["block"],
  props: {
    // 改行・太字・斜体・色・背景色を持てる HTML（リンクは無い。ボタンの中に置くため）。プレビューで直接編集する
    title: { kind: "richText", format: "html-inline", label: "見出し", default: "見出し" },
    level: {
      kind: "enum",
      label: "見出しのレベル",
      options: [2, 3, 4, 5, 6].map((n) => ({ value: `h${n}`, label: `H${n}` })),
      default: "h3",
    },
    initial: {
      kind: "enum",
      label: "公開ページでの初めの状態",
      options: [
        { value: "closed", label: "閉じている" },
        { value: "open", label: "開いている" },
      ],
      default: "closed",
      hint: "編集画面では、中身を編集できるよう常に開いて表示します。",
    },
    ...marginProps(),
  },
  slots: {
    content: { kind: "blocks", accept: { groups: ["block"] }, max: 1, label: "中身" },
  },
  editor: { label: "ディスクロージャー" },
});
