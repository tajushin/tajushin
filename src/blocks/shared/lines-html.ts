import type { ColorProp, EnumProp, Json, NumberProp } from "../../core/index";
import { HTML_INLINE_FORMAT, html, type HtmlComponentArgs, type SafeHtml } from "../../renderer/index";
import { region, type Region } from "./component";
import { editable, richText, valid } from "./props";

// 区切り線と枠線の描き方で共通するもの

/** 線の props の種類（propSpecs に渡す） */
export const LINE_KINDS = { lineStyle: "enum", lineWidth: "number", lineColor: "color" } as const;

/** 線の種類・太さ・色を、CSS の変数（--tajushin-{name}-style・-width・-color）にする。値はどれも定義で検査したもの */
export function lineVars(
  name: "divider" | "frame",
  specs: { lineStyle: EnumProp; lineWidth: NumberProp; lineColor: ColorProp },
  props: Readonly<Record<string, Json>>,
): string[] {
  return [
    `--tajushin-${name}-style: ${valid(specs.lineStyle, props.lineStyle)}`,
    `--tajushin-${name}-width: ${valid(specs.lineWidth, props.lineWidth)}px`,
    `--tajushin-${name}-color: ${valid(specs.lineColor, props.lineColor)}`,
  ];
}

/**
 * 線に重ねる見出し。入れ物（tajushin-line-title）の中に、見出しの文字の要素を置く。
 * 線の上の位置は、CSS が最初の行の揃え（text-align）から決める（編集中に揃えを変えてもすぐ動く）。
 * 区画 title の base は見出しの文字の要素（編集時はその場で編集する要素）で、返した HTML が入れ物の中に入る。
 * 編集時は空でも出す（その場で書けるように）。公開時は見出しがあるときだけ出し、名前（aria-labelledby）に使う id を返す
 */
export function lineTitle(
  name: "divider" | "frame",
  args: HtmlComponentArgs,
  override: Region | undefined,
): { html: SafeHtml | null; id: string | null } {
  const { node, props, ctx } = args;
  const value = richText(props.title, HTML_INLINE_FORMAT, ctx);
  const box = (text: SafeHtml): SafeHtml =>
    html`<span class="tajushin-line-title tajushin-${name}__title">${region(override, args, text)}</span>`;
  if (ctx.mode === "edit") {
    return { html: box(html`<span class="tajushin-line-title__text"${editable(ctx, "title", "（見出しなし）")}>${value}</span>`), id: null };
  }
  if (!value) return { html: null, id: null };
  const id = `tajushin-${name}-title-${node.key}`;
  return { html: box(html`<span class="tajushin-line-title__text" id="${id}">${value}</span>`), id };
}
