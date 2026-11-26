import { CONDITION_ATTRIBUTE } from "../client/index";
import {
  resolve,
  validValue,
  type Condition,
  type ConditionContext,
  type Definition,
  type Json,
  type PropsOf,
  type ResolveOptions,
  type ResolvedNode,
  type RootSnapshot,
  type TypeName,
} from "../core/index";
import { readSnapshot } from "../core/snapshot";
import { checkAttributeName, escapeHtml, safeImageUrl, safeUrl } from "./html";
import { rawHtml, type SafeHtml } from "./template";
import { STANDARD_TEXT_FORMATS, sanitizeText, type TextFormat } from "./text-format";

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
   * 描いているページの、表示条件を評価する文脈（端末・日時など）。公開モードでは renderPublished が resolve に渡したもの、
   * 編集モードでは見せているプレビューのもの（mountEditor の previews の context）。値の無い項目は「分からない」として扱う。
   * 描き方が、同じ Node を端末ごとに違うマークアップで描くために読む。ブロックを出す・出さないは決めない
   * （出し分けは表示条件（when）と、resolve・applyConditions が受け持つ）
   */
  context?: ConditionContext;
  /**
   * 編集中だけの見え方（Preview Agent が持つ）。親の Node のキー → その親の子のうち、最後に選んだ（選んだ Node を含む）子のキー。
   * Agent が、選んだ Node（と、元に戻す・やり直すで変わった Node）の祖先をたどって描く前に入れる。保存はしない。子を 1 つだけ見せる描き方（タブ）が、
   * どの子を見せるかに使う（viewState で読む）。ほかの描き方は使わない。
   * get の initial は、見え方が無いときに描き方が見せる子のキー（Agent が、選んだ子と比べて描き直すかを決めるのに使う）
   */
  view?: { get(key: string, initial?: string): string | undefined };
  /**
   * 編集モードで畳む Node（見せているプレビューの文脈で表示条件を満たさないもの）。キー → 行に出す名札と印。Preview Agent が入れる。
   * Renderer は、その Node の描き方を呼ばずに、名札と印の細い行を描く（中の子も描かない。renderCollapsed）
   */
  collapsed?: ReadonlyMap<string, CollapsedNode>;
  /**
   * 解析した HTML を、文書に入れる前に無害化する関数。編集モードで Preview Agent が入れる。
   * フレームワークの Adapter が、HTML の描き方の出力を DOM に解析した直後（フレームワークの要素にする前）に通す。
   * 文字列で描いたときに Agent がページ全体にかける無害化と同じ規則（CORE_DESIGN.md 10.4）
   */
  inert?: (content: DocumentFragment) => void;
  /**
   * 公開モードでも、Node の前後にマーカーを出す（編集モードでは常に出す）。見るだけのプレビュー（mountPreview）で、Preview Agent が
   * 無害化するブロックの範囲を知るために入れる（CORE_DESIGN.md 10.8.2）。Renderer の側（createHtmlRenderer・フレームワークの Adapter）が従い、
   * 描き方は気にしなくてよい
   */
  markers?: boolean;
}

/** Node の前後にマーカーを出すか（編集モードか、RenderContext.markers） */
export function wantsMarkers(ctx: RenderContext): boolean {
  return ctx.mode === "edit" || ctx.markers === true;
}

/** 編集モードで畳む Node の行に出すもの */
export interface CollapsedNode {
  /** 名札（Definition の editor.label） */
  label: string;
  /** 満たさなかった表示条件（「SP のみ」「12/1 から」など） */
  note: string;
}

/** 編集モードで key の Node を畳むなら、その行に出すもの（RenderContext.collapsed）。畳まないなら undefined */
export function collapsedOf(ctx: RenderContext, key: string): CollapsedNode | undefined {
  return ctx.mode === "edit" ? ctx.collapsed?.get(key) : undefined;
}

/** 畳んだ Node の行に付ける属性。プレビューの CSS（サイトの CSS）では見た目を変えない（style 属性で持つ） */
const COLLAPSED_ATTRIBUTE = "data-tajushin-collapsed";

