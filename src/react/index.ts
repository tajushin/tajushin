import {
  Fragment,
  createContext,
  memo,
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
import type { Definition, PropsOf, ResolvedNode, TypeName } from "../core/index";
import {
  createHtmlRenderer,
  createRenderHandle,
  editablePropAttrs,
  markerOf,
  markerText,
  nodeFrameAttrs,
  parseHtmlPart,
  prepareFrameworkTree,
  viewState,
  type FrameworkNode,
  type FrameworkNodeInfo,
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
// - SSR（renderToString）では、マーカーのコメントと HTML の部分の位置に、描くたびに変わる印と番号だけを持つ仮の要素（tj-raw）を描き、
//   描いた後に、番号で控えておいた HTML に置き換える（React の SSR はコメントも生の HTML も出せないため）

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

/** 描いている Node の情報。React の部品の中で useTajushin() で読む（属性は {...tj.editable("title")} のように付ける） */
export interface TajushinNode extends FrameworkNodeInfo {
  /**
   * 一番外の要素に付ける余白（Definition に余白の props があるとき。tajushin-block と --tajushin-margin-*）。
   * React には属性を一番外の要素へ引き継ぐ仕組みが無いので、部品が付ける（{...tj.block}）。className を足すときは並べて書く
   */
  readonly block: { className?: string; style?: CSSProperties };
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
  /**
   * SSR のときだけある。仮の要素（tj-raw）の番号 → そこに入れる HTML（マーカーのコメントと、HTML の部分）。
   * React の SSR はコメントも生の HTML も出せないので、描いた後に置き換える
   */
  ssr?: { nonce: string; pieces: string[] };
  /** 編集モードで、Node の Fragment を覚える（RenderHandle.locate が使う）。mount で描くときだけある */
  fragments?: Map<string, FragmentInstance>;
}

const StateContext = createContext<State | null>(null);
const NodeContext = createContext<TajushinNode | null>(null);

export function createReactRenderer(options: ReactRendererOptions): ReactRenderer {
  const blocks = new Map<TypeName, ReactBlock<Definition>>(options.blocks.map((block) => [block.definition.type, block]));
  const html = createHtmlRenderer(options.html ?? {});
  const framework = (type: TypeName): boolean => blocks.has(type);
  const wrap = options.wrap ?? ((children: ReactNode) => children);

  async function prepare(tree: ResolvedNode, ctx: RenderContext, ssr: boolean): Promise<State> {
    const prepared = await prepareFrameworkTree(tree, ctx, {
      definitionOf: (type) => blocks.get(type)?.definition,
      html,
      formats: options.formats,
    });
    return { ...prepared, ctx, ssr: ssr ? { nonce: placeholderNonce(), pieces: [] } : undefined };
  }

  /** key の Node を描く（今の木に無ければ何も描かない） */
  const child = (state: State, key: string): ReactNode => {
    const entry = state.nodes.get(key);
    return entry ? h(NodeView, { key, entry }) : null;
  };
  /** 木を描くもの（Content はサイトのアプリの中で描くので、これをそのまま使う） */
  const treeOf = (state: State): ReactNode => h(StateContext.Provider, { value: state }, state.tree ? child(state, state.tree.key) : null);
  /** mount・renderToString が描くもの（サイトの Provider で包む） */
  const appOf = (state: State): ReactNode => wrap(treeOf(state));

  /** SSR で、描いた後に html に置き換える仮の要素 */
  const raw = (ssr: NonNullable<State["ssr"]>, html: string, key?: string): ReactNode =>
    h("tj-raw", { key, "data-n": ssr.nonce, "data-i": String(ssr.pieces.push(html) - 1) });

  /**
   * 編集モードで、Node を Fragment ref で包む（SSR では、前後にマーカーのコメントを置く仮の要素を描く）。
   * Fragment の key には頭を付ける（HTML の部分を組み直すとき、兄弟の要素の key（e0 など）とぶつからないように）
   */
  function framed(state: State, nodeKey: string, content: ReactNode): ReactNode {
    const key = `n:${nodeKey}`;
    if (state.ctx.mode !== "edit") return h(Fragment, { key }, content);
    if (state.ssr) {
      return h(Fragment, { key }, raw(state.ssr, `<!--${markerText(nodeKey)}-->`), content, raw(state.ssr, `<!--${markerText(nodeKey, true)}-->`));
    }
    const fragments = state.fragments;
    if (!fragments) return h(Fragment, { key }, content); // Content で描くとき（位置を知らせる先が無い）
    const ref: Ref<FragmentInstance> = (instance) => {
      if (!instance) return;
      fragments.set(nodeKey, instance);
      return () => {
        if (fragments.get(nodeKey) === instance) fragments.delete(nodeKey);
      };
    };
    return h(Fragment, { key, ref }, content);
  }

  /** HTML の描き方で描いた部分。SSR では仮の要素、クライアントでは解析して組み直した React の要素 */
  function partElements(state: State, part: HtmlPart): ReactNode {
    const ssr = state.ssr;
    if (ssr) return part.split().map((piece, i) => (typeof piece === "string" ? raw(ssr, piece, `r${i}`) : child(state, piece.key)));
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
          out.push(child(state, hole));
          continue;
        }
        // React はコメントを描けない。マーカーの対の間（同じ親の兄弟）を、その Node の Fragment にし、ほかのコメントは落とす
        const marker = markerOf(data);
        if (!marker || marker.end) continue;
        const endText = markerText(marker.key, true);
        let end = i + 1;
        while (end < list.length && !(list[end]!.nodeType === Node.COMMENT_NODE && (list[end] as Comment).data === endText)) end++;
        if (end === list.length) continue;
        out.push(framed(state, marker.key, toReact(list.slice(i + 1, end), state, part)));
        i = end;
      } else if (node instanceof Element) {
        const attrs = [...node.attributes].map((a) => ({ name: a.name, value: a.value, ns: a.namespaceURI }));
        const props: Record<string, unknown> = { key: `e${i}`, ref: attributesRef(attrs) };
        // <template> の中身は子ではなく content に入る
        const template = node instanceof HTMLTemplateElement;
        if (template) props.dangerouslySetInnerHTML = { __html: node.innerHTML };
        out.push(h(node.localName, props, ...(template ? [] : toReact(node.childNodes, state, part))));
      }
    }
    return out;
  }

  /**
   * Node 1 つ。React の部品で描く型なら部品を（編集モードでは Fragment ref で包んで）、ほかは HTML の部分を描く。
   * Node は親から props で受け取り、同じ Node なら描き直さない（サイトのアプリが別の理由で描き直しても、解析し直さない）
   */
  const NodeView = memo(function NodeView({ entry: given }: { entry: FrameworkNode }): ReactNode {
    const state = useContext(StateContext)!;
    // 親が子を使い回した（useMemo など）ときも、今の木の Node で描く
    const entry = state.nodes.get(given.node.key) ?? given;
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
    for (const [name, children] of Object.entries(node.slots)) slots[name] = children.map((c) => child(state, c.key));
    const content = h(NodeContext.Provider, { value: info }, h(block.component as ComponentType<Record<string, unknown>>, { ...props, slots }));
    return framed(state, node.key, content);
  });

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
    return state ? treeOf(state) : null;
  }

  return {
    Content,
    async renderToString(tree, ctx) {
      const { renderToString } = await import("react-dom/server");
      const state = await prepare(tree, ctx, true);
      const out = renderToString(appOf(state));
      // 仮の要素を、そこに入れる HTML に置き換える。描くたびに変わる印で見分けるので、描いた内容（任意の HTML など）が仮の要素に
      // 見せかけても置き換わらない（置き換えた中身は、もう一度は探さない）
      const { nonce, pieces } = state.ssr!;
      return out.replace(new RegExp(`<tj-raw data-n="${nonce}" data-i="(\\d+)"></tj-raw>`, "g"), (_match, i: string) => pieces[Number(i)] ?? "");
    },
    mount(container) {
      let root: Root | null = null;
      const fragments = new Map<string, FragmentInstance>();
      const render = (state: State): void => flushSync(() => root!.render(appOf(state)));
      return createRenderHandle<State>(container, {
        framework,
        prepare: async (tree, ctx) => ({ ...(await prepare(tree, ctx, false)), fragments }),
        mount(state) {
          root = createRoot(container);
          render(state);
        },
        update: render,
        unmount() {
          root?.unmount();
          root = null;
        },
        locate() {
          // Fragment の最上位の要素は、要素の reactFragments に Fragment が入っている（React 19.3）
          const tops = new Map<FragmentInstance, Element[]>();
          for (const el of container.querySelectorAll("*")) {
            for (const fragment of (el as Element & { reactFragments?: Set<FragmentInstance> }).reactFragments ?? []) {
              const elements = tops.get(fragment);
              if (elements) elements.push(el);
              else tops.set(fragment, [el]);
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
      });
    },
  };
}

/** SSR の仮の要素に入れる、描くたびに変わる印 */
function placeholderNonce(): string {
  return [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** FragmentInstance の compareDocumentPosition（react-dom 19.3 にあるが、型にはまだ無い） */
function comparable(fragment: FragmentInstance): FragmentInstance & { compareDocumentPosition(node: globalThis.Node): number } {
  return fragment as FragmentInstance & { compareDocumentPosition(node: globalThis.Node): number };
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
  // readStyle は名前を小文字にするので使わない（CSS の変数の名前は大文字と小文字を区別する）
  const out: Record<string, string> = {};
  for (const declaration of css.split(";")) {
    const at = declaration.indexOf(":");
    const name = at < 0 ? "" : declaration.slice(0, at).trim();
    if (!name) continue;
    out[name.startsWith("--") ? name : name.toLowerCase().replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase())] = declaration.slice(at + 1).trim();
  }
  return out as CSSProperties;
}
