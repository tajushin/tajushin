// LP のカードの、フレームワークに依らない部分（Vue・React・Svelte の部品で共通）

/** 料金の期間の表示 */
export const PERIODS = { month: "/ 月", year: "/ 年", once: "（買い切り）" } as const;

/** お客様の声の文字数がこれを超えたら、公開ページで 4 行で切る（「続きを読む」で開く） */
const LONG_QUOTE = 70;

/** お客様の声（リッチテキストの HTML）が、公開ページで切るほど長いか */
export function isLongQuote(quote: string): boolean {
  return quote.replace(/<[^>]*>/g, "").length > LONG_QUOTE;
}

/** 評価（0〜5）の星 */
export function stars(rating: number): string {
  return "★".repeat(rating) + "☆".repeat(5 - rating);
}

/** 名前の頭文字（写真が無いときに出す）。名前が空なら "?" */
export function initialOf(name: string): string {
  return name.trim().slice(0, 1) || "?";
}