/**
 * 畳んだ Node の行（マーカーは含まない）。サイトの DOM の中に入るので、見た目はサイトの CSS に頼らず style 属性で持つ。
 * 選ぶ・並べ替える・消すには Node の範囲が要るので、要素を出す（Overlay の層では、行の場所を空けられない）。
 * 行は <template> に入れて描く。<template> は、HTML の解析でどこに置いても動かされないので、マーカーの間に残る
 * （<div> のまま描くと、表の中では表の外へ出され、<p> の中では <p> が閉じられて、マーカーの間が空になる）。
 * 文書に入れる前に expandCollapsed で、置き場所に合う要素にして取り出す
 */
export function renderCollapsed(info: CollapsedNode): string {
  return (
    `<template ${COLLAPSED_ATTRIBUTE}><div ${COLLAPSED_ATTRIBUTE} style="${COLLAPSED_STYLE}">` +
    `<span style="font-weight:600">${escapeHtml(info.label)}</span>` +
    `<span style="margin-left:8px;color:#9a6700">${escapeHtml(info.note)}</span></div></template>`
  );
}

/**
 * 解析した HTML の中の、畳んだ行の <template>（renderCollapsed）を、置き場所に合う要素にして取り出す。ブラウザでだけ使える。
 * 表の行の場所（table・tbody・thead・tfoot の中）では、表の幅いっぱいのマスを 1 つ持つ行（tr）に、行（tr）の中ではマス（td）に
 * 入れる。文の中（<p>・<span> など）では、文の流れを切らないよう inline-block にする。ほかの場所では行（div）のまま。
 * DOM の操作で入れるので、HTML の解析のように動かされない（<p> の中にも入る）。
 * 文字列で描いた HTML には Preview Agent が、フレームワークの Adapter が解析する HTML の部分には parseHtmlPart が、文書に入れる前に呼ぶ。
 * **無害化（RenderContext.inert）より前に呼ぶ。** 無害化は <template> の中身を見ないので、後で取り出すと、任意の HTML のブロックが
 * 書いた同じ形の <template> の中身（on* 属性など）が、無害化されずに文書に入る
 */
export function expandCollapsed(root: ParentNode): void {
  // SVG・MathML の中の <template> は content を持たない（HTML の <template> ではない）ので外す
  const templates = [...root.querySelectorAll<HTMLTemplateElement>(`template[${COLLAPSED_ATTRIBUTE}]`)].filter((t) => t.content);
  // 行の中のマスを先に取り出す（表の幅いっぱいの行の列の数を、取り出したマスも入れて数えるため）
  const inRow = (t: HTMLTemplateElement): boolean => t.parentElement?.localName === "tr";
  /** 表ごとの列の数（畳んだ行の数だけ数え直さない。足す行のマスは列の数と同じなので、数は変わらない） */
  const columns = new Map<HTMLTableElement | null, number>();
  for (const template of [...templates.filter(inRow), ...templates.filter((t) => !inRow(t))]) {
    const row = template.content.firstElementChild;
    if (!row) continue;
    const doc = template.ownerDocument;
    const parent = template.parentElement?.localName;
    let element: Element = row;
    if (parent !== undefined && PHRASING_PARENTS.has(parent) && row instanceof HTMLElement) {
      row.style.display = "inline-block";
      row.style.margin = "0 2px";
      row.style.verticalAlign = "middle";
    } else if (parent === "tr" || parent === "table" || parent === "tbody" || parent === "thead" || parent === "tfoot") {
      // 行の中では 1 列のマスにする（元のマスが何列だったか・th だったかは、描き方を呼ばないので分からない）
      const cell = doc.createElement("td");
      cell.style.cssText = "padding:0;border:0";
      cell.append(row);
      element = cell;
      if (parent !== "tr") {
        const table = template.closest("table");
        if (!columns.has(table)) columns.set(table, columnCount(table));
        cell.colSpan = columns.get(table)!;
        element = doc.createElement("tr");
        element.append(cell);
      }
    }
    template.replaceWith(element);
  }
}

/** 中身が文（phrasing content）の要素。畳んだ行を、ここでは文の中の箱（inline-block）にする */
const PHRASING_PARENTS = new Set([
  ...["p", "h1", "h2", "h3", "h4", "h5", "h6", "pre", "dt", "legend", "summary", "caption", "label", "button"],
  ...["span", "a", "em", "strong", "b", "i", "u", "s", "small", "mark", "code", "q", "cite", "abbr", "sub", "sup", "time"],
]);

