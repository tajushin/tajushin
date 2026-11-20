<script setup lang="ts">
import { computed } from "vue";
import { commonMarginStyle } from "tajushin/blocks/html";
import { vueProps } from "tajushin/vue";
import { lpPage } from "../../lp/definitions";

// LP のページ（ルート）。本文の要素に tajushin-slot（ブロックを縦に並べる入れ物）を付け、全ブロック共通の余白を CSS の変数で渡す
const props = defineProps(vueProps(lpPage));
const style = computed(() => commonMarginStyle(props, lpPage));
</script>

<template>
  <div class="tajushin-slot lp-main" :style="style"><slot name="main" /></div>
</template>
