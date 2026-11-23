<script lang="ts">
  import { commonMarginStyle } from "tajushin/blocks/html";
  import type { SvelteBlockProps } from "tajushin/svelte";
  import { lpPage } from "../../lp/definitions";

  // LP のページ（ルート）。本文の要素に tajushin-slot（ブロックを縦に並べる入れ物）を付け、全ブロック共通の余白を CSS の変数で渡す
  let { slots, ...props }: SvelteBlockProps<typeof lpPage> = $props();
</script>

<div class="tajushin-slot lp-main" style={commonMarginStyle(props, lpPage)}>{@render slots("main")}</div>
