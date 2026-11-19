import { CONDITION_ATTRIBUTE } from "../client/index";
import { resolve, type Condition, type Json, type ResolveOptions, type ResolvedNode, type RootSnapshot, type TypeName } from "../core/index";
import { escapeHtml } from "./html";
import { rawHtml, type SafeHtml } from "./template";

export {
  HIGHLIGHT_HEIGHTS,
  TEXT_ALIGNS,
  checkAttribute,
  escapeHtml,
  highlightBackground,
  normalizeHexColor,
  parseHighlightBackground,
  parseTextAlign,
  readStyle,
  safeImageUrl,
  safeUrl,
  sanitizeHtml,
  urlScheme,
  type HighlightHeight,
  type HtmlAllowList,
  type TextAlign,
  type ValueCheck,
} from "./html";
export {
  DEFAULT_HIGHLIGHT_COLORS,
  DEFAULT_HIGHLIGHT_ROLES,
  DEFAULT_SIZE_STEPS,
  DEFAULT_TEXT_COLORS,
  DEFAULT_TEXT_ROLES,
  HTML_BLOCK,
  HTML_BLOCK_FORMAT,
  HTML_DL,
  HTML_DL_FORMAT,
  HTML_INLINE,
  HTML_INLINE_FORMAT,
  HTML_LIST,
  HTML_LIST_FORMAT,
  STANDARD_TEXT_FORMATS,
  classMark,
  colorMark,
  defineTextFormat,
  highlightMark,
  identifiedByTag,
  LINK_ATTRIBUTES,
  NEW_TAB_ATTRS,
  emptyMarkAttrs,
  italicMark,
  linkMark,
  markAttrNames,
  markAttributes,
  oneOf,
  plainText,
  readMarkAttrs,
  restrictedParts,
  sanitizeText,
  sizeMark,
  strongMark,
  textFormatCss,
  toggleAttrs,
  underlineMark,
  type AttributeRule,
  type ColorChoice,
  type ColorRole,
  type MarkAttrs,
  type MarkChoice,
  type MarkControl,
  type SizeStep,
  type StandardMark,
  type TextFormat,
  type TextFormatSpec,
  type TextMark,
  type TextStructure,
} from "./text-format";
export {
  checkTextCapabilities,
  type CheckTextCapabilitiesOptions,
  type TextCapabilityViolation,
} from "./text-capabilities";
export { SafeHtml, html, rawHtml, type HtmlValue } from "./template";

// CORE_DESIGN.md 9.2・9.3。Renderer の契約と、HTML 文字列で描く Renderer の Adapter

export interface RenderContext {
  mode: "publish" | "edit";
  /**
   * 編集中だけの見え方の状態（Preview Agent が持つ）。Node のキー → 値。タブのどれを開いているかなど、
   * 保存する内容ではないが、描き直しても保ちたいもの。描き方は viewState で読み、viewSwitch を付けた要素で切り替えさせる
   */
  view?: ReadonlyMap<string, string>;
}

/** Renderer の契約。SSR のために文字列を返す形を必須にする */
export interface Renderer {
  renderToString(tree: ResolvedNode, ctx: RenderContext): Promise<string>;
}

export interface HtmlComponentArgs {
  node: ResolvedNode;
  props: ResolvedNode["props"];
  /** 子を描いた結果の HTML（Slot 名ごと）。html`…` にそのまま差し込める（エスケープされない） */
  slots: { [slot: string]: SafeHtml };
  ctx: RenderContext;
  /** 親の Node。ルートでは無い。子の描き方が、親の props や兄弟の中の位置で描き分けるとき（タブのパネルなど）に使う */
  parent?: ResolvedNode;
}

/** 型 1 つを HTML 文字列に描く関数。props の値のエスケープはこの関数の責任（html`…` を使えば自動でエスケープされる） */
export type HtmlComponent = (args: HtmlComponentArgs) => string | SafeHtml | Promise<string | SafeHtml>;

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
 * 編集モードでは各 Node の前後にコメントのマーカーを出す（CORE_DESIGN.md 9.3）。
 * 公開モードでは、評価しなかった表示条件（ResolvedNode.when）のある Node を <template> に入れて描く（conditionalHtml）。
 * 編集モードでは条件にかかわらず描く（隠すと選べない・直せない）
 */