/** 表の列の数（行ごとのマスの colspan の和のうち、いちばん多いもの）。表が無ければ 1 */
function columnCount(table: HTMLTableElement | null): number {
  let max = 1;
  for (const row of table?.rows ?? []) {
    let count = 0;
    for (const cell of row.cells) count += cell.colSpan;
    max = Math.max(max, count);
  }
  return max;
}

const COLLAPSED_STYLE =
  "box-sizing:border-box;margin:8px 0;padding:2px 8px;border:1px dashed #8c959f;border-radius:4px;background:#f6f8fa;" +
  "color:#57606a;font:12px/20px system-ui,sans-serif;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis";

/** Renderer の契約。SSR のために文字列を返す形を必須にする */
export interface Renderer {
  renderToString(tree: ResolvedNode, ctx: RenderContext): Promise<string>;
  /**
   * クライアントで描く（フレームワークの Adapter が実装する）。container の中身は、返した RenderHandle が持つ。
   * Preview Agent は、これがあれば文字列ではなくこれで描く（フレームワークの部品が DOM と状態を保ったまま描き直せる）
   */
  mount?(container: HTMLElement): RenderHandle;
}

/** クライアントで描いている Renderer の操作 */
export interface RenderHandle {
  /**
   * tree を描く準備をする（HTML の描き方の部分を描くなど、時間のかかる処理）。返した関数を呼ぶと DOM に反映する。
   * Preview Agent は、反映の直前に今のブロックの位置を測り（並べ替えのアニメーション）、準備の間に次の描画が始まっていたら反映しない。
   * 反映の関数が Promise を返すなら、DOM に反映し終えたときに解決する。最初の反映では、container にあったもの
   * （文字列で描いていたものなど）を置き換える
   */
  prepare(tree: ResolvedNode, ctx: RenderContext): Promise<() => void | Promise<void>>;
  /**
   * この型を、HTML の描き方を使わずにフレームワークで描くか。Preview Agent は、危ない出力を宣言した型（raw-html など）を
   * フレームワークで描くなら、文字列で描く（フレームワークが入れる要素は、文書に入れる前に無害化できないため）
   */
  framework(type: TypeName): boolean;
  /**
   * マーカー（コメント）を出せない Renderer（React）が実装する。Node のキー → 描いた位置。Preview Agent は反映した後と、
   * DOM が変わったときに呼び、これがあればマーカーの代わりに使う（CORE_DESIGN.md 9.3）
   */
  locate?(): ReadonlyMap<string, NodeLocation>;
  /** 描いたものを片付ける（container の中身を空にする） */
  destroy(): void;
}

/**
 * RenderHandle の寿命の扱いを、フレームワークの Adapter で共通にしたもの。最初の反映で container の中身を置き換えて mount し、
 * 以降は update する。片付けた後の反映は何もしない（準備の間に片付けられたとき、片付けた container に描き直さないように）。
 * まだ描いていなければ、片付けても container に触れない
 */
export function createRenderHandle<S>(
  container: HTMLElement,
  options: {
    framework(type: TypeName): boolean;
    /** 描く材料をそろえる（非同期） */
    prepare(tree: ResolvedNode, ctx: RenderContext): Promise<S>;
    /** 最初の反映（container は空にしてある） */
    mount(state: S): void | Promise<void>;
    /** 2 回目からの反映 */
    update(state: S): void | Promise<void>;
    /** 描いたものを片付ける（この後で container を空にする） */
    unmount(): void;
    locate?(): ReadonlyMap<string, NodeLocation>;
  },
): RenderHandle {
  let mounted = false;
  let destroyed = false;
  return {
    framework: options.framework,
    async prepare(tree, ctx) {
      const state = await options.prepare(tree, ctx);
      return () => {
        if (destroyed) return;
        if (mounted) return options.update(state);
        container.replaceChildren();
        mounted = true;
        return options.mount(state);
      };
    },
    ...(options.locate ? { locate: options.locate } : {}),
    destroy() {
      destroyed = true;
      if (!mounted) return;
      mounted = false;
      options.unmount();
      container.replaceChildren();
    },
  };
}

/**
 * フレームワークの部品が useTajushin() で読む、描いている Node の情報（Adapter に共通の部分）。
 * Adapter はこれにフレームワークの都合のもの（React の block など）を足す
 */
