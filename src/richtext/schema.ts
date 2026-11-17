import {
  DOMParser as PmDomParser,
  DOMSerializer,
  Fragment,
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
  parseTextAlign,
  parseTextSize,
  safeUrl,
  type HighlightHeight,
  type TextAlign,
  type TextSize,
} from "../renderer/html";

// リッチテキストの形式ごとの ProseMirror のスキーマと、値との変換。装飾のマークは形式の間で共有する。
//   html-block  … 段落（p）の並び。段落ごとに行の揃え（p の text-align）を持つ。改行（br）・太字（strong）・
//                  斜体（em）・リンク（a href）と、span の style による文字の大きさ・色・背景色を持てる。
//                  tajushin/renderer の HTML_BLOCK と揃える
//   html-inline … 段落を持たない 1 つの文。改行・太字・斜体・色・背景色を持てる（見出しなど）。HTML_INLINE と揃える。
//                  編集中は改行で区切った 1 行ずつを行（line）のノードにし、行ごとに揃えを持つ。値では、どの行も
//                  左詰めなら行を <br> でつなぎ、揃えた行があれば各行を <span style="display: block; …"> で包む
//   html-list   … リストの項目（li）の並び。項目の中は html-block の段落と同じ装飾を持ち、項目ごとに揃えを持つ。
//                  値は項目だけで、ul・ol は Renderer が包む。HTML_LIST と揃える
//   html-dl     … 説明リストの組（div）の並び。組は用語（dt）1 つと説明（dd）0 個以上。用語・説明の中は
//                  html-block の段落と同じ装飾を持つ（揃えは無い）。値は組だけで、dl は Renderer が包む。
//                  用語が空の組は値に入れない（編集を終えて描き直すと消える）。HTML_DL と揃える
//   text        … 装飾の無い文字列（ボタンのラベルなど）。値は HTML ではなく文字列そのもの
// 装飾は 1 つの span に 1 つずつ付け、style は renderer の正規形で書く（サニタイズしても変わらないように）

/** 行の揃え（段落・行のノードの attrs.align）。左詰めは既定なので null で持つ */
const alignAttrs = { align: { default: null as TextAlign | null } };

/** 揃えを attrs.align の値にする（左詰めは既定なので null） */
export function alignAttr(align: TextAlign | null): TextAlign | null {
  return align === "left" ? null : align;
}

function alignOf(dom: HTMLElement): TextAlign | null {
  return alignAttr(parseTextAlign(dom.style.textAlign));
}

function alignStyle(align: TextAlign | null): string {
  return align ? `text-align: ${align}` : "";
}

const paragraph: NodeSpec = {
  content: "inline*",
  group: "block",
  attrs: alignAttrs,
  parseDOM: [{ tag: "p", getAttrs: (dom) => ({ align: alignOf(dom) }) }],
  toDOM: (node) => (node.attrs.align ? styled("p", alignStyle(node.attrs.align as TextAlign)) : ["p", 0]),
};

/** html-list の項目。中身は段落と同じ */
const listItem: NodeSpec = {
  content: "inline*",
  attrs: alignAttrs,
  parseDOM: [{ tag: "li", getAttrs: (dom) => ({ align: alignOf(dom) }) }],
  toDOM: (node) => (node.attrs.align ? styled("li", alignStyle(node.attrs.align as TextAlign)) : ["li", 0]),
};

/** html-inline の 1 行。値では、揃えた行があるときだけ <span style="display: block; …"> で表す */
const line: NodeSpec = {
  content: "inline*",
  attrs: alignAttrs,
  parseDOM: [
    {
      tag: "span",
      priority: 60, // 色などの span（マーク）より先に見る
      getAttrs: (dom) => (dom.style.display === "block" ? { align: alignOf(dom) } : false),
    },
  ],
  toDOM: (node) => styled("span", lineStyle(node.attrs.align as TextAlign | null)),
};

function lineStyle(align: TextAlign | null): string {
  return ["display: block", alignStyle(align)].filter(Boolean).join("; ");
}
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
    toDOM: (mark) => styled("span", `font-size: ${TEXT_SIZES[mark.attrs.size as TextSize]}`),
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
      styled("span", `background-image: ${highlightBackground(String(mark.attrs.color), mark.attrs.height as HighlightHeight)}`),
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
    toDOM: (mark) => styled("span", `color: ${String(mark.attrs.color)}`),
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
  /** Enter で段落を分けるか（split）、編集を終えるか（exit） */
  enter: "split" | "exit";
  /** Shift+Enter で段落の中で改行するか（break）、行を分けるか（split）、編集を終えるか（exit） */
  shiftEnter: "break" | "split" | "exit";
  /** 値を ProseMirror の文書にする。スキーマに無いタグ・属性はここで落ちる */
  parse(value: string): PmNode;
  /** ProseMirror の文書を値にする */
  serialize(doc: PmNode): string;
  /** 空のノードに出す案内（ノードの型の名前 → 文言）。省くと、文書全体が空のときだけ案内を出す */
  placeholders?: Readonly<Record<string, string>>;
}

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

function serializeHtml(schema: Schema, content: PmNode["content"]): string {
  const div = document.createElement("div");
  div.append(DOMSerializer.fromSchema(schema).serializeFragment(content));
  return div.innerHTML;
}

