<script lang="ts">
  import { setContext } from "svelte";
  import Node from "./Node.svelte";
  import { STATE_KEY, type State, type StateRef } from "./internal";

  // 木のルートを描く。描く材料（state）を context に置き、木を描く部品（Node.svelte・Html.svelte）が読む
  let { state }: { state: State } = $props();
  setContext<StateRef>(STATE_KEY, {
    get current() {
      return state;
    },
  });
  const root = $derived(state.tree ? state.nodes.get(state.tree.key) : undefined);
</script>

{#if root}
  {#key root.node.key}
    <Node entry={root} />
  {/key}
{/if}
