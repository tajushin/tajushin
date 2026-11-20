import type { Definition, EnumProp, ResolvedNode, TypeName } from "../../core/index";
import { html, nodeFrame, propString, rawHtml, viewState, type HtmlComponent, type RenderContext } from "../../renderer/index";
import { headingTag } from "../shared/choices";
import { blockComponent, type CommonRegions } from "../shared/component";
import { editable, propSpecs, valid } from "../shared/props";
import { tabPanel, tabs } from "./definition";

/** パネルの要素の id（タブと見出しのボタンの aria-controls が指す） */
const panelId = (panel: ResolvedNode): string => `tajushin-tabpanel-${panel.key}`;
/** タブの要素の id（タブとして見せている間、パネルの aria-labelledby が指す） */
const tabId = (panel: ResolvedNode): string => `tajushin-tab-${panel.key}`;
/** 見出しのボタンの id（アコーディオンの間、パネルの aria-labelledby が指す） */
const toggleId = (panel: ResolvedNode): string => `tajushin-tabtoggle-${panel.key}`;

/** 文字の無いタブに出す、番号の文字（i は 0 から）。公開時の文字と、編集時の空の目印に使う */
const untitled = (i: number): string => `タブ ${i + 1}`;

/**
 * タブの型 → その型の見出しのレベルの定義（派生なら派生の選択肢と既定）。タブの描き方を作るときに覚え、パネルの描き方が親のタブの型で引く。
 * パネルの型はどのタブ（派生も）でも同じで親の Definition を知らず、描くのは子が先なので、親の描き方から渡すこともできないため
 */
const levelSpecs = new Map<TypeName, EnumProp>();

/** パネルの見出しの要素の名前。親のタブの型の見出しのレベルの定義で検査する（タブの描き方を作っていない型なら h2〜h6、ほかは h3） */
function panelHeading(tabs: ResolvedNode | undefined): string {
  const spec = tabs && levelSpecs.get(tabs.type);
  if (!spec) return headingTag(tabs?.props.level);
  const level = valid(spec, tabs.props.level);
  return /^h[1-6]$/.test(level) ? level : headingTag(level);
}

/** タブの文字。空なら「タブ 1」のように番号で出す（i は 0 から） */
function tabTitle(panel: ResolvedNode, i: number): string {
  return propString(panel.props.title).trim() || untitled(i);
}

/**
 * 開くタブ（0 から）。tabs はタブの Node。編集時は、最後に中を選んだパネル（Preview Agent が持つ見え方。閉じたタブの中を
 * 選べばそのタブになる）。無ければ props の「初めに開くタブ」（1 から。タブの数より大きければ最後のタブ）。
 * タブとパネルの描き方の両方が使う（パネルはタブの Definition を知らないので、値の範囲は数の形だけを見る）
 */
function openIndex(tabs: ResolvedNode, ctx: RenderContext): number {
  const panels = tabs.slots.panels ?? [];
  const value = Number(tabs.props.initial);
  const initial = Math.max(0, Math.min(Number.isInteger(value) && value >= 1 ? value - 1 : 0, panels.length - 1));
  const viewed = viewState(ctx, tabs.key, panels[initial]?.key);
  const selected = viewed === undefined ? -1 : panels.findIndex((panel) => panel.key === viewed);
  return selected >= 0 ? selected : initial;
}

/**
 * タブ。描き方は公開と編集で形が違う。
 *
 * 公開時（JavaScript が付く前も読めるよう、パネルを見出し付きで縦に並べて描く。enableTabs がタブにする）:
 *   <div class="tajushin-tabs tajushin-tabs--stack" data-tajushin-initial="0">
 *     <div class="tajushin-tabs__list"><button class="tajushin-tabs__tab" id="…" aria-controls="…">…</button>…</div>
 *     （パネル。tabPanelComponent が描く）
 *   </div>
 *
 * 編集時（開いているパネルの中身だけを描く。タブの文字はパネルの Node の中に描き、その場で編集できるようにする）:
 *   <div class="tajushin-tabs tajushin-tabs--stack tajushin-tabs--edit">（パネルごとに、タブの文字と、開いていれば中身）</div>
 *
 * 区画は共通のもの（attrs・wrap）だけ
 */
export function tabsComponent(def: Definition = tabs, regions: CommonRegions = {}): HtmlComponent {
  // count・initial は描き方では検査しないが、無い派生（props の種類を変えたものなど）に先に気付けるよう確かめる
  const specs = propSpecs(def, { count: "number", initial: "number", narrow: "enum", level: "enum" });
  levelSpecs.set(def.type, specs.level);
  return blockComponent(
    def,
    ({ node, props, slots, ctx }) => {
      const narrow = valid(specs.narrow, props.narrow);
      if (ctx.mode === "edit") {
        return html`<div class="tajushin-tabs tajushin-tabs--${narrow} tajushin-tabs--edit">${slots.panels ?? ""}</div>`;
      }
      const list = (node.slots.panels ?? []).map(
        (panel, i) =>
          html`<button type="button" class="tajushin-tabs__tab" id="${tabId(panel)}" aria-controls="${panelId(panel)}">${tabTitle(panel, i)}</button>`,
      );
      return html`<div class="tajushin-tabs tajushin-tabs--${narrow}" data-tajushin-initial="${openIndex(node, ctx)}"><div class="tajushin-tabs__list">${list}</div>${slots.panels ?? ""}</div>`;
    },
    regions,
  );
}

