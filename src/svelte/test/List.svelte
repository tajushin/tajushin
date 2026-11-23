<script lang="ts">
  import type { SvelteBlockProps } from "../index";
  import type { list } from "./definitions";

  let { slots }: SvelteBlockProps<typeof list> = $props();
</script>

<section class="list">{@render slots("items")}</section>
