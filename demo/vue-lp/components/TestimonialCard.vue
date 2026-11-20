<script setup lang="ts">
import { computed, ref } from "vue";
import { useTajushin, vueProps } from "tajushin/vue";
import { testimonialCard } from "../../lp/definitions";

// お客様の声のカード。公開ページでは、長い声を 4 行で切り、「続きを読む」で開く（部品が持つ状態。描き直しても保つ）。
// 編集中は切らずに全部を出す（その場で編集できるように）
const props = defineProps(vueProps(testimonialCard));
const tj = useTajushin();
const expanded = ref(false);
/** 声の文字数がこれを超えたら、公開ページで切る */
const LONG = 70;
const long = computed(() => props.quote.replace(/<[^>]*>/g, "").length > LONG);
const clamped = computed(() => tj.mode === "publish" && long.value && !expanded.value);
const initial = computed(() => props.name.trim().slice(0, 1) || "?");
const stars = computed(() => "★".repeat(props.rating) + "☆".repeat(5 - props.rating));
</script>

<template>
  <figure class="lp-voice">
    <p class="lp-voice__stars" :aria-label="`5 段階中 ${props.rating}`">{{ stars }}</p>
    <blockquote class="lp-voice__quote" :class="{ 'lp-voice__quote--clamped': clamped }" v-bind="tj.editable('quote', '声')" v-html="props.quote"></blockquote>
    <button v-if="tj.mode === 'publish' && long" type="button" class="lp-voice__more" :aria-expanded="expanded" @click="expanded = !expanded">
      {{ expanded ? "閉じる" : "続きを読む" }}
    </button>
    <figcaption class="lp-voice__person">
      <img v-if="props.photo" class="lp-voice__photo" :src="props.photo" alt="" />
      <span v-else class="lp-voice__avatar" aria-hidden="true">{{ initial }}</span>
      <span class="lp-voice__who">
        <span class="lp-voice__name" v-bind="tj.editable('name', '名前')">{{ props.name }}</span>
        <span v-if="tj.mode === 'edit' || props.role" class="lp-voice__role" v-bind="tj.editable('role', '肩書き')">{{ props.role }}</span>
      </span>
    </figcaption>
  </figure>
</template>