export function createHtmlRenderer(components: Readonly<Record<TypeName, HtmlComponent>>): Renderer {
  async function render(node: ResolvedNode, ctx: RenderContext, parent?: ResolvedNode): Promise<string> {
    const slots: { [slot: string]: SafeHtml } = {};
    for (const [name, children] of Object.entries(node.slots)) {
      slots[name] = rawHtml((await Promise.all(children.map((child) => render(child, ctx, node)))).join(""));
    }
    const component = components[node.type];
    const args = parent ? { node, props: node.props, slots, ctx, parent } : { node, props: node.props, slots, ctx };
    const html = component ? String(await component(args)) : unknownNode(node, ctx);
    if (ctx.mode === "edit") return markerStart(node.key) + html + markerEnd(node.key);
    return node.when?.length ? conditionalHtml(node.when, html) : html;
  }
  return { renderToString: (tree, ctx) => render(tree, ctx) };
}

/**
 * 評価しなかった表示条件のあるブロックの HTML を、<template> に入れる。<template> の中身は表示されず、
 * 公開ページで tajushin/client の applyConditions が評価して、満たせば中身に置き換え、満たさなければ消す
 * （JavaScript が動かなければ出ない）。中身は HTML のソースには残るので、隠しておきたい内容には使えない
 */
export function conditionalHtml(when: readonly Condition[], html: string): string {
  return `<template ${CONDITION_ATTRIBUTE}="${escapeHtml(JSON.stringify(when))}">${html}</template>`;
}

/**
 * 保存した内容（RootSnapshot）を、公開ページの HTML にする。resolve してから、公開モードで描く。
 * template を省くと、テンプレート固有ブロックはどれも描かない（ResolveOptions と同じ）。
 * context を省くと表示条件を評価せず、条件のあるブロックは <template> に入れて描く（公開ページで applyConditions が評価する）
 */
export function renderPublished(snapshot: RootSnapshot, options: ResolveOptions & { renderer: Renderer }): Promise<string> {
  const { renderer, ...resolveOptions } = options;
  return renderer.renderToString(resolve(snapshot.node, resolveOptions), { mode: "publish" });
}

/** 編集中だけの見え方を切り替える要素に付ける属性。値は状態を持つ Node のキーと、切り替えた後の値 */
export const VIEW_ATTRIBUTE = "data-tajushin-view";
export const VIEW_VALUE_ATTRIBUTE = "data-tajushin-view-value";

/** 編集中だけの見え方の状態（RenderContext.view）。公開モードと、まだ切り替えていないときは undefined */
export function viewState(ctx: RenderContext, key: string): string | undefined {
  return ctx.mode === "edit" ? ctx.view?.get(key) : undefined;
}

/**
 * 押すと、編集中だけの見え方の状態（key の Node の値）を value にする要素に付ける属性を返す。編集モードのときだけ出す。
 * Preview Agent が押されたのを見て状態を変え、描き直す。付けた要素は、その要素を描いた Node の選択にも使われる
 * （タブの文字を押すと、パネルに切り替わり、パネルが選ばれる）
 */
export function viewSwitch(ctx: RenderContext, key: string, value: string): string {
  return ctx.mode === "edit" ? ` ${VIEW_ATTRIBUTE}="${escapeHtml(key)}" ${VIEW_VALUE_ATTRIBUTE}="${escapeHtml(value)}"` : "";
}

/** その場で編集できる props の要素に付ける属性。値は props のキー */
export const EDITABLE_ATTRIBUTE = "data-tj-prop";

/**
 * その場で編集できる props（リッチテキストなど）を入れた要素に付ける属性を返す。編集モードのときだけ出す。
 * 要素の中身は、その props の値をそのまま描いたものにする（Part 編集 UI が中身を差し替えて編集するため）
 *
 *   `<div class="text"${editableProp(ctx, "text")}>${sanitizeText(値, 形式, ctx.mode)}</div>`
 */
export function editableProp(ctx: RenderContext, key: string): string {
  return ctx.mode === "edit" ? ` ${EDITABLE_ATTRIBUTE}="${escapeHtml(key)}"` : "";
}

/** 描き方を知らない型。公開時は何も出さず、編集時だけ目印を出す */
function unknownNode(node: ResolvedNode, ctx: RenderContext): string {
  if (ctx.mode === "publish") return "";
  return `<div data-tajushin-unknown style="padding:8px;border:1px dashed #cf222e;color:#cf222e;font:12px sans-serif">描き方が登録されていない型: ${escapeHtml(node.type)}</div>`;
}

/** props の値を文字列として読む。文字列でなければ fallback */
export function propString(value: Json | undefined, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}
