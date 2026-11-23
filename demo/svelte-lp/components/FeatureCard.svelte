<script lang="ts">
  import { useTajushin, type SvelteBlockProps } from "tajushin/svelte";
  import type { featureCard } from "../../lp/definitions";
  import FeatureIcon from "./FeatureIcon.svelte";

  // 特長カード。見出しと説明は、プレビューの中でその場で編集できる（tj.editable の属性を付けた要素）
  let { icon, title, body }: SvelteBlockProps<typeof featureCard> = $props();
  const tj = useTajushin();
</script>

<article class={["lp-feature", tj.block.class]} style={tj.block.style}>
  <FeatureIcon class="lp-feature__icon" name={icon} />
  <h3 class="lp-feature__title" {...tj.editable("title", "見出し")}>{title}</h3>
  <div class="lp-feature__body" {...tj.editable("body", "説明")}>{@html body}</div>
</article>
