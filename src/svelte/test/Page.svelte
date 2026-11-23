<script lang="ts">
  import type { SvelteBlockProps } from "../index";
  import type { page } from "./definitions";

  let { slots }: SvelteBlockProps<typeof page> = $props();
</script>

<main>{@render slots("main")}</main>
