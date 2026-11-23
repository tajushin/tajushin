import { basicBlockComponents } from "tajushin/blocks/html";
import { createSvelteRenderer, svelteBlock } from "tajushin/svelte";
import { cardGrid, featureCard, lpPage, pricingCard, testimonialCard } from "../lp/definitions";
import CardGrid from "./components/CardGrid.svelte";
import FeatureCard from "./components/FeatureCard.svelte";
import LpPage from "./components/LpPage.svelte";
import PricingCard from "./components/PricingCard.svelte";
import TestimonialCard from "./components/TestimonialCard.svelte";

// LP の Renderer。公開ページ（Content）とプレビュー（Preview Agent が renderer.mount で描く）で同じものを使う。
// ページとカードは Svelte の部品で、見出し・本文・ボタン・グリッドなどは基本ブロックセットの HTML の描き方で描く
// （基本ブロックのグリッドの中に、Svelte のカードを置ける）。Definition と CSS は Vue・React の LP と共通（demo/lp/）

export const renderer = createSvelteRenderer({
  blocks: [
    svelteBlock(lpPage, LpPage),
    svelteBlock(cardGrid, CardGrid),
    svelteBlock(featureCard, FeatureCard),
    svelteBlock(pricingCard, PricingCard),
    svelteBlock(testimonialCard, TestimonialCard),
  ],
  html: basicBlockComponents,
});
