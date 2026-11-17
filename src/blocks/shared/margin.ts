import type { NumberProp, PropSpec } from "../../core/index";

// ブロックの余白（全ブロック共通の設定）の props。基本ブロックはどれもこれを持つ。
// カスタムブロックも marginProps() を props に足せば、同じ余白の設定と描き方（tajushin-block）が付く

/**
 * 辺ごとの余白の設定。スライダーの範囲（rem。上下は 0.25rem、左右は 0.5rem 刻み）、CSS の変数の辺の名前、
 * 全ブロック共通の値の props のキー（ルートの Node が持つ）と、その既定（上 0・下 1.5rem・左右 0）
 */
export const MARGINS = {
  marginTop: { label: "上", min: 0, max: 4, step: 0.25, side: "top", common: "blockMarginTop", commonDefault: 0 },
  marginBottom: { label: "下", min: 0, max: 4, step: 0.25, side: "bottom", common: "blockMarginBottom", commonDefault: 1.5 },
  marginLeft: { label: "左", min: 0, max: 10, step: 0.5, side: "left", common: "blockMarginLeft", commonDefault: 0 },
  marginRight: { label: "右", min: 0, max: 10, step: 0.5, side: "right", common: "blockMarginRight", commonDefault: 0 },
} as const;

/** ブロックの余白の props のキー */
export type MarginKey = keyof typeof MARGINS;
export const MARGIN_KEYS = Object.keys(MARGINS) as MarginKey[];

/** 辺の余白の数値の props（単位は rem。ブロックの文字の大きさにかかわらず同じ間隔にする） */
function marginSpec(key: MarginKey, rest: Pick<NumberProp, "default" | "group"> & Partial<NumberProp>): NumberProp {
  const { label, min, max, step } = MARGINS[key];
  return { kind: "number", label, min, max, step, unit: "rem", slider: true, ...rest };
}

/**
 * ブロックごとの余白の props（上下左右）。値が無ければ全ブロック共通の値（ルートの props）を使う。
 * typeDefaults に書いた辺は、共通の値ではなく型ごとの既定を使う（見出しの上など）。左右は狭い画面では 0 にする（blocks.css）
 */
export function marginProps(typeDefaults: Partial<Record<MarginKey, number>> = {}): Record<MarginKey, NumberProp> {
  const props = {} as Record<MarginKey, NumberProp>;
  for (const key of MARGIN_KEYS) {
    const typeDefault = typeDefaults[key];
    props[key] = marginSpec(key, {
      group: "余白",
      optional: true,
      ...(typeDefault === undefined ? { default: MARGINS[key].commonDefault, inherit: MARGINS[key].common } : { default: typeDefault }),
    });
  }
  return props;
}

/**
 * 全ブロック共通の余白の props。サイトがページ（ルート）の型の props に足す。
 * 描くときは、ページの要素の style に commonMarginStyle(props)（tajushin/blocks/html）を付ける。
 * ページの型が持たなければ、各ブロックは型ごとの既定の余白を使う
 */
export function commonMarginProps(): Record<string, PropSpec> {
  const props: Record<string, PropSpec> = {};
  for (const key of MARGIN_KEYS) {
    props[MARGINS[key].common] = marginSpec(key, { default: MARGINS[key].commonDefault, group: "全ブロック共通の余白" });
  }
  return props;
}
