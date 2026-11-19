import {
  DOMParser as PmDomParser,
  DOMSerializer,
  Fragment,
  Schema,
  type Attrs,
  type MarkSpec,
  type NodeSpec,
  type Node as PmNode,
  type ParseRule,
} from "prosemirror-model";
import type { Command } from "prosemirror-state";
import { highlightBackground, normalizeHexColor, parseHighlightBackground, parseTextAlign, type TextAlign } from "../renderer/html";
import { identifiedByTag, markAttributes, readMarkAttrs, toggleAttrs, type MarkAttrs, type TextFormat, type TextMark } from "../renderer/text-format";
import { alignAttr, dlBackspace, dlEnter } from "./commands";

// 形式の宣言（tajushin/renderer の defineTextFormat）から、ProseMirror のスキーマと、値との変換を作る。
//   構造（structure）… inline は改行で区切った行（line）の並び、paragraphs は段落（p）、list は項目（li）、
//                      dl は用語（dt）と説明（dd）の組（div）。align なら行・段落・項目ごとに揃えを持つ
//   装飾（marks）   … 宣言した要素・属性・style・class から、読み込みの規則と書き出しを作る（readMarkAttrs・markAttributes）。
//                      編集中の表示には、公開でだけ出す属性（onclick など）を出さない。値とコピーには書き出す
//   text            … 装飾の無い文字列（string の inline: true）。値は HTML ではなく文字列そのもの

/** 編集に使う形式。宣言から作ったスキーマと、値との変換 */
export interface EditorFormat {
  /** richText の format（文字列の props は "text"） */
  name: string;
  /** 形式の宣言。装飾の無い文字列は null */
  declaration: TextFormat | null;
  schema: Schema;
  /** Enter で段落を分けるか（split）、編集を終えるか（exit）。形式に固有の動き（説明リスト）は Command で渡す */
  enter: "split" | "exit" | Command;
  /** Shift+Enter で段落の中で改行するか（break）、行を分けるか（split）、編集を終えるか（exit） */
  shiftEnter: "break" | "split" | "exit";
  /** 値を ProseMirror の文書にする。宣言に無いタグ・属性はここで落ちる */
  parse(value: string): PmNode;
  /** ProseMirror の文書を値にする */
  serialize(doc: PmNode): string;
  /** コピーするときの書き出し（値と同じ形。公開でだけ出す属性も書く）。装飾の無い文字列は無い */
  clipboard?: DOMSerializer;
  /** 形式に固有の Backspace（説明リスト）。false を返したら既定の動き */
  backspace?: Command;
  /** 空のノードに出す案内（ノードの型の名前 → 文言）。省くと、文書全体が空のときだけ案内を出す */
  placeholders?: Readonly<Record<string, string>>;
  /** 空のときに出す案内（形式の宣言の placeholder） */
  placeholder: string;
}

const compiled = new WeakMap<TextFormat, EditorFormat>();

/** 形式の宣言から、編集に使う形式を作る（同じ宣言には同じものを返す） */
export function editorFormatOf(format: TextFormat): EditorFormat {
  let out = compiled.get(format);
  if (!out) {
    out = compile(format);
    compiled.set(format, out);
  }
  return out;
}

// ── 構造 ──

function alignOf(dom: HTMLElement): TextAlign | null {
  return alignAttr(parseTextAlign(dom.style.textAlign));
}

function alignStyle(align: TextAlign | null): string {
  return align ? `text-align: ${align}` : "";
}

const text: NodeSpec = { group: "inline" };
const hardBreak: NodeSpec = {
  inline: true,
  group: "inline",
  selectable: false,
  parseDOM: [{ tag: "br" }],
  toDOM: () => ["br"],
};

/** 行の揃え（text-align）を持てる、段落と同じ中身の要素（段落・項目） */
function blockSpec(tag: "p" | "li", align: boolean, extra: Partial<NodeSpec> = {}): NodeSpec {
  if (!align) return { content: "inline*", ...extra, parseDOM: [{ tag }], toDOM: () => [tag, 0] };
  return {
    content: "inline*",
    ...extra,
    attrs: { align: { default: null } },
    parseDOM: [{ tag, getAttrs: (dom) => ({ align: alignOf(dom) }) }],
    toDOM: (node) => (node.attrs.align ? styled(tag, alignStyle(node.attrs.align as TextAlign)) : [tag, 0]),
  };
}

