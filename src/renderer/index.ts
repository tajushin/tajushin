import type { Json, ResolvedNode, TypeName } from "../core/index";

// CORE_DESIGN.md 9.2・9.3。Renderer の契約と、HTML 文字列で描く Renderer の Adapter

export interface RenderContext {
  mode: "publish" | "edit";
}

/** Renderer の契約。SSR のために文字列を返す形を必須にする */
export interface Renderer {
  renderToString(tree: ResolvedNode, ctx: RenderContext): Promise<string>;
}

export interface HtmlComponentArgs {
  node: ResolvedNode;
  props: ResolvedNode["props"];
  /** 子を描いた結果の HTML（Slot 名ごと） */
  slots: { [slot: string]: string };
  ctx: RenderContext;
}

/** 型 1 つを HTML 文字列に描く関数。props の値のエスケープはこの関数の責任 */
export type HtmlComponent = (args: HtmlComponentArgs) => string | Promise<string>;

/** マーカーに入れられるキー。コメントを壊す "--" や ">" を含めない */
const MARKER_KEY = /^[A-Za-z0-9_.:]+(?:-[A-Za-z0-9_.:]+)*$/;

export function markerStart(key: string): string {
  return `<!--tj:${checkKey(key)}-->`;
}

export function markerEnd(key: string): string {
  return `<!--/tj:${checkKey(key)}-->`;
}

function checkKey(key: string): string {
  if (!MARKER_KEY.test(key)) throw new Error(`マーカーに使えないキーです: ${key}`);
  return key;
}

/**
 * 型名 → HtmlComponent の対応表から Renderer を作る。
 * 編集モードでは各 Node の前後にコメントのマーカーを出す（CORE_DESIGN.md 9.3）
 */
export function createHtmlRenderer(components: Readonly<Record<TypeName, HtmlComponent>>): Renderer {
  async function render(node: ResolvedNode, ctx: RenderContext): Promise<string> {
    const slots: { [slot: string]: string } = {};
    for (const [name, children] of Object.entries(node.slots)) {
      slots[name] = (await Promise.all(children.map((child) => render(child, ctx)))).join("");
    }
    const component = components[node.type];
    const html = component ? await component({ node, props: node.props, slots, ctx }) : unknownNode(node, ctx);
    return ctx.mode === "edit" ? markerStart(node.key) + html + markerEnd(node.key) : html;
  }
  return { renderToString: render };
}

/** 描き方を知らない型。公開時は何も出さず、編集時だけ目印を出す */
function unknownNode(node: ResolvedNode, ctx: RenderContext): string {
  if (ctx.mode === "publish") return "";
  return `<div data-tajushin-unknown style="padding:8px;border:1px dashed #cf222e;color:#cf222e;font:12px sans-serif">描き方が登録されていない型: ${escapeHtml(node.type)}</div>`;
}

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** テキストと属性値の両方に使えるエスケープ */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ESCAPES[c]!);
}

const SAFE_SCHEMES = new Set(["http", "https", "mailto", "tel"]);

/** href に入れてよい URL だけを通す。危険なもの（javascript: など）は "#" にする */
export function safeUrl(value: string): string {
  // ブラウザは URL の中のタブ・改行などを無視するので、それを除いてからスキームを見る
  const compact = value.replace(/[\u0000- \u007f]/g, "");
  const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(compact)?.[1];
  if (scheme && !SAFE_SCHEMES.has(scheme.toLowerCase())) return "#";
  return value.trim();
}

/** props の値を文字列として読む。文字列でなければ fallback */
export function propString(value: Json | undefined, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}
