import {
  Comment,
  camelize,
  createApp,
  createSSRApp,
  createStaticVNode,
  defineComponent,
  h,
  inject,
  nextTick,
  provide,
  shallowRef,
  watch,
  type App,
  type Component,
  type InjectionKey,
  type PropType,
  type ShallowRef,
  type VNodeChild,
} from "vue";
import { blockAttributes } from "../blocks/html";
import type { Definition, Json, PropValue, ResolvedNode, TypeName } from "../core/index";
import {
  componentProps,
  createHtmlRenderer,
  editablePropAttrs,
  markerEnd,
  markerStart,
  nodeFrameAttrs,
  viewState,
  withoutPendingConditions,
  type HtmlComponent,
  type HtmlPart,
  type RenderContext,
  type RenderHandle,
  type Renderer,
  type TextFormat,
} from "../renderer/index";

// Vue 3 の Adapter（tajushin/vue）。型名 → Vue の部品の対応表から Renderer を作る（CORE_DESIGN.md 9.2）。
// - 編集モードでは、Vue の部品で描く Node の前後に、コメントの VNode でマーカーを出す（Preview Agent はマーカーで範囲を知る）
// - Vue の部品で描かない型（基本ブロックセットなど）は HTML の描き方で描き、Vue の要素に組み直して差し込む。
//   HTML の描き方の子に Vue の部品があってもよい（穴を開けて描き、穴の位置に Vue の部品を描く。renderPart）
// - クライアントで描くとき（mount）は、HTML の描き方の部分を <template> で解析し、Agent の無害化（RenderContext.inert）を
//   通してから組み直す。SSR（renderToString）では、穴で区切った HTML の間に Vue の部品を描く

/** Vue の部品で描く型 1 つ。Definition と組にする（props の検査と既定、余白に使う） */
export interface VueBlock<D extends Definition = Definition> {
  definition: D;
  component: Component;
}

/** Definition と Vue の部品を組にする */
export function vueBlock<D extends Definition>(definition: D, component: Component): VueBlock<D> {
  return { definition, component };
}

export interface VueRendererOptions {
  /** Vue の部品で描く型 */
  blocks: readonly VueBlock[];
  /** Vue の部品で描かない型の描き方（基本ブロックセットの basicBlockComponents など）。どちらにも無い型は、描き方の無い型の目印になる */
  html?: Readonly<Record<TypeName, HtmlComponent>>;
  /** リッチテキストの形式（Definition の format の名前で引く）。既定は標準の形式 */
  formats?: readonly TextFormat[];
  /** 描くアプリの設定（app.use(router) など）。mount と renderToString が作るアプリに使う（Content はサイトのアプリの中で描く） */
  setup?: (app: App) => void;
}

/** Vue の Renderer。サイトの Vue アプリの中に置く部品（Content）も持つ */
export interface VueRenderer extends Renderer {
  mount(container: HTMLElement): RenderHandle;
  /**
   * サイトの Vue アプリの中で、Resolved Tree を描く部品。props は tree と mode（既定は "publish"）。
   * 公開モードでは、評価しなかった表示条件のあるブロックを描かない（Resolve に context を渡して評価しておく）
   */
  Content: Component;
}

/** 描いている Node の情報。Vue の部品の中で useTajushin() で読む */
export interface TajushinNode {
  readonly mode: RenderContext["mode"];
  readonly node: ResolvedNode;
  /** 親の Node。ルートでは無い */
  readonly parent: ResolvedNode | undefined;
  /** 親の Slot の中の位置（0 から）。ルートでは無い */
  readonly index: number | undefined;
  /** Definition で検査した props（部品が宣言していないものも含む） */
  readonly props: Readonly<Record<string, Json>>;
  /** その場で編集できる要素に付ける属性（v-bind で付ける）。placeholder は、空のときに出す目印の文言 */
  editable(prop: string, placeholder?: string): Record<string, string>;
  /** Node の枠にする要素に付ける属性（描いたものが離れた箱に分かれるとき） */
  frame(): Record<string, string>;
  /** 編集中だけの見え方（子を 1 つだけ見せる部品が、見せる子のキーを読む）。initial は、まだ選んでいないときに見せる子のキー */
  view(initial?: string): string | undefined;
}

/** Vue の部品の props の宣言を、Definition から作る（defineProps(vueProps(def)) と書く。値は Adapter が検査してから渡す） */
export function vueProps<D extends Definition>(def: D): VueProps<D> {
  const out: Record<string, { type: unknown; required: true }> = {};
  for (const [key, spec] of Object.entries(def.props)) {
    out[key] = { type: spec.kind === "number" ? Number : spec.kind === "boolean" ? Boolean : String, required: true };
  }
  return out as VueProps<D>;
}

export type VueProps<D extends Definition> = {
  [K in keyof D["props"]]: { type: PropType<PropValue<D["props"][K]>>; required: true };
};