/**
 * タブのパネルの区画。共通の区画のうち attrs だけ（wrap は無い）。attrs は、公開時も編集時もパネルの入れ物（tajushin-tabs__section）に付く。
 * 入れ物は、タブの切り替え（enableTabs）と tabs.css がタブの直の子として探すので、ほかの要素で包めない
 */
export type TabPanelRegions = Pick<CommonRegions, "attrs">;

/**
 * タブのパネル。
 *
 * 公開時:
 *   <div class="tajushin-tabs__section">
 *     <h3 class="tajushin-tabs__heading"><button class="tajushin-tabs__toggle" aria-expanded="true" aria-controls="…">
 *       <span class="tajushin-tabs__title">…</span><span class="tajushin-tabs__icon"></span></button></h3>
 *     <div class="tajushin-tabs__panel" id="…"><div class="tajushin-tabs__inner">
 *       <div class="tajushin-tabs__body tajushin-slot">（中のブロック）</div></div></div>
 *   </div>
 * 見出しは、縦に積むときと JavaScript が付く前に出す（タブとして見せている間は隠す）。
 * アコーディオンの開け閉めは、外側（panel）の grid-template-rows を 0fr ↔ 1fr で動かし、内側（inner）で切り取る（ディスクロージャーと同じ）。
 *
 * 編集時:
 *   <div class="tajushin-tabs__section">
 *     <span class="tajushin-tabs__tab">（タブの文字。その場で編集する）</span>
 *     <div class="tajushin-tabs__panel">…</div>（開いているパネルだけ）
 *   </div>
 * タブの文字を押すとこのパネルが選ばれ、Preview Agent がこのパネルを開いて描き直す。
 * 入れ物（section）は、attrs を公開時と同じ要素に付けるためのもの。tabs.css が display: contents にし、タブの文字とパネルを
 * タブの入れ物の flex に直に並べる。入れ物は箱を持たないので、Node の枠（nodeFrame）は、開いたパネルは中身の入れ物、
 * 閉じたパネルはタブの文字にする
 */
export function tabPanelComponent(def: Definition = tabPanel, regions: TabPanelRegions = {}): HtmlComponent {
  return blockComponent(
    def,
    ({ node, props, slots, ctx, parent, index = 0 }) => {
      if (ctx.mode === "edit") {
        const open = !parent || openIndex(parent, ctx) === index;
        // 空白だけの文字は空にする（:empty で番号の目印を出し、公開時の「タブ N」と同じに見せる）
        const title = propString(props.title).trim() ? propString(props.title) : "";
        // 閉じたパネルは、タブの文字を Node の枠にする（入れ物は display: contents で箱を持たない）
        const tab = html`<span class="tajushin-tabs__tab${open ? " tajushin-tabs__tab--selected" : ""}"${rawHtml(open ? "" : nodeFrame(ctx))}><span class="tajushin-tabs__title"${editable(ctx, "title", untitled(index))}>${title}</span><span class="tajushin-tabs__icon" aria-hidden="true"></span></span>`;
        if (!open) return html`<div class="tajushin-tabs__section">${tab}</div>`;
        const content = node.slots.content?.length ? slots.content : html`<p class="tajushin-tabs__empty">中身なし</p>`;
        return html`<div class="tajushin-tabs__section">${tab}<div class="tajushin-tabs__panel"${rawHtml(nodeFrame(ctx))}><div class="tajushin-tabs__inner"><div class="tajushin-tabs__body tajushin-slot">${content}</div></div></div></div>`;
      }
      const tag = panelHeading(parent);
      const id = panelId(node);
      return html`<div class="tajushin-tabs__section"><${tag} class="tajushin-tabs__heading"><button type="button" class="tajushin-tabs__toggle" id="${toggleId(node)}" aria-expanded="true" aria-controls="${id}"><span class="tajushin-tabs__title">${tabTitle(node, index)}</span><span class="tajushin-tabs__icon" aria-hidden="true"></span></button></${tag}><div class="tajushin-tabs__panel" id="${id}"><div class="tajushin-tabs__inner"><div class="tajushin-tabs__body tajushin-slot">${slots.content}</div></div></div></div>`;
    },
    // wrap は受けない（JavaScript から渡されても使わない）
    { attrs: regions.attrs },
  );
}
