import { escapeHtml } from "../renderer/html";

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
   * HTML に自分で <script> を書いてあれば要らない。
   * 管理画面のページに import map があれば、それも先に足す（バンドラを使わないサイトが、ここで tajushin/* を読めるように）
   */
  scripts?: readonly string[];
  /** HTML の <head> に足すスタイルシートの URL（サイトの CSS など） */
  stylesheets?: readonly string[];
}

/** 管理画面のページから、HTML のテンプレート（srcdoc の文書）に引き継ぐもの */
export interface InheritedFromPage {
  /** import map（<script type="importmap"> の中身）。バンドラを使わないサイトは、これで tajushin/* を読む */
  importMaps: readonly string[];
  /** スクリプトの nonce。srcdoc の文書は管理画面の CSP も引き継ぐので、足す <script> にも同じ nonce が要る */
  nonce?: string;
}

/** 管理画面のページ（document）から、引き継ぐものを読む */
export function inheritedFromPage(doc: Document): InheritedFromPage {
  const scripts = Array.from(doc.scripts);
  return {
    // type は大文字・小文字を区別しない（ブラウザと同じ）
    importMaps: scripts.filter((s) => s.type.trim().toLowerCase() === "importmap").map((s) => s.textContent ?? ""),
    // nonce は属性からは読めない（ブラウザが隠す）ので、プロパティで読む
    nonce: scripts.find((s) => s.nonce)?.nonce,
  };
}

/**
 * 読み込み方を決める。html なら関数を呼んで、足すタグ（page から引き継ぐものも）を入れた HTML にする
 */
export async function resolvePreviewSource(
  source: PreviewSource,
  base: string,
  page: InheritedFromPage = { importMaps: [] },
): Promise<{ src: string; origin: string } | { srcdoc: string; origin: string }> {
  if ("url" in source) {
    const url = new URL(source.url, base);
    return { src: url.href, origin: source.origin ?? url.origin };
  }
  const html = typeof source.html === "function" ? await source.html() : source.html;
  // srcdoc の文書は親のオリジン・URL の基準・CSP を引き継ぐ。import map は引き継がないので、ここで足す
  return { srcdoc: addHeadTags(html, { ...source, ...page }), origin: new URL(base).origin };
}

/**
 * HTML の先頭（<!doctype> があればその後ろ）にタグを足す。<link> と <script> はブラウザが <head> に入れる。
 * テンプレート自身の <style> より前に入るので、サイトの CSS はテンプレートの CSS で上書きできる。
 * import map は、どの module スクリプトよりも前に無いと使われないので、いちばん先に置く
 */
export function addHeadTags(
  html: string,
  add: { importMaps?: readonly string[]; nonce?: string; scripts?: readonly string[]; stylesheets?: readonly string[] },
): string {
  const nonce = add.nonce ? ` nonce="${escapeHtml(add.nonce)}"` : "";
  const tags = [
    ...(add.importMaps ?? []).map((json) => importMapTag(json, nonce)),
    ...(add.stylesheets ?? []).map((href) => `<link rel="stylesheet" href="${escapeHtml(href)}">`),
    ...(add.scripts ?? []).map((src) => `<script type="module" src="${escapeHtml(src)}"${nonce}></script>`),
  ].join("");
  // <!doctype> の前に足すと互換モードになるので、その後ろに置く
  const at = /^\s*<!doctype[^>]*>/i.exec(html)?.[0].length ?? 0;
  return html.slice(0, at) + tags + html.slice(at);
}

/**
 * import map の <script>。JSON として読めないものは足さない（ブラウザも使わない）。
 * 読み直して書き出し、"<" を \u003c にする（文字列の中の "</script>" で閉じられないように）
 */
function importMapTag(json: string, nonce: string): string {
  let map: unknown;
  try {
    map = JSON.parse(json);
  } catch {
    return "";
  }
  return `<script type="importmap"${nonce}>${JSON.stringify(map).replaceAll("<", "\\u003c")}</script>`;
}