export interface FrameworkNodeInfo {
  readonly mode: RenderContext["mode"];
  /** 描いているページの文脈（RenderContext.context）。端末ごとにマークアップを変える部品が読む */
  readonly context: ConditionContext | undefined;
  readonly node: ResolvedNode;
  /** 親の Node。ルートでは無い */
  readonly parent: ResolvedNode | undefined;
  /** 親の Slot の中の位置（0 から）。ルートでは無い */
  readonly index: number | undefined;
  /** Definition で検査した props（部品が受け取らないものも含む） */
  readonly props: Readonly<Record<string, Json>>;
  /** その場で編集できる要素に付ける属性。placeholder は、空のときに出す目印の文言 */
  editable(prop: string, placeholder?: string): Record<string, string>;
  /** Node の枠にする要素に付ける属性（描いたものが離れた箱に分かれるとき） */
  frame(): Record<string, string>;
  /** 編集中だけの見え方（子を 1 つだけ見せる部品が、見せる子のキーを読む）。initial は、まだ選んでいないときに見せる子のキー */
  view(initial?: string): string | undefined;
}

/** Node が描いた位置（RenderHandle.locate） */
export interface NodeLocation {
  /** node が、この Node が描いたものの中にあるか（ヒットテスト） */
  contains(node: globalThis.Node): boolean;
  /** 描いたものの矩形（要素の無い、文字だけの Node も含む）。何も描いていなければ空 */
  rects(): readonly DOMRect[];
  /** 描いた最上位の要素（並べ替えのアニメーションで動かす） */
  elements(): readonly Element[];
}

/** HTML の描き方の Renderer。フレームワークの Adapter が、HTML の描き方の型を混ぜて描くための renderPart を持つ */
export interface HtmlRenderer extends Renderer {
  /**
   * node と、その子孫のうち HTML の描き方で描くものを描く。framework(node) が真の子孫は描かず、その位置に穴のコメントを入れる
   * （Adapter が、穴の位置にその Node を描く。HtmlPart）。place は node の親と Slot の中の位置（親がフレームワークの型のとき）
   */
  renderPart(node: ResolvedNode, ctx: RenderContext, options: HtmlPartOptions): Promise<HtmlPart>;
}

export interface HtmlPartOptions {
  /** フレームワークで描く Node か（フレームワークで描く型でも、編集モードで畳む Node は HTML の行で描く） */
  framework(node: ResolvedNode): boolean;
  /** node の親と、Slot の中の位置。ルートなら省く */
  place?: { parent: ResolvedNode; index: number };
}

/**
 * HTML の描き方で描いた部分。フレームワークで描く子孫の位置に穴（コメント）がある。
 * 穴のコメントには描くたびに変わる印を入れるので、描いた内容（任意の HTML など）が穴に見せかけたコメントを含んでも、穴にはならない
 */
export interface HtmlPart {
  html: string;
  /** コメントの中身（<!-- と --> の間）が穴なら、そこに描く Node のキー */
  holeOf(comment: string): string | null;
  /** 穴で区切った HTML。文字列の間に、穴の Node を描く（DOM を使わずに描くとき。SSR など） */
  split(): (string | { key: string })[];
}

export interface HtmlComponentArgs {
  node: ResolvedNode;
  props: ResolvedNode["props"];
  /** 子を描いた結果の HTML（Slot 名ごと）。html`…` にそのまま差し込める（エスケープされない） */
  slots: { [slot: string]: SafeHtml };
  ctx: RenderContext;
  /** 親の Node。ルートでは無い。子の描き方が、親の props で描き分けるとき（タブのパネルなど）に使う */
  parent?: ResolvedNode;
  /** 親の Slot の中の位置（0 から）。ルートでは無い */
  index?: number;
}

/** 型 1 つを HTML 文字列に描く関数。props の値のエスケープはこの関数の責任（html`…` を使えば自動でエスケープされる） */
export type HtmlComponent = (args: HtmlComponentArgs) => string | SafeHtml | Promise<string | SafeHtml>;

/** マーカーに入れられるキー。コメントを壊す "--" や ">" を含めない */
const MARKER_KEY = /^[A-Za-z0-9_.:]+(?:-[A-Za-z0-9_.:]+)*$/;

