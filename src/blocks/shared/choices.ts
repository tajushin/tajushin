import type { EnumProp, Json } from "../../core/index";

// いくつかの基本ブロックで同じ選択肢を使う props（Definition 用。描き方・DOM に依存しない）

/**
 * 配置（左・中央・右）。本文の幅の中で、どちらに寄せるか。画像・ボタンが使う。
 * auto を付けると、選択肢の先頭に「指定なし」（値は "auto"。寄せ方を決めず、周りに従う）を足して既定にする
 */
export function alignProp({ auto = false }: { auto?: boolean } = {}): EnumProp {
  return {
    kind: "enum",
    label: "配置",
    options: [
      ...(auto ? [{ value: "auto", label: "指定なし" }] : []),
      { value: "left", label: "左" },
      { value: "center", label: "中央" },
      { value: "right", label: "右" },
    ],
    default: auto ? "auto" : "left",
  };
}

/** ブロックの中の見出しのレベル（H2〜H6）。ページの見出し（H1）より下に置く。ディスクロージャー・タブが使う */
export function headingLevelProp(): EnumProp {
  return {
    kind: "enum",
    label: "見出しのレベル",
    options: HEADING_TAGS.map((tag) => ({ value: tag, label: tag.toUpperCase() })),
    default: "h3",
  };
}

const HEADING_TAGS = ["h2", "h3", "h4", "h5", "h6"] as const;

/** 見出しのレベルの値を、見出しの要素の名前にする。h2〜h6 でなければ h3 */
export function headingTag(value: Json | undefined): string {
  return HEADING_TAGS.includes(value as (typeof HEADING_TAGS)[number]) ? (value as string) : "h3";
}
