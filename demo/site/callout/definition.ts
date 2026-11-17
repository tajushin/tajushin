import { extendType } from "tajushin/core";
import { frame } from "tajushin/blocks";

// 基本ブロックの派生の例: 枠線（tajushin:frame）を元にした「お知らせ」の枠。
// props を足し（tone）、既定を変え（線の色・角丸）、描き方は区画を上書きする（html.ts）。中身・線の設定は枠線のまま使える

export const callout = extendType(frame, {
  type: "demo:callout",
  props: {
    tone: {
      kind: "enum",
      label: "種類",
      options: [
        { value: "info", label: "お知らせ" },
        { value: "warning", label: "注意" },
      ],
      default: "info",
    },
    lineColor: { ...frame.props.lineColor, default: "#93c5fd" },
    radius: { ...frame.props.radius, default: 8 },
  },
  editor: { label: "お知らせ枠" },
});
