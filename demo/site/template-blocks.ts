import { defineType, type Json } from "tajushin/core";
import { marginProps } from "tajushin/blocks";
import { blockComponent, editable, valid } from "tajushin/blocks/html";
import { editableProp, escapeHtml, html, propString, type HtmlComponent, type RenderContext, type SafeHtml } from "tajushin/renderer";

// テンプレートのブロック。Definition の template に、そのブロックを持つテンプレートの名前を書く。
// そのテンプレートで開いたときだけ描かれる（ほかのテンプレート・このページ・公開ページには出ない）。
//   テンプレート固有ブロック（templateBlocks）… テンプレートが置く。利用者は追加・削除できない（パレットに出ず、
//     削除もできない）。設定（props）の変更と移動はできる。どれも、画像枠を SVG で描いたカードを並べる固定のブロック。
//     カードの中身はテンプレートが決め、利用者は変えられない。お知らせカードは、カードの上にブロックを置ける
//   テンプレートが提供するブロック（templateProvidedBlocks。addable: true）… パレットの、テンプレートの名前の見出しの下に出て、
//     利用者が追加・削除できる

/** テンプレートの名前。mountEditor の template に渡す */
export const TEMPLATES = { notice: "notice", lp: "lp", campaign: "campaign" } as const;

// #region noticeCards
const titleProp = (fallback: string) =>
  ({ kind: "string", label: "見出し", default: fallback, inline: true }) as const;

/** テンプレート（URL）notice.html の「ほかのお知らせ」 */
export const noticeCards = defineType({
  type: "demo:notice-cards",
  version: 1,
  groups: ["block"],
  template: TEMPLATES.notice,
  props: {
    title: titleProp("ほかのお知らせ"),
    count: {
      kind: "enum",
      label: "表示する件数",
      options: [
        { value: "1", label: "1 件" },
        { value: "2", label: "2 件" },
        { value: "3", label: "3 件" },
      ],
      default: "3",
    },
  },
  // カードの上に、利用者がブロックを置ける（テンプレート固有ブロックでも、中のブロックは追加・削除できる）
  slots: {
    intro: { kind: "blocks", accept: { groups: ["block"] }, label: "カードの上" },
  },
  editor: { label: "お知らせカード" },
});
// #endregion noticeCards

/** テンプレート（静的HTML）の「ほかの特集」。テンプレートの骨格として、利用者が動かせないようにする（movable: false） */
export const lpCards = defineType({
  type: "demo:lp-cards",
  version: 1,
  groups: ["block"],
  template: TEMPLATES.lp,
  movable: false,
  props: {
    title: titleProp("ほかの特集"),
    columns: {
      kind: "enum",
      label: "列の数",
      options: [
        { value: "2", label: "2 列" },
        { value: "3", label: "3 列" },
      ],
      default: "3",
    },
  },
  slots: {},
  editor: { label: "特集カード" },
});

/** テンプレート（動的）の「キャンペーン対象の商品」 */
export const campaignCards = defineType({
  type: "demo:campaign-cards",
  version: 1,
  groups: ["block"],
  template: TEMPLATES.campaign,
  props: {
    title: titleProp("キャンペーン対象の商品"),
    order: {
      kind: "enum",
      label: "並び順",
      options: [
        { value: "recommended", label: "おすすめ順" },
        { value: "price", label: "価格の安い順" },
      ],
      default: "recommended",
    },
  },
  slots: {},
  editor: { label: "商品カード" },
});

/** テンプレート固有ブロック（ページを作るときに、seed.ts の addTemplateBlocks が置く） */
export const templateBlocks = [noticeCards, lpCards, campaignCards];

// #region noticeBanner
/** テンプレート（URL）notice.html が提供する、利用者が追加できるブロック。お知らせの帯 */
export const noticeBanner = defineType({
  type: "demo:notice-banner",
  version: 1,
  groups: ["block"],
  template: TEMPLATES.notice,
  addable: true,
  props: {
    text: { kind: "string", label: "文", default: "臨時休業のお知らせ", inline: true },
    tone: {
      kind: "enum",
      label: "種類",
      options: [
        { value: "info", label: "お知らせ" },
        { value: "important", label: "重要" },
      ],
      default: "info",
    },
    ...marginProps(),
  },
  slots: {},
  editor: { label: "お知らせの帯" },
});
// #endregion noticeBanner

/** テンプレートが提供する、利用者が追加できるブロック */
export const templateProvidedBlocks = [noticeBanner];

// ───────────── 描き方 ─────────────

interface Card {
  meta: string;
  title: string;
  /** 画像枠の色 */
  tone: string;
}

const NOTICES: readonly Card[] = [
  { meta: "2026年11月1日", title: "年末年始の営業について", tone: "#2563eb" },
  { meta: "2026年10月15日", title: "会員ページをリニューアルしました", tone: "#16a34a" },
  { meta: "2026年10月1日", title: "秋のセミナーの申し込みを始めました", tone: "#c2410c" },
];

