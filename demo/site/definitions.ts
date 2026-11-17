import { Registry, defineType, type Json, type PropSpec } from "tajushin/core";
import { templateBlocks } from "./template-blocks";

// サイトが用意する Definition。極小構成なのでページ・見出し・テキスト・ボタン・画像・グリッド（とそのマス）・ディスクロージャー・リスト（説明リストを含む）・区切り線・枠線と、
// テンプレート固有ブロック（template-blocks.ts）だけ

// #region margins
/** 余白の上下・左右のスライダーの範囲（rem）。上下は 0.25rem、左右は 0.5rem 刻み */
const MARGIN_RANGE = {
  marginTop: { label: "上", min: 0, max: 4, step: 0.25 },
  marginBottom: { label: "下", min: 0, max: 4, step: 0.25 },
  marginLeft: { label: "左", min: 0, max: 10, step: 0.5 },
  marginRight: { label: "右", min: 0, max: 10, step: 0.5 },
} as const;
export type MarginKey = keyof typeof MARGIN_RANGE;

/** 全ブロック共通の余白（ページの props）の名前。ブロックの余白の props と 1 対 1。Renderer もこれで引く */
export const PAGE_MARGIN: Record<MarginKey, string> = {
  marginTop: "blockMarginTop",
  marginBottom: "blockMarginBottom",
  marginLeft: "blockMarginLeft",
  marginRight: "blockMarginRight",
};

/** 全ブロック共通の余白の既定（上 0・下 1.5rem・左右 0） */
const COMMON_MARGIN: Record<MarginKey, number> = { marginTop: 0, marginBottom: 1.5, marginLeft: 0, marginRight: 0 };

/**
 * ブロックごとの余白の props（上下左右。単位は rem。ブロックの文字の大きさにかかわらず同じ間隔にする）。値が無ければ全ブロック共通の値（ページの props）を使う。
 * typeDefaults に書いた辺は、共通の値ではなく型ごとの既定を使う（見出しの上など）。左右は狭い画面では 0 にする（site.css）
 */
function marginProps(typeDefaults: Partial<Record<MarginKey, number>> = {}) {
  const props: Record<string, PropSpec> = {};
  for (const [key, range] of Object.entries(MARGIN_RANGE) as [MarginKey, (typeof MARGIN_RANGE)[MarginKey]][]) {
    const typeDefault = typeDefaults[key];
    props[key] = {
      kind: "number",
      ...range,
      unit: "rem",
      slider: true,
      group: "余白",
      optional: true,
      ...(typeDefault === undefined ? { default: COMMON_MARGIN[key], inherit: PAGE_MARGIN[key] } : { default: typeDefault }),
    };
  }
  return props;
}

/** ページの props: 全ブロック共通の余白 */
function pageMarginProps() {
  const props: Record<string, PropSpec> = {};
  for (const [key, range] of Object.entries(MARGIN_RANGE) as [MarginKey, (typeof MARGIN_RANGE)[MarginKey]][]) {
    props[PAGE_MARGIN[key]] = {
      kind: "number",
      ...range,
      default: COMMON_MARGIN[key],
      unit: "rem",
      slider: true,
      group: "全ブロック共通の余白",
    };
  }
  return props;
}
// #endregion margins

export const page = defineType({
  type: "demo:page",
  version: 1,
  groups: [],
  props: pageMarginProps(),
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
    // 見出しの上の余白は、型ごとの既定（1.5rem）。前のブロックとの区切りを付ける
    ...marginProps({ marginTop: 1.5 }),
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
    ...marginProps(),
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
    ...marginProps(),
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
    ...marginProps(),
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
    ...marginProps(),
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
    ...marginProps(),
  },
  slots: {
    content: { kind: "blocks", accept: { groups: ["block"] }, max: 1, label: "中身" },
  },
  editor: { label: "ディスクロージャー" },
});
// #endregion disclosure

// #region list
/**
 * リスト。種類は箇条書き・番号付き・説明（用語と説明。dl）。
 * 箇条書き・番号付きは項目の並びを items（html-list）で、説明は用語と説明の組の並びを entries（html-dl）で持ち、
 * どちらもプレビューで直接編集する。項目・用語・説明の追加・削除・並べ替えも、その場の編集の中で行う。
 * 種類を変えると、項目と用語を相互に写す（説明から変えるときは説明が消えるので、Editor が確かめる）
 */
