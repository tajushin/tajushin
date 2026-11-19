import type { Definition, ResolvedNode } from "../../core/index";
import { html, propString, rawHtml, viewState, viewSwitch, type HtmlComponent, type RenderContext } from "../../renderer/index";
import { blockComponent, type CommonRegions } from "../shared/component";
import { editable, propSpecs, valid } from "../shared/props";
import { tabPanel, tabs } from "./definition";

const TAGS = new Set(["h2", "h3", "h4", "h5", "h6"]);

/** パネルの要素の id（タブの aria-controls・見出しのボタンの aria-controls が指す） */
export const tabPanelId = (panel: ResolvedNode): string => `tajushin-tabpanel-${panel.key}`;
/** タブの要素の id（パネルの aria-labelledby が指す） */
export const tabId = (panel: ResolvedNode): string => `tajushin-tab-${panel.key}`;

/** タブの文字。空なら「タブ 1」のように番号で出す（i は 0 から） */
function tabTitle(panel: ResolvedNode, i: number): string {
  return propString(panel.props.title).trim() || `タブ ${i + 1}`;
}

/** タブのパネル（parts の Slot の子）。Slot の名前は問わない（派生で名前を変えても読めるように） */
function panelsOf(node: ResolvedNode, def: Definition): ResolvedNode[] {
  const slot = Object.entries(def.slots).find(([, spec]) => spec.kind === "parts")?.[0];
  return slot ? (node.slots[slot] ?? []) : [];
}

/**
 * 開くタブ（0 から）。tabs はタブの Node。編集時はプレビューで切り替えたもの（Preview Agent が持つ状態）、
 * 無ければ props の「初めに開くタブ」（1 から）。タブの数より大きければ最後のタブ。
 * タブとパネルの描き方の両方が使う（パネルはタブの Definition を知らないので、値の範囲は数の形だけを見る）
 */
function openIndex(tabs: ResolvedNode, count: number, ctx: RenderContext): number {
  const viewed = Number(viewState(ctx, tabs.key));
  const initial = Number(tabs.props.initial);
  const index = Number.isInteger(viewed) && viewed >= 0 ? viewed : Number.isInteger(initial) && initial >= 1 ? initial - 1 : 0;
  return Math.max(0, Math.min(index, count - 1));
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
  // count・initial は描き方では読まないが、無い派生（props の種類を変えたものなど）に先に気付けるよう確かめる
  const specs = propSpecs(def, { count: "number", initial: "number", narrow: "enum" });
  return blockComponent(
    def,
    ({ node, props, slots, ctx }) => {
      const panels = panelsOf(node, def);
      const narrow = valid(specs.narrow, props.narrow);
      if (ctx.mode === "edit") {
        return html`<div class="tajushin-tabs tajushin-tabs--${narrow} tajushin-tabs--edit">${slots.panels ?? ""}</div>`;
      }
      const open = openIndex(node, panels.length, ctx);
      const list = panels.map(
        (panel, i) =>
          html`<button type="button" class="tajushin-tabs__tab" id="${tabId(panel)}" aria-controls="${tabPanelId(panel)}">${tabTitle(panel, i)}</button>`,
      );
      return html`<div class="tajushin-tabs tajushin-tabs--${narrow}" data-tajushin-initial="${open}"><div class="tajushin-tabs__list">${list}</div>${slots.panels ?? ""}</div>`;
    },
    regions,
  );
}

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
 *   <span class="tajushin-tabs__tab">（タブの文字。その場で編集する）</span>
 *   <div class="tajushin-tabs__panel">…</div>（開いているパネルだけ）
 * タブの文字には、押すとこのパネルに切り替える印（viewSwitch）を付ける
 */
export function tabPanelComponent(def: Definition = tabPanel, regions: CommonRegions = {}): HtmlComponent {
  return blockComponent(
    def,
    ({ node, props, slots, ctx, parent }) => {
      // 兄弟の中の位置（タブの番号）。親の、このパネルを入れた Slot から求める
      const siblings = parent ? (Object.values(parent.slots).find((children) => children.includes(node)) ?? [node]) : [node];
      const index = Math.max(0, siblings.indexOf(node));
      const body = (node.slots.content ?? []).length > 0 ? (slots.content ?? html``) : null;

      if (ctx.mode === "edit") {
        const open = parent ? openIndex(parent, siblings.length, ctx) === index : true;
        const toggle = parent ? rawHtml(viewSwitch(ctx, parent.key, String(index))) : "";
        const tab = html`<span class="tajushin-tabs__tab${open ? " tajushin-tabs__tab--selected" : ""}"${toggle}><span class="tajushin-tabs__title"${editable(ctx, "title", `タブ ${index + 1}`)}>${propString(props.title)}</span><span class="tajushin-tabs__icon" aria-hidden="true"></span></span>`;
        if (!open) return tab;
        const content = body ?? html`<p class="tajushin-tabs__empty">中身なし</p>`;
        return html`${tab}<div class="tajushin-tabs__panel"><div class="tajushin-tabs__inner"><div class="tajushin-tabs__body tajushin-slot">${content}</div></div></div>`;
      }
      const level = String(parent?.props.level ?? "");
      const tag = TAGS.has(level) ? level : "h3";
      return html`<div class="tajushin-tabs__section"><${tag} class="tajushin-tabs__heading"><button type="button" class="tajushin-tabs__toggle" id="tajushin-tabtoggle-${node.key}" aria-expanded="true" aria-controls="${tabPanelId(node)}"><span class="tajushin-tabs__title">${tabTitle(node, index)}</span><span class="tajushin-tabs__icon" aria-hidden="true"></span></button></${tag}><div class="tajushin-tabs__panel" id="${tabPanelId(node)}"><div class="tajushin-tabs__inner"><div class="tajushin-tabs__body tajushin-slot">${body}</div></div></div></div>`;
    },
    regions,
  );
}