export function markerStart(key: string): string {
  return `<!--${markerText(key)}-->`;
}

export function markerEnd(key: string): string {
  return `<!--${markerText(key, true)}-->`;
}

/** マーカーのコメントの中身（<!-- と --> の間）。コメントを DOM やフレームワークの部品で作る Adapter が使う */
export function markerText(key: string, end = false): string {
  return `${end ? "/" : ""}tj:${checkKey(key)}`;
}

/** コメントの中身がマーカーなら、その Node のキーと、終わりのマーカーか。マーカーでなければ null（markerText の逆） */
export function markerOf(comment: string): { key: string; end: boolean } | null {
  if (comment.startsWith("tj:")) return { key: comment.slice(3), end: false };
  if (comment.startsWith("/tj:")) return { key: comment.slice(4), end: true };
  return null;
}

function checkKey(key: string): string {
  if (!MARKER_KEY.test(key)) throw new Error(`マーカーに使えないキーです: ${key}`);
  return key;
}

/**
 * 型名 → HtmlComponent の対応表から Renderer を作る。
 * 編集モード（と RenderContext.markers）では各 Node の前後にコメントのマーカーを出す（CORE_DESIGN.md 9.3）。
 * 公開モードでは、評価しなかった表示条件（ResolvedNode.when）のある Node を <template> に入れて描く（conditionalHtml）。
 * 編集モードでは条件にかかわらず描く（隠すと選べない・直せない）
 */
export function createHtmlRenderer(components: Readonly<Record<TypeName, HtmlComponent>>): HtmlRenderer {
  /** hole があれば、フレームワークで描く子孫の位置に穴を入れる */
  async function render(
    node: ResolvedNode,
    ctx: RenderContext,
    place?: { parent: ResolvedNode; index: number },
    hole?: { framework(node: ResolvedNode): boolean; comment(key: string): string },
  ): Promise<string> {
    // 畳む Node は、描き方を呼ばずに行を描く（中の子も描かない）
    const collapsed = collapsedOf(ctx, node.key);
    if (collapsed) return markerStart(node.key) + renderCollapsed(collapsed) + markerEnd(node.key);
    const slots: { [slot: string]: SafeHtml } = {};
    for (const [name, children] of Object.entries(node.slots)) {
      const out = await Promise.all(
        children.map((child, index) =>
          hole?.framework(child) ? `<!--${hole.comment(child.key)}-->` : render(child, ctx, { parent: node, index }, hole),
        ),
      );
      slots[name] = rawHtml(out.join(""));
    }
    const component = components[node.type];
    const args = { node, props: node.props, slots, ctx, ...place };
    const html = component ? String(await component(args)) : unknownNode(node, ctx);
    const out = ctx.mode === "publish" && node.when?.length ? conditionalHtml(node.when, html) : html;
    return wantsMarkers(ctx) ? markerStart(node.key) + out + markerEnd(node.key) : out;
  }
  return {
    renderToString: (tree, ctx) => render(tree, ctx),
    async renderPart(node, ctx, { framework, place }) {
      const prefix = `${HOLE_PREFIX}${holeNonce()}:`;
      const html = await render(node, ctx, place, { framework, comment: (key) => prefix + checkKey(key) });
      return {
        html,
        holeOf: (comment) => (comment.startsWith(prefix) ? comment.slice(prefix.length) : null),
        split() {
          const out: (string | { key: string })[] = [];
          let from = 0;
          for (const m of html.matchAll(new RegExp(`<!--${prefix}([^>]*?)-->`, "g"))) {
            out.push(html.slice(from, m.index), { key: m[1]! });
            from = m.index + m[0].length;
          }
          out.push(html.slice(from));
          return out;
        },
      };
    },
  };
}

/** 穴のコメントの頭。続けて描くたびの印と、Node のキーを書く */
const HOLE_PREFIX = "tj-hole:";

/** 穴のコメントに入れる、描くたびに変わる印 */
function holeNonce(): string {
  return [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, "0")).join("");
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
 * context を省くと表示条件を評価せず、条件のあるブロックは <template> に入れて描く（公開ページで applyConditions が評価する）。
 * context は描き方にも RenderContext.context で渡す。
 * 読めない形（後の版の tajushin が保存した形など）なら例外を投げる
 */
