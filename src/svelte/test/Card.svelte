<script lang="ts">
  import { useTajushin, type SvelteBlockProps } from "../index";
  import type { card } from "./definitions";

  let { title, tone, body }: SvelteBlockProps<typeof card> = $props();
  const tj = useTajushin();
</script>

<article class={["card", `card--${tone}`, tj.block.class]} style={tj.block.style}>
  <h3 {...tj.editable("title", "見出し")}>{title}</h3>
  <div>{@html body}</div>
</article>
