import { getContext } from "svelte";
import type { Component, Snippet } from "svelte";
import type { Definition, PropsOf, ResolvedNode, TypeName } from "../core/index";
import type { FrameworkNodeInfo, FrameworkTree, RenderContext, RenderHandle, Renderer } from "../renderer/index";

// tajushin/svelte の中だけで使う型と context のキー。index.ts と、木を描く部品（*.svelte）が共に読む
// （部品から index.ts を読むと、index.ts が部品を読むので、読み込みが輪になる）

/** Definition の Slot の名前 */
export type SlotName<D extends Definition> = keyof D["slots"] & string;

/**
 * Svelte の部品が受け取る props。Definition の props（検査済み）と、Slot の子を描く snippet（slots）。
 * 部品の中では {@render slots("cards")} のように、Slot の名前を渡して描く
 */
export type SvelteBlockProps<D extends Definition> = PropsOf<D> & { slots: Snippet<[name: SlotName<D>]> };

/** Svelte の部品で描く型 1 つ。Definition と組にする（props の検査と既定、余白に使う） */
export interface SvelteBlock<D extends Definition = Definition> {
  definition: D;
  component: Component<SvelteBlockProps<D>>;
}

/** Svelte の Renderer。サイトの Svelte アプリの中では、Content にこれを渡して描く */
export interface SvelteRenderer extends Renderer {
  mount(container: HTMLElement): RenderHandle;
}

/** 描いている Node の情報。Svelte の部品の中で useTajushin() で読む（属性は {...tj.editable("title")} のように付ける） */
export interface TajushinNode extends FrameworkNodeInfo {
  /**
   * 一番外の要素に付ける余白（Definition に余白の props があるとき。tajushin-block と --tajushin-margin-*）。
   * Svelte には属性を一番外の要素へ引き継ぐ仕組みが無いので、部品が付ける（class={["lp-feature", tj.block.class]} style={tj.block.style}）
   */
  readonly block: { readonly class?: string; readonly style?: string };
}

/** 1 回の描画の材料（prepareFrameworkTree がそろえる）。木を描く部品（*.svelte）は Renderer に依らないので、型の表もここに入れる */
export interface State extends FrameworkTree {
  ctx: RenderContext;
  /** Svelte の部品で描く型 */
  blocks: ReadonlyMap<TypeName, SvelteBlock>;
  /** SSR か（HTML の部分を、解析せずに文字列のまま差し込む） */
  ssr: boolean;
}

/** 今の描画の材料。木を描く部品が context で読む（描き直すと current が変わる） */
export interface StateRef {
  readonly current: State;
}

export const STATE_KEY: unique symbol = Symbol("tajushin:state");
export const NODE_KEY: unique symbol = Symbol("tajushin:node");

/** Renderer → 描く材料をそろえる関数（Content が、渡された Renderer で描くため） */
export const preparers = new WeakMap<object, (tree: ResolvedNode, ctx: RenderContext) => Promise<State>>();

/** 描いている Node の情報を読む。Svelte の部品で描く型の部品（とその子孫）の初期化の中（<script>）で呼ぶ */
export function useTajushin(): TajushinNode {
  const node = getContext<TajushinNode | undefined>(NODE_KEY);
  if (!node) throw new Error("useTajushin() は、tajushin が描く Svelte の部品の中で呼んでください");
  return node;
}
