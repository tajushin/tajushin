import {
  DOMParser as PmDomParser,
  DOMSerializer,
  Schema,
  type MarkSpec,
  type NodeSpec,
  type Node as PmNode,
} from "prosemirror-model";
import {
  TEXT_SIZES,
  highlightBackground,
  normalizeHexColor,
  parseHighlightBackground,
  parseTextSize,
  safeUrl,
  type HighlightHeight,
  type TextSize,
} from "../renderer/html";

// リッチテキストの形式ごとの ProseMirror のスキーマと、値との変換。装飾のマークは形式の間で共有する。
//   html-block  … 段落（p）の並び。改行（br）・太字（strong）・斜体（em）・リンク（a href）と、
//                  span の style による文字の大きさ・色・背景色を持てる。tajushin/renderer の HTML_BLOCK と揃える
//   html-inline … 段落を持たない 1 つの文。改行・太字・斜体・色・背景色を持てる（見出しなど）。HTML_INLINE と揃える
//   text        … 装飾の無い文字列（ボタンのラベルなど）。値は HTML ではなく文字列そのもの
// 装飾は 1 つの span に 1 つずつ付け、style は renderer の正規形で書く（サニタイズしても変わらないように）

const paragraph: NodeSpec = {
  content: "inline*",
  group: "block",
  parseDOM: [{ tag: "p" }],
  toDOM: () => ["p", 0],
};
const text: NodeSpec = { group: "inline" };
const hardBreak: NodeSpec = {
  inline: true,
  group: "inline",
  selectable: false,
  parseDOM: [{ tag: "br" }],
  toDOM: () => ["br"],
};

// 並び順が入れ子の順になる。色はリンクの内側に置く（外側だとリンクの色に負ける）
const markSpecs = {
  link: {
    attrs: { href: {} },
    inclusive: false,
    parseDOM: [{ tag: "a[href]", getAttrs: (dom) => ({ href: safeUrl(dom.getAttribute("href") ?? "") }) }],
    toDOM: (mark) => ["a", { href: safeUrl(String(mark.attrs.href)) }, 0],
  },
  size: {
    attrs: { size: {} },
    parseDOM: [
      {
        style: "font-size",
        getAttrs: (value) => {
          const size = parseTextSize(value);
          return size ? { size } : false;
        },
      },
    ],
    toDOM: (mark) => styledSpan(`font-size: ${TEXT_SIZES[mark.attrs.size as TextSize]}`),
  },
  highlight: {
    attrs: { color: {}, height: { default: "half" } },
    parseDOM: [
      // ブラウザは style を読むときに色を rgb() に直すので、CSS の色を解釈して読む
      { style: "background-image", getAttrs: (value) => parseHighlightBackground(value, cssColorToHex) ?? false },
      // 貼り付けた文章の背景色は、高さ全体の背景色として受ける
      {
        style: "background-color",
        getAttrs: (value) => {
          const color = cssColorToHex(value);
          return color ? { color, height: "full" } : false;
        },
      },
    ],
    toDOM: (mark) =>
      styledSpan(`background-image: ${highlightBackground(String(mark.attrs.color), mark.attrs.height as HighlightHeight)}`),
  },
  color: {
    attrs: { color: {} },
    parseDOM: [
      {
        style: "color",
        getAttrs: (value) => {
          const color = cssColorToHex(value);
          return color ? { color } : false;
        },
      },
    ],
    toDOM: (mark) => styledSpan(`color: ${String(mark.attrs.color)}`),
  },
  em: {
    parseDOM: [{ tag: "em" }, { tag: "i" }, { style: "font-style=italic" }],
    toDOM: () => ["em", 0],
  },
  strong: {
    parseDOM: [
      { tag: "strong" },
      // Google ドキュメントは本文全体を <b style="font-weight:normal"> で包むので除く
      { tag: "b", getAttrs: (dom) => dom.style.fontWeight !== "normal" && null },
      { style: "font-weight", getAttrs: (value) => /^(bold(er)?|[5-9]\d{2,})$/.test(value) && null },
    ],
    toDOM: () => ["strong", 0],
  },
} satisfies Record<string, MarkSpec>;

