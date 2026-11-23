<script setup lang="ts">
import type { ResolvedNode } from "tajushin/core";
import { renderer } from "./renderer";

// LP の外枠（ヘッダー・フッター）。tajushin が描くのは本文の場所（.lp-root）だけ。
// 公開ページでは renderer.Content が保存した内容を描き、プレビューでは Preview Agent がその要素に描く
// （プレビューでは中身を Vue に描かせない。Agent が別の Vue のアプリを置く）
defineProps<{ tree: ResolvedNode | null; preview: boolean }>();
defineEmits<{ edit: []; reset: [] }>();
const Content = renderer.Content;
</script>

<template>
  <header class="lp-header">
    <a class="lp-brand" href="./"><span class="lp-brand__mark" aria-hidden="true">✓</span>タスク帳</a>
    <nav v-if="!preview" class="lp-nav">
      <a class="lp-nav__link" href="/">デモのトップ</a>
      <a class="lp-nav__link" href="/react-lp/">React の LP</a>
      <a class="lp-nav__link" href="/svelte-lp/">Svelte の LP</a>
      <a class="lp-nav__link" href="/docs/">ドキュメント</a>
      <button type="button" class="lp-button lp-button--quiet" @click="$emit('reset')">初期の内容に戻す</button>
      <button type="button" class="lp-button" @click="$emit('edit')">このページを編集</button>
    </nav>
  </header>
  <main class="lp-content">
    <div v-if="preview" class="lp-root"></div>
    <div v-else class="lp-root"><Content v-if="tree" :tree="tree" /></div>
  </main>
  <footer class="lp-footer">
    <p>タスク帳（tajushin のデモのための架空のサービス）。この LP は Vue 3 の部品と、tajushin の基本ブロックで描いています。</p>
  </footer>
</template>
