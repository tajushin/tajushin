import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Registry, defineType, type RootSnapshot } from "../core/index";
import {
  HTML_BLOCK_FORMAT,
  HTML_INLINE_FORMAT,
  STANDARD_TEXT_FORMATS,
  checkTextCapabilities,
  classMark,
  colorMark,
  defineTextFormat,
  escapeHtml,
  highlightMark,
  identifiedByTag,
  italicMark,
  linkMark,
  markAttributes,
  oneOf,
  plainText,
  readMarkAttrs,
  sanitizeHtml,
  sanitizeText,
  sizeMark,
  strongMark,
  textFormatCss,
  underlineMark,
  type MarkAttrs,
  type TextFormat,
  type TextMark,
} from "./index";

/** マーク 1 つを、書き出す形の HTML にする（richtext の書き出しと同じ markAttributes を使う） */
function written(mark: TextMark, attrs: MarkAttrs, text: string, publish = true): string {
  const attributes = markAttributes(mark, attrs, publish)
    .map(([name, value]) => ` ${name}="${escapeHtml(value)}"`)
    .join("");
  return `<${mark.tag}${attributes}>${text}</${mark.tag}>`;
}

const trackedLink = linkMark({
  anchors: true,
  newTab: true,
  classes: { variant: ["credit"] },
  attributes: {
    "data-track": { label: "計測の名前", check: plainText },
    onclick: { label: "onclick", check: plainText, publishOnly: true, capabilities: ["script"] },
  },
});

const siteText = defineTextFormat({
  name: "site-text",
  structure: "inline",
  enter: "break",
  marks: [trackedLink, colorMark({ colors: [{ label: "茶", color: "#c49122" }], custom: false }), underlineMark(), italicMark(), strongMark()],
});

describe("defineTextFormat", () => {
  const span = (name: string, extra: Partial<TextMark> = {}): TextMark => ({
    name,
    label: name,
    tag: "span",
    classes: { [name]: [`x-${name}`] },
    control: { kind: "toggle" },
    ...extra,
  });
  const define = (marks: TextMark[], extra = {}) => () => defineTextFormat({ name: "t", structure: "paragraphs", marks, ...extra });

  it("宣言の誤りを例外にする", () => {
    expect(define([span("a"), span("a")])).toThrow("2 つ");
    expect(define([{ ...span("a"), tag: "p" }])).toThrow("構造が使う要素");
    expect(define([{ name: "a", label: "a", tag: "span", control: { kind: "toggle" } }])).toThrow("見分けられない");
    expect(define([span("a"), span("b", { classes: { b: ["x-a"] } })])).toThrow("同じ class の名前");
    expect(define([span("a", { styles: { color: () => null }, control: { kind: "choice", attr: "color", choices: [] } }), colorMark()])).toThrow(
      "同じ style のプロパティ",
    );
    expect(define([span("a", { styles: { display: () => null }, control: { kind: "choice", attr: "display", choices: [] } })])).toThrow("行が使う");
    expect(define([span("a", { attributes: { onclick: { check: plainText } } })])).toThrow("publishOnly");
    expect(define([span("a", { attributes: { onclick: { check: plainText, publishOnly: true } } })])).toThrow("script");
    expect(define([span("a", { classes: { a: ["x", "y"] } })])).toThrow("切り替えにできません");
    expect(define([{ name: "l", label: "l", tag: "a", control: { kind: "link", anchors: false, newTab: false } }])).toThrow("href");
    expect(define([{ ...colorMark(), classes: { role: ["x-accent"] } }])).toThrow("役割と同じ数");
    expect(define([], { structure: "dl", align: true })).toThrow("揃え");
    expect(define([], { enter: "break" })).toThrow("inline");
  });

  it("onclick は publishOnly と script の権限があれば宣言でき、編集用の許可リストには入らない", () => {
    expect(siteText.publishAllowList.tags.a).toContain("onclick");
    expect(siteText.allowList.tags.a).not.toContain("onclick");
  });

  it("要素だけで見分けられるのは、ほかのマークと要素が違い span でないもの", () => {
    expect(identifiedByTag(siteText, siteText.marks[0]!)).toBe(true);
    expect(identifiedByTag(siteText, siteText.marks[2]!)).toBe(false);
  });
});

