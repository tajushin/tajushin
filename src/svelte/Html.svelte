<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import { syncAttributes } from "../renderer/index";
  import type { HtmlItem } from "./html-items";
  import Node from "./Node.svelte";

  // HTML の描き方で描いた部分（htmlItems で木にしたもの）を、Svelte の要素に組み直す（クライアントで描くとき）。
  // - 要素は位置で組み直す（描き直しても、同じ位置の同じ要素は作り直さない）。穴の Node はキーで追う（前に兄弟が入っても作り直さずに移す）
  // - 属性は Svelte の属性にせず、attachment で付ける（syncAttributes。名前を直さずにそのまま付けるため）
  let { items }: { items: readonly HtmlItem[] } = $props();

  type ElementItem = Extract<HtmlItem, { kind: "element" }>;
  /** <template> に入れた中身（描き直しで同じなら、入れ直さない） */
  const templates = new WeakMap<Element, string>();

  function attributes(item: ElementItem): Attachment<Element> {
    return (el) => {
      syncAttributes(el, item.attrs);
      if (item.template !== undefined && templates.get(el) !== item.template) {
        el.innerHTML = item.template;
        templates.set(el, item.template);
      }
    };
  }

  const keyOf = (item: HtmlItem, index: number): string | number => (item.kind === "hole" ? item.id : index);
</script>

{#snippet tree(items: readonly HtmlItem[])}
  {#each items as item, i (keyOf(item, i))}
    <!-- 子の位置は、子の数ではなく要素の種類で決める（子の数が 0 と 1 以上の間で変わっても、要素を作り直さないように） -->
    {#if item.kind === "element" && !item.leaf}
      <svelte:element this={item.tag} xmlns={item.ns} {@attach attributes(item)}>{@render tree(item.children)}</svelte:element>
    {:else if item.kind === "text"}
      {item.text}
    {:else if item.kind === "element"}
      <!-- 子を持てない要素（<br> など）と <template> には、子の位置を作らない -->
      <svelte:element this={item.tag} xmlns={item.ns} {@attach attributes(item)} />
    {:else if item.kind === "marker"}
      {@html item.html}
    {:else if item.entry}
      <Node entry={item.entry} />
    {/if}
  {/each}
{/snippet}

{@render tree(items)}
