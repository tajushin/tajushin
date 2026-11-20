<script setup lang="ts">
import { useTajushin, vueProps } from "tajushin/vue";
import { featureCard } from "../../lp/definitions";
import FeatureIcon from "./FeatureIcon.vue";

// 特長カード。見出しと説明は、プレビューの中でその場で編集できる（tj.editable の属性を付けた要素）
const props = defineProps(vueProps(featureCard));
const tj = useTajushin();
</script>

<template>
  <article class="lp-feature">
    <FeatureIcon class="lp-feature__icon" :name="props.icon" />
    <h3 class="lp-feature__title" v-bind="tj.editable('title', '見出し')">{{ props.title }}</h3>
    <div class="lp-feature__body" v-bind="tj.editable('body', '説明')" v-html="props.body"></div>
  </article>
</template>
