<script lang="ts">
  import { useTajushin, type SvelteBlockProps } from "tajushin/svelte";
  import type { cardGrid } from "../../lp/definitions";

  // カードの並び。列の数は CSS の変数で渡す。編集時、カードが無ければ目印を出す（選んでカードを足せるように）
  let { columns, slots }: SvelteBlockProps<typeof cardGrid> = $props();
  const tj = useTajushin();
  const empty = $derived((tj.node.slots.cards ?? []).length === 0);
</script>

<div class={["lp-cards", tj.block.class]} style={tj.block.style} style:--lp-columns={columns}>
  {@render slots("cards")}
  {#if tj.mode === "edit" && empty}
    <p class="lp-cards__empty">カードの並び（パレットからカードを足してください）</p>
  {/if}
</div>
