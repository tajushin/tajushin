import {
  Fragment,
  createContext,
  createElement as h,
  useContext,
  useEffect,
  useState,
  type ComponentType,
  type CSSProperties,
  type FragmentInstance,
  type ReactNode,
  type Ref,
} from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { blockAttributes } from "../blocks/html";
import type { Definition, Json, PropsOf, ResolvedNode, TypeName } from "../core/index";
import {
  createHtmlRenderer,
  editablePropAttrs,
  markerText,
  nodeFrameAttrs,
  parseHtmlPart,
  prepareFrameworkTree,
  viewState,
  type FrameworkTree,
  type HtmlComponent,
  type HtmlPart,
  type NodeLocation,
  type RenderContext,
  type RenderHandle,
  type Renderer,
  type TextFormat,
} from "../renderer/index";

// React の Adapter（tajushin/react）。型名 → React の部品の対応表から Renderer を作る（CORE_DESIGN.md 9.2・9.3.1）。React 19.3 以上。
// - React はコメントを出せないので、編集モードでは各 Node を <Fragment ref> で包み、Preview Agent には位置（RenderHandle.locate）を知らせる。
//   位置は、Fragment の最上位の要素（要素の reactFragments）と、Fragment の getClientRects から求める
// - React の部品で描かない型（基本ブロックセットなど）は HTML の描き方で描き、解析して React の要素に組み直す。HTML の部分の中の
//   マーカーの対は <Fragment ref> にし、穴の位置には React の部品を描く。属性は React の props にせず、ref で setAttribute する
//   （class・style の文字列・on*・SVG の xlink などを、名前を直さずにそのまま付けるため）
// - SSR（renderToString）では、マーカーと HTML の部分の位置に仮の要素（tj-mark・tj-raw）を描き、描いた後に文字列で置き換える

/** React の部品が受け取る props。Definition の props（検査済み）と、Slot ごとの子（slots） */
export type ReactBlockProps<D extends Definition> = PropsOf<D> & { slots: SlotsOf<D> };

/** Definition の Slot ごとの子 */
export type SlotsOf<D extends Definition> = { readonly [K in keyof D["slots"]]: ReactNode };

/** React の部品で描く型 1 つ。Definition と組にする（props の検査と既定、余白に使う） */
export interface ReactBlock<D extends Definition = Definition> {
  definition: D;
  component: ComponentType<ReactBlockProps<D>>;
}

/** Definition と React の部品を組にする */
export function reactBlock<D extends Definition>(definition: D, component: ComponentType<ReactBlockProps<D>>): ReactBlock<D> {
  return { definition, component };
}

export interface ReactRendererOptions {
  /** React の部品で描く型（部品の props は型ごとに違うので、並べるときは型を問わない） */
  blocks: readonly ReactBlock<any>[];
  /** React の部品で描かない型の描き方（基本ブロックセットの basicBlockComponents など）。どちらにも無い型は、描き方の無い型の目印になる */
  html?: Readonly<Record<TypeName, HtmlComponent>>;
  /** リッチテキストの形式（Definition の format の名前で引く）。既定は標準の形式 */
  formats?: readonly TextFormat[];
  /** mount と renderToString が描くものを包む（router・i18n などの Provider。Content はサイトのアプリの中で描くので使わない） */
  wrap?: (children: ReactNode) => ReactNode;
}

/** React の Renderer。サイトの React アプリの中に置く部品（Content）も持つ */
export interface ReactRenderer extends Renderer {
  mount(container: HTMLElement): RenderHandle;
  /**
   * サイトの React アプリの中で、Resolved Tree を描く部品。props は tree と mode（既定は "publish"）。
   * 公開モードでは、評価しなかった表示条件のあるブロックを描かない（Resolve に context を渡して評価しておく）
   */
  Content: ComponentType<{ tree: ResolvedNode; mode?: RenderContext["mode"] }>;
}