/** inline の 1 行。値では、揃えた行があるときだけ <span style="display: block; …"> で表す */
function lineSpec(align: boolean): NodeSpec {
  return {
    content: "inline*",
    ...(align ? { attrs: { align: { default: null } } } : {}),
    parseDOM: [
      {
        tag: "span",
        priority: 60, // 装飾の span（マーク）より先に見る
        getAttrs: (dom) => (dom.style.display === "block" ? (align ? { align: alignOf(dom) } : {}) : false),
      },
    ],
    toDOM: (node) => styled("span", lineStyle((node.attrs.align as TextAlign | null | undefined) ?? null)),
  };
}

function lineStyle(align: TextAlign | null): string {
  return ["display: block", alignStyle(align)].filter(Boolean).join("; ");
}

function nodesOf(format: TextFormat): Record<string, NodeSpec> {
  switch (format.structure) {
    case "paragraphs":
      return { doc: { content: "paragraph+" }, paragraph: blockSpec("p", format.align, { group: "block" }), text, hard_break: hardBreak };
    case "list":
      return { doc: { content: "list_item+" }, list_item: blockSpec("li", format.align), text, hard_break: hardBreak };
    case "dl":
      return {
        doc: { content: "group+" },
        group: { content: "term description*", parseDOM: [{ tag: "div" }], toDOM: () => ["div", 0] },
        term: { content: "inline*", parseDOM: [{ tag: "dt" }], toDOM: () => ["dt", 0] },
        description: { content: "inline*", parseDOM: [{ tag: "dd" }], toDOM: () => ["dd", 0] },
        text,
        hard_break: hardBreak,
      };
    case "inline":
      return { doc: { content: "line+" }, line: lineSpec(format.align), text };
  }
}

// ── 装飾 ──

/** マークの属性の名前（属性・style のプロパティ・class の組） */
function attrNames(mark: TextMark): string[] {
  return [...Object.keys(mark.attributes ?? {}), ...Object.keys(mark.classes ?? {}), ...Object.keys(mark.styles ?? {})];
}

function markSpecOf(format: TextFormat, mark: TextMark): MarkSpec {
  const byTag = identifiedByTag(format, mark);
  const parseDOM: ParseRule[] = [
    // 書かれた属性・class・style（文字列のまま）を宣言の検査に通して読む。1 つの要素に複数のマークがあっても全部読む
    { tag: mark.tag, consuming: false, getAttrs: (dom) => readMarkAttrs(mark, (name) => dom.getAttribute(name), byTag) ?? false },
    ...pasteRules(mark),
  ];
  return {
    attrs: Object.fromEntries(attrNames(mark).map((name) => [name, { default: null }])),
    // リンクは、端で打った文字に広げない
    inclusive: mark.control.kind !== "link",
    parseDOM,
    // 編集中の表示。公開でだけ出す属性は出さない
    toDOM: (m) => element(mark.tag, markAttributes(mark, m.attrs as MarkAttrs, false)),
    textMark: mark,
  } as MarkSpec;
}

/**
 * 標準のマークの、貼り付けで来る形の読み方。読むだけで、許可リストには入らない（書き出すときは宣言の形にする）。
 * ブラウザが読み直した style（色が rgb() など）を読むので、色は CSS の色として解釈する
 */
