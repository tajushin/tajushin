<script setup lang="ts">
import { computed } from "vue";
import { isEmpty } from "tajushin/blocks/html";
import { useTajushin, vueProps } from "tajushin/vue";
import { pricingCard } from "../../lp/definitions";

// 料金カード。含まれるものは箇条書き（html-list。値は li の並びで、ul がその場で編集する要素）
const props = defineProps(vueProps(pricingCard));
const tj = useTajushin();
const PERIODS = { month: "/ 月", year: "/ 年", once: "（買い切り）" } as const;
const showFeatures = computed(() => tj.mode === "edit" || !isEmpty(props.features));
</script>

<template>
  <article class="lp-price" :class="{ 'lp-price--featured': props.featured }">
    <p v-if="props.featured" class="lp-price__badge">おすすめ</p>
    <h3 class="lp-price__plan" v-bind="tj.editable('plan', 'プラン名')">{{ props.plan }}</h3>
    <p class="lp-price__amount">
      <span class="lp-price__price" v-bind="tj.editable('price', '価格')">{{ props.price }}</span>
      <span class="lp-price__period">{{ PERIODS[props.period] }}</span>
    </p>
    <ul v-if="showFeatures" class="lp-price__features" v-bind="tj.editable('features', '含まれるもの')" v-html="props.features"></ul>
    <a class="lp-price__cta" :href="props.ctaUrl" v-bind="tj.editable('ctaLabel', 'ボタンの文字')">{{ props.ctaLabel }}</a>
  </article>
</template>