const htmlBlockSchema = new Schema({
  nodes: { doc: { content: "paragraph+" }, paragraph, text, hard_break: hardBreak },
  marks: markSpecs,
});

export const htmlBlockFormat: TextFormat = {
  name: "html-block",
  schema: htmlBlockSchema,
  enter: "split",
  shiftEnter: "break",
  parse: (value) => PmDomParser.fromSchema(htmlBlockSchema).parse(parseBody(value)),
  serialize: (doc) => (isEmptyDoc(doc) ? "" : serializeHtml(htmlBlockSchema, doc.content)),
};

const htmlListSchema = new Schema({
  nodes: { doc: { content: "list_item+" }, list_item: listItem, text, hard_break: hardBreak },
  marks: markSpecs,
});

export const htmlListFormat: TextFormat = {
  name: "html-list",
  schema: htmlListSchema,
  enter: "split",
  shiftEnter: "break",
  parse: (value) => PmDomParser.fromSchema(htmlListSchema).parse(parseBody(value)),
  serialize: (doc) => (isEmptyDoc(doc) ? "" : serializeHtml(htmlListSchema, doc.content)),
};

const htmlDlSchema = new Schema({
  nodes: {
    doc: { content: "group+" },
    group: { content: "term description*", parseDOM: [{ tag: "div" }], toDOM: () => ["div", 0] },
    term: { content: "inline*", parseDOM: [{ tag: "dt" }], toDOM: () => ["dt", 0] },
    description: { content: "inline*", parseDOM: [{ tag: "dd" }], toDOM: () => ["dd", 0] },
    text,
    hard_break: hardBreak,
  },
  marks: markSpecs,
});

export const htmlDlFormat: TextFormat = {
  name: "html-dl",
  schema: htmlDlSchema,
  // Enter・Backspace は用語と説明で動きが違うので、keymap（commands.ts の dlEnter・dlBackspace）で受け持つ
  enter: "split",
  shiftEnter: "break",
  placeholders: { term: "用語", description: "説明" },
  parse: (value) => PmDomParser.fromSchema(htmlDlSchema).parse(parseBody(value)),
  serialize(doc) {
    // 用語が空の組は入れない（説明が書いてあっても消す）
    const groups: PmNode[] = [];
    doc.forEach((group) => {
      if (group.firstChild && group.firstChild.content.size > 0) groups.push(group);
    });
    return groups.length === 0 ? "" : serializeHtml(htmlDlSchema, Fragment.from(groups));
  },
};

const htmlInlineSchema = new Schema({
  nodes: { doc: { content: "line+" }, line, text },
  marks: pickMarks(["highlight", "color", "em", "strong"]),
});

export const htmlInlineFormat: TextFormat = {
  name: "html-inline",
  schema: htmlInlineSchema,
  enter: "exit",
  shiftEnter: "split",
  parse: (value) => PmDomParser.fromSchema(htmlInlineSchema).parse(toLines(parseBody(value))),
  serialize(doc) {
    if (isEmptyDoc(doc)) return "";
    const lines: { align: TextAlign | null; html: string }[] = [];
    doc.forEach((node) =>
      lines.push({ align: node.attrs.align as TextAlign | null, html: serializeHtml(htmlInlineSchema, node.content) }),
    );
    // どの行も左詰めなら、これまでどおり行を <br> でつなぐ
    if (lines.every((l) => !l.align)) return lines.map((l) => l.html).join("<br>");
    // 空の行は中身が無いと高さが無くなるので <br> を入れる（読むときは 1 つの空の行に戻る）
    return lines.map((l) => `<span style="${lineStyle(l.align)}">${l.html || "<br>"}</span>`).join("");
  },
};

/**
 * html-inline の値を、行ごとの <span style="display: block"> の並びにする。
 * 行で包んでいない部分は <br> で区切って行にする（太字の中などの入れ子の <br> でも区切る）
 */
function toLines(body: HTMLElement): HTMLElement {
  const doc = body.ownerDocument;
  const out = doc.createElement("div");
  /** line: 行の span（その style ごと写す。色なども付いていれば、行の中身のマークとして読まれる）。null なら新しく作る */
  const addLines = (from: Node, line: HTMLElement | null): void => {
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

function isLineElement(node: Node): node is HTMLElement {
  return node.nodeName === "SPAN" && (node as HTMLElement).style.display === "block";
}

/** parent の中身を <br> で区切る。入れ子の要素の中の <br> では、その要素を区切りの両側に分ける */
function splitAtBreaks(parent: Node): Node[][] {
  const segments: Node[][] = [[]];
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

const plainTextSchema = new Schema({ nodes: { doc: { content: "text*" }, text: {} }, marks: {} });

export const plainTextFormat: TextFormat = {
  name: "text",
  schema: plainTextSchema,
  enter: "exit",
  shiftEnter: "exit",
  parse: (value) => plainTextSchema.node("doc", null, value ? [plainTextSchema.text(value)] : []),
  serialize: (doc) => doc.textContent,
};

/**
 * style を書いた要素。ProseMirror の ["span", { style }] は style を CSSOM 経由で設定するので、
 * 色が rgb() に直されるなど正規形から崩れる（サニタイザに落とされる）。setAttribute でそのまま書く
 */
function styled(tag: string, style: string): { dom: HTMLElement; contentDOM: HTMLElement } {
  const el = document.createElement(tag);
  el.setAttribute("style", style);
  return { dom: el, contentDOM: el };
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