/** 描いている Node の情報を読む。Vue の部品で描く型の部品（とその子孫）の setup の中で呼ぶ */
export function useTajushin(): TajushinNode {
  const node = inject(NODE, null);
  if (!node) throw new Error("useTajushin() は、tajushin が描く Vue の部品の中で呼んでください");
  return node;
}

/** Node の場所（親と、親の Slot の中の位置） */
interface Place {
  node: ResolvedNode;
  parent?: ResolvedNode;
  index?: number;
}

/** 1 回の描画の材料。描く前に（非同期に）そろえ、Vue の描画は同期で行う */
interface State {
  tree: ResolvedNode | null;
  ctx: RenderContext;
  places: ReadonlyMap<string, Place>;
  /** HTML の描き方で描いた部分（Vue の部品で描く Node の子か、ルートの、HTML の描き方の型の Node のキー → 描いたもの） */
  parts: ReadonlyMap<string, HtmlPart>;
  /** SSR か（HTML の部分を、解析せずに文字列のまま差し込む） */
  ssr: boolean;
}

const STATE: InjectionKey<ShallowRef<State | null>> = Symbol("tajushin:state");
const NODE: InjectionKey<TajushinNode> = Symbol("tajushin:node");

export function createVueRenderer(options: VueRendererOptions): VueRenderer {
  const blocks = new Map<TypeName, VueBlock & { declared: ReadonlySet<string> }>(
    options.blocks.map((block) => [block.definition.type, { ...block, declared: declaredProps(block.component) }]),
  );
  const html = createHtmlRenderer(options.html ?? {});
  const framework = (type: TypeName): boolean => blocks.has(type);
  /** 解析した HTML の部分（同じ描画の中で、描き直すたびに解析し直さない） */
  const parsed = new WeakMap<HtmlPart, DocumentFragment>();
  const warned = new Set<string>();

  async function prepare(tree: ResolvedNode, ctx: RenderContext, ssr: boolean): Promise<State> {
    const root =
      ctx.mode === "publish"
        ? withoutPendingConditions(tree, (node) => {
            if (warned.has(node.type)) return;
            warned.add(node.type);
            console.warn(`[tajushin] 評価しなかった表示条件のブロック（${node.type}）を描きませんでした。Resolve に context を渡してください`);
          })
        : tree;
    const places = new Map<string, Place>();
    const parts = new Map<string, HtmlPart>();
    const tasks: Promise<void>[] = [];
    const walk = (node: ResolvedNode, parent?: ResolvedNode, index?: number): void => {
      places.set(node.key, { node, parent, index });
      if (!framework(node.type) && (parent === undefined || framework(parent.type))) {
        const place = parent && index !== undefined ? { parent, index } : undefined;
        tasks.push(html.renderPart(node, ctx, { framework, place }).then((part) => void parts.set(node.key, part)));
      }
      for (const children of Object.values(node.slots)) children.forEach((child, i) => walk(child, node, i));
    };
    if (root) walk(root);
    await Promise.all(tasks);
    return { tree: root, ctx, places, parts, ssr };
  }

  const child = (key: string): VNodeChild => h(NodeView, { key, nodeKey: key });
  const rootOf = (state: State | null): VNodeChild => (state?.tree ? child(state.tree.key) : null);

  /** HTML の描き方で描いた部分を、Vue の VNode にする。穴の位置には、その Node を描く */
  function partVNodes(state: State, part: HtmlPart): VNodeChild[] {
    if (state.ssr) return part.split().flatMap((piece) => (typeof piece !== "string" ? [child(piece.key)] : piece ? [createStaticVNode(piece, 0)] : []));
    let content = parsed.get(part);
    if (!content) {
      // <template> の中身は動かず、画像も読み込まない。Vue の要素にする前に、Agent の無害化を通す
      const template = document.createElement("template");
      template.innerHTML = part.html;
      content = template.content;
      state.ctx.inert?.(content);
      parsed.set(part, content);
    }
    return toVNodes(content.childNodes, part, child);
  }

  /** Node 1 つ。Vue の部品で描く型なら部品を（編集モードではマーカーで囲んで）、ほかは HTML の部分を描く */
  const NodeView = defineComponent({
    name: "TajushinNode",
    props: { nodeKey: { type: String, required: true } },
    setup(props) {
      const state = inject(STATE)!;
      const place = (): Place => state.value!.places.get(props.nodeKey)!;
      const ctx = (): RenderContext => state.value!.ctx;
      provide(NODE, {
        get mode() {
          return ctx().mode;
        },
        get node() {
          return place().node;
        },
        get parent() {
          return place().parent;
        },
        get index() {
          return place().index;
        },
        get props() {
          const { node } = place();
          const block = blocks.get(node.type);
          return block ? componentProps(block.definition, node.props, ctx(), options.formats) : node.props;
        },
        editable: (prop, placeholder) => editablePropAttrs(ctx(), prop, placeholder),
        frame: () => nodeFrameAttrs(ctx()),
        view: (initial) => viewState(ctx(), place().node.key, initial),
      } satisfies TajushinNode);

      return () => {
        const current = state.value;
        const at = current?.places.get(props.nodeKey);
        if (!current || !at) return null;
        const { node } = at;
        const block = blocks.get(node.type);
        if (!block) {
          const part = current.parts.get(node.key);
          return part ? partVNodes(current, part) : null;
        }
        const all = componentProps(block.definition, node.props, current.ctx, options.formats);
        const passed: Record<string, unknown> = { ...blockAttributes(block.definition, node.props) };
        for (const [key, value] of Object.entries(all)) if (block.declared.has(key)) passed[key] = value;
        const slots: Record<string, () => VNodeChild[]> = {};
        for (const [name, children] of Object.entries(node.slots)) slots[name] = () => children.map((c) => child(c.key));
        const vnode = h(block.component, passed, slots);
        if (current.ctx.mode !== "edit") return vnode;
        return [h(Comment, commentText(markerStart(node.key))), vnode, h(Comment, commentText(markerEnd(node.key)))];
      };
    },
  });

  const Content = defineComponent({
    name: "TajushinContent",
    props: {
      tree: { type: Object as PropType<ResolvedNode>, required: true },
      mode: { type: String as PropType<RenderContext["mode"]>, default: "publish" },
    },
    setup(props) {
      const state = shallowRef<State | null>(null);
      provide(STATE, state);
      let seq = 0;
      watch(
        () => [props.tree, props.mode] as const,
        ([tree, mode]) => {
          const mine = ++seq;
          prepare(tree, { mode }, false).then(
            (next) => {
              if (mine === seq) state.value = next;
            },
            (err: unknown) => console.error(err),
          );
        },
        { immediate: true },
      );
      return () => rootOf(state.value);
    },
  });

  return {
    Content,
    async renderToString(tree, ctx) {
      const { renderToString } = await import("vue/server-renderer");
      const state = await prepare(tree, ctx, true);
      const app = createSSRApp({ name: "TajushinRoot", render: () => rootOf(state) });
      app.provide(STATE, shallowRef(state));
      options.setup?.(app);
      return renderToString(app);
    },
    mount(container) {
      const state = shallowRef<State | null>(null);
      let app: App | null = null;
      return {
        framework,
        async prepare(tree, ctx) {
          const next = await prepare(tree, ctx, false);
          return () => {
            state.value = next;
            if (app) return nextTick();
            container.replaceChildren();
            app = createApp({ name: "TajushinRoot", render: () => rootOf(state.value) });
            app.provide(STATE, state);
            options.setup?.(app);
            app.mount(container);
          };
        },
        destroy() {
          app?.unmount();
          app = null;
          container.replaceChildren();
        },
      };
    },
  };
}

