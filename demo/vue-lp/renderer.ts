import { basicBlockComponents } from "tajushin/blocks/html";
import { createVueRenderer, vueBlock } from "tajushin/vue";
import CardGrid from "./components/CardGrid.vue";
import FeatureCard from "./components/FeatureCard.vue";
import LpPage from "./components/LpPage.vue";
import PricingCard from "./components/PricingCard.vue";
import TestimonialCard from "./components/TestimonialCard.vue";
import { cardGrid, featureCard, lpPage, pricingCard, testimonialCard } from "../lp/definitions";

// LP の Renderer。公開ページ（renderer.Content）とプレビュー（Preview Agent が renderer.mount で描く）で同じものを使う。
// ページとカードは Vue の部品で、見出し・本文・ボタン・グリッドなどは基本ブロックセットの HTML の描き方で描く
// （基本ブロックのグリッドの中に、Vue のカードを置ける）

export const renderer = createVueRenderer({
  blocks: [
    vueBlock(lpPage, LpPage),
    vueBlock(cardGrid, CardGrid),
    vueBlock(featureCard, FeatureCard),
    vueBlock(pricingCard, PricingCard),
    vueBlock(testimonialCard, TestimonialCard),
  ],
  html: basicBlockComponents,
});
