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
import type { ConditionContext, Definition, PropValue, ResolvedNode, TypeName } from "../core/index";
import {
  createHtmlRenderer,
  createRenderHandle,
  editablePropAttrs,
  markerText,
  wantsMarkers,
  nodeFrameAttrs,
  parseHtmlPart,
  prepareFrameworkTree,
  viewState,
  type FrameworkNode,
  type FrameworkNodeInfo,
  type FrameworkTree,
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
  /**
   * 部品に渡す props の名前。省くと、部品が宣言した props（props・mixins・extends）を読む。
   * 宣言を読めない部品（defineAsyncComponent で遅れて読み込むものなど）では書く
   */
  props?: readonly string[];
}

/** Definition と Vue の部品を組にする。options.props は、部品に渡す props の名前（VueBlock.props） */
export function vueBlock<D extends Definition>(definition: D, component: Component, options: Pick<VueBlock, "props"> = {}): VueBlock<D> {
  return { definition, component, ...options };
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
   * サイトの Vue アプリの中で、Resolved Tree を描く部品。props は tree と mode（既定は "publish"）と、
   * 部品に渡す文脈 context（resolve に渡したもの。useTajushin().context で読む）。
   * 公開モードでは、評価しなかった表示条件のあるブロックを描かない（Resolve に context を渡して評価しておく）
   */
  Content: Component;
}

/** 描いている Node の情報。Vue の部品の中で useTajushin() で読む（属性は v-bind で付ける） */
export type TajushinNode = FrameworkNodeInfo;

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

/** 1 回の描画の材料（prepareFrameworkTree がそろえる）。描く前に（非同期に）そろえ、Vue の描画は同期で行う */
interface State extends FrameworkTree {
  ctx: RenderContext;
  /** SSR か（HTML の部分を、解析せずに文字列のまま差し込む） */
  ssr: boolean;
}

const STATE: InjectionKey<ShallowRef<State | null>> = Symbol("tajushin:state");
const NODE: InjectionKey<TajushinNode> = Symbol("tajushin:node");