export async function renderPublished(snapshot: RootSnapshot, options: ResolveOptions & { renderer: Renderer }): Promise<string> {
  const { renderer, ...resolveOptions } = options;
  const tree = resolvePublished(snapshot, resolveOptions);
  return renderer.renderToString(tree, { mode: "publish", ...(options.context ? { context: options.context } : {}) });
}

/**
 * 保存した内容（RootSnapshot）を、公開ページで描く木にする（renderPublished が描く前にすること。見るだけのプレビュー mountPreview も使う）。
 * 読めない形（後の版の tajushin が保存した形など）なら例外を投げる
 */
export function resolvePublished(snapshot: RootSnapshot, options: ResolveOptions): ResolvedNode {
  return resolve(readSnapshot(snapshot).node, options);
}

/**
 * 編集中だけの見え方（RenderContext.view）。key の Node の子のうち、最後に選んだ子のキー。
 * 公開モードと、まだ中を選んでいないときは undefined。
 * initial には、選んだ子が無いときに見せる子のキーを渡す（初めに開く子を選んだとき、Preview Agent が描き直さずに済む）
 */
export function viewState(ctx: RenderContext, key: string, initial?: string): string | undefined {
  return ctx.mode === "edit" ? ctx.view?.get(key, initial) : undefined;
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
  return attributesHtml(editablePropAttrs(ctx, key));
}

/** 編集時、Node の枠（選択・ホバーの枠と、画面内に出す位置）にする要素に付ける属性 */
export const FRAME_ATTRIBUTE = "data-tj-frame";

/**
 * Node の枠にする要素に付ける属性を返す。編集モードのときだけ出す。付けなければ、描いたもの全体（マーカーの間）を包む箱が枠になる。
 * 描いたものが離れた箱に分かれ、包むと広すぎるとき（タブのパネル。タブの文字と中身が離れ、間にほかのタブの文字がある）に使う
 *
 *   `<div class="panel"${nodeFrame(ctx)}>…</div>`
 */
export function nodeFrame(ctx: RenderContext): string {
  return attributesHtml(nodeFrameAttrs(ctx));
}

/** 編集時、空の要素に出す目印の文言を入れる属性（blocks.css が ::before で出す） */
export const PLACEHOLDER_ATTRIBUTE = "data-tajushin-placeholder";

// ── フレームワークの部品が使う補助（属性は、要素に付ける属性の表で返す。v-bind・{...attrs} などで付ける）──

/**
 * その場で編集できる props の要素に付ける属性（editableProp の表の形）。公開モードでは空。
 * placeholder は、要素が空のときに出す目印の文言
 */
export function editablePropAttrs(ctx: RenderContext, key: string, placeholder?: string): Record<string, string> {
  if (ctx.mode !== "edit") return {};
  return placeholder === undefined ? { [EDITABLE_ATTRIBUTE]: key } : { [EDITABLE_ATTRIBUTE]: key, [PLACEHOLDER_ATTRIBUTE]: placeholder };
}

/** Node の枠にする要素に付ける属性（nodeFrame の表の形）。公開モードでは空 */
export function nodeFrameAttrs(ctx: RenderContext): Record<string, string> {
  return ctx.mode === "edit" ? { [FRAME_ATTRIBUTE]: "" } : {};
}

/**
 * 属性の表を、開始タグに差し込む文字列（先頭に空白）にする。値はエスケープし、空の値は名前だけにする。
 * 開始タグに書けない名前（空白・引用符・> を含むなど）があれば例外を投げる
 */
export function attributesHtml(attrs: Readonly<Record<string, string>>): string {
  return Object.entries(attrs)
    .map(([name, value]) => ` ${checkAttributeName(name)}${value === "" ? "" : `="${escapeHtml(value)}"`}`)
    .join("");
}

/**
 * 評価しなかった表示条件（ResolvedNode.when）のある Node を除いた木。クライアントで描く Renderer（フレームワーク）が、
 * 公開モードで描く前に使う（HTML の Renderer の <template> と applyConditions を使わない。条件は Resolve に context を渡して
 * 評価しておく）。評価できない条件のブロックを出さないのは、applyConditions と同じ。除いた Node ごとに dropped を呼ぶ。
 * ルートに条件があれば null。除くものが無ければ、写さずにそのまま返す
 */
