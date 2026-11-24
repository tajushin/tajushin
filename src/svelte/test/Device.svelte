<script lang="ts">
  import { useTajushin, type SvelteBlockProps } from "../index";
  import type { page } from "./definitions";

  // 描いているページの文脈（RenderContext.context）を読む部品
  let { slots }: SvelteBlockProps<typeof page> = $props();
  const tj = useTajushin();
</script>

<main data-device={String(tj.context?.device)}>{@render slots("main")}</main>
