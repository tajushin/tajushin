import { validValue, type Definition, type Json, type PropSpec } from "../../core/index";
import {
  PLACEHOLDER_ATTRIBUTE,
  editableProp,
  html,
  propString,
  rawHtml,
  sanitizeText,
  type RenderContext,
  type SafeHtml,
  type TextFormat,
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

/** 値が props の定義（範囲・選択肢）に合えばその値、合わなければ既定値（core の validValue） */
export const valid = validValue;

/** 文字も改行も無い HTML か */
export function isEmpty(html: string): boolean {
  return !html.replace(/<[^>]*>/g, "").trim() && !html.includes("<br");
}

/**
 * リッチテキストの値を、形式の許可リストに通して読む。文字も改行も無ければ null。
 * ctx.mode が "edit" なら、公開でだけ出す属性（計測の onclick など）も落とす
 */
export function richText(value: Json | undefined, format: TextFormat, ctx: RenderContext): SafeHtml | null {
  const sanitized = sanitizeText(propString(value), format, ctx.mode);
  return isEmpty(sanitized) ? null : rawHtml(sanitized);
}

/**
 * その場で編集できる要素に付ける属性（html`…` に差し込む形）。公開モードでは何も出さない。
 * placeholder は、要素が空のときに出す目印の文言（blocks.css が data-tajushin-placeholder を ::before で出す）
 */
export function editable(ctx: RenderContext, key: string, placeholder?: string): SafeHtml {
  if (ctx.mode !== "edit") return rawHtml("");
  const mark = placeholder === undefined ? "" : html` ${rawHtml(PLACEHOLDER_ATTRIBUTE)}="${placeholder}"`;
  return html`${rawHtml(editableProp(ctx, key))}${mark}`;
}
