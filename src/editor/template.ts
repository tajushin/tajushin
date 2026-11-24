import { escapeHtml } from "../renderer/html";

// プレビュー iframe に何を読み込むか（CORE_DESIGN.md 10.2）。
// サイトのページ・テンプレートのページを URL で読み込むか、テンプレートの HTML を srcdoc で流し込む

export type PreviewSource = PreviewUrl | PreviewHtml;

/** URL のページを読み込む。そのページで Preview Agent を起動しておく */
export interface PreviewUrl {
  url: string;
  /** プレビューのオリジン。既定は url から求める */
  origin?: string;
  /**
   * 中身を描く場所（Preview Agent の container）に足す class（空白で区切って複数）。Agent が中身を描く前に足す。
   * 省くと足さない。<body> の class は、ページを描くサーバが URL を見て付ける
   */
  rootClass?: string;
}

/**
 * テンプレートの HTML を、管理画面と同じオリジンの srcdoc で読み込む。
 * 中身を描く場所に data-tajushin-root を付けておく
 */
export interface PreviewHtml {
  /** HTML か、それを返す関数（プレビューを初めて見せるときに 1 回呼ぶ。API から取るなど） */
  html: string | (() => string | Promise<string>);
  /**
   * HTML の <head> に足す module スクリプトの URL。Preview Agent を起動するものを渡す。
   * HTML に自分で <script> を書いてあれば要らない。
   * 管理画面のページに import map があれば、それも先に足す（バンドラを使わないサイトが、ここで tajushin/* を読めるように）
   */
  scripts?: readonly string[];
  /** HTML の <head> に足すスタイルシートの URL（サイトの CSS など） */
  stylesheets?: readonly string[];
  /**
   * <body> に足す class（空白で区切って複数）。srcdoc の文書を作るときに足すので、サイトの CSS・JS は初めからその class で動く。
   * テンプレートの <body> にある class は残し、その後ろに足す。省くと足さない
   */
  bodyClass?: string;
  /** 中身を描く場所に足す class。PreviewUrl の rootClass と同じ */
  rootClass?: string;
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
 * 読み込み方を決める。html なら関数を呼んで、<body> の class と、足すタグ（page から引き継ぐものも）を入れた HTML にする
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
  const classes = classTokens(source.bodyClass);
  const withClass = classes.length > 0 ? addBodyClass(html, classes) : html;
  // srcdoc の文書は親のオリジン・URL の基準・CSP を引き継ぐ。import map は引き継がないので、ここで足す
  return { srcdoc: addHeadTags(withClass, { ...source, ...page }), origin: new URL(base).origin };
}

/** class の文字列（bodyClass・rootClass）を、空白で区切った名前の配列にする。省けば空 */
export function classTokens(value: string | undefined): string[] {
  return value === undefined ? [] : value.split(/[\t\n\f\r ]+/).filter((name) => name !== "");
}

// ───────────── <body> に class を足す ─────────────
//
// テンプレートの HTML を解析し直して書き出すと、テンプレートが変わりうる（DOMParser はスクリプトを動かさない文書として
// 解析するので、<head> の <noscript> の中身が <body> に出る、など）。そこで、ブラウザ（スクリプトが動く iframe）が
// <body> を始める位置を、HTML の解析の規則（https://html.spec.whatwg.org/#tree-construction の、<body> より前の
// 挿入モード）で求め、そこだけを書き換える。書いてある <body> には class を足し、書いていなければ <body class="…"> を置く

/** 空白（HTML の解析で ASCII whitespace とするもの） */
const WHITESPACE = /[\t\n\f\r ]/;

/** <body> より前（<head> の中か、その後ろ）にあっても <body> を始めない要素。ブラウザは <head> に入れる */
const HEAD_ELEMENTS = new Set(["base", "basefont", "bgsound", "link", "meta", "noframes", "script", "style", "template", "title"]);

/**
 * 中身をタグとして読まない要素（終了タグまでを文字として読む）。プレビューの iframe ではスクリプトが動くので noscript も。
 * plaintext は文書の終わりまで
 */
const RAW_TEXT_ELEMENTS = new Set(["script", "style", "xmp", "iframe", "noembed", "noframes", "noscript", "title", "textarea", "plaintext"]);

interface TagAttribute {
  name: string;
  /** 属性の始まり（名前の先頭）と終わり（値の引用符の後ろ） */
  start: number;
  end: number;
  /** 値の文字（引用符の中）。値の無い属性は "" */
  value: string;
}

