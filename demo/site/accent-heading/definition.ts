import { extendType } from "tajushin/core";
import { heading } from "tajushin/blocks";

// 基本ブロックの派生の例: 見出し（tajushin:heading）を元にした、装飾付きの見出し。
// 左の線の色（accent）と、見出しの上の小さな文字（eyebrow）を足す。文字・レベル・余白は見出しのまま使える

export const accentHeading = extendType(heading, {
  type: "demo:accent-heading",
  props: {
    eyebrow: { kind: "string", label: "上の小さな文字", default: "", inline: true },
    accent: { kind: "color", label: "線の色", default: "#c2410c" },
  },
  editor: { label: "装飾見出し" },
});
