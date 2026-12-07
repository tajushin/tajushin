<script lang="ts">
  import type { ResolvedNode } from "tajushin/core";
  import type { EditorPlacement } from "tajushin/editor";
  import { Content, type SvelteRenderer } from "tajushin/svelte";

  // LP の外枠（ヘッダー・フッター）。tajushin が描くのは本文の場所（.lp-root）だけ。
  // 公開ページでは Content が保存した内容を描き、プレビューでは Preview Agent がその要素に描く
  // （プレビューでは中身を Svelte に描かせない。Agent が別の Svelte の部品を置く）。
  // renderer は main.ts から受け取る（ここで import すると、renderer.ts を保存したときにこの部品も差し替えられ、
  // Agent が描いている .lp-root が作り直される）
  let {
    renderer,
    preview,
    onEdit,
    onReset,
  }: { renderer: SvelteRenderer; preview: boolean; onEdit(placement: EditorPlacement): void; onReset(): void } = $props();
  let tree = $state.raw<ResolvedNode | null>(null);

  /** 公開ページで描く内容を渡す（表示条件は今の端末と日時で評価済み） */
  export function show(next: ResolvedNode): void {
    tree = next;
  }
</script>

<header class="lp-header">
  <a class="lp-brand" href="./"><span class="lp-brand__mark" aria-hidden="true">✓</span>タスク帳</a>
  {#if !preview}
    <nav class="lp-nav">
      <a class="lp-nav__link" href="../">デモのトップ</a>
      <a class="lp-nav__link" href="../vue-lp/">Vue の LP</a>
      <a class="lp-nav__link" href="../react-lp/">React の LP</a>
      <a class="lp-nav__link" href="../docs/">ドキュメント</a>
      <!-- data-lp-control は、編集画面を開いている間に押せなくするボタン（demo/lp/host.ts） -->
      <button type="button" class="lp-button lp-button--quiet" data-lp-control onclick={onReset}>初期の内容に戻す</button>
      <button type="button" class="lp-button lp-button--outline" data-lp-control onclick={() => onEdit("dialog")}>全画面で編集</button>
      <button type="button" class="lp-button" data-lp-control onclick={() => onEdit("inline")}>ページの中で編集</button>
    </nav>
  {/if}
</header>
<main class="lp-content">
  {#if preview}
    <!-- 中身は描かない（Agent が置く Svelte の部品が持つ） -->
    <div class="lp-root"></div>
  {:else}
    <div class="lp-root">
      {#if tree}<Content {renderer} {tree} />{/if}
    </div>
  {/if}
</main>
<footer class="lp-footer">
  <p>タスク帳（tajushin のデモのための架空のサービス）。この LP は Svelte 5 の部品と、tajushin の基本ブロックで描いています。</p>
</footer>
