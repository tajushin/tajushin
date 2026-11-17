import { defineType } from "../../core/index";
import { lineProps, lineTitleProp } from "../shared/lines";
import { marginProps } from "../shared/margin";

/**
 * 枠線。中にブロックをいくつでも置ける。枠と中身の間の余白（padding）を指定できる。
 * 見出しを書くと、上の線に重ねて出す（fieldset の legend のような見た目。要素は div のまま）
 */
export const frame = defineType({
  type: "tajushin:frame",
  version: 1,
  groups: ["block"],
  props: {
    // 改行・太字・斜体・色・背景色を持てる HTML（リンクは無い）。プレビューで直接編集する。空なら出さない
    // 線の上の位置（左・中央・右）は、最初の行の揃え（ツールバーの揃え）で決まる
    title: lineTitleProp,
    ...lineProps({ style: "solid", width: 1 }),
    padding: { kind: "number", label: "内側の余白", default: 24, min: 0, max: 80, step: 4, unit: "px", slider: true },
    radius: { kind: "number", label: "角丸", default: 0, min: 0, max: 40, step: 2, unit: "px", slider: true },
    ...marginProps(),
  },
  slots: {
    content: { kind: "blocks", accept: { groups: ["block"] }, label: "中身" },
  },
  editor: { label: "枠線" },
});
