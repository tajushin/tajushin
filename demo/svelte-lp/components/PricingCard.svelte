<script lang="ts">
  import { isEmpty } from "tajushin/blocks/html";
  import { useTajushin, type SvelteBlockProps } from "tajushin/svelte";
  import { PERIODS } from "../../lp/cards";
  import type { pricingCard } from "../../lp/definitions";

  // 料金カード。含まれるものは箇条書き（html-list。値は li の並びで、ul がその場で編集する要素）
  let { plan, price, period, features, ctaLabel, ctaUrl, featured }: SvelteBlockProps<typeof pricingCard> = $props();
  const tj = useTajushin();
  const showFeatures = $derived(tj.mode === "edit" || !isEmpty(features));
</script>

<article class={["lp-price", featured && "lp-price--featured", tj.block.class]} style={tj.block.style}>
  {#if featured}
    <p class="lp-price__badge">おすすめ</p>
  {/if}
  <h3 class="lp-price__plan" {...tj.editable("plan", "プラン名")}>{plan}</h3>
  <p class="lp-price__amount">
    <span class="lp-price__price" {...tj.editable("price", "価格")}>{price}</span>
    <span class="lp-price__period">{PERIODS[period]}</span>
  </p>
  {#if showFeatures}
    <ul class="lp-price__features" {...tj.editable("features", "含まれるもの")}>{@html features}</ul>
  {/if}
  <a class="lp-price__cta" href={ctaUrl} {...tj.editable("ctaLabel", "ボタンの文字")}>{ctaLabel}</a>
</article>