export function createVueRenderer(options: VueRendererOptions): VueRenderer {
  const blocks = new Map<TypeName, VueBlock & { declared: ReadonlySet<string> | null }>(
    options.blocks.map((block) => [block.definition.type, { ...block, declared: declaredProps(block) }]),
  );
  const html = createHtmlRenderer(options.html ?? {});
  const framework = (type: TypeName): boolean => blocks.has(type);

  async function prepare(tree: ResolvedNode, ctx: RenderContext, ssr: boolean): Promise<State> {
    const prepared = await prepareFrameworkTree(tree, ctx, {
      definitionOf: (type) => blocks.get(type)?.definition,
      html,
      formats: options.formats,
    });
    return { ...prepared, ctx, ssr };
  }

  /** key の Node を描く（今の木に無ければ何も描かない） */
  const child = (state: State, key: string): VNodeChild => {
    const entry = state.nodes.get(key);
    return entry ? h(NodeView, { key, entry }) : null;
  };
  const rootOf = (state: State | null): VNodeChild => (state?.tree ? child(state, state.tree.key) : null);

  /** HTML の描き方で描いた部分を、Vue の VNode にする。穴の位置には、その Node を描く */
  function partVNodes(state: State, part: HtmlPart): VNodeChild[] {
    const hole = (key: string): VNodeChild => child(state, key);
    if (state.ssr) return part.split().flatMap((piece) => (typeof piece !== "string" ? [hole(piece.key)] : piece ? [createStaticVNode(piece, 0)] : []));
    return toVNodes(parseHtmlPart(part, state.ctx).childNodes, part, hole);
  }

  /**
   * Node 1 つ。Vue の部品で描く型なら部品を（編集モードではマーカーで囲んで）、ほかは HTML の部分を描く。
   * Node は親から props で受け取る（新しい木から消えた Node の部品も、片付け（onBeforeUnmount など）で最後の Node を読める）
   */
  const NodeView = defineComponent({
    name: "TajushinNode",
    props: { entry: { type: Object as PropType<FrameworkNode>, required: true } },
    setup(props) {
      const state = inject(STATE)!;
      // 親が子を使い回した（v-memo など）ときも、今の木の Node を使う。今の木に無ければ（消える途中）、親から受け取った最後の Node
      const at = (): FrameworkNode => state.value?.nodes.get(props.entry.node.key) ?? props.entry;
      const ctx = (): RenderContext => state.value!.ctx;
      provide(NODE, {
        get mode() {
          return ctx().mode;
        },
        get context() {
          return ctx().context;
        },
        get node() {
          return at().node;
        },
        get parent() {
          return at().place?.parent;
        },
        get index() {
          return at().place?.index;
        },
        get props() {
          return at().props ?? at().node.props;
        },
        editable: (prop, placeholder) => editablePropAttrs(ctx(), prop, placeholder),
        frame: () => nodeFrameAttrs(ctx()),
        view: (initial) => viewState(ctx(), at().node.key, initial),
      } satisfies TajushinNode);

      return () => {
        const current = state.value;
        if (!current) return null;
        const entry = at();
        const { node } = entry;
        // HTML の部分があれば、それで描く（HTML の描き方の型と、編集モードで畳む Node）
        const part = current.parts.get(node.key);
        const block = part ? undefined : blocks.get(node.type);
        if (!block) return part ? partVNodes(current, part) : null;
        const passed: Record<string, unknown> = { ...blockAttributes(block.definition, node.props) };
        for (const [key, value] of Object.entries(entry.props ?? {})) if (!block.declared || block.declared.has(key)) passed[key] = value;
        const slots: Record<string, () => VNodeChild[]> = {};
        for (const [name, children] of Object.entries(node.slots)) slots[name] = () => children.map((c) => child(current, c.key));
        const vnode = h(block.component, passed, slots);
        if (!wantsMarkers(current.ctx)) return vnode;
        return [h(Comment, markerText(node.key)), vnode, h(Comment, markerText(node.key, true))];
      };
    },
  });

  const Content = defineComponent({
    name: "TajushinContent",
    props: {
      tree: { type: Object as PropType<ResolvedNode>, required: true },
      mode: { type: String as PropType<RenderContext["mode"]>, default: "publish" },
      context: { type: Object as PropType<ConditionContext>, default: undefined },
    },
    setup(props) {
      const state = shallowRef<State | null>(null);
      provide(STATE, state);
      let seq = 0;
      watch(
        // 見るものを 1 つずつ並べる（Vue はそれぞれを比べる。1 つの関数で配列を返すと、毎回新しい配列なので必ず変わったことになる）。
        // 文脈は値で比べる（描くたびに作り直したオブジェクトが来ても、中身が同じなら描き直さない。文脈は小さな JSON）
        [() => props.tree, () => props.mode, () => (props.context ? JSON.stringify(props.context) : "")],
        ([tree, mode]) => {
          const mine = ++seq;
          const context = props.context;
          prepare(tree, { mode, ...(context ? { context } : {}) }, false).then(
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
      return createRenderHandle<State>(container, {
        framework,
        prepare: (tree, ctx) => prepare(tree, ctx, false),
        mount(next) {
          state.value = next;
          app = createApp({ name: "TajushinRoot", render: () => rootOf(state.value) });
          app.provide(STATE, state);
          options.setup?.(app);
          app.mount(container);
        },
        update(next) {
          state.value = next;
          return nextTick();
        },
        unmount() {
          app?.unmount();
          app = null;
        },
      });
    },
  };
}

/**
 * 部品に渡す props の名前（camelCase）。宣言の無い props は $attrs になり、HTML の属性として出てしまうので渡さない。
 * VueBlock.props が無ければ、部品の props・mixins・extends の宣言を読む。宣言を読めない遅れて読み込む部品は、
 * 知らせたうえで null（すべて渡す。宣言していないものは、部品の一番外の要素の属性になる）
 */
function declaredProps(block: VueBlock): ReadonlySet<string> | null {
  if (block.props) return new Set(block.props.map(camelize));
  if ("__asyncLoader" in block.component) {
    console.warn(
      `[tajushin] ${block.definition.type}: 遅れて読み込む部品は props の宣言を読めないので、props をすべて渡します。vueBlock の props に、渡す名前を書いてください`,
    );
    return null;
  }
  const names = new Set<string>();
  const collect = (options: unknown): void => {
    if (!options || typeof options !== "object") return;
    const { props, mixins, extends: base } = options as { props?: unknown; mixins?: unknown[]; extends?: unknown };
    for (const name of Array.isArray(props) ? (props as string[]) : props && typeof props === "object" ? Object.keys(props) : []) {
      names.add(camelize(name));
    }
    for (const mixin of mixins ?? []) collect(mixin);
    collect(base);
  };
  collect(block.component);
  return names;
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
