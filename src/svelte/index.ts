import { flushSync, mount as mountComponent, unmount, type Component } from "svelte";
import { hasInertOutput, type ConditionContext, type Definition, type ResolvedNode, type TypeName } from "../core/index";
import {
  createHtmlRenderer,
  createRenderHandle,
  prepareFrameworkTree,
  type HtmlComponent,
  type RenderContext,
  type TextFormat,
} from "../renderer/index";
import ContentComponent from "./Content.svelte";
import MountComponent from "./Mount.svelte";
import RootComponent from "./Root.svelte";
import { preparers, type State, type SvelteBlock, type SvelteBlockProps, type SvelteRenderer } from "./internal";

export { useTajushin, type SlotName, type SvelteBlock, type SvelteBlockProps, type SvelteRenderer, type TajushinNode } from "./internal";

// Svelte 5 の Adapter（tajushin/svelte）。型名 → Svelte の部品の対応表から Renderer を作る（CORE_DESIGN.md 9.2）。
// - 木は、Adapter の部品（Node.svelte）が Node ごとに描く。編集モードでは、Svelte の部品で描く Node の前後に {@html} でコメントの
//   マーカーを出す（Preview Agent はマーカーで範囲を知る）
// - Svelte の部品で描かない型（基本ブロックセットなど）は HTML の描き方で描く。クライアントで描くとき（mount）は、HTML の部分を
//   <template> で解析し、Agent の無害化（RenderContext.inert）を通してから Svelte の要素に組み直す（Html.svelte）。
//   SSR（renderToString）では、穴で区切った HTML の間に Svelte の部品を描く
// - Svelte の部品は、サーバ用とブラウザ用で別々にコンパイルされる。renderToString はサーバ用の部品でだけ動き、mount と Content は
//   ブラウザ用の部品でだけ動く

/** Definition と Svelte の部品を組にする */
export function svelteBlock<D extends Definition>(definition: D, component: Component<SvelteBlockProps<D>>): SvelteBlock<D> {
  return { definition, component };
}

export interface SvelteRendererOptions {
  /** Svelte の部品で描く型（部品の props は型ごとに違うので、並べるときは型を問わない） */
  blocks: readonly SvelteBlock<any>[];
  /** Svelte の部品で描かない型の描き方（基本ブロックセットの basicBlockComponents など）。どちらにも無い型は、描き方の無い型の目印になる */
  html?: Readonly<Record<TypeName, HtmlComponent>>;
  /** リッチテキストの形式（Definition の format の名前で引く）。既定は標準の形式 */
  formats?: readonly TextFormat[];
  /**
   * mount と renderToString が描く部品に渡す context（サイトの部品が getContext で読むもの）。
   * Content はサイトのアプリの中で描くので、サイトの context がそのまま効く
   */
  context?: ReadonlyMap<unknown, unknown>;
}

/**
 * サイトの Svelte アプリの中で、Resolved Tree を描く部品。props は renderer（createSvelteRenderer で作ったもの）と tree と
 * mode（既定は "publish"）と、部品に渡す文脈 context（resolve に渡したもの。useTajushin().context で読む）。
 * 公開モードでは、評価しなかった表示条件のあるブロックを描かない（Resolve に context を渡して評価しておく）
 */
export const Content = ContentComponent as unknown as Component<{
  renderer: SvelteRenderer;
  tree: ResolvedNode;
  mode?: RenderContext["mode"];
  context?: ConditionContext;
}>;

const Mount = MountComponent as unknown as Component<{ initial: State }, { update(next: State): void }>;
const Root = RootComponent as unknown as Component<{ state: State }>;

export function createSvelteRenderer(options: SvelteRendererOptions): SvelteRenderer {
  const blocks = new Map<TypeName, SvelteBlock>();
  for (const block of options.blocks) {
    // Preview Agent は、危ない出力の型をフレームワークで描くなら文字列で描くが、ブラウザ用にコンパイルした Svelte の部品は文字列に描けない
    if (hasInertOutput(block.definition)) {
      throw new Error(
        `${block.definition.type}: 危ない出力（raw-html・script）を宣言した型は、Svelte の部品では描けません（プレビューで無害化できないため）。HTML の描き方（html）で描いてください`,
      );
    }
    blocks.set(block.definition.type, block);
  }
  const html = createHtmlRenderer(options.html ?? {});
  const framework = (type: TypeName): boolean => blocks.has(type);
  const context = (): Map<unknown, unknown> => new Map(options.context);
  /** <svelte:head> の中身を捨てたと知らせたか（同じ Renderer では一度だけ知らせる） */
  let warnedHead = false;

  async function prepare(tree: ResolvedNode, ctx: RenderContext, ssr = false): Promise<State> {
    const prepared = await prepareFrameworkTree(tree, ctx, {
      definitionOf: (type) => blocks.get(type)?.definition,
      html,
      formats: options.formats,
    });
    return { ...prepared, ctx, blocks, ssr };
  }

  const renderer: SvelteRenderer = {
    async renderToString(tree, ctx) {
      const state = await prepare(tree, ctx, true);
      // 部品がどちら用にコンパイルされたかは、実行の条件（browser・worker など）からは確かに分からないので、先に判定せずに描く。
      // ブラウザ用にコンパイルした部品は文字列に描けず、ここで失敗する。ブラウザ向けのビルドでは、svelte/server を external にする
      // （読み込みも失敗する。docs/guide/svelte.md）。どちらもブラウザで起きたときは、分かる言葉で知らせる
      let out: { head: string; body: string };
      try {
        const { render } = await import("svelte/server");
        out = await render(Root, { props: { state }, context: context() });
      } catch (err) {
        if (typeof document === "undefined") throw err;
        throw new Error("tajushin/svelte の renderToString は、サーバでだけ使えます（ブラウザでは、Svelte の部品がブラウザ用にコンパイルされるため）", {
          cause: err,
        });
      }
      // Renderer の契約は HTML を 1 つ返すだけなので、部品が <svelte:head> に入れたもの（mount と Content では document.head に入る）は返せない
      if (out.head && !warnedHead) {
        warnedHead = true;
        console.warn("[tajushin] Svelte の部品が <svelte:head> に入れたものは、renderToString の出力に入りません。必要なものはページの head に書いてください");
      }
      return out.body;
    },
    mount(container) {
      let instance: { update(next: State): void } | null = null;
      return createRenderHandle<State>(container, {
        framework,
        prepare,
        mount(state) {
          instance = mountComponent(Mount, { target: container, props: { initial: state }, context: context() });
          // 部品の effect（attachment など）は mount では走らないので、ここで走らせる（Agent が反映の直後に DOM を測るため）
          flushSync();
        },
        update(state) {
          instance?.update(state);
          flushSync();
        },
        unmount() {
          if (instance) void unmount(instance);
          instance = null;
        },
      });
    },
  };
  preparers.set(renderer, prepare);
  return renderer;
}
