<script lang="ts">
  import type { SvelteBlockProps } from "../index";
  import type { card } from "./definitions";

  // <svelte:head> に入れる部品（renderToString の出力には入らない）
  let { title }: SvelteBlockProps<typeof card> = $props();
</script>

<svelte:head><meta name="tj-test" content={title} /></svelte:head>
<p>{title}</p>
