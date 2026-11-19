import { describe, expect, it } from "vitest";
import { HTML_BLOCK, HTML_DL, HTML_INLINE, HTML_LIST, safeImageUrl, sanitizeHtml } from "./index";

const clean = (html: string) => sanitizeHtml(html, HTML_BLOCK);

describe("sanitizeHtml", () => {
  it("許したタグはそのまま通す", () => {
    const html = '<p>a<br><strong>b</strong><span class="tajushin-italic">c</span><a href="https://example.com/?x=1&amp;y=2">d</a></p>';
    expect(clean(html)).toBe(html);
  });

  it("許さないタグは外して中身を残し、script などは中身ごと捨てる", () => {
    expect(clean("<p><u class=x>a</u><b>b</b><em>c</em><i>d</i></p>")).toBe("<p>abcd</p>");
    expect(clean("<p>a<script>alert(1)</script>b<style>p{}</style></p>")).toBe("<p>ab</p>");
    expect(clean("<p>a<SCRIPT>alert(1)</SCRIPT >b</p>")).toBe("<p>ab</p>");
    expect(clean("<p>a<!-- c --></p><!DOCTYPE html>")).toBe("<p>a</p>");
  });

  it("許さない属性を落とし、URL は safeUrl に通す", () => {
    expect(clean('<p onclick="x()" class="y">a</p>')).toBe("<p>a</p>");
    expect(clean('<a href="javascript:alert(1)" onmouseover=x>a</a>')).toBe('<a href="#">a</a>');
    expect(clean('<a href="&#106;avascript:alert(1)">a</a>')).toBe('<a href="#">a</a>');
    expect(clean("<a href='java\tscript:alert(1)'>a</a>")).toBe('<a href="#">a</a>');
    expect(clean('<a href="/x" href="javascript:y">a</a>')).toBe('<a href="/x">a</a>');
    expect(clean('<a href="x&quot; onclick=&quot;y">a</a>')).toBe('<a href="x&quot; onclick=&quot;y">a</a>');
  });

  it("閉じ忘れを閉じ、対応しない閉じタグを捨てる", () => {
    expect(clean("<p><strong>a")).toBe("<p><strong>a</strong></p>");
    expect(clean("<p>a</span></p></strong>")).toBe("<p>a</p>");
    expect(clean("<p><strong>a</p>b")).toBe("<p><strong>a</strong></p>b");
    expect(clean("<p>a<p>b")).toBe("<p>a</p><p>b</p>");
  });

  it("テキストの < > と、文字参照でない & をエスケープする", () => {
    expect(clean("1 < 2 > 0 & 3 &amp; &#169; &copy;")).toBe("1 &lt; 2 &gt; 0 &amp; 3 &amp; &#169; &copy;");
    expect(clean('<p title="a>b">c</p>')).toBe("<p>c</p>");
    expect(clean('<a href="x>y')).toBe('&lt;a href="x&gt;y');
  });

  it("プレーンテキストはエスケープだけして通す", () => {
    expect(clean("改行\nを含む")).toBe("改行\nを含む");
  });
});

describe("sanitizeHtml の style", () => {
  it("許したプロパティだけを、正規形にして残す", () => {
    expect(clean('<span style="color:#FF0000">a</span>')).toBe('<span style="color: #ff0000">a</span>');
    expect(clean('<span style="color: #f00; position: fixed">a</span>')).toBe('<span style="color: #ff0000">a</span>');
    expect(clean('<span style="background-image: linear-gradient(transparent 50%, #FFEB3B 50%)">a</span>')).toBe(
      '<span style="background-image: linear-gradient(transparent 50%, #ffeb3b 50%)">a</span>',
    );
  });

  it("許さない値・プロパティは落とし、空になった style は属性ごと消す", () => {
    expect(clean('<span style="color: red">a</span>')).toBe("<span>a</span>");
    expect(clean('<span style="font-size: 1.25em">a</span>')).toBe("<span>a</span>");
    expect(clean('<span style="background-image: url(javascript:x)">a</span>')).toBe("<span>a</span>");
    expect(clean('<span style="background-image: linear-gradient(transparent 50%, #fff 60%)">a</span>')).toBe("<span>a</span>");
    expect(clean('<span style="color: #000; color: expression(x)">a</span>')).toBe('<span style="color: #000000">a</span>');
    expect(clean('<p style="color: #000">a</p>')).toBe("<p>a</p>");
  });

  it("html-inline は段落・リンク・文字の大きさを落とし、改行・重要・斜体・色・背景色を残す", () => {
    const inline = (html: string) => sanitizeHtml(html, HTML_INLINE);
    expect(inline('<p>a<br><a href="/x">b</a></p><p><span class="tajushin-size-large">c</span></p>')).toBe(
      "a<br>b<span>c</span>",
    );
    const kept =
      '<strong>a</strong><span class="tajushin-italic">b</span><span style="color: #dc2626">c</span>' +
      '<span class="tajushin-color-accent">d</span>' +
      '<span style="background-image: linear-gradient(transparent 70%, #fff176 70%)">e</span>' +
      '<span class="tajushin-highlight-marker tajushin-highlight-half">f</span>';
    expect(inline(kept)).toBe(kept);
  });
});

