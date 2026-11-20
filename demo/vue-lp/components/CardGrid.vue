<script setup lang="ts">
import { computed } from "vue";
import { useTajushin, vueProps } from "tajushin/vue";
import { cardGrid } from "../../lp/definitions";

// カードの並び。列の数は CSS の変数で渡す。編集時、カードが無ければ目印を出す（選んでカードを足せるように）
const props = defineProps(vueProps(cardGrid));
const tj = useTajushin();
const empty = computed(() => (tj.node.slots.cards ?? []).length === 0);
</script>

<template>
  <div class="lp-cards" :style="{ '--lp-columns': props.columns }">
    <slot name="cards" />
    <p v-if="tj.mode === 'edit' && empty" class="lp-cards__empty">カードの並び（パレットからカードを足してください）</p>
  </div>
</template>
