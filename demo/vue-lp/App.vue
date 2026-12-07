<script setup lang="ts">
import type { ResolvedNode } from "tajushin/core";
import type { EditorPlacement } from "tajushin/editor";
import type { VueRenderer } from "tajushin/vue";

// LP の外枠（ヘッダー・フッター）。tajushin が描くのは本文の場所（.lp-root）だけ。
// 公開ページでは renderer.Content が保存した内容を描き、プレビューでは Preview Agent がその要素に描く
// （プレビューでは中身を Vue に描かせない。Agent が別の Vue のアプリを置く）。
// renderer は main.ts から受け取る（ここで import すると、renderer.ts を保存したときにこの部品も差し替えられ、
// Agent が描いている .lp-root が作り直される）
defineProps<{ renderer: VueRenderer; tree: ResolvedNode | null; preview: boolean }>();
defineEmits<{ edit: [placement: EditorPlacement]; reset: [] }>();
</script>

<template>
  <header class="lp-header">
    <a class="lp-brand" href="./"><span class="lp-brand__mark" aria-hidden="true">✓</span>タスク帳</a>
    <nav v-if="!preview" class="lp-nav">
      <a class="lp-nav__link" href="../">デモのトップ</a>
      <a class="lp-nav__link" href="../react-lp/">React の LP</a>
      <a class="lp-nav__link" href="../svelte-lp/">Svelte の LP</a>
      <a class="lp-nav__link" href="../docs/">ドキュメント</a>
      <!-- data-lp-control は、編集画面を開いている間に押せなくするボタン（demo/lp/host.ts） -->
      <button type="button" class="lp-button lp-button--quiet" data-lp-control @click="$emit('reset')">初期の内容に戻す</button>
      <button type="button" class="lp-button lp-button--outline" data-lp-control @click="$emit('edit', 'dialog')">全画面で編集</button>
      <button type="button" class="lp-button" data-lp-control @click="$emit('edit', 'inline')">ページの中で編集</button>
    </nav>
  </header>
  <main class="lp-content">
    <div v-if="preview" class="lp-root"></div>
    <div v-else class="lp-root"><component :is="renderer.Content" v-if="tree" :tree="tree" /></div>
  </main>
  <footer class="lp-footer">
    <p>タスク帳（tajushin のデモのための架空のサービス）。この LP は Vue 3 の部品と、tajushin の基本ブロックで描いています。</p>
  </footer>
</template>
