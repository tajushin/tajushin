<script lang="ts">
  import Root from "./Root.svelte";
  import type { State } from "./internal";

  // Renderer.mount が置く部品。描き直すときは update で材料を差し替える（部品の DOM と状態を保ったまま描き直す）
  let { initial }: { initial: State } = $props();
  // 最初の材料だけを props で受け取り、後は update で差し替える（state という名前にすると、$state が store の購読になる）
  // svelte-ignore state_referenced_locally
  let current = $state.raw(initial);

  export function update(next: State): void {
    current = next;
  }
</script>

<Root state={current} />
