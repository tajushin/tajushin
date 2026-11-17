import { describe, expect, it } from "vitest";
import { SafeHtml, html, rawHtml } from "./index";

describe("html`…`", () => {
  it("差し込んだ文字列をエスケープし、SafeHtml はそのまま差し込む", () => {
    const label = `<b>"A&B"</b>`;
    const out = html`<a title="${label}">${label}${rawHtml("<i>ok</i>")}</a>`;
    expect(out).toBeInstanceOf(SafeHtml);
    expect(String(out)).toBe(`<a title="&lt;b&gt;&quot;A&amp;B&quot;&lt;/b&gt;">&lt;b&gt;&quot;A&amp;B&quot;&lt;/b&gt;<i>ok</i></a>`);
  });

  it("入れ子の html`…` は二重にエスケープしない。配列はつなぎ、null・undefined・真偽値は何も出さない", () => {
    const items = ["a<", "b"].map((v) => html`<li>${v}</li>`);
    expect(String(html`<ul>${items}${null}${undefined}${false}${true}${0}</ul>`)).toBe("<ul><li>a&lt;</li><li>b</li>0</ul>");
  });
});