/** 描いている Node の情報。React の部品の中で useTajushin() で読む */
export interface TajushinNode {
  readonly mode: RenderContext["mode"];
  readonly node: ResolvedNode;
  /** 親の Node。ルートでは無い */
  readonly parent: ResolvedNode | undefined;
  /** 親の Slot の中の位置（0 から）。ルートでは無い */
  readonly index: number | undefined;
  /** Definition で検査した props */
  readonly props: Readonly<Record<string, Json>>;
  /**
   * 一番外の要素に付ける余白（Definition に余白の props があるとき。tajushin-block と --tajushin-margin-*）。
   * React には属性を一番外の要素へ引き継ぐ仕組みが無いので、部品が付ける（{...tj.block}）。className を足すときは並べて書く
   */
  readonly block: { className?: string; style?: CSSProperties };
  /** その場で編集できる要素に付ける属性（{...tj.editable("title")}）。placeholder は、空のときに出す目印の文言 */
  editable(prop: string, placeholder?: string): Record<string, string>;
  /** Node の枠にする要素に付ける属性（描いたものが離れた箱に分かれるとき） */
  frame(): Record<string, string>;
  /** 編集中だけの見え方（子を 1 つだけ見せる部品が、見せる子のキーを読む）。initial は、まだ選んでいないときに見せる子のキー */
  view(initial?: string): string | undefined;
}

/** 描いている Node の情報を読む。React の部品で描く型の部品（とその子孫）の中で呼ぶ */
export function useTajushin(): TajushinNode {
  const node = useContext(NodeContext);
  if (!node) throw new Error("useTajushin() は、tajushin が描く React の部品の中で呼んでください");
  return node;
}

/** 1 回の描画の材料（prepareFrameworkTree がそろえる） */
interface State extends FrameworkTree {
  ctx: RenderContext;
  /** SSR か（仮の要素を描き、描いた後に置き換える） */
  ssr: boolean;
  /** 編集モードで、Node の Fragment を覚える（RenderHandle.locate が使う）。SSR と公開モードでは無い */
  fragments?: Map<string, FragmentInstance>;
}

const StateContext = createContext<State | null>(null);
const NodeContext = createContext<TajushinNode | null>(null);