/** 開始タグ・終了タグ（stop は ">" の後ろ、nameEnd はタグの名前の後ろ） */
interface TagToken {
  kind: "start" | "end";
  name: string;
  stop: number;
  nameEnd: number;
  attributes: TagAttribute[];
}

type Token =
  | TagToken
  /** コメント・DOCTYPE など、<body> を始めないもの */
  | { kind: "skip"; stop: number }
  /** 文字として読む "<" */
  | { kind: "text" }
  /** 閉じないまま文書が終わったもの（コメント・タグ） */
  | { kind: "eof" };

/**
 * <body> に classes を足した HTML。書いてある <body> の class は残し、その後ろに足す。
 * <body> を書いていなければ、ブラウザが <body> を始める位置（<head> に入らない最初のタグ・文字の前。無ければ文書の終わり）に
 * <body class="…"> を置く。<frameset> の文書は <body> を持たないので、そのまま返す。
 * 2 つ目の <body> のタグ（ブラウザは、最初の <body> に無い属性をそこから足す）は見ないので、その class は残らない
 */
export function addBodyClass(html: string, classes: readonly string[]): string {
  const add = classes.join(" ");
  const body = findBodyStart(html);
  if (body === null) return html;
  if (typeof body === "number") return `${html.slice(0, body)}<body class="${escapeHtml(add)}">${html.slice(body)}`;
  // 同じ名前の属性が重なれば、ブラウザは最初のものを使う
  const current = body.attributes.find((a) => a.name === "class");
  if (!current) return `${html.slice(0, body.nameEnd)} class="${escapeHtml(add)}"${html.slice(body.nameEnd)}`;
  // 元の値の文字（文字参照を含む）はそのまま使い、二重引用符で囲み直す
  const kept = current.value.replaceAll('"', "&quot;");
  const value = WHITESPACE.test(kept.slice(-1)) || kept === "" ? kept + escapeHtml(add) : `${kept} ${escapeHtml(add)}`;
  return `${html.slice(0, current.start)}class="${value}"${html.slice(current.end)}`;
}

/**
 * ブラウザが <body> を始める位置。書いてある <body> ならそのタグ、書いていなければ <body> を置く位置、<frameset> の文書なら null。
 * 閉じないまま文書が終わるもの（コメント・タグ・<script> など）があれば、その前に置く（後ろに置くと、その中に入ってしまう）
 */
function findBodyStart(html: string): TagToken | number | null {
  /** </head> の後ろか（<head> の後ろの <noscript> は <body> を始める） */
  let afterHead = false;
  let i = 0;
  while (i < html.length) {
    if (html[i] !== "<") {
      const next = html.indexOf("<", i);
      const end = next < 0 ? html.length : next;
      for (let k = i; k < end; k++) if (!WHITESPACE.test(html[k]!)) return k; // 空白でない文字は <body> に入る
      i = end;
      continue;
    }
    const token = readToken(html, i);
    if (token.kind === "text" || token.kind === "eof") return i;
    if (token.kind === "skip") {
      i = token.stop;
      continue;
    }
    const { name } = token;
    if (token.kind === "end") {
      if (name === "head") afterHead = true;
      else if (name === "body" || name === "html" || name === "br") return i; // ブラウザはここで <body> を始める
      i = token.stop; // ほかの終了タグは捨てられる
      continue;
    }
    if (name === "body") return token;
    if (name === "frameset") return null;
    if (name === "html" || name === "head") {
      i = token.stop;
    } else if (HEAD_ELEMENTS.has(name) || (name === "noscript" && !afterHead)) {
      const end = skipContent(html, token);
      if (end === null) return i;
      i = end;
    } else {
      return i;
    }
  }
  return html.length;
}

/**
 * 開始タグの後ろの中身を読み飛ばした位置。<template> は対の </template> の後ろ、中身を文字として読む要素は終了タグの "<"、
 * ほかはタグの後ろ（中身は続けて読む）。閉じないまま文書が終われば null
 */
function skipContent(html: string, token: TagToken): number | null {
  if (token.name === "template") return skipTemplate(html, token.stop);
  if (RAW_TEXT_ELEMENTS.has(token.name)) return skipRawText(html, token.stop, token.name);
  return token.stop;
}