function pasteRules(mark: TextMark): ParseRule[] {
  /** 切り替えのマーク（斜体・下線）は、候補が 1 つの class を付けたもの */
  const attrs = toggleAttrs(mark);
  const later = { priority: 40, consuming: false } as const;
  /** style 1 つだけを持つ属性（色・背景色。役割の class などは付けない） */
  const styled = (property: string, value: string | null): Attrs | false => {
    const check = mark.styles?.[property];
    const checked = value !== null && check ? check(value) : null;
    return checked ? { ...Object.fromEntries(attrNames(mark).map((name) => [name, null])), [property]: checked } : false;
  };
  switch (mark.standard) {
    case "strong":
      return [
        // Google ドキュメントは本文全体を <b style="font-weight:normal"> で包むので除く
        { ...later, tag: "b", getAttrs: (dom) => dom.style.fontWeight !== "normal" && null },
        { ...later, style: "font-weight", getAttrs: (value) => /^(bold(er)?|[5-9]\d{2,})$/.test(value) && null },
      ];
    case "italic":
      return [
        { ...later, tag: "i", attrs },
        { ...later, tag: "em", attrs },
        { ...later, style: "font-style=italic", attrs },
      ];
    case "underline":
      return [
        { ...later, tag: "u", attrs },
        { ...later, style: "text-decoration", getAttrs: (value) => (/underline/.test(value) ? attrs : false) },
        { ...later, style: "text-decoration-line", getAttrs: (value) => (/underline/.test(value) ? attrs : false) },
      ];
    case "color":
      return [{ ...later, style: "color", getAttrs: (value) => styled("color", cssColorToHex(value)) }];
    case "highlight":
      return [
        {
          ...later,
          style: "background-image",
          getAttrs: (value) => {
            const bg = parseHighlightBackground(value, cssColorToHex);
            return styled("background-image", bg && highlightBackground(bg.color, bg.height));
          },
        },
        // 貼り付けた文章の背景色は、高さ全体の背景色として受ける
        {
          ...later,
          style: "background-color",
          getAttrs: (value) => {
            const color = cssColorToHex(value);
            return styled("background-image", color && highlightBackground(color, "full"));
          },
        },
      ];
    default:
      return [];
  }
}

/** 属性を setAttribute でそのまま書いた要素（ProseMirror の ["span", { style }] は CSSOM 経由で書き、色が rgb() に直る） */
function element(tag: string, attributes: [string, string][]): { dom: HTMLElement; contentDOM: HTMLElement } {
  const el = document.createElement(tag);
  for (const [name, value] of attributes) el.setAttribute(name, value);
  return { dom: el, contentDOM: el };
}

function styled(tag: string, style: string): { dom: HTMLElement; contentDOM: HTMLElement } {
  return element(tag, style ? [["style", style]] : []);
}

// ── 値との変換 ──

/** 空（空の段落・行 1 つだけ）か */
function isEmptyDoc(doc: PmNode): boolean {
  const only = doc.childCount === 1 ? doc.firstChild! : null;
  return doc.content.size === 0 || (only?.isTextblock === true && only.content.size === 0);
}

/** 描画されない文書の body に値を入れる（<img onerror> などを動かさない） */
function parseBody(value: string): HTMLElement {
  const body = document.implementation.createHTMLDocument("").body;
  body.innerHTML = value;
  return body;
}

function serializeHtml(serializer: DOMSerializer, content: Fragment): string {
  const div = document.createElement("div");
  div.append(serializer.serializeFragment(content));
  return div.innerHTML;
}

function compile(format: TextFormat): EditorFormat {
  const schema = new Schema({
    nodes: nodesOf(format),
    marks: Object.fromEntries(format.marks.map((mark) => [mark.name, markSpecOf(format, mark)])),
  });
  // 値とコピーの書き出しは、公開でだけ出す属性も書く
  const serializer = new DOMSerializer(
    DOMSerializer.nodesFromSchema(schema),
    Object.fromEntries(
      format.marks.map((mark) => [mark.name, (m: { attrs: Attrs }) => element(mark.tag, markAttributes(mark, m.attrs as MarkAttrs, true))]),
    ),
  );
  const parser = PmDomParser.fromSchema(schema);
  const base = {
    name: format.name,
    declaration: format,
    schema,
    clipboard: serializer,
    placeholder: format.placeholder ?? "",
  };
  switch (format.structure) {
    case "paragraphs":
    case "list":
      return {
        ...base,
        enter: "split",
        shiftEnter: "break",
        parse: (value) => parser.parse(parseBody(value)),
        serialize: (doc) => (isEmptyDoc(doc) ? "" : serializeHtml(serializer, doc.content)),
      };
    case "dl":
      return {
        ...base,
        // Enter・Backspace は用語と説明で動きが違う（決まらないときは既定の動き）
        enter: dlEnter,
        shiftEnter: "break",
        backspace: dlBackspace,
        placeholders: { term: "用語", description: "説明" },
        parse: (value) => parser.parse(parseBody(value)),
        serialize(doc) {
          // 用語が空の組は入れない（説明が書いてあっても消す）
          const groups: PmNode[] = [];
          doc.forEach((group) => {
            if (group.firstChild && group.firstChild.content.size > 0) groups.push(group);
          });
          return groups.length === 0 ? "" : serializeHtml(serializer, Fragment.from(groups));
        },
      };
    case "inline":
      return {
        ...base,
        enter: format.enter === "break" ? "split" : "exit",
        shiftEnter: "split",
        parse: (value) => parser.parse(toLines(parseBody(value))),
        serialize(doc) {
          if (isEmptyDoc(doc)) return "";
          const lines: { align: TextAlign | null; html: string }[] = [];
          doc.forEach((node) =>
            lines.push({ align: (node.attrs.align as TextAlign | null | undefined) ?? null, html: serializeHtml(serializer, node.content) }),
          );
          // どの行も左詰めなら、行を <br> でつなぐ
          if (lines.every((l) => !l.align)) return lines.map((l) => l.html).join("<br>");
          // 空の行は中身が無いと高さが無くなるので <br> を入れる（読むときは 1 つの空の行に戻る）
          return lines.map((l) => `<span style="${lineStyle(l.align)}">${l.html || "<br>"}</span>`).join("");
        },
      };
  }
}

