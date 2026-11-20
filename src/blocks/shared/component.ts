import { checkPropValue, type Definition, type Json, type NumberProp } from "../../core/index";
import { readAttributes } from "../../renderer/html";
import { SafeHtml, escapeHtml, rawHtml, type HtmlComponent, type HtmlComponentArgs } from "../../renderer/index";
import { MARGINS, MARGIN_KEYS, commonMarginProps, type MarginKey } from "./margin";
import { valid } from "./props";

// 基本ブロックの描き方に共通するもの: 区画（上書きできる部分）と、余白

/**
 * 区画の描き方。base は元の描き方が作った区画の HTML で、返した HTML が区画の位置に入る。
 * base を包む・前後に足すことはできるが、中は変えない（その場で編集する要素や、子のブロックのマーカーを含むため）
 */
export type Region = (args: HtmlComponentArgs, base: SafeHtml) => SafeHtml | string;

/** 一番外の要素に足す属性。false・null・undefined の属性は足さない。true は値の無い属性にする */
export type BlockAttributes = Readonly<Record<string, string | number | boolean | null | undefined>>;

/** 全ブロック共通の区画 */
export interface CommonRegions {
  /** 一番外の要素（wrap で包む前）に足す属性。class・style は元の値の後ろに足し、ほかの属性は元の値を置き換える */
  attrs?: (args: HtmlComponentArgs) => BlockAttributes;
  /** ブロック全体を包む。包んだ一番外の要素がブロックになる（余白の tajushin-block が付く） */
  wrap?: Region;
}

/** 区画を描く。上書きが無ければ base のまま */
export function region(override: Region | undefined, args: HtmlComponentArgs, base: SafeHtml): SafeHtml {
  if (!override) return base;
  const out = override(args, base);
  return out instanceof SafeHtml ? out : rawHtml(out);
}

/**
 * ブロックの描き方を作る。render が描いた HTML に、共通の区画（attrs・wrap）と余白を付ける。
 * 余白は、def が余白の props（marginProps）を持つときだけ、一番外の要素に付ける（tajushin-block クラスと --tajushin-margin-*）。
 * render が空文字を返したら（公開時の空の見出しなど）、何も出さない。
 * カスタムブロックも、これで描き方を作れば同じ余白と区画が付く
 */
export function blockComponent(def: Definition, render: HtmlComponent, regions: CommonRegions = {}): HtmlComponent {
  return async (args) => {
    let out = String(await render(args));
    if (out === "") return "";
    if (regions.attrs) out = addAttributes(out, regions.attrs(args));
    out = String(region(regions.wrap, args, rawHtml(out)));
    const block = blockAttributes(def, args.props);
    return block.class === undefined ? out : addAttributes(out, block);
  };
}

/** 型ごとの、余白の props（marginProps）の定義 */
const marginSpecs = new WeakMap<Definition, readonly (readonly [MarginKey, NumberProp])[]>();

/**
 * ブロックの一番外の要素に付ける、余白の属性（tajushin-block クラスと --tajushin-margin-*）。
 * def が余白の props（marginProps）を持たなければ空。フレームワークの部品（tajushin/vue など）にも、同じ余白をこれで付ける
 */
export function blockAttributes(def: Definition, props: Readonly<Record<string, Json>>): { class?: string; style?: string } {
  let margins = marginSpecs.get(def);
  if (!margins) {
    margins = MARGIN_KEYS.flatMap((key) => {
      const spec = def.props[key];
      return spec?.kind === "number" ? [[key, spec] as const] : [];
    });
    marginSpecs.set(def, margins);
  }
  if (margins.length === 0) return {};
  const style = marginVars(margins, props);
  return style ? { class: "tajushin-block", style } : { class: "tajushin-block" };
}