/** <template> の中身を読み飛ばし、対の </template> の後ろの位置を返す（入れ子の <template> は skipContent が読み飛ばす） */
function skipTemplate(html: string, from: number): number | null {
  let i = from;
  for (;;) {
    const at = html.indexOf("<", i);
    if (at < 0) return null;
    const token = readToken(html, at);
    if (token.kind === "eof") return null;
    if (token.kind === "text") {
      i = at + 1;
    } else if (token.kind === "skip") {
      i = token.stop;
    } else if (token.kind === "end") {
      if (token.name === "template") return token.stop;
      i = token.stop;
    } else {
      const end = skipContent(html, token);
      if (end === null) return null;
      i = end;
    }
  }
}

/** 中身を文字として読む要素の、終了タグ（"</" の位置）。閉じなければ null（plaintext は閉じない） */
function skipRawText(html: string, from: number, name: string): number | null {
  if (name === "plaintext") return null;
  const end = new RegExp(`</${name}[\\t\\n\\f\\r />]`, "gi");
  end.lastIndex = from;
  return end.exec(html)?.index ?? null;
}

/** i（"<" の位置）から始まるものを読む */
function readToken(html: string, i: number): Token {
  const next = html[i + 1];
  if (next === "!") {
    if (html.startsWith("<!--", i)) {
      if (html.startsWith("<!-->", i)) return { kind: "skip", stop: i + 5 };
      if (html.startsWith("<!--->", i)) return { kind: "skip", stop: i + 6 };
      const ends = [html.indexOf("-->", i + 4), html.indexOf("--!>", i + 4)].filter((at) => at >= 0);
      if (ends.length === 0) return { kind: "eof" };
      const at = Math.min(...ends);
      return { kind: "skip", stop: at + (html.startsWith("-->", at) ? 3 : 4) };
    }
    return closeOf(html, i + 2); // DOCTYPE と、それ以外の <! はコメントとして読まれる
  }
  if (next === "?") return closeOf(html, i + 2);
  if (next === "/") {
    const after = html[i + 2];
    if (after !== undefined && /[A-Za-z]/.test(after)) return readTag(html, i + 2, "end");
    if (after === ">") return { kind: "skip", stop: i + 3 };
    if (after === undefined) return { kind: "text" };
    return closeOf(html, i + 2);
  }
  if (next !== undefined && /[A-Za-z]/.test(next)) return readTag(html, i + 1, "start");
  return { kind: "text" };
}

/** from から最初の ">" までを読み飛ばす（コメントとして読まれるもの） */
function closeOf(html: string, from: number): Token {
  const at = html.indexOf(">", from);
  return at < 0 ? { kind: "eof" } : { kind: "skip", stop: at + 1 };
}

/** タグを読む（from はタグの名前の先頭） */
function readTag(html: string, from: number, kind: "start" | "end"): Token {
  let i = from;
  while (i < html.length && !/[\t\n\f\r />]/.test(html[i]!)) i++;
  const name = html.slice(from, i).toLowerCase();
  const nameEnd = i;
  const attributes: TagAttribute[] = [];
  for (;;) {
    while (i < html.length && /[\t\n\f\r /]/.test(html[i]!)) i++;
    if (i >= html.length) return { kind: "eof" };
    if (html[i] === ">") return { kind, name, stop: i + 1, nameEnd, attributes };
    // 属性の名前。最初の文字は "=" でもよい
    const attrStart = i++;
    while (i < html.length && !/[\t\n\f\r />=]/.test(html[i]!)) i++;
    const attrName = html.slice(attrStart, i).toLowerCase();
    let k = i;
    while (k < html.length && WHITESPACE.test(html[k]!)) k++;
    if (html[k] !== "=") {
      attributes.push({ name: attrName, start: attrStart, end: i, value: "" });
      i = k;
      continue;
    }
    k++;
    while (k < html.length && WHITESPACE.test(html[k]!)) k++;
    const quote = html[k];
    if (quote === '"' || quote === "'") {
      const close = html.indexOf(quote, k + 1);
      if (close < 0) return { kind: "eof" };
      attributes.push({ name: attrName, start: attrStart, end: close + 1, value: html.slice(k + 1, close) });
      i = close + 1;
    } else {
      let end = k;
      while (end < html.length && !/[\t\n\f\r >]/.test(html[end]!)) end++;
      attributes.push({ name: attrName, start: attrStart, end, value: html.slice(k, end) });
      i = end;
    }
  }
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
