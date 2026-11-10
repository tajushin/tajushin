// プレビュー iframe に何を読み込むか（CORE_DESIGN.md 10.2）。
// サイトのページ・テンプレートのページを URL で読み込むか、テンプレートの HTML を srcdoc で流し込む

export type PreviewSource = PreviewUrl | PreviewHtml;

/** URL のページを読み込む。そのページで Preview Agent を起動しておく */
export interface PreviewUrl {
  url: string;
  /** プレビューのオリジン。既定は url から求める */
  origin?: string;
}

/**
 * テンプレートの HTML を、管理画面と同じオリジンの srcdoc で読み込む。
 * 中身を描く場所に data-tajushin-root を付けておく
 */
export interface PreviewHtml {
  /** HTML か、それを返す関数（Editor を開くときに 1 回呼ぶ。API から取るなど） */
  html: string | (() => string | Promise<string>);
  /**
   * HTML の <head> に足す module スクリプトの URL。Preview Agent を起動するものを渡す。
   * HTML に自分で <script> を書いてあれば要らない
   */
  scripts?: readonly string[];
  /** HTML の <head> に足すスタイルシートの URL（サイトの CSS など） */
  stylesheets?: readonly string[];
}

/** 読み込み方を決める。html なら関数を呼んで、足すタグを入れた HTML にする */
export async function resolvePreviewSource(
  source: PreviewSource,
  base: string,
): Promise<{ src: string; origin: string } | { srcdoc: string; origin: string }> {
  if ("url" in source) {
    const url = new URL(source.url, base);
    return { src: url.href, origin: source.origin ?? url.origin };
  }
  const html = typeof source.html === "function" ? await source.html() : source.html;
  // srcdoc の文書は親のオリジンを引き継ぐ
  return { srcdoc: addHeadTags(html, source), origin: new URL(base).origin };
}

/**
 * HTML の </head> の直前（無ければ <body> の前、それも無ければ先頭）にタグを足す。
 * 先頭に足しても、<link> と <script> はブラウザが <head> に入れる
 */
export function addHeadTags(html: string, add: { scripts?: readonly string[]; stylesheets?: readonly string[] }): string {
  const tags = [
    ...(add.stylesheets ?? []).map((href) => `<link rel="stylesheet" href="${escapeAttribute(href)}">`),
    ...(add.scripts ?? []).map((src) => `<script type="module" src="${escapeAttribute(src)}"></script>`),
  ].join("");
  if (!tags) return html;
  const at = html.search(/<\/head\s*>/i);
  if (at >= 0) return html.slice(0, at) + tags + html.slice(at);
  const body = html.search(/<body[\s>]/i);
  if (body >= 0) return html.slice(0, body) + tags + html.slice(body);
  // <!doctype> の前に足すと互換モードになるので、その後ろに置く
  const doctype = /^\s*<!doctype[^>]*>/i.exec(html);
  const head = doctype ? doctype[0].length : 0;
  return html.slice(0, head) + tags + html.slice(head);
}

function escapeAttribute(value: string): string {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