describe("safeImageUrl", () => {
  it("http(s)・相対・blob:・画像の data: を通し、それ以外は空文字にする", () => {
    expect(safeImageUrl("/media/a.png")).toBe("/media/a.png");
    expect(safeImageUrl("https://example.com/a.png")).toBe("https://example.com/a.png");
    expect(safeImageUrl("blob:http://localhost/1234")).toBe("blob:http://localhost/1234");
    expect(safeImageUrl("data:image/png;base64,AAAA")).toBe("data:image/png;base64,AAAA");
    expect(safeImageUrl("data:text/html,<script>")).toBe("");
    expect(safeImageUrl("java\tscript:alert(1)")).toBe("");
  });
});

describe("sanitizeHtml の行の揃え", () => {
  it("html-block は段落の text-align だけを残す（span の text-align・段落の色は落とす）", () => {
    expect(clean('<p style="text-align: CENTER">a</p><p style="text-align:right">b</p>')).toBe(
      '<p style="text-align: center">a</p><p style="text-align: right">b</p>',
    );
    expect(clean('<p style="text-align: justify; color: #000">a</p>')).toBe("<p>a</p>");
    expect(clean('<span style="text-align: center; color: #000">a</span>')).toBe('<span style="color: #000000">a</span>');
  });

  it("html-inline は行の span の display: block と text-align を残す", () => {
    const inline = (html: string) => sanitizeHtml(html, HTML_INLINE);
    const lines = '<span style="display: block">a</span><span style="display: block; text-align: right">b</span>';
    expect(inline(lines)).toBe(lines);
    expect(inline('<span style="display: flex; text-align: center">a</span>')).toBe('<span style="text-align: center">a</span>');
    expect(inline('<p style="text-align: center">a</p>')).toBe("a");
  });
});

describe("HTML_LIST", () => {
  const list = (html: string) => sanitizeHtml(html, HTML_LIST);

  it("項目と、項目の中の装飾・リンク・揃えを通す", () => {
    const html =
      '<li style="text-align: center">a<br><strong>b</strong><a href="/x">c</a>' +
      '<span class="tajushin-size-large">d</span><span style="color: #dc2626">e</span></li><li>f</li>';
    expect(list(html)).toBe(html);
  });

  it("ul・ol・p は外して中身を残し、閉じ忘れた項目は次の項目の前で閉じる", () => {
    expect(list("<ul><li>a<li>b</ul>")).toBe("<li>a</li><li>b</li>");
    expect(list("<ol><li><p>a</p></li></ol>")).toBe("<li>a</li>");
  });

  it("項目に揃え以外の style を残さない", () => {
    expect(list('<li style="color: #dc2626; text-align: right">a</li>')).toBe('<li style="text-align: right">a</li>');
  });
});

describe("HTML_DL", () => {
  const dl = (html: string) => sanitizeHtml(html, HTML_DL);

  it("組（div）と用語・説明、その中の装飾を通す", () => {
    const html = '<div><dt><strong>a</strong></dt><dd>b<br><a href="/x">c</a></dd><dd><span style="color: #dc2626">d</span></dd></div><div><dt>e</dt></div>';
    expect(dl(html)).toBe(html);
  });

  it("dl は外し、閉じ忘れた用語・説明は次の同じ要素の前で閉じる", () => {
    expect(dl("<dl><div><dt>a<dd>b<dd>c</div></dl>")).toBe("<div><dt>a</dt><dd>b</dd><dd>c</dd></div>");
  });
});

describe("sanitizeHtml の class と属性の値", () => {
  const allow = {
    tags: { span: ["class"], a: ["href", "target", "class"], b: ["class"] },
    classes: { span: ["x", "y"] },
    attributes: { a: { target: (v: string) => (v === "_blank" ? v : null), href: (v: string) => (v.startsWith("/") ? v : null) } },
  };

  it("classes のタグは、許した名前だけを残す（全部落ちたら属性ごと消す）", () => {
    expect(sanitizeHtml('<span class="x z  y x">a</span>', allow)).toBe('<span class="x y">a</span>');
    expect(sanitizeHtml('<span class="z">a</span>', allow)).toBe("<span>a</span>");
  });

  it("classes に無いタグは、今までどおり class の値を見ない", () => {
    expect(sanitizeHtml('<b class="anything">a</b>', allow)).toBe('<b class="anything">a</b>');
  });

  it("attributes の検査に通らない値は落とす。href は検査の前に safeUrl を通す", () => {
    expect(sanitizeHtml('<a href="/x" target="_blank">a</a>', allow)).toBe('<a href="/x" target="_blank">a</a>');
    expect(sanitizeHtml('<a href="https://e.com" target="_top">a</a>', allow)).toBe("<a>a</a>");
    expect(sanitizeHtml('<a href="javascript:x">a</a>', allow)).toBe("<a>a</a>");
  });
});
