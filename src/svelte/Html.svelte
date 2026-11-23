<script lang="ts">
  import { getContext } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import { markerOf, type FrameworkNode, type HtmlPart } from "../renderer/index";
  import Html from "./Html.svelte";
  import Node from "./Node.svelte";
  import { STATE_KEY, type StateRef } from "./internal";

  // HTML の描き方で描いた部分（解析して無害化した DOM）を、Svelte の要素に組み直す（クライアントで描くとき）。
  // - 穴のコメントは、その Node を描く。マーカーのコメントはそのまま出し（Preview Agent が範囲を知る）、ほかのコメントは落とす
  // - 属性は Svelte の属性にせず、attachment で setAttribute する（on*・style の文字列・SVG の xlink などを、名前を直さずにそのまま付けるため）
  // - 位置で組み直す（描き直しても、同じ位置の同じ要素は作り直さない）
  let { nodes, part }: { nodes: readonly ChildNode[]; part: HtmlPart } = $props();
  const state = getContext<StateRef>(STATE_KEY);

  interface Attribute {
    name: string;
    value: string;
    ns: string | null;
  }
  type Item =
    | { kind: "text"; text: string }
    | { kind: "hole"; key: string; entry: FrameworkNode | undefined }
    | { kind: "marker"; html: string }
    | { kind: "element"; tag: string; ns: string | undefined; attrs: Attribute[]; children: ChildNode[]; template: string | undefined };

  const items = $derived(nodes.flatMap(itemOf));

  function itemOf(node: ChildNode): Item[] {
    if (node.nodeType === globalThis.Node.TEXT_NODE) return [{ kind: "text", text: node.nodeValue ?? "" }];
    if (node.nodeType === globalThis.Node.COMMENT_NODE) {
      const data = (node as Comment).data;
      const key = part.holeOf(data);
      if (key !== null) return [{ kind: "hole", key, entry: state.current.nodes.get(key) }];
      return markerOf(data) ? [{ kind: "marker", html: `<!--${data}-->` }] : [];
    }
    if (!(node instanceof Element)) return [];
    // <template> の中身は、子ではなく content に入る
    const template = node instanceof HTMLTemplateElement ? node.innerHTML : undefined;
    return [
      {
        kind: "element",
        tag: node.localName,
        ns: node.namespaceURI === XHTML ? undefined : (node.namespaceURI ?? undefined),
        attrs: [...node.attributes].map((a) => ({ name: a.name, value: a.value, ns: a.namespaceURI })),
        children: template === undefined ? [...node.childNodes] : [],
        template,
      },
    ];
  }

  /** 解析した要素の属性を付ける。描き直すたびに、外れた属性を外し、変わった属性を付け直す */
  function attributes(item: Extract<Item, { kind: "element" }>): Attachment<Element> {
    return (el) => {
      for (const name of el.getAttributeNames()) if (!item.attrs.some((a) => a.name === name)) el.removeAttribute(name);
      for (const { name, value, ns } of item.attrs) {
        if (el.getAttribute(name) === value) continue;
        if (ns) el.setAttributeNS(ns, name, value);
        else el.setAttribute(name, value);
      }
      if (item.template !== undefined && el.innerHTML !== item.template) el.innerHTML = item.template;
    };
  }

  const XHTML = "http://www.w3.org/1999/xhtml";
</script>

{#each items as item}
  {#if item.kind === "element" && item.children.length > 0}
    <svelte:element this={item.tag} xmlns={item.ns} {@attach attributes(item)}><Html nodes={item.children} {part} /></svelte:element>
  {:else if item.kind === "text"}
    {item.text}
  {:else if item.kind === "element"}
    <svelte:element this={item.tag} xmlns={item.ns} {@attach attributes(item)} />
  {:else if item.kind === "marker"}
    {@html item.html}
  {:else}
    {#key item.key}
      {#if item.entry}<Node entry={item.entry} />{/if}
    {/key}
  {/if}
{/each}
