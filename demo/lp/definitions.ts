import { Registry, defineType, type BlockSet } from "tajushin/core";
import { basicBlocks, commonMarginProps, marginProps } from "tajushin/blocks";

// LP（タスク帳）の Definition。Vue の LP（demo/vue-lp/）・React の LP（demo/react-lp/）・Svelte の LP（demo/svelte-lp/）が共通に使う。
// Definition には描き方の都合を入れない。描き方は、それぞれの components/ の部品と renderer.ts

/** LP のページ（ルート）。全ブロック共通の余白を持ち、本文に "block" グループの型を置ける */
export const lpPage = defineType({
  type: "lp:page",
  version: 1,
  groups: [],
  props: commonMarginProps(),
  slots: {
    main: { kind: "blocks", accept: { groups: ["block"] }, label: "本文" },
  },
  editor: { label: "LP" },
});

/** カードのグループ。カードの並びには、カードだけを置ける（カードは "block" でもあるので、ページや基本ブロックの中にも置ける） */
const CARD = "lp-card";

/** カードを列に並べる入れ物 */
export const cardGrid = defineType({
  type: "lp:card-grid",
  version: 1,
  groups: ["block"],
  props: {
    columns: { kind: "number", label: "列の数", default: 3, min: 1, max: 4, select: true, hint: "狭い画面（600px 以下）では 1 列に並べます。" },
    ...marginProps(),
  },
  slots: {
    cards: { kind: "blocks", accept: { groups: [CARD] }, label: "カード" },
  },
  editor: { label: "カードの並び" },
});

/** 特長のカード（アイコン・見出し・説明） */
export const featureCard = defineType({
  type: "lp:feature-card",
  version: 1,
  groups: ["block", CARD],
  props: {
    icon: {
      kind: "enum",
      label: "アイコン",
      options: [
        { value: "bolt", label: "稲妻（速さ）" },
        { value: "shield", label: "盾（安心）" },
        { value: "users", label: "人（チーム）" },
        { value: "chart", label: "グラフ（分析）" },
      ],
      default: "bolt",
    },
    title: { kind: "string", label: "見出し", default: "特長の見出し", inline: true },
    body: { kind: "richText", label: "説明", format: "html-block", default: "<p>特長の説明</p>" },
    ...marginProps(),
  },
  slots: {},
  editor: { label: "特長カード" },
});

/** 料金プランのカード */
export const pricingCard = defineType({
  type: "lp:pricing-card",
  version: 1,
  groups: ["block", CARD],
  props: {
    plan: { kind: "string", label: "プラン名", default: "ベーシック", inline: true },
    price: { kind: "string", label: "価格", default: "¥980", inline: true },
    period: {
      kind: "enum",
      label: "期間",
      options: [
        { value: "month", label: "月ごと" },
        { value: "year", label: "年ごと" },
        { value: "once", label: "買い切り" },
      ],
      default: "month",
    },
    features: { kind: "richText", label: "含まれるもの", format: "html-list", default: "<li>含まれるもの</li>" },
    ctaLabel: { kind: "string", label: "ボタンの文字", default: "申し込む", inline: true },
    ctaUrl: { kind: "url", label: "ボタンのリンク先", default: "#" },
    featured: { kind: "boolean", label: "おすすめとして目立たせる", default: false },
    ...marginProps(),
  },
  slots: {},
  editor: { label: "料金カード" },
});

/** お客様の声のカード */
export const testimonialCard = defineType({
  type: "lp:testimonial-card",
  version: 1,
  groups: ["block", CARD],
  props: {
    quote: { kind: "richText", label: "声", format: "html-block", default: "<p>お客様の声</p>" },
    name: { kind: "string", label: "名前", default: "お名前", inline: true },
    role: { kind: "string", label: "肩書き", default: "", inline: true },
    photo: { kind: "image", label: "写真", default: "" },
    rating: { kind: "number", label: "評価（星の数）", default: 5, min: 0, max: 5, select: true },
    ...marginProps(),
  },
  slots: {},
  editor: { label: "お客様の声カード" },
});

/** パレットで、基本ブロックセットより上に出すブロックセット */
export const lpBlockSet: BlockSet = {
  name: "lp:cards",
  label: "LP のカード",
  blocks: [cardGrid, featureCard, pricingCard, testimonialCard],
};

export const registry = new Registry([lpPage, ...lpBlockSet.blocks, ...basicBlocks]);