type MarkName = keyof typeof markSpecs;

/** markSpecs から names のマークだけを、markSpecs の並び順（入れ子の順）で取り出す */
function pickMarks(names: readonly MarkName[]): Record<string, MarkSpec> {
  return Object.fromEntries(Object.entries(markSpecs).filter(([name]) => names.includes(name as MarkName)));
}

/** リッチテキストの形式。スキーマと、値との変換 */
export interface TextFormat {
  /** richText の format（文字列の props は "text"） */
  name: string;
  schema: Schema;
  /** 値を ProseMirror の文書にする。スキーマに無いタグ・属性はここで落ちる */
  parse(value: string): PmNode;
  /** ProseMirror の文書を値にする */
  serialize(doc: PmNode): string;
}

function htmlFormat(name: string, schema: Schema): TextFormat {
  return {
    name,
    schema,
    parse(value) {
      // 描画されない文書で解釈する（<img onerror> などを動かさない）
      const body = document.implementation.createHTMLDocument("").body;
      body.innerHTML = value;
      return PmDomParser.fromSchema(schema).parse(body);
    },
    serialize(doc) {
      // 空（段落を持つ形式では、空の段落 1 つだけ）なら ""
      const only = doc.childCount === 1 ? doc.firstChild! : null;
      if (doc.content.size === 0 || (only?.isTextblock && only.content.size === 0)) return "";
      const div = document.createElement("div");
      div.append(DOMSerializer.fromSchema(schema).serializeFragment(doc.content));
      return div.innerHTML;
    },
  };
}

export const htmlBlockFormat = htmlFormat(
  "html-block",
  new Schema({
    nodes: { doc: { content: "paragraph+" }, paragraph, text, hard_break: hardBreak },
    marks: markSpecs,
  }),
);

export const htmlInlineFormat = htmlFormat(
  "html-inline",
  new Schema({
    nodes: { doc: { content: "inline*" }, text, hard_break: hardBreak },
    marks: pickMarks(["highlight", "color", "em", "strong"]),
  }),
);

const plainTextSchema = new Schema({ nodes: { doc: { content: "text*" }, text: {} }, marks: {} });

export const plainTextFormat: TextFormat = {
  name: "text",
  schema: plainTextSchema,
  parse: (value) => plainTextSchema.node("doc", null, value ? [plainTextSchema.text(value)] : []),
  serialize: (doc) => doc.textContent,
};

/**
 * style を書いた span。ProseMirror の ["span", { style }] は style を CSSOM 経由で設定するので、
 * 色が rgb() に直されるなど正規形から崩れる（サニタイザに落とされる）。setAttribute でそのまま書く
 */
function styledSpan(style: string): { dom: HTMLElement; contentDOM: HTMLElement } {
  const span = document.createElement("span");
  span.setAttribute("style", style);
  return { dom: span, contentDOM: span };
}

let colorContext: CanvasRenderingContext2D | null | undefined;

/** CSS の色を "#rrggbb" にする。解釈できない色・完全に透明な色は null。半透明は透明度を捨てる */
export function cssColorToHex(value: string): string | null {
  const hex = normalizeHexColor(value);
  if (hex) return hex;
  colorContext ??= document.createElement("canvas").getContext("2d");
  if (!colorContext) return null;
  // 解釈できない色を代入しても fillStyle は変わらない。前の値を 2 通り試して見分ける
  colorContext.fillStyle = "#000000";
  colorContext.fillStyle = value;
  const a = String(colorContext.fillStyle);
  colorContext.fillStyle = "#ffffff";
  colorContext.fillStyle = value;
  if (a !== String(colorContext.fillStyle)) return null;
  if (a.startsWith("#")) return a;
  const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(a);
  if (!m || Number(m[4] ?? 1) === 0) return null;
  return `#${[m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, "0")).join("")}`;
}