export function withoutPendingConditions(tree: ResolvedNode, dropped?: (node: ResolvedNode) => void): ResolvedNode | null {
  if (tree.when?.length) {
    dropped?.(tree);
    return null;
  }
  let slots = tree.slots;
  for (const [name, children] of Object.entries(tree.slots)) {
    const kept = children.flatMap((child) => withoutPendingConditions(child, dropped) ?? []);
    if (kept.length !== children.length || kept.some((child, i) => child !== children[i])) slots = { ...slots, [name]: kept };
  }
  return slots === tree.slots ? tree : { ...tree, slots };
}

/**
 * フレームワークの部品に渡す props の値。Definition の props ごとに、定義に合わない値（と、値の無いもの）は既定にする。
 * リッチテキストは形式の許可リストに通す（部品は v-html などにそのまま渡せる。編集モードでは、公開でだけ出す属性も落とす）。
 * URL は safeUrl に、画像は safeImageUrl に通す（javascript: などのスクリプトが動く URL を、href・src にそのまま渡さない）。
 * formats はリッチテキストの形式（Definition の format の名前で引く）。既定は標準の形式。
 * 全ブロック共通の余白（inherit のある数値）は、ここでは型ごとの既定になる。余白は blockAttributes（tajushin/blocks/html）が付ける
 */
export function componentProps<D extends Definition>(
  def: D,
  props: Readonly<Record<string, Json>>,
  ctx: RenderContext,
  formats: readonly TextFormat[] = STANDARD_TEXT_FORMATS,
): PropsOf<D> {
  const out: Record<string, Json> = {};
  for (const [key, spec] of Object.entries(def.props)) {
    const value = validValue(spec, props[key]);
    switch (spec.kind) {
      case "url":
        out[key] = safeUrl(String(value));
        break;
      case "image":
        out[key] = safeImageUrl(String(value));
        break;
      case "richText": {
        const format = formats.find((f) => f.name === spec.format);
        if (!format) throw new Error(`${def.type}: props "${key}" の形式 "${spec.format}" がありません（formats に渡してください）`);
        out[key] = sanitizeText(String(value), format, ctx.mode);
        break;
      }
      default:
        out[key] = value;
    }
  }
  return out as PropsOf<D>;
}

/** フレームワークの Adapter が描く Node 1 つ（prepareFrameworkTree が集める） */
export interface FrameworkNode {
  node: ResolvedNode;
  /** 親と、親の Slot の中の位置。ルートでは無い */
  place?: { parent: ResolvedNode; index: number };
  /** フレームワークで描く型なら、部品に渡す props（componentProps で検査したもの） */
  props?: Readonly<Record<string, Json>>;
}

/** フレームワークの Adapter が、1 回の描画の前にそろえる材料 */
export interface FrameworkTree {
  /** 描く木。公開モードでは、評価しなかった表示条件のブロックを除く。ルートを除いたら null */
  tree: ResolvedNode | null;
  /** キー → Node と、その場所・props */
  nodes: ReadonlyMap<string, FrameworkNode>;
  /**
   * HTML の描き方で描いた部分。ルートか、フレームワークで描く型の子の、HTML の描き方の型の Node（と、畳む Node）のキー → 描いたもの。
   * Adapter は、ここにある Node を（フレームワークで描く型でも）この部分で描く
   */
  parts: ReadonlyMap<string, HtmlPart>;
}

export interface FrameworkTreeOptions {
  /** フレームワークで描く型の Definition。無い型は HTML の描き方（html）で描く */
  definitionOf(type: TypeName): Definition | undefined;
  html: HtmlRenderer;
  /** リッチテキストの形式（componentProps）。既定は標準の形式 */
  formats?: readonly TextFormat[];
}

/**
 * フレームワークの Adapter が描く前に、木から材料をそろえる（フレームワークに依らない部分）。
 * フレームワークで描く型の props を検査し、HTML の描き方の部分を穴を開けて描く（非同期。描き方が Promise を返しうる）。
 * 公開モードでは、評価しなかった表示条件のブロックを除き、除いた型をコンソールに知らせる
 */