describe("書き出す形と許可リスト", () => {
  it("標準のマークを書き出した値は、許可リストに通しても変わらない", () => {
    const [link, size, highlight, color, italic, strong] = HTML_BLOCK_FORMAT.marks as TextMark[];
    const html =
      "<p>" +
      written(link!, { href: "/x" }, written(color!, { role: "tajushin-color-accent", color: null }, "a")) +
      written(size!, { size: "tajushin-size-large" }, "b") +
      written(highlight!, { role: "tajushin-highlight-marker", height: "tajushin-highlight-half", "background-image": null }, "c") +
      written(highlight!, { role: null, height: null, "background-image": "linear-gradient(transparent 70%, #fff176 70%)" }, "d") +
      written(color!, { role: null, color: "#c2410c" }, "e") +
      written(italic!, { italic: "tajushin-italic" }, written(strong!, {}, "f")) +
      "</p>";
    expect(html).toContain('<span class="tajushin-color-accent">a</span>');
    expect(sanitizeText(html, HTML_BLOCK_FORMAT, "publish")).toBe(html);
  });

  it("サイトの形式の値も変わらない。編集モードでは onclick だけが落ちる", () => {
    const attrs = { href: "/news", target: "_blank", rel: "noopener noreferrer", "data-track": "top", onclick: "track('top')", variant: "credit" };
    const html = written(siteText.marks[0]!, attrs, written(siteText.marks[1]!, { role: null, color: "#c49122" }, "お知らせ"));
    expect(html).toBe(
      '<a href="/news" target="_blank" rel="noopener noreferrer" data-track="top" onclick="track(&#39;top&#39;)" class="credit">' +
        '<span style="color: #c49122">お知らせ</span></a>',
    );
    expect(sanitizeText(html, siteText, "publish")).toBe(html);
    expect(sanitizeText(html, siteText, "edit")).toBe(html.replace(' onclick="track(&#39;top&#39;)"', ""));
  });

  it("custom: false の色は、パレットの色だけを残す", () => {
    expect(sanitizeText('<span style="color: #000000">a</span>', siteText, "publish")).toBe("<span>a</span>");
  });

  it("宣言していない class・style・属性は落とす", () => {
    expect(sanitizeText('<span class="tajushin-size-large x" style="font-size: 2em">a</span>', HTML_INLINE_FORMAT, "publish")).toBe(
      "<span>a</span>",
    );
    expect(sanitizeText('<a href="/x" data-x="1" class="credit other">a</a>', siteText, "publish")).toBe('<a href="/x" class="credit">a</a>');
  });
});

describe("readMarkAttrs", () => {
  const color = HTML_BLOCK_FORMAT.marks[3]!;
  const attrsOf = (attributes: Record<string, string>, mark: TextMark = color, byTag = false) =>
    readMarkAttrs(mark, (name) => attributes[name] ?? null, byTag);

  it("class・style の書かれた文字列からマークの属性を読み、ほかのマークの span なら null", () => {
    expect(attrsOf({ class: "tajushin-color-muted" })).toEqual({ role: "tajushin-color-muted", color: null });
    expect(attrsOf({ style: "color: #DC2626" })).toEqual({ role: null, color: "#dc2626" });
    expect(attrsOf({ class: "tajushin-italic" })).toBeNull();
    expect(attrsOf({ style: "color: red" })).toBeNull();
  });

  it("必ず要る属性が無ければ、このマークではない", () => {
    expect(attrsOf({}, trackedLink, true)).toBeNull();
    expect(attrsOf({ href: "javascript:alert(1)" }, trackedLink, true)).toMatchObject({ href: "#" });
  });
});

