import { escapeHtml } from "./html";

// HTML を文字列で組み立てるときの、値を自動でエスケープするタグ付きテンプレート。DOM に依存しない（SSR でも使える）

/** そのまま出してよい HTML。html`…` の結果か、rawHtml() で包んだもの */
export class SafeHtml {
  readonly #html: string;

  constructor(html: string) {
    this.#html = html;
  }

  toString(): string {
    return this.#html;
  }
}

/** html`…` に差し込める値。配列は 1 つずつ差し込んでつなぐ */
export type HtmlValue = SafeHtml | string | number | boolean | null | undefined | readonly HtmlValue[];

/**
 * 差し込んだ値をエスケープして HTML を組み立てる。SafeHtml（html`…` の結果・rawHtml()）はそのまま差し込む。
 * null・undefined・真偽値（true も false も）は何も出さない（${cond && html`…`} と書けるように）。数値は文字にする。
 * 属性の値は "…" で囲んで書く
 *
 *   html`<a class="link" href="${safeUrl(url)}">${label}</a>`
 */
export function html(strings: TemplateStringsArray, ...values: readonly HtmlValue[]): SafeHtml {
  let out = strings[0]!;
  values.forEach((value, i) => {
    out += htmlValue(value) + strings[i + 1]!;
  });
  return new SafeHtml(out);
}

/**
 * 文字列をそのまま出してよい HTML にする。sanitizeHtml を通したリッチテキストや、ほかの描き方が返した HTML に使う。
 * 利用者の入力をそのまま包まない
 */
export function rawHtml(value: string): SafeHtml {
  return new SafeHtml(value);
}

function htmlValue(value: HtmlValue): string {
  if (value instanceof SafeHtml) return value.toString();
  if (Array.isArray(value)) return value.map(htmlValue).join("");
  if (value === null || value === undefined || typeof value === "boolean") return "";
  return escapeHtml(String(value));
}
