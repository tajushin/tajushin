import { defineType, type Json, type PropSpec } from "../../core/index";
import { marginProps } from "../shared/margin";

/** グリッドの列・行の上限 */
export const GRID_MAX_COLUMNS = 4;
export const GRID_MAX_ROWS = 10;

/** i 列目（1 から）の幅の props のキー。描き方と共有する */
export function gridColumnKeys(i: number): { percent: string; fr: string } {
  return { percent: `percent${i}`, fr: `fr${i}` };
}

/**
 * 列ごとの幅の props。percent1〜4 は % の幅（スライダー）、fr1〜4 は「1fr にする」（スライダーの見出しの下のチェックボックス）。
 * 列の数までの列だけ出し、1fr にした列はスライダーを無効にして、値の代わりに「1fr」と出す。どの列も 1fr なら等幅
 */
function columnWidthProps(): Record<string, PropSpec> {
  const props: Record<string, PropSpec> = {};
  for (let i = 1; i <= GRID_MAX_COLUMNS; i++) {
    const shown = { columns: { min: i } } as const;
    const { percent, fr } = gridColumnKeys(i);
    props[percent] = {
      kind: "number",
      label: `${i}列目の幅`,
      default: 50,
      min: 5,
      max: 100,
      unit: "%",
      slider: true,
      visibleWhen: shown,
      toggle: { prop: fr, label: "残りの幅を分ける", text: "1fr" },
    };
    props[fr] = { kind: "boolean", label: `${i}列目を 1fr にする`, default: true, visibleWhen: shown };
  }
  return props;
}

const columnsOf = (props: Readonly<Record<string, Json>>): number => (props.columns as number) ?? 1;
const rowsOf = (props: Readonly<Record<string, Json>>): number => (props.rows as number) ?? 1;

/**
 * グリッド。列 × 行のマスを持ち、マスごとにブロックを 1 つ置ける（空いたマスがあってよい）。
 * マスにはグリッドも置け、重ねる段の数は限らない（マスや開閉の中身に、ブロックを複数並べるのにもグリッドを使うため）
 */
export const grid = defineType({
  type: "tajushin:grid",
  version: 1,
  groups: ["block"],
  props: {
    columns: { kind: "number", label: "列の数", default: 2, min: 1, max: GRID_MAX_COLUMNS, select: true },
    rows: {
      kind: "number",
      label: "行の数",
      default: 1,
      min: 1,
      max: GRID_MAX_ROWS,
      select: true,
      hint: "列の幅の % は、列の間隔を除いた横幅に対する割合です。1fr にした列は、残りの幅を分け合います。% の合計が 100% を超えると、はみ出します。",
    },
    ...columnWidthProps(),
    columnGap: { kind: "number", label: "横の間隔", default: 24, min: 0, max: 80, step: 4, unit: "px", slider: true },
    rowGap: { kind: "number", label: "縦の間隔", default: 24, min: 0, max: 80, step: 4, unit: "px", slider: true },
    narrow: {
      kind: "enum",
      label: "狭い画面（スマホ）",
      options: [
        { value: "keep", label: "列の数を保つ" },
        { value: "stack", label: "1 列に並べる" },
      ],
      default: "keep",
      hint: "1 列に並べると、空いたマスは詰めて表示します。",
    },
    ...marginProps(),
  },
  slots: {
    cells: {
      kind: "parts",
      accept: { types: ["tajushin:grid-cell"] },
      label: "マス",
      // マスは左上から行ごとに並べる。列・行の数を変えても、マスの行と列の位置を保つ（はみ出すマスは消える）。
      // マスの数の上限は、列・行の数の props の max で決まる（派生のグリッドが列の上限を上げても揃う）
      fill: {
        type: "tajushin:grid-cell",
        count: (props) => columnsOf(props) * rowsOf(props),
        place(index, prev, next) {
          const row = Math.floor(index / columnsOf(prev));
          const col = index % columnsOf(prev);
          return row < rowsOf(next) && col < columnsOf(next) ? row * columnsOf(next) + col : null;
        },
      },
    },
  },
  editor: { label: "グリッド" },
});

/** グリッドのマス。グリッドが列・行の数に合わせて作り、利用者は追加・削除しない。ブロックを 1 つまで置ける */
export const gridCell = defineType({
  type: "tajushin:grid-cell",
  version: 1,
  groups: [],
  props: {},
  slots: {
    content: { kind: "blocks", accept: { groups: ["block"] }, max: 1, label: "中身" },
  },
  editor: { label: "マス" },
});