describe("textFormatCss", () => {
  it("基本ブロックセットの CSS（shared/text-format.css）は、標準の形式の出力と同じ", () => {
    const file = readFileSync(new URL("../blocks/shared/text-format.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\/\s*/g, "");
    expect(file).toBe(textFormatCss(...STANDARD_TEXT_FORMATS));
  });

  it("同じ class に違う既定値を宣言した形式を渡すとエラー", () => {
    const other = defineTextFormat({ name: "other", structure: "inline", marks: [sizeMark({ steps: [{ name: "small", label: "小", size: "13px" }] })] });
    expect(() => textFormatCss(HTML_BLOCK_FORMAT, other)).toThrow("tajushin-size-small");
    expect(textFormatCss(other)).toContain("var(--tajushin-size-small, 13px)");
  });

  it("背景色の役割は色の変数を、高さは塗り方を受け持つ", () => {
    const css = textFormatCss(defineTextFormat({ name: "h", structure: "inline", marks: [highlightMark({ heights: ["half"] })] }));
    expect(css).toContain(".tajushin-highlight-marker {\n  --tajushin-highlight: var(--tajushin-highlight-marker, #fff176);");
    expect(css).toContain("linear-gradient(transparent 50%, var(--tajushin-highlight, transparent) 50%)");
    expect(css).not.toContain("tajushin-highlight-full");
  });
});

describe("classMark・oneOf", () => {
  it("候補の class を付け外しする選択にする", () => {
    const minutes = classMark({ name: "note", label: "注記", choices: [{ class: "minutes", label: "分" }] });
    const format = defineTextFormat({ name: "c", structure: "inline", marks: [minutes] });
    expect(sanitizeText('<span class="minutes">5</span>', format, "publish")).toBe('<span class="minutes">5</span>');
    expect(minutes.control).toMatchObject({ kind: "choice", attr: "note", choices: [{ value: null }, { value: "minutes" }] });
    expect(oneOf(["a"])(" a ")).toBe("a");
  });
});

describe("checkTextCapabilities", () => {
  const page = defineType({
    type: "t:page",
    version: 1,
    groups: [],
    props: {},
    slots: { main: { kind: "blocks", accept: { groups: ["block"] } } },
    editor: { label: "ページ" },
  });
  const lead = defineType({
    type: "t:lead",
    version: 1,
    groups: ["block"],
    props: { text: { kind: "richText", format: "site-text", label: "本文", default: "" } },
    slots: {},
    editor: { label: "リード" },
  });
  const registry = new Registry([page, lead]);
  const link = (onclick: string | null, track = "top") =>
    written(trackedLink, { href: "/x", "data-track": track, onclick }, "a");
  const root = (...texts: string[]): RootSnapshot => ({
    format: "tajushin/1",
    id: "home",
    kind: "page",
    revision: 1,
    node: {
      id: "root",
      type: "t:page",
      version: 1,
      props: {},
      slots: { main: texts.map((text, i) => ({ id: `n${i}`, type: "t:lead", version: 1, props: { text } })) },
    },
  });
  const check = (before: RootSnapshot | null, after: RootSnapshot, allowedCapabilities?: readonly string[]) =>
    checkTextCapabilities(before, after, { registry, formats: [siteText] satisfies TextFormat[], allowedCapabilities });

  it("許されていない属性が増えたら返す", () => {
    expect(check(root(link(null)), root(link("x()")), [])).toEqual([
      { node: "n0", prop: "text", format: "site-text", mark: "link", attribute: "onclick" },
    ]);
    expect(check(null, root(link("x()")), [])).toHaveLength(1);
  });

  it("前からあるものの複製・移動、消すこと、権限のある人の変更は許す", () => {
    expect(check(root(link("x()")), root(link("y()"), link("x()"), link("x()")), [])).toEqual([
      { node: "n0", prop: "text", format: "site-text", mark: "link", attribute: "onclick" },
    ]);
    expect(check(root(link("x()")), root(link("x()", "other"), link("x()")), [])).toEqual([]);
    expect(check(root(link("x()")), root("<span>a</span>"), [])).toEqual([]);
    expect(check(root(link(null)), root(link("x()")), ["script"])).toEqual([]);
    expect(check(root(link(null)), root(link("x()")))).toEqual([]);
  });

  it("必ず要る属性（href）が無い・空のリンクは、公開の出力でタグを外し、権限の要る属性（onclick）を残さない", () => {
    for (const a of ['<a onclick="alert(1)">x</a>', '<a href="" onclick="alert(1)">x</a>', '<a href="   " onclick="alert(1)">x</a>']) {
      expect(sanitizeText(a, siteText, "publish")).toBe("x");
      expect(sanitizeText(a, siteText, "edit")).toBe("x");
    }
    // 中のリンクだけを外しても、外のリンクの閉じタグは保つ
    expect(sanitizeText('<a href="/a">1<a onclick="y()">2</a>3</a>', siteText, "publish")).toBe('<a href="/a">123</a>');
    expect(check(root(link(null)), root('<a onclick="alert(1)">x</a>'), [])).toEqual([]);
  });

  it("マークと読めない要素に付いた、そのマークの権限の要る属性も返す（同じ要素を使うマークが、必ず要る属性を持たないとき）", () => {
    const span = (name: string, extra: Partial<TextMark>): TextMark => ({ name, label: name, tag: "span", control: { kind: "toggle" }, ...extra });
    const shared = defineTextFormat({
      name: "site-text",
      structure: "inline",
      marks: [
        span("tracked", {
          control: { kind: "choice", attr: "data-ref", choices: [] },
          attributes: {
            "data-ref": { check: plainText, required: true },
            onclick: { check: plainText, publishOnly: true, capabilities: ["script"] },
          },
        }),
        span("badge", { classes: { badge: ["hot"] } }),
      ],
    });
    // span はほかのマーク（badge）も使うので、data-ref が無くても span は残り、onclick も公開の出力に出る
    expect(sanitizeText('<span onclick="alert(1)">x</span>', shared, "publish")).toBe('<span onclick="alert(1)">x</span>');
    expect(
      checkTextCapabilities(root("x"), root('<span onclick="alert(1)">x</span>'), { registry, formats: [shared], allowedCapabilities: [] }),
    ).toEqual([{ node: "n0", prop: "text", format: "site-text", mark: "tracked", attribute: "onclick" }]);
  });

  it("マークだった要素から必ず要る属性を消しただけなら、残った権限の要らない属性を、増えたものと数えない", () => {
    const span = (name: string, extra: Partial<TextMark>): TextMark => ({ name, label: name, tag: "span", control: { kind: "toggle" }, ...extra });
    const shared = defineTextFormat({
      name: "site-text",
      structure: "inline",
      marks: [
        span("tracked", {
          control: { kind: "choice", attr: "data-ref", choices: [] },
          capabilities: ["track"],
          attributes: { "data-ref": { check: plainText, required: true }, "data-x": { check: plainText } },
        }),
        span("badge", { classes: { badge: ["hot"] } }),
      ],
    });
    const before = root('<span data-ref="1" data-x="v">x</span>');
    expect(checkTextCapabilities(before, root('<span data-x="v">x</span>'), { registry, formats: [shared], allowedCapabilities: [] })).toEqual([]);
  });

  it("揃えのある 1 行の形式では、行の span を、マークの必ず要る属性が無いことで外さない", () => {
    const lines = defineTextFormat({
      name: "site-line",
      structure: "inline",
      align: true,
      marks: [
        {
          name: "tracked",
          label: "計測",
          tag: "span",
          control: { kind: "choice", attr: "data-ref", choices: [] },
          attributes: { "data-ref": { check: plainText, required: true } },
        },
      ],
    });
    const out = sanitizeText('<span style="display: block; text-align: center">1</span><span style="display: block">2</span>', lines, "publish");
    expect(out.match(/<span style="[^"]*display: block/g)).toHaveLength(2);
    expect(out).toContain("text-align: center");
  });

  it("マークの権限は、マークごと（属性の値ごと）に比べる", () => {
    const restricted = defineTextFormat({
      name: "site-text",
      structure: "inline",
      marks: [classMark({ name: "badge", label: "札", choices: [{ class: "hot", label: "人気" }, { class: "new", label: "新着" }], capabilities: ["badge"] })],
    });
    const run = (before: string, after: string) =>
      checkTextCapabilities(root(before), root(after), { registry, formats: [restricted], allowedCapabilities: [] });
    expect(run('<span class="hot">a</span>', 'b<span class="hot">c</span>')).toEqual([]);
    expect(run('<span class="hot">a</span>', '<span class="new">c</span>')).toEqual([
      { node: "n0", prop: "text", format: "site-text", mark: "badge" },
    ]);
  });
});

it("標準の形式の名前", () => {
  expect(STANDARD_TEXT_FORMATS.map((f) => f.name)).toEqual(["html-block", "html-inline", "html-list", "html-dl"]);
  expect(sanitizeHtml("<em>a</em>", HTML_BLOCK_FORMAT.allowList)).toBe("a");
});