export function createReactRenderer(options: ReactRendererOptions): ReactRenderer {
  const blocks = new Map<TypeName, ReactBlock<Definition>>(options.blocks.map((block) => [block.definition.type, block]));
  const html = createHtmlRenderer(options.html ?? {});
  const framework = (type: TypeName): boolean => blocks.has(type);
  const wrap = (children: ReactNode): ReactNode => (options.wrap ? options.wrap(children) : children);

  async function prepare(tree: ResolvedNode, ctx: RenderContext, ssr: boolean): Promise<State> {
    const prepared = await prepareFrameworkTree(tree, ctx, {
      definitionOf: (type) => blocks.get(type)?.definition,
      html,
      formats: options.formats,
    });
    return { ...prepared, ctx, ssr };
  }

  const child = (key: string): ReactNode => h(NodeView, { key, nodeKey: key });
  const rootOf = (state: State): ReactNode => (state.tree ? child(state.tree.key) : null);

  /** 編集モードで、Node を Fragment ref で包む（SSR では、前後に仮の要素を描く） */
  function framed(state: State, key: string, content: ReactNode): ReactNode {
    if (state.ctx.mode !== "edit") return content;
    if (state.ssr) return h(Fragment, null, h("tj-mark", { "data-k": key }), content, h("tj-mark", { "data-k": key, "data-end": "" }));
    const fragments = state.fragments;
    const ref: Ref<FragmentInstance> = (instance) => {
      if (!instance || !fragments) return;
      fragments.set(key, instance);
      return () => {
        if (fragments.get(key) === instance) fragments.delete(key);
      };
    };
    return h(Fragment, { ref }, content);
  }

  /** HTML の描き方で描いた部分。SSR では仮の要素、クライアントでは解析して組み直した React の要素 */
  function partElements(state: State, part: HtmlPart): ReactNode {
    if (state.ssr) {
      return part.split().map((piece, i) => (typeof piece === "string" ? h("tj-raw", { key: `r${i}`, "data-raw": piece }) : child(piece.key)));
    }
    return toReact(parseHtmlPart(part, state.ctx).childNodes, state, part);
  }

  /**
   * 解析した DOM を React の要素に組み直す。マーカーの対は、その Node の Fragment ref で包み（編集モード）、
   * 穴のコメントはその Node の部品にする。属性は ref で setAttribute する（値は無害化した後のもの）
   */
  function toReact(nodes: NodeListOf<ChildNode> | ChildNode[], state: State, part: HtmlPart): ReactNode[] {
    const list = [...nodes];
    const out: ReactNode[] = [];
    for (let i = 0; i < list.length; i++) {
      const node = list[i]!;
      if (node.nodeType === Node.TEXT_NODE) {
        out.push(node.nodeValue ?? "");
      } else if (node.nodeType === Node.COMMENT_NODE) {
        const data = (node as Comment).data;
        const hole = part.holeOf(data);
        if (hole !== null) {
          out.push(child(hole));
          continue;
        }
        if (!data.startsWith("tj:")) continue; // React はコメントを描けない（マーカーでないコメントは落とす）
        // マーカーの対の間（同じ親の兄弟）を、その Node の Fragment にする
        const key = data.slice("tj:".length);
        const end = list.findIndex((n, j) => j > i && n.nodeType === Node.COMMENT_NODE && (n as Comment).data === markerText(key, true));
        if (end < 0) continue;
        out.push(h(Fragment, { key: `n:${key}` }, framed(state, key, toReact(list.slice(i + 1, end), state, part))));
        i = end;
      } else if (node instanceof Element) {
        const attrs = [...node.attributes].map((a) => ({ name: a.name, value: a.value, ns: a.namespaceURI }));
        const props: Record<string, unknown> = { key: `e${i}`, ref: attributesRef(attrs) };
        if (node instanceof HTMLTemplateElement) props.dangerouslySetInnerHTML = { __html: node.innerHTML };
        out.push(h(node.localName, props, ...(node instanceof HTMLTemplateElement ? [] : toReact(node.childNodes, state, part))));
      }
    }
    return out;
  }

  /** Node 1 つ。React の部品で描く型なら部品を（編集モードでは Fragment ref で包んで）、ほかは HTML の部分を描く */
  function NodeView({ nodeKey }: { nodeKey: string }): ReactNode {
    const state = useContext(StateContext)!;
    const entry = state.nodes.get(nodeKey);
    if (!entry) return null;
    const { node, place } = entry;
    const block = blocks.get(node.type);
    if (!block) {
      const part = state.parts.get(node.key);
      return part ? partElements(state, part) : null;
    }
    const ctx = state.ctx;
    const props = entry.props ?? {};
    const attrs = blockAttributes(block.definition, node.props);
    const info: TajushinNode = {
      mode: ctx.mode,
      node,
      parent: place?.parent,
      index: place?.index,
      props,
      block: { className: attrs.class, style: attrs.style === undefined ? undefined : styleObject(attrs.style) },
      editable: (prop, placeholder) => editablePropAttrs(ctx, prop, placeholder),
      frame: () => nodeFrameAttrs(ctx),
      view: (initial) => viewState(ctx, node.key, initial),
    };
    const slots: Record<string, ReactNode> = {};
    for (const [name, children] of Object.entries(node.slots)) slots[name] = children.map((c) => child(c.key));
    const content = h(NodeContext.Provider, { value: info }, h(block.component as ComponentType<Record<string, unknown>>, { ...props, slots }));
    return framed(state, node.key, content);
  }

  function Content({ tree, mode = "publish" }: { tree: ResolvedNode; mode?: RenderContext["mode"] }): ReactNode {
    const [state, setState] = useState<State | null>(null);
    useEffect(() => {
      let current = true;
      prepare(tree, { mode }, false).then(
        (next) => {
          if (current) setState(next);
        },
        (err: unknown) => console.error(err),
      );
      return () => {
        current = false;
      };
    }, [tree, mode]);
    return state ? h(StateContext.Provider, { value: state }, rootOf(state)) : null;
  }

  return {
    Content,
    async renderToString(tree, ctx) {
      const { renderToString } = await import("react-dom/server");
      const state = await prepare(tree, ctx, true);
      const out = renderToString(h(Fragment, null, wrap(h(StateContext.Provider, { value: state }, rootOf(state)))));
      // 仮の要素を、マーカーのコメントと HTML の部分に置き換える（置き換えた中身は、もう一度は探さない）
      return out.replace(PLACEHOLDER, (_match, markKey: string | undefined, end: string | undefined, raw: string | undefined) =>
        markKey !== undefined ? `<!--${markerText(unescapeHtml(markKey), end !== undefined)}-->` : unescapeHtml(raw ?? ""),
      );
    },
    mount(container) {
      let root: Root | null = null;
      let destroyed = false;
      const fragments = new Map<string, FragmentInstance>();
      return {
        framework,
        async prepare(tree, ctx) {
          const next: State = { ...(await prepare(tree, ctx, false)), fragments };
          return () => {
            // 準備の間に片付けたなら描かない（片付けた container に、描き直さないように）
            if (destroyed) return;
            if (!root) {
              container.replaceChildren();
              root = createRoot(container);
            }
            const app = root;
            flushSync(() => app.render(wrap(h(StateContext.Provider, { value: next }, rootOf(next)))));
          };
        },
        locate() {
          // Fragment の最上位の要素は、要素の reactFragments に Fragment が入っている（React 19.3）
          const tops = new Map<FragmentInstance, Element[]>();
          for (const el of container.querySelectorAll("*")) {
            for (const fragment of (el as Element & { reactFragments?: Set<FragmentInstance> }).reactFragments ?? []) {
              tops.set(fragment, [...(tops.get(fragment) ?? []), el]);
            }
          }
          const located = new Map<string, NodeLocation>();
          for (const [key, fragment] of fragments) {
            const elements = tops.get(fragment) ?? [];
            located.set(key, {
              // 要素の無い（文字だけの）Node は、Fragment に聞く
              contains: (node) =>
                elements.length > 0
                  ? elements.some((el) => el.contains(node))
                  : (comparable(fragment).compareDocumentPosition(node) & Node.DOCUMENT_POSITION_CONTAINED_BY) !== 0,
              rects: () => fragment.getClientRects(),
              elements: () => elements,
            });
          }
          return located;
        },
        destroy() {
          destroyed = true;
          if (!root) return; // まだ描いていない（container には触れていない）
          root.unmount();
          root = null;
          container.replaceChildren();
        },
      };
    },
  };
}

