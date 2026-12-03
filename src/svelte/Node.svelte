<script lang="ts">
  import { getContext, setContext, type Component } from "svelte";
  import { blockAttributes } from "../blocks/html";
  import { editablePropAttrs, markerEnd, markerStart, nodeFrameAttrs, parseHtmlPart, viewState, wantsMarkers, type FrameworkNode } from "../renderer/index";
  import Html from "./Html.svelte";
  import { htmlItems } from "./html-items";
  import Self from "./Node.svelte";
  import { NODE_KEY, STATE_KEY, type StateRef, type TajushinNode } from "./internal";

  // Node 1 つ。Svelte の部品で描く型なら部品を（編集モードではマーカーで囲んで）、ほかは HTML の部分を描く。
  // Node は親から entry で受け取る（新しい木から消えた Node の部品も、片付けで最後の Node を読める）
  let { entry: given }: { entry: FrameworkNode } = $props();
  const state = getContext<StateRef>(STATE_KEY);
  // 親が子を使い回したときも、今の木の Node を使う。今の木に無ければ（消える途中）、親から受け取った最後の Node
  const entry = $derived(state.current.nodes.get(given.node.key) ?? given);
  const ctx = $derived(state.current.ctx);
  // HTML の部分があれば、それで描く（HTML の描き方の型と、編集モードで畳む Node）
  const part = $derived(state.current.parts.get(entry.node.key));
  const block = $derived(part ? undefined : state.current.blocks.get(entry.node.type));
  // 部品の props は型ごとに違うので、ここでは型を問わない
  const Block = $derived(block?.component as Component<Record<string, unknown>> | undefined);
  const attrs = $derived(block ? blockAttributes(block.definition, entry.node.props) : {});
  // HTML の部分。クライアントでは解析して無害化した DOM を木にして組み直し、SSR では穴で区切った HTML の間に Node を描く
  const items = $derived(part && !state.current.ssr ? htmlItems(parseHtmlPart(part, ctx).childNodes, part, state.current.nodes) : undefined);

  setContext<TajushinNode>(NODE_KEY, {
    get mode() {
      return ctx.mode;
    },
    get context() {
      return ctx.context;
    },
    get node() {
      return entry.node;
    },
    get parent() {
      return entry.place?.parent;
    },
    get index() {
      return entry.place?.index;
    },
    get props() {
      return entry.props ?? entry.node.props;
    },
    get block() {
      return attrs;
    },
    editable: (prop, placeholder) => editablePropAttrs(ctx, prop, placeholder),
    frame: () => nodeFrameAttrs(ctx),
    view: (initial) => viewState(ctx, entry.node.key, initial),
  });

  /** Slot の子（今の木の Node） */
  const childrenOf = (name: string): FrameworkNode[] => (entry.node.slots[name] ?? []).flatMap((c) => state.current.nodes.get(c.key) ?? []);
</script>

<!-- 部品が {@render slots("cards")} で描く。同じ Slot の中で並べ替えても、部品を作り直さずに要素を移す -->
{#snippet slots(name: string)}
  {#each childrenOf(name) as child (child.node.key)}
    <Self entry={child} />
  {/each}
{/snippet}

{#if Block}
  <!-- マーカーと部品の間に空白を入れないよう、1 行に書く -->
  {#if wantsMarkers(ctx)}{@html markerStart(entry.node.key)}{/if}<Block {...entry.props} {slots} />{#if wantsMarkers(ctx)}{@html markerEnd(entry.node.key)}{/if}
{:else if items}
  <Html {items} />
{:else if part}
  {#each part.split() as piece}
    {#if typeof piece === "string"}
      {@html piece}
    {:else}
      {@const hole = state.current.nodes.get(piece.key)}
      {#if hole}<Self entry={hole} />{/if}
    {/if}
  {/each}
{/if}
