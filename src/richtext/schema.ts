import { DOMParser as PmDomParser, DOMSerializer, Schema, type MarkType, type Node as PmNode } from "prosemirror-model";
import {
  HIGHLIGHT_HEIGHTS,
  TEXT_SIZES,
  highlightBackground,
  normalizeHexColor,
  safeUrl,
  type HighlightHeight,
  type TextSize,
} from "../renderer/html";

// リッチテキストの形式 "html-block" の ProseMirror のスキーマと、値（HTML）との変換。
// 値は段落（p）の並びの HTML で、中に改行（br）・太字（strong）・斜体（em）・リンク（a href）と、
// span の style による文字の大きさ・色・背景色を持てる。tajushin/renderer の HTML_BLOCK と揃えている。
// 装飾は 1 つの span に 1 つずつ付け、style は renderer の正規形で書く（サニタイズしても変わらないように）

const SIZE_NAMES = Object.keys(TEXT_SIZES) as TextSize[];
const HEIGHT_NAMES = Object.keys(HIGHLIGHT_HEIGHTS) as HighlightHeight[];

export const htmlBlockSchema = new Schema({
  nodes: {
    doc: { content: "paragraph+" },
    paragraph: {
      content: "inline*",
      group: "block",
      parseDOM: [{ tag: "p" }],
      toDOM: () => ["p", 0],
    },
    text: { group: "inline" },
    hard_break: {
      inline: true,
      group: "inline",
      selectable: false,
      parseDOM: [{ tag: "br" }],
      toDOM: () => ["br"],
    },
  },
  // 並び順が入れ子の順になる。色はリンクの内側に置く（外側だとリンクの色に負ける）
  marks: {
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
            const size = SIZE_NAMES.find((name) => TEXT_SIZES[name] === value.trim());
            return size ? { size } : false;
          },
        },
      ],
      toDOM: (mark) => styledSpan(`font-size: ${TEXT_SIZES[mark.attrs.size as TextSize]}`),
    },
    highlight: {
      attrs: { color: {}, height: { default: "half" } },
      parseDOM: [
        { style: "background-image", getAttrs: (value) => parseGradient(value) ?? false },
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
  },
});

/**
 * style を書いた span。ProseMirror の ["span", { style }] は style を CSSOM 経由で設定するので、
 * 色が rgb() に直されるなど正規形から崩れる（サニタイザに落とされる）。setAttribute でそのまま書く
 */
function styledSpan(style: string): { dom: HTMLElement; contentDOM: HTMLElement } {
  const span = document.createElement("span");
  span.setAttribute("style", style);
  return { dom: span, contentDOM: span };
}

export const marks = htmlBlockSchema.marks as {
  link: MarkType;
  size: MarkType;
  highlight: MarkType;
  color: MarkType;
  em: MarkType;
  strong: MarkType;
};

/** 値（HTML）を ProseMirror の文書にする。スキーマに無いタグ・属性はここで落ちる */
export function parseHtmlBlock(value: string): PmNode {
  // 描画されない文書で解釈する（<img onerror> などを動かさない）
  const body = document.implementation.createHTMLDocument("").body;
  body.innerHTML = value;
  return PmDomParser.fromSchema(htmlBlockSchema).parse(body);
}

/** ProseMirror の文書を値（HTML）にする。空の段落 1 つだけなら "" */
export function serializeHtmlBlock(doc: PmNode): string {
  if (doc.childCount === 1 && doc.firstChild!.content.size === 0) return "";
  const div = document.createElement("div");
  div.append(DOMSerializer.fromSchema(htmlBlockSchema).serializeFragment(doc.content));
  return div.innerHTML;
}

/**
 * background-image の値から背景色を読む。ブラウザは style を読むときに色を rgb() に、
 * transparent を rgba(0, 0, 0, 0) に直すことがあるので、どちらの書き方も受ける
 */
function parseGradient(value: string): { color: string; height: HighlightHeight } | null {
  const m = /^linear-gradient\(\s*(?:transparent|rgba\(\s*0,\s*0,\s*0,\s*0\s*\))\s+([\d.]+)%\s*,\s*(.+?)\s+([\d.]+)%\s*\)$/.exec(
    value.trim(),
  );
  if (!m || m[1] !== m[3]) return null;
  const color = cssColorToHex(m[2]!);
  const at = Number(m[1]);
  // 決まった高さのうち、いちばん近いもの
  const height = HEIGHT_NAMES.reduce((best, name) =>
    Math.abs(HIGHLIGHT_HEIGHTS[name] - at) < Math.abs(HIGHLIGHT_HEIGHTS[best] - at) ? name : best,
  );
  return color ? { color, height } : null;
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
