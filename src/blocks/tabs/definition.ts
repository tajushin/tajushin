import { defineType, type Json } from "../../core/index";
import { marginProps } from "../shared/margin";

/** タブの数の上限 */
export const TABS_MAX = 8;

const countOf = (props: Readonly<Record<string, Json>>): number => (props.count as number) ?? 2;

/**
 * タブ。タブの数だけパネル（tajushin:tab-panel）を持ち、タブを押すとそのパネルに切り替える。
 * 形はグリッドと同じで、パネルは parts の Slot に置き、タブの数（count）に合わせて足し引きする（fill）。
 * タブの数を減らすと後ろのパネルが中身ごと消える（中身があれば、Editor が確かめてから変える）。
 * 公開ページの切り替えは enableTabs（tajushin/blocks/client）が付ける。付くまでは、パネルを見出し付きで縦に並べて描く
 */
export const tabs = defineType({
  type: "tajushin:tabs",
  version: 1,
  groups: ["block"],
  props: {
    count: { kind: "number", label: "タブの数", default: 2, min: 2, max: TABS_MAX, select: true },
    initial: {
      kind: "number",
      label: "公開ページで初めに開くタブ",
      default: 1,
      min: 1,
      max: TABS_MAX,
      select: true,
      hint: "タブの数より大きいときは、最後のタブを開きます。編集画面では、タブを押して切り替えます。",
    },
    level: {
      kind: "enum",
      label: "見出しのレベル",
      options: [2, 3, 4, 5, 6].map((n) => ({ value: `h${n}`, label: `H${n}` })),
      default: "h3",
      hint: "タブの文字を見出しとして出すとき（狭い画面で縦に積むときと、JavaScript が動かないとき）のレベルです。",
    },
    narrow: {
      kind: "enum",
      label: "狭い画面（スマホ）",
      options: [
        { value: "stack", label: "縦に積む（アコーディオン）" },
        { value: "scroll", label: "タブを横にスクロールする" },
      ],
      default: "stack",
      hint: "画面の幅が 600px 以下のときの並べ方です。",
    },
    ...marginProps(),
  },
  slots: {
    panels: {
      kind: "parts",
      accept: { types: ["tajushin:tab-panel"] },
      label: "パネル",
      // 数を減らすと後ろから消える（place を省く）。上限はタブの数の props の max で決まる
      fill: { type: "tajushin:tab-panel", count: countOf },
    },
  },
  editor: { label: "タブ" },
});

/**
 * タブのパネル。タブが数に合わせて作り、利用者は追加・削除しない。
 * タブの文字（title）と、ブロックをいくつでも置ける中身を持つ
 */
export const tabPanel = defineType({
  type: "tajushin:tab-panel",
  version: 1,
  groups: [],
  props: {
    // 装飾の無い文字。プレビューのタブの上で直接編集する。空なら「タブ 1」のように番号で出す
    title: { kind: "string", label: "タブの文字", default: "", inline: true },
  },
  slots: {
    content: { kind: "blocks", accept: { groups: ["block"] }, label: "中身" },
  },
  editor: { label: "タブのパネル" },
});
