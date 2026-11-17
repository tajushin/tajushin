import { Registry, defineType, type Json, type PropSpec } from "tajushin/core";
import { templateBlocks } from "./template-blocks";

// サイトが用意する Definition。極小構成なのでページ・見出し・テキスト・ボタン・画像・グリッド（とそのマス）・ディスクロージャーと、
// テンプレート固有ブロック（template-blocks.ts）だけ

export const page = defineType({
  type: "demo:page",
  version: 1,
  groups: [],
  props: {},
  slots: {
    main: { kind: "blocks", accept: { groups: ["block"] }, label: "本文" },
  },
  editor: { label: "ページ" },
});

export const heading = defineType({
  type: "demo:heading",
  version: 1,
  groups: ["block"],
  props: {
    // 改行・太字・斜体・色・背景色を持てる HTML（大きさとリンクは無い）。プレビューで直接編集する
    text: { kind: "richText", format: "html-inline", label: "見出し", default: "見出し" },
    level: {
      kind: "enum",
      label: "レベル",
      options: [1, 2, 3, 4, 5, 6].map((n) => ({ value: `h${n}`, label: `H${n}` })),
      default: "h2",
    },
  },
  slots: {},
  editor: { label: "見出し" },
});

export const text = defineType({
  type: "demo:text",
  version: 1,
  groups: ["block"],
  props: {
    // 段落・改行・太字・斜体・リンクを持てる HTML。プレビューで直接（ProseMirror で）編集する
    text: { kind: "richText", format: "html-block", label: "本文", default: "<p>テキストを入力してください</p>" },
  },
  slots: {},
  editor: { label: "テキスト" },
});

export const button = defineType({
  type: "demo:button",
  version: 1,
  groups: ["block"],
  props: {
    // 装飾の無い文字。インスペクタでも、プレビューで直接でも編集できる
    label: { kind: "string", label: "ラベル", default: "ボタン", inline: true },
    href: { kind: "url", label: "リンク先", default: "#" },
    variant: {
      kind: "enum",
      label: "見た目",
      options: [
        { value: "primary", label: "メイン" },
        { value: "secondary", label: "サブ" },
      ],
      default: "primary",
    },
  },
  slots: {},
  editor: { label: "ボタン" },
});

// #region image
export const image = defineType({
  type: "demo:image",
  version: 1,
  groups: ["block"],
  props: {
    // 値は公開する URL。編集中に選んだ画像は、保存するときに mountEditor の assets で公開する URL に置かれる
    src: { kind: "image", label: "画像", default: "" },
    alt: { kind: "string", label: "代替テキスト", default: "" },
    // 本文の幅に対する %（の上限）。画面の幅が変わっても同じ比率で収まる。元の画像より大きくはしない
    width: { kind: "number", label: "横幅", default: 100, min: 10, max: 100, step: 5, unit: "%", slider: true },
    // 本文の幅より狭いときに、どちらに寄せるか
    align: {
      kind: "enum",
      label: "配置",
      options: [
        { value: "left", label: "左" },
        { value: "center", label: "中央" },
        { value: "right", label: "右" },
      ],
      default: "left",
    },
    // 改行・太字・斜体・色・背景色を持てる HTML（リンクは無い）。プレビューで直接編集する
    caption: { kind: "richText", format: "html-inline", label: "キャプション", default: "" },
  },
  slots: {},
  editor: { label: "画像" },
});
// #endregion image

// #region grid
/** グリッドの列・行の上限 */
export const GRID_MAX_COLUMNS = 4;
export const GRID_MAX_ROWS = 10;

/**
 * 列ごとの幅の props。percent1〜4 は % の幅（スライダー）、fr1〜4 は「1fr にする」（スライダーの見出しの下のチェックボックス）。
 * 列の数までの列だけ出し、1fr にした列はスライダーを無効にして、値の代わりに「1fr」と出す。どの列も 1fr なら等幅
 */
function columnWidthProps(): Record<string, PropSpec> {
  const props: Record<string, PropSpec> = {};
  for (let i = 1; i <= GRID_MAX_COLUMNS; i++) {
    const shown = { columns: { min: i } } as const;
    props[`percent${i}`] = {
      kind: "number",
      label: `${i}列目の幅`,
      default: 50,
      min: 5,
      max: 100,
      unit: "%",
      slider: true,
      visibleWhen: shown,
      toggle: { prop: `fr${i}`, label: "残りの幅を分ける", text: "1fr" },
    };
    props[`fr${i}`] = { kind: "boolean", label: `${i}列目を 1fr にする`, default: true, visibleWhen: shown };
  }
  return props;
}

const columnsOf = (props: Readonly<Record<string, Json>>): number => (props.columns as number) ?? 1;
const rowsOf = (props: Readonly<Record<string, Json>>): number => (props.rows as number) ?? 1;

/**
 * グリッド。列 × 行のマスを持ち、マスごとにブロックを 1 つ置ける（空いたマスがあってよい）。
 * グリッドの中にグリッドを置けるのは 1 段まで（maxNesting: 2）
 */
export const grid = defineType({
  type: "demo:grid",
  version: 1,
  groups: ["block"],
  maxNesting: 2,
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
  },
  slots: {
    cells: {
      kind: "parts",
      accept: { types: ["demo:grid-cell"] },
      max: GRID_MAX_COLUMNS * GRID_MAX_ROWS,
      label: "マス",
      // マスは左上から行ごとに並べる。列・行の数を変えても、マスの行と列の位置を保つ（はみ出すマスは消える）
      fill: {
        type: "demo:grid-cell",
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
  type: "demo:grid-cell",
  version: 1,
  groups: [],
  props: {},
  slots: {
    content: { kind: "blocks", accept: { groups: ["block"] }, max: 1, label: "中身" },
  },
  editor: { label: "マス" },
});
// #endregion grid

// #region disclosure
/**
 * ディスクロージャー。見出しの中の開閉ボタンで、中身（ブロック 1 つ）を開け閉めする。
 * 開閉は公開ページのスクリプト（disclosure.ts）が行い、アニメーションは CSS の grid-template-rows（0fr ↔ 1fr）で付ける
 */
export const disclosure = defineType({
  type: "demo:disclosure",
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
  },
  slots: {
    content: { kind: "blocks", accept: { groups: ["block"] }, max: 1, label: "中身" },
  },
  editor: { label: "ディスクロージャー" },
});
// #endregion disclosure

export const registry = new Registry([page, heading, text, button, image, grid, gridCell, disclosure, ...templateBlocks]);