export const list = defineType({
  type: "demo:list",
  version: 1,
  groups: ["block"],
  props: {
    marker: {
      kind: "enum",
      label: "種類",
      options: [
        { value: "ul", label: "箇条書き（・）" },
        { value: "ol", label: "番号付き（1. 2. 3.）" },
        { value: "dl", label: "説明（用語と説明）" },
      ],
      default: "ul",
    },
    // 項目（li）の並び。項目の中は本文の段落と同じ装飾（太字・斜体・大きさ・色・背景色・リンク・揃え）を持てる
    items: {
      kind: "richText",
      format: "html-list",
      label: "項目",
      default: "<li>項目 1</li><li>項目 2</li><li>項目 3</li>",
      hint: "Enter で項目を足し、項目の先頭で Backspace を押すと前の項目とつながります（空の項目は消えます）。Alt+↑・Alt+↓ かツールバーの ↑↓ で並べ替えます。",
      visibleWhen: { marker: { in: ["ul", "ol"] } },
    },
    // 用語（dt）と説明（dd）の組（div）の並び。用語・説明の中は本文の段落と同じ装飾を持てる（揃えは無い）
    entries: {
      kind: "richText",
      format: "html-dl",
      label: "用語と説明",
      default: "",
      hint: "用語で Enter を押すと説明へ移り、説明で Enter を押すと説明を足します。空の説明で Enter を押すと次の用語を足します。Alt+↑・Alt+↓ かツールバーの ↑↓ で、用語なら組ごと、説明なら同じ用語の中で並べ替えます。用語を空にすると、編集を終えたときに説明ごと消えます。",
      visibleWhen: { marker: { in: ["dl"] } },
    },
    layout: {
      kind: "enum",
      label: "レイアウト",
      options: [
        { value: "stacked", label: "用語の下に説明" },
        { value: "side", label: "用語の横に説明" },
      ],
      default: "stacked",
      visibleWhen: { marker: { in: ["dl"] } },
    },
    termWidth: {
      kind: "number",
      label: "用語の幅",
      default: 30,
      min: 10,
      max: 60,
      step: 5,
      unit: "%",
      slider: true,
      hint: "狭い画面（600px 以下）では、用語の下に説明を並べます。",
      visibleWhen: { marker: { in: ["dl"] }, layout: { in: ["side"] } },
    },
    ...marginProps(),
  },
  slots: {},
  editor: { label: "リスト" },
  adjust(prev, next) {
    const wasDl = prev.marker === "dl";
    const isDl = next.marker === "dl";
    if (wasDl === isDl) return null;
    // 項目 → 用語（説明は無い組にする）
    if (isDl) return { set: { entries: itemsToEntries(String(next.items ?? "")), items: "" } };
    // 用語 → 項目。説明は消える
    const { items, dropped } = entriesToItems(String(prev.entries ?? ""));
    const set = { items, entries: "" };
    return dropped > 0 ? { set, confirm: `説明（${dropped} 件）が消え、用語が項目になります。` } : { set };
  },
});

/** html-list の値（li の並び）を、各項目を用語にした html-dl の値にする */
function itemsToEntries(items: string): string {
  return [...parseFragment(items).querySelectorAll("li")].map((li) => `<div><dt>${li.innerHTML}</dt></div>`).join("");
}

/** html-dl の値の用語を項目にした html-list の値と、消える（中身のある）説明の数 */
function entriesToItems(entries: string): { items: string; dropped: number } {
  const fragment = parseFragment(entries);
  const items = [...fragment.querySelectorAll("dt")].map((dt) => `<li>${dt.innerHTML}</li>`).join("");
  const dropped = [...fragment.querySelectorAll("dd")].filter((dd) => dd.textContent!.trim() !== "").length;
  return { items, dropped };
}

/** 値の HTML を、描かれない文書で読む（<img onerror> などを動かさない） */
function parseFragment(html: string): DocumentFragment {
  const template = document.createElement("template");
  template.innerHTML = html;
  return template.content;
}
// #endregion list

// #region lines
/**
 * 線の種類・太さ・色の props（区切り線と枠線で共通）。描き方は CSS の変数で渡すので、サイトは装飾を足して使える。
 * 二重線は太さ 3px 以上で二重に見える
 */
function lineProps(defaults: { style: "solid" | "dashed" | "dotted" | "double"; width: number }) {
  return {
    lineStyle: {
      kind: "enum",
      label: "線の種類",
      options: [
        { value: "solid", label: "実線" },
        { value: "dashed", label: "破線" },
        { value: "dotted", label: "点線" },
        { value: "double", label: "二重線" },
      ],
      default: defaults.style,
    },
    lineWidth: { kind: "number", label: "線の太さ", default: defaults.width, min: 1, max: 10, unit: "px", slider: true },
    lineColor: { kind: "color", label: "線の色", default: "#b5aea2" },
  } as const;
}

/** 見出しの props（区切り線と枠線で共通）。線に重ねて出し、線の上の位置は最初の行の揃えで決まる */
const lineTitleProp = {
  kind: "richText",
  format: "html-inline",
  label: "見出し",
  default: "",
  hint: "編集中のツールバーで中央・右に揃えると、見出しが線の中央・右に移ります。",
} as const;

/** 区切り線。見出しを書くと線に重ねて出す。上下の余白は、ほかのブロックと同じ余白の設定で指定する */
export const divider = defineType({
  type: "demo:divider",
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

/**
 * 枠線。中にブロックをいくつでも置ける。枠と中身の間の余白（padding）を指定できる。
 * 見出しを書くと、上の線に重ねて出す（fieldset の legend のような見た目。要素は div のまま）
 */
export const frame = defineType({
  type: "demo:frame",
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
// #endregion lines

export const registry = new Registry([
  page,
  heading,
  text,
  button,
  image,
  grid,
  gridCell,
  disclosure,
  list,
  divider,
  frame,
  ...templateBlocks,
]);