const FEATURES: readonly Card[] = [
  { meta: "特集", title: "はじめての方へ", tone: "#9333ea" },
  { meta: "特集", title: "導入事例を読む", tone: "#db2777" },
  { meta: "特集", title: "よくある質問", tone: "#0891b2" },
];

/** キャンペーンの色相。月ごとに変える。テンプレート（動的）の見出しと商品カードで同じものを使う */
export function campaignHue(date = new Date()): number {
  return (date.getMonth() * 30) % 360;
}

/** キャンペーン対象の商品（実際には API から取るなど）。並びはおすすめ順 */
const CAMPAIGN_ITEMS = [
  { name: "スターターセット", price: 3980 },
  { name: "定期便（3か月）", price: 9800 },
  { name: "ギフトカード", price: 5000 },
];

/** カードの画像枠。画像の代わりに SVG で枠と絵柄を描く。色は CSS の --card-tone（currentColor）で決まる */
function cardImage(): string {
  return `<svg class="card-image" viewBox="0 0 160 90" role="img" aria-label="画像">
    <rect x="6" y="6" width="148" height="78" rx="4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="5 4" opacity="0.5" />
    <circle cx="60" cy="34" r="8" fill="currentColor" opacity="0.5" />
    <path d="M38 68 L62 46 L76 58 L94 38 L122 68 Z" fill="currentColor" opacity="0.8" />
  </svg>`;
}

/** カードを並べたブロック。見出しはその場で編集できる（中身はエスケープした値だけにする） */
function cardsBlock(
  title: Json | undefined,
  cards: readonly Card[],
  ctx: RenderContext,
  options: {
    /** 列の数の上限。狭いときは、カードが細くなりすぎないよう列を減らす（site.css の .card-list--columns） */
    columns?: number;
    /** カードの上に置く、利用者のブロック（お知らせカードだけ） */
    intro?: SafeHtml | string;
  } = {},
): string {
  const { columns, intro = "" } = options;
  const items = cards
    .map(
      (card) => `<li>
      <a class="card" href="#" style="--card-tone: ${escapeHtml(card.tone)}">
        ${cardImage()}
        <span class="card-body">
          <span class="card-meta">${escapeHtml(card.meta)}</span>
          <span class="card-title">${escapeHtml(card.title)}</span>
        </span>
      </a>
    </li>`,
    )
    .join("");
  return `<section class="cards">
  <h2 class="cards-title"${editableProp(ctx, "title")}>${escapeHtml(propString(title))}</h2>
  ${intro}
  <ul class="card-list${columns ? ` card-list--columns" style="--card-columns: ${columns}` : ""}">${items}</ul>
</section>`;
}

/** お知らせの帯。基本ブロックと同じ余白が付くよう、blockComponent で作る */
const noticeBannerComponent = blockComponent(noticeBanner, ({ props, ctx }) => {
  const tone = valid(noticeBanner.props.tone, props.tone);
  return html`<p class="notice-banner notice-banner--${tone}"><span${editable(ctx, "text", "（文なし）")}>${propString(props.text)}</span></p>`;
});

export const templateBlockComponents: Record<string, HtmlComponent> = {
  [noticeCards.type]: ({ node, props, slots, ctx }) => {
    const count = Number(propString(props.count, "3")) || 3;
    // カードの上のブロック。編集時は、空でも置き場所を出す（選んでブロックを追加できるように）
    const empty = (node.slots.intro ?? []).length === 0;
    const intro = !empty
      ? html`<div class="cards-intro tajushin-slot">${slots.intro ?? ""}</div>`
      : ctx.mode === "edit"
        ? html`<p class="cards-intro-empty">（お知らせカードを選んでブロックを追加すると、ここに入ります）</p>`
        : "";
    return cardsBlock(props.title, NOTICES.slice(0, count), ctx, { intro });
  },

  [lpCards.type]: ({ props, ctx }) => {
    const columns = propString(props.columns) === "2" ? 2 : 3;
    return cardsBlock(props.title, FEATURES, ctx, { columns });
  },

  [campaignCards.type]: ({ props, ctx }) => {
    const hue = campaignHue(); // テンプレートの見出しと同じく、月ごとに色を変える
    // 色は商品ごとに決め、並べ替えても変わらないようにする
    const cards = CAMPAIGN_ITEMS.map((item, i) => ({
      price: item.price,
      meta: `${item.price.toLocaleString("ja-JP")} 円`,
      title: item.name,
      tone: `hsl(${(hue + i * 40) % 360} 60% 45%)`,
    }));
    if (propString(props.order) === "price") cards.sort((a, b) => a.price - b.price);
    return cardsBlock(props.title, cards, ctx);
  },

  [noticeBanner.type]: noticeBannerComponent,
};