/** 部品が宣言した props の名前（camelCase）。宣言の無い props は $attrs になり、HTML の属性として出てしまうので渡さない */
function declaredProps(component: Component): ReadonlySet<string> {
  const props = (component as { props?: unknown }).props;
  const names = Array.isArray(props) ? (props as string[]) : props && typeof props === "object" ? Object.keys(props) : [];
  return new Set(names.map(camelize));
}

/** マーカーの文字列（<!--…-->）の中身 */
function commentText(marker: string): string {
  return marker.slice("<!--".length, -"-->".length);
}

/**
 * 解析した DOM を Vue の VNode に組み直す。穴のコメントは hole(キー) に置き換える。
 * 属性は ^ を付けて、DOM のプロパティではなく属性として付ける（onclick なども属性のまま。値は無害化した後のもの）。
 * <template> の中身は、要素の子ではなく content に入れる
 */
function toVNodes(nodes: Iterable<ChildNode>, part: HtmlPart, hole: (key: string) => VNodeChild): VNodeChild[] {
  const out: VNodeChild[] = [];
  for (const node of nodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      out.push(node.nodeValue ?? "");
    } else if (node.nodeType === Node.COMMENT_NODE) {
      const data = (node as globalThis.Comment).data;
      const key = part.holeOf(data);
      out.push(key === null ? h(Comment, data) : hole(key));
    } else if (node instanceof Element) {
      const props: Record<string, unknown> = {};
      for (const { name, value } of node.attributes) props[name === "class" || name === "style" ? name : `^${name}`] = value;
      if (node instanceof HTMLTemplateElement) {
        props.innerHTML = node.innerHTML;
        out.push(h("template", props));
      } else {
        out.push(h(node.localName, props, toVNodes(node.childNodes, part, hole)));
      }
    }
  }
  return out;
}