/**
 * ブロックの余白の CSS の変数（--tajushin-margin-*）。値のある辺と、型ごとの既定のある辺（見出しの上など）だけ出す。
 * ほかの辺は、blocks.css が全ブロック共通の値（--tajushin-common-margin-*。ページが渡さなければ共通の既定）を使う。
 * 共通の値を使う辺でも、既定を共通の既定から変えていれば（派生のブロックなど）、ページが共通の値を渡さないときの値にする
 */
function marginVars(margins: readonly (readonly [MarginKey, NumberProp])[], props: Readonly<Record<string, Json>>): string {
  return margins
    .flatMap(([key, spec]) => {
      const value = props[key];
      const side = MARGINS[key].side;
      if (value !== undefined && checkPropValue(spec, value) === null) return [`--tajushin-margin-${side}: ${value}rem`];
      if (spec.inherit === undefined) return [`--tajushin-margin-${side}: ${spec.default}rem`];
      if (spec.default !== MARGINS[key].commonDefault) {
        return [`--tajushin-margin-${side}: var(--tajushin-common-margin-${side}, ${spec.default}rem)`];
      }
      return [];
    })
    .join("; ");
}

const COMMON_MARGIN_SPECS = commonMarginProps();

/**
 * 全ブロック共通の余白を、CSS の変数（--tajushin-common-margin-*）にした style の値。
 * サイトが、ページ（ルート）の要素の style に付ける。ページの props は commonMarginProps() で足したもの。
 * page にページの Definition を渡すと、その定義（範囲を変えていればその範囲）で値を検査する
 *
 *   `<div class="tajushin-slot" style="${commonMarginStyle(props, page)}">${slots.main}</div>`
 */
export function commonMarginStyle(props: Readonly<Record<string, Json>>, page?: Definition): string {
  return MARGIN_KEYS.map((key) => {
    const { side, common } = MARGINS[key];
    const own = page?.props[common];
    const spec = own?.kind === "number" ? own : COMMON_MARGIN_SPECS[common]!;
    return `--tajushin-common-margin-${side}: ${valid(spec, props[common])}rem`;
  }).join("; ");
}

const ATTRIBUTE_NAME = /^[a-zA-Z_:][-a-zA-Z0-9_:.]*$/;
/** 先頭の要素の開始タグ。前の空白とコメントは飛ばす */
const FIRST_TAG = /^((?:\s|<!--[\s\S]*?-->)*)<([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/;

/**
 * HTML の先頭の要素に属性を足す。class・style は元の値の後ろに足し、ほかの属性は元の値を置き換える
 * （名前の大文字・小文字は区別しない）。値はエスケープする。先頭が要素でなければそのまま返す
 */
export function addAttributes(html: string, attrs: BlockAttributes): string {
  return html.replace(FIRST_TAG, (_tag, lead: string, name: string, existing: string) => {
    // 元の属性を順に読む（値の中の文字を属性と取り違えないように）。値は HTML の中のまま（エスケープ済み）で持つ
    const list = [...readAttributes(existing)].map((m) => ({
      name: m[1]!,
      value: m[2] ?? m[3]?.replace(/"/g, "&quot;") ?? m[4] ?? null,
    }));
    for (const [attr, value] of Object.entries(attrs)) {
      if (value === null || value === undefined || value === false) continue;
      if (!ATTRIBUTE_NAME.test(attr)) throw new Error(`属性の名前に使えません: ${attr}`);
      const added = value === true ? null : escapeHtml(String(value));
      const joiner = attr === "class" ? " " : attr === "style" ? "; " : null;
      if (joiner !== null && !added) continue;
      const current = list.find((a) => a.name.toLowerCase() === attr.toLowerCase());
      if (!current) list.push({ name: attr, value: added });
      else current.value = joiner !== null && current.value ? `${current.value}${joiner}${added}` : added;
    }
    return `${lead}<${name}${list.map((a) => (a.value === null ? ` ${a.name}` : ` ${a.name}="${a.value}"`)).join("")}>`;
  });
}