/** FragmentInstance の compareDocumentPosition（react-dom 19.3 にあるが、型にはまだ無い） */
function comparable(fragment: FragmentInstance): FragmentInstance & { compareDocumentPosition(node: globalThis.Node): number } {
  return fragment as FragmentInstance & { compareDocumentPosition(node: globalThis.Node): number };
}

/** SSR の仮の要素（React が書き出す形）。マーカーは data-k（と data-end）、HTML の部分は data-raw */
const PLACEHOLDER = /<tj-mark data-k="([^"]*)"( data-end="")?><\/tj-mark>|<tj-raw data-raw="([^"]*)"><\/tj-raw>/g;

/** React が属性の値に書き出したエスケープを戻す */
function unescapeHtml(value: string): string {
  return value.replace(/&(quot|#x27|#39|lt|gt|amp);/g, (_m, name: string) => ({ quot: '"', "#x27": "'", "#39": "'", lt: "<", gt: ">", amp: "&" })[name]!);
}

/**
 * 解析した要素の属性を、ref で付ける（React の props の名前に直さない）。描き直すたびに、外れた属性を外し、変わった属性を付け直す。
 * 名前空間のある属性（xlink:href など）は setAttributeNS で付ける
 */
function attributesRef(attrs: readonly { name: string; value: string; ns: string | null }[]): (el: Element | null) => void {
  return (el) => {
    if (!el) return;
    for (const name of el.getAttributeNames()) if (!attrs.some((a) => a.name === name)) el.removeAttribute(name);
    for (const { name, value, ns } of attrs) {
      if (el.getAttribute(name) === value) continue;
      if (ns) el.setAttributeNS(ns, name, value);
      else el.setAttribute(name, value);
    }
  };
}

/** style の文字列（"--a: 1rem; color: red"）を、React の style の表にする（commonMarginStyle の値を style に渡すときなど） */
export function styleObject(css: string): CSSProperties {
  const out: Record<string, string> = {};
  for (const declaration of css.split(";")) {
    const at = declaration.indexOf(":");
    if (at < 0) continue;
    const name = declaration.slice(0, at).trim();
    if (name) out[name.startsWith("--") ? name : name.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase())] = declaration.slice(at + 1).trim();
  }
  return out as CSSProperties;
}
