import { basicBlockComponents } from "tajushin/blocks/html";
import { createReactRenderer, reactBlock } from "tajushin/react";
import { cardGrid, featureCard, lpPage, pricingCard, testimonialCard } from "../lp/definitions";
import { CardGrid } from "./components/CardGrid";
import { FeatureCard } from "./components/FeatureCard";
import { LpPage } from "./components/LpPage";
import { PricingCard } from "./components/PricingCard";
import { TestimonialCard } from "./components/TestimonialCard";

// LP の Renderer。公開ページ（renderer.Content）とプレビュー（Preview Agent が renderer.mount で描く）で同じものを使う。
// ページとカードは React の部品で、見出し・本文・ボタン・グリッドなどは基本ブロックセットの HTML の描き方で描く
// （基本ブロックのグリッドの中に、React のカードを置ける）。Definition と CSS は Vue の LP と共通（demo/lp/）

export const renderer = createReactRenderer({
  blocks: [
    reactBlock(lpPage, LpPage),
    reactBlock(cardGrid, CardGrid),
    reactBlock(featureCard, FeatureCard),
    reactBlock(pricingCard, PricingCard),
    reactBlock(testimonialCard, TestimonialCard),
  ],
  html: basicBlockComponents,
});
