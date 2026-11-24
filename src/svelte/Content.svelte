<script lang="ts">
  import type { ConditionContext, ResolvedNode } from "../core/index";
  import type { RenderContext } from "../renderer/index";
  import Root from "./Root.svelte";
  import { preparers, type State, type SvelteRenderer } from "./internal";

  // サイトの Svelte アプリの中で、Resolved Tree を描く部品（<Content {renderer} {tree} />）。mode の既定は "publish"。
  // context は部品に渡す文脈（resolve に渡したもの。useTajushin().context で読む）。
  // 公開モードでは、評価しなかった表示条件のあるブロックを描かない（Resolve に context を渡して評価しておく）。
  // 描く材料を非同期にそろえてから描く（SSR では何も描かない）
  let {
    renderer,
    tree,
    mode = "publish",
    context,
  }: { renderer: SvelteRenderer; tree: ResolvedNode; mode?: RenderContext["mode"]; context?: ConditionContext } = $props();
  // state という名前にすると、$state が store の購読になる
  let current = $state.raw<State | null>(null);
  let seq = 0;

  $effect(() => {
    const prepare = preparers.get(renderer);
    if (!prepare) throw new Error("Content の renderer には、createSvelteRenderer で作ったものを渡してください");
    const mine = ++seq;
    prepare(tree, { mode, ...(context ? { context } : {}) }).then(
      (next) => {
        if (mine === seq) current = next;
      },
      (err: unknown) => console.error(err),
    );
  });
</script>

{#if current}
  <Root state={current} />
{/if}