/**
 * inline の値を、行ごとの <span style="display: block"> の並びにする。
 * 行で包んでいない部分は <br> で区切って行にする（重要の中などの入れ子の <br> でも区切る）
 */
function toLines(body: HTMLElement): HTMLElement {
  const doc = body.ownerDocument;
  const out = doc.createElement("div");
  /** line: 行の span（その style ごと写す）。null なら新しく作る */
  const addLines = (from: globalThis.Node, line: HTMLElement | null): void => {
    const segments = splitAtBreaks(from);
    // 末尾の <br> は、ブラウザでは行を増やさない
    if (segments.length > 1 && segments.at(-1)!.length === 0) segments.pop();
    for (const segment of segments) {
      const span = line ? (line.cloneNode(false) as HTMLElement) : doc.createElement("span");
      if (!line) span.setAttribute("style", lineStyle(null));
      span.append(...segment);
      out.append(span);
    }
  };
  let loose = doc.createElement("div");
  const flush = (): void => {
    // 行の間の空白（改行やインデント）だけなら行にしない
    if (loose.textContent!.trim() || loose.querySelector("*")) addLines(loose, null);
    loose = doc.createElement("div");
  };
  for (const child of [...body.childNodes]) {
    if (isLineElement(child)) {
      flush();
      addLines(child, child);
    } else {
      loose.append(child);
    }
  }
  flush();
  return out;
}

function isLineElement(node: globalThis.Node): node is HTMLElement {
  return node.nodeName === "SPAN" && (node as HTMLElement).style.display === "block";
}

/** parent の中身を <br> で区切る。入れ子の要素の中の <br> では、その要素を区切りの両側に分ける */
function splitAtBreaks(parent: globalThis.Node): globalThis.Node[][] {
  const segments: globalThis.Node[][] = [[]];
  for (const child of [...parent.childNodes]) {
    if (child.nodeName === "BR") {
      segments.push([]);
    } else if (child.nodeType === 1 && (child as Element).querySelector("br")) {
      splitAtBreaks(child).forEach((inner, i) => {
        if (i > 0) segments.push([]);
        const part = child.cloneNode(false) as Element;
        part.append(...inner);
        segments.at(-1)!.push(part);
      });
    } else {
      segments.at(-1)!.push(child);
    }
  }
  return segments;
}

// ── 装飾の無い文字列 ──

const plainTextSchema = new Schema({ nodes: { doc: { content: "text*" }, text: {} }, marks: {} });

export const plainTextFormat: EditorFormat = {
  name: "text",
  declaration: null,
  schema: plainTextSchema,
  enter: "exit",
  shiftEnter: "exit",
  placeholder: "文字を入力",
  parse: (value) => plainTextSchema.node("doc", null, value ? [plainTextSchema.text(value)] : []),
  serialize: (doc) => doc.textContent,
};

// ── 色 ──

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
