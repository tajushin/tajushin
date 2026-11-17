import { checkPropValue, type Definition, type Json, type PropSpec } from "../../core/index";
import {
  editableProp,
  html,
  propString,
  rawHtml,
  sanitizeHtml,
  type HtmlAllowList,
  type RenderContext,
  type SafeHtml,
} from "../../renderer/index";

// 基本ブロックの描き方が props を読むときの補助

type Kind = PropSpec["kind"];
type SpecOf<K extends Kind> = Extract<PropSpec, { kind: K }>;

/**
 * 描き方が使う props の定義を、Definition から取り出す。無い・種類が違うときは例外を投げる
 * （派生のブロックで props の種類を変えたときに、描く前に気付けるように）。
 * 値の検査（valid）には、基本のブロックではなく、描く型そのものの定義（派生なら派生の範囲・選択肢）を使う
 */
export function propSpec<K extends Kind>(def: Definition, key: string, kind: K): SpecOf<K> {
  const spec = def.props[key];
  if (spec?.kind !== kind) throw new Error(`${def.type}: 描き方が使う props "${key}"（${kind}）がありません`);
  return spec as SpecOf<K>;
}

/** propSpec をまとめて行う */
export function propSpecs<const K extends Readonly<Record<string, Kind>>>(def: Definition, kinds: K): { [P in keyof K]: SpecOf<K[P]> } {
  const specs: Record<string, PropSpec> = {};
  for (const [key, kind] of Object.entries(kinds)) specs[key] = propSpec(def, key, kind);
  return specs as { [P in keyof K]: SpecOf<K[P]> };
}

/** 値が props の定義（範囲・選択肢）に合えばその値、合わなければ既定値 */
export function valid<S extends PropSpec>(spec: S, value: Json | undefined): Widen<S["default"]> {
  return (value !== undefined && checkPropValue(spec, value) === null ? value : spec.default) as Widen<S["default"]>;
}

/** 既定値のリテラル型（"left"・100 など）を、値の型（string・number）に広げる */
type Widen<T> = T extends number ? number : T extends string ? string : T;

/** 文字も改行も無い HTML か */
export function isEmpty(html: string): boolean {
  return !html.replace(/<[^>]*>/g, "").trim() && !html.includes("<br");
}

/** リッチテキストの値を、許したタグだけに絞って読む。文字も改行も無ければ null */
export function richText(value: Json | undefined, allow: HtmlAllowList): SafeHtml | null {
  const sanitized = sanitizeHtml(propString(value), allow);
  return isEmpty(sanitized) ? null : rawHtml(sanitized);
}

/**
 * その場で編集できる要素に付ける属性（html`…` に差し込む形）。公開モードでは何も出さない。
 * placeholder は、要素が空のときに出す目印の文言（blocks.css が data-tajushin-placeholder を ::before で出す）
 */
export function editable(ctx: RenderContext, key: string, placeholder?: string): SafeHtml {
  if (ctx.mode !== "edit") return rawHtml("");
  const mark = placeholder === undefined ? "" : html` data-tajushin-placeholder="${placeholder}"`;
  return html`${rawHtml(editableProp(ctx, key))}${mark}`;
}