export async function prepareFrameworkTree(tree: ResolvedNode, ctx: RenderContext, options: FrameworkTreeOptions): Promise<FrameworkTree> {
  const dropped = new Set<TypeName>();
  const root = ctx.mode === "publish" ? withoutPendingConditions(tree, (node) => dropped.add(node.type)) : tree;
  if (dropped.size > 0) {
    console.warn(`[tajushin] 評価しなかった表示条件のブロック（${[...dropped].join("・")}）を描きませんでした。Resolve に context を渡してください`);
  }
  // フレームワークで描く Node の Definition。畳む Node は、フレームワークで描く型でも HTML の部分（行）にする
  // （HTML の Renderer の穴と、Adapter が parts にある Node を部分として描くのと、同じこの規則で決まる）
  const definitionOf = (node: ResolvedNode): Definition | undefined =>
    collapsedOf(ctx, node.key) ? undefined : options.definitionOf(node.type);
  const framework = (node: ResolvedNode): boolean => definitionOf(node) !== undefined;
  const nodes = new Map<string, FrameworkNode>();
  const parts = new Map<string, HtmlPart>();
  const tasks: Promise<void>[] = [];
  const walk = (node: ResolvedNode, place?: { parent: ResolvedNode; index: number }): void => {
    const def = definitionOf(node);
    nodes.set(node.key, { node, place, props: def && componentProps(def, node.props, ctx, options.formats) });
    if (!def && (place === undefined || framework(place.parent))) {
      tasks.push(options.html.renderPart(node, ctx, { framework, place }).then((part) => void parts.set(node.key, part)));
    }
    if (collapsedOf(ctx, node.key)) return; // 中の子は描かない
    for (const children of Object.values(node.slots)) children.forEach((child, index) => walk(child, { parent: node, index }));
  };
  if (root) walk(root);
  await Promise.all(tasks);
  return { tree: root, nodes, parts };
}

/**
 * HTML の部分を <template> で解析し（中身は動かず、画像も読み込まない）、RenderContext.inert（編集時の Agent の無害化）を通す。
 * フレームワークの Adapter が、クライアントで描くとき、フレームワークの要素に組み直す前に呼ぶ。ブラウザでだけ使える
 */
export function parseHtmlPart(part: HtmlPart, ctx: RenderContext): DocumentFragment {
  const template = document.createElement("template");
  template.innerHTML = part.html;
  // 畳んだ行（renderCollapsed の <template>）を、置き場所に合う要素にして取り出す。無害化より前に（取り出した中身も無害化する）
  if (ctx.mode === "edit" && ctx.collapsed?.size) expandCollapsed(template.content);
  ctx.inert?.(template.content);
  return template.content;
}

/** 要素の属性 1 つ。名前空間のある属性（xlink:href など）は ns を持つ */
export interface ElementAttribute {
  name: string;
  value: string;
  ns: string | null;
}

/** 解析した要素の属性を控える（フレームワークの要素に組み直すとき、解析した DOM を持ち続けないように） */
export function attributesOf(el: Element): ElementAttribute[] {
  return [...el.attributes].map((a) => ({ name: a.name, value: a.value, ns: a.namespaceURI }));
}

/** syncAttributes が要素に前に付けた属性 */
const syncedAttributes = new WeakMap<Element, readonly ElementAttribute[]>();

/**
 * 要素の属性を attrs に合わせる。フレームワークの属性に直さず、名前のまま付ける（class・style の文字列・on*・SVG の xlink など）。
 * 前に付けた属性と比べ、描いたものから外れた属性を外し、変わった属性を付け直す。今の DOM とは比べない
 * （描いた後で動き（enableBlocks の開閉・タブ）が変えた属性を、描いたものが変わらない限り、描き直しで戻さないため）。
 * 名前空間のある属性は setAttributeNS で付ける（React の ref・Svelte の attachment が使う）
 */
export function syncAttributes(el: Element, attrs: readonly ElementAttribute[]): void {
  const before = syncedAttributes.get(el) ?? [];
  for (const { name } of before) if (!attrs.some((a) => a.name === name)) el.removeAttribute(name);
  for (const { name, value, ns } of attrs) {
    if (before.some((a) => a.name === name && a.value === value)) continue;
    if (ns) el.setAttributeNS(ns, name, value);
    else el.setAttribute(name, value);
  }
  syncedAttributes.set(el, attrs);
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
