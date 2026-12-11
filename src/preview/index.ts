import type { ConditionContext, ResolvedNode } from "../core/index";
import {
  EDITABLE_ATTRIBUTE,
  FRAME_ATTRIBUTE,
  expandCollapsed,
  markerOf,
  urlScheme,
  type CollapsedNode,
  type NodeLocation,
  type RenderContext,
  type RenderHandle,
  type Renderer,
} from "../renderer/index";
import { CONDITION_ICON, MOVE_DOWN_ICON, MOVE_UP_ICON, blockIcon, type BlockKind } from "./icons";
import {
  UI_ATTRIBUTE,
  createUiHost,
  onPreviewView,
  previewView,
  setPreviewView,
  type InlineAnchor,
  type InlineEditor,
  type InlineEditorPlugin,
} from "./inline";
import {
  PROTOCOL,
  isProtocolMessage,
  type BlockMoves,
  type BlockSlots,
  type FromPreview,
  type InsertionPoint,
  type PreviewCommand,
  type ToPreview,
} from "./protocol";

export { BLOCK_ICON, CONDITION_ICON, TEMPLATE_ICON, blockIcon, strokeIcon, type BlockKind } from "./icons";
export { UI_ATTRIBUTE, createUiHost, onPreviewView, previewView } from "./inline";
export type { InlineAnchor, InlineEditor, InlineEditorOptions, InlineEditorPlugin, PreviewView } from "./inline";
export { PROTOCOL, isProtocolMessage } from "./protocol";
export type { FromPreview, ToPreview } from "./protocol";

// プレビュー iframe の中で動く Preview Agent（CORE_DESIGN.md 10.1）。
// 親から Resolved Tree を受け取って描き、マーカーから Overlay を出し、操作の意図を親に送る

/** テンプレートで、Composition を描く場所に付ける属性 */
export const ROOT_ATTRIBUTE = "data-tajushin-root";

export interface PreviewAgentOptions {
  /** Composition を描く場所。既定は data-tajushin-root を付けた要素 */
  container?: HTMLElement;
  renderer: Renderer;
  /** 親（Editor）のオリジン。既定は同じオリジン */
  parentOrigin?: string;
  /** その場で編集する UI。値の形式（richText の format）ごとに 1 つ */
  editors?: readonly InlineEditorPlugin[];
  /**
   * ↑↓ で並べ替えたときに、ブロックを元の位置から滑らせて見せるか。
   * "auto"（既定）は OS の「視差効果・アニメーションを減らす」設定（prefers-reduced-motion）がオンなら動かさない。
   * "always" は設定にかかわらず動かし、"off" は動かさない
   */
  moveAnimation?: "auto" | "always" | "off";
  /**
   * プレビューの文書に入れる Content-Security-Policy（"script-src 'self'; object-src 'none'; base-uri 'none'" など）。
   * 最初に描く前に、<head> に <meta http-equiv="Content-Security-Policy"> で入れる。描いた HTML の on* 属性などを止める、
   * 無害化（Definition の capabilities）から漏れたものへの備え。URL で読み込むプレビューのページは、管理画面の CSP を引き継がないため。
   * 入れた後は、ページのほかのスクリプト（インラインのものなど）にも効き、destroy() しても外れない。
   * meta では効かない指示（frame-ancestors・report-uri・sandbox）は、ページの応答のヘッダーで送る
   */
  csp?: string;
  /**
   * 見るだけのプレビュー（tajushin/editor の mountPreview）として描き始める前に、1 度呼ぶ（CORE_DESIGN.md 10.8）。
   * 見るだけのプレビューは公開モードで描くので、ここで公開ページと同じ動き（tajushin/blocks/client の enableBlocks(container)）を付ける。
   * 片付ける関数を返せば（enableBlocks の戻り値など）、destroy() で呼ぶ。例外を投げても描画は続け、親にエラーとして知らせる。
   * Editor のプレビューとして開かれたときは呼ばない
   */
  onViewStart?: (container: HTMLElement) => void | (() => void);
}

export interface PreviewAgent {
  /** その場で編集する UI を後から足す（重いプラグインを、最初の描画を待たせずに読み込むため） */
  addEditor(plugin: InlineEditorPlugin): void;
  /** Renderer を差し替えて描き直す（HMR 用） */
  setRenderer(renderer: Renderer): void;
  destroy(): void;
}

interface MarkerRange {
  key: string;
  start: Comment;
  end: Comment;
  /** マーカーの入れ子の深さ。0 がルート */
  depth: number;
}

/**
 * Node の範囲（描いたもの）。マーカーの対（HTML の Renderer・Vue）か、Renderer が知らせた位置（RenderHandle.locate。
 * コメントを出せない React）から作る（nodeRange）。Agent の枠・ヒットテスト・ブロックの間・並べ替えは、これだけを見る
 */
interface NodeRange {
  key: string;
  /** 入れ子の深さ。0 がルート */
  depth: number;
  contains(node: globalThis.Node): boolean;
  /** 枠の矩形。何も描いていなければ null */
  rect(): DOMRect | null;
  /** 並べ替えのアニメーションで動かす要素 */
  elements(): Element[];
}

/** ブロックの間を、それを示す線から上下に何 px まで拾うか（画面の px。プレビューの倍率で割って使う） */
const GAP_REACH = 7;
/** ブロックの間が狭い（余白 0 で並ぶ）とき、隣のブロックの端の何 px までを間として拾うか（画面の px） */
const GAP_EDGE = 3;

/** ブロックの間（ブロックを入れる場所）と、それを示す線の位置（画面の座標） */
interface Gap {
  point: InsertionPoint;
  left: number;
  right: number;
  y: number;
  /** 間として拾う範囲の上端・下端 */
  top: number;
  bottom: number;
  /** 間の上・下のブロックと、その端（上のブロックの下端・下のブロックの上端）。選択中のブロックの中は拾わない */
  above: { key: string; edge: number } | null;
  below: { key: string; edge: number };
}

function samePoint(a: InsertionPoint | null, b: InsertionPoint | null): boolean {
  return a === b || (a !== null && b !== null && a.parent === b.parent && a.slot === b.slot && a.after === b.after);
}

/** その場で編集している最中の props */
interface Editing {
  key: string;
  id: string;
  prop: string;
  element: HTMLElement;
  editor?: InlineEditor;
  /** 要素を、編集を始める前の中身と属性に戻す */
  restore(): void;
}

export function startPreviewAgent(options: PreviewAgentOptions): PreviewAgent {
  if (window.parent === window) throw new Error("Preview Agent は iframe の中で起動してください");
  const container = options.container ?? findRoot();
  // srcdoc の文書では location.origin が "null" になるので、引き継いだオリジン（self.origin）を使う
  const parentOrigin = options.parentOrigin ?? self.origin;
  let renderer = options.renderer;
  const moveAnimation = options.moveAnimation ?? "auto";
  const editors = [...(options.editors ?? [])];
  if (options.csp) addCsp(options.csp);

  let tree: ResolvedNode | null = null;
  /**
   * このプレビューの役目。最初に受けた描画のメッセージで決まり、変わらない（CORE_DESIGN.md 10.8.3）。
   * "edit" は Editor のプレビュー（render）、"view" は見るだけのプレビュー（show）
   */
  let role: "edit" | "view" | null = null;
  /** onViewStart が返した、片付ける関数 */
  let offViewStart: (() => void) | undefined;
  /** 親が見せているプレビューの文脈。Renderer に RenderContext.context で渡す */
  let context: ConditionContext | undefined;
  /** 畳むブロック（キー → 名札と、満たさなかった条件）。Renderer に RenderContext.collapsed で渡す */
  let collapsed = new Map<string, CollapsedNode>();
  let labels: Record<string, string> = {};
  let inline: Record<string, Record<string, string>> = {};
  let templateTypes = new Set<string>();
  /** 描いている木の中の、テンプレート固有ブロックのキー（覆いを掛ける）。描画のメッセージを受けたときに求める */
  let templateKeys: string[] = [];
  /**
   * 描いている木の中の、表示条件のあるブロックのキー（印を付ける）。親は条件を評価せずに木を送るので、
   * 条件は ResolvedNode.when に残っている
   */
  let conditionKeys: string[] = [];
  /** 危ない出力を宣言した型（capabilities）と、描いている木の中のそのブロックのキー。あれば、描いた HTML を無害化して入れる */
  let inertKeys: string[] = [];
  /** 利用者に許した capabilities。undefined はすべて。その場の編集 UI に渡す */
  let capabilities: readonly string[] | undefined;
  /** 編集 UI が無いと知らせた形式（同じ形式では一度だけ知らせる） */
  const warnedFormats = new Set<string>();
  /** 型ごとの、ブロックを置ける Slot と、その数の上限 */
  let blockSlots: BlockSlots = {};
  /** 選択中のブロックを動かせるか（ブロック用のツールバーの ↑↓） */
  let moves: BlockMoves = null;
  /** 親が選んでいる、ブロックを入れる場所 */
  let insertion: InsertionPoint | null = null;
  /** ポインタの下の、ブロックの間 */
  let hoveredGap: InsertionPoint | null = null;
  /** ブロックの間の位置。ブロックの位置が変わりうるとき（描き直し・スクロール・大きさの変化・動かしている間）に捨てる（layoutChanged） */
  let gapCache: Gap[] | null = null;
  let nodes = new Map<string, ResolvedNode>();
  /** Node のキー → 親のキー（選んだ Node を見えるようにするとき、祖先をたどる） */
  let parents = new Map<string, string>();
  /**
   * 編集中だけの見え方（RenderContext.view）。親のキー → その親の子のうち、最後に選んだ子のキー。選ぶたびに、選んだ Node の
   * 祖先をたどって入れる（showPath）。元に戻す・やり直すで変わった Node の祖先も入れる（描画のメッセージの show）。
   * タブは、これで開くパネルを決める（閉じたタブの中を選ぶか、元に戻すで中が変われば、そのタブが開く）。
   * 保存する内容ではないので、親には送らず、ここで持つ。描くたびに Renderer に渡すので、描き直しても保つ
   */
  const view = new Map<string, string>();
  /**
   * 前の描画で、描き方が見え方を読んだ親のキー → そのとき見せた子のキー（見え方が無ければ、描き方が渡した初めに見せる子）。
   * ここに無い親の見え方は描いた結果に効かないので、変わっても描き直さない
   */
  let viewShown = new Map<string, string | undefined>();
  /**
   * 描いている途中か。途中で見え方が変わったら、その描画がどちらの見え方を読んだか分からないので、viewShown と比べずに描き直す
   * （描き方が非同期のとき。比べると、描き終えた古い見え方のまま残る）
   */
  let rendering = false;
  let ranges = new Map<string, NodeRange>();
  /**
   * いま DOM に描いてある木の Node と親（ranges と同じ描画のもの）。描画のメッセージを受けると nodes・parents はすぐ新しい木に
   * なるが、描き終えるまで DOM は前の木のまま。描いていないブロックを祖先の中とみなすのは、描いた木にあった Node だけにする
   * （描く途中の、足したばかりのブロックを、親の中とみなさないように）
   */
  let drawn = { nodes: new Map<string, ResolvedNode>(), parents: new Map<string, string>() };
  /** Node の枠にする要素（描き方が FRAME_ATTRIBUTE を付けたもの）。キー → 要素。描くたびに集め直す */
  let frames = new Map<string, Element>();
  let selected: string | null = null;
  let hovered: string | null = null;
  let pendingReveal: string | null = null;
  /** 次に描き終えたときにスクロールする位置（render の scroll。placement: "overlay" でページと合わせる。CORE_DESIGN.md 13.4.3） */
  let pendingScroll: { x: number; y: number } | null = null;
  /** 文書のスクロールを親に知らせるか（render で scroll を受けたプレビューだけ）と、知らせる描くフレーム */
  let reportScroll = false;
  let scrollReportFrame = 0;
  let renderSeq = 0;
  let destroyed = false;
  /** 次の描画で、位置の変わったブロックを動かして見せるか（並べ替えの描画） */
  let animateNext = false;
  /** クライアントで描く Renderer（Renderer.mount）で描いているときの操作。文字列で描いているときは null */
  let handle: RenderHandle | null = null;
  /** クライアントで描く Renderer が DOM に反映している間か */
  let committing = false;
  let editing: Editing | null = null;
  /** ボタンを押している間は DOM を差し替えない（押した要素が消えるとクリックが失われる） */
  let pointerDown = false;
  let renderPending = false;
  /** 親の仮の URL（まだ保存していない画像） → この文書で作った URL */
  const assetUrls = new Map<string, string>();

  const overlay = createOverlay({
    onCommand: (command) => post({ protocol: PROTOCOL, type: "command", command }),
  });

  function post(message: FromPreview): void {
    window.parent.postMessage(message, parentOrigin);
  }

  function reportError(err: unknown): void {
    console.error(err);
    post({ protocol: PROTOCOL, type: "error", message: err instanceof Error ? err.message : String(err) });
  }

  function requestRender(): void {
    if (pointerDown) renderPending = true;
    else void render();
  }

  async function render(): Promise<void> {
    if (!tree || editing || destroyed) return;
    const seq = ++renderSeq;
    rendering = true;
    /** この描画で描く木の Node と親（描き終えたら drawn にする） */
    const drawing = { nodes, parents };
    try {
      // 描き方が読んだ見え方の親と、見せた子を覚えておく（見せる子が変わるときだけ描き直す。showPath）
      const shown = new Map<string, string | undefined>();
      const keys = inertKeys;
      // 描き始めたときの畳むもの（描き終えるまでに次の描画のメッセージで変わっても、この描画の HTML に合わせる）
      const hasCollapsed = collapsed.size > 0;
      // クライアントで描く Renderer が、HTML の描き方の部分を解析した直後に通す（文字列で描くときと同じ無害化）。
      // 畳んだ行の組み立ては、その後で parseHtmlPart がする
      const inert = (content: DocumentFragment): void => void makeInert(content, keys);
      const ctx: RenderContext =
        role === "view"
          ? // 見るだけのプレビューは公開モードで描く。無害化するブロックがあれば、その範囲を知るためにマーカーを出させる
            { mode: "publish", ...(keys.length > 0 ? { markers: true } : {}), ...(context ? { context } : {}), inert }
          : {
              mode: "edit",
              ...(context ? { context } : {}),
              ...(collapsed.size > 0 ? { collapsed } : {}),
              view: {
                get: (key, initial) => {
                  const value = view.get(key);
                  shown.set(key, value ?? initial);
                  return value;
                },
              },
              inert,
            };
      // DOM に反映する関数（反映した後のマーカーを返す）。クライアントで描く Renderer はそれ自身が、文字列で描くならここで作る
      const mount = mountHandle();
      let commit: () => Promise<Map<string, NodeRange>>;
      if (mount) {
        const apply = await mount.prepare(tree, ctx);
        commit = async () => {
          // 反映による DOM の変化は、DOM を見る仕組み（domObserver）で拾い直さない（この後で集める）
          committing = true;
          try {
            await apply();
          } finally {
            domObserver.takeRecords();
            committing = false;
          }
          return findRanges();
        };
      } else {
        const html = await renderer.renderToString(tree, ctx);
        commit = async () => {
          // クライアントで描いていたもの（危ない出力の型が足されて、文字列に切り替えたとき）は、入れ替える直前に片付ける
          handle?.destroy();
          handle = null;
          // いったん <template> で解析し（中身は動かず、画像も読み込まない）、無害化してから入れる
          const template = document.createElement("template");
          template.innerHTML = html;
          // 畳んだ行の <template> を、置き場所に合う要素にして取り出す（マーカーはそのまま）。畳むものが無ければ探さない。
          // 無害化より前に取り出す（無害化は <template> の中身を見ないので、取り出した中身も無害化する）
          if (hasCollapsed) expandCollapsed(template.content);
          // 見るだけのプレビューでは、木のブロックはどれも描かれるはずなので、無害化するブロックの範囲が見つからなければ
          // （マーカーを出せない Renderer など）、埋め込みをすべて置き換える。編集モードでは、畳んだ行・閉じたタブの中は描かないので、こうしない
          const scanned = makeInert(template.content, keys, role === "view");
          container.replaceChildren(template.content);
          // 無害化で集めたマーカーは、文書に移しても同じ Comment なので、そのまま使う
          return findRanges(scanned);
        };
      }
      // 後から来た描画（Renderer の差し替え・Agent の片付けも、描画の番号を進める）と、その場での編集を優先する
      if (seq !== renderSeq || editing) return;
      viewShown = shown;
      const before = positionsToAnimate();
      ranges = await commit();
      drawn = drawing;
      rendered(before);
    } catch (err) {
      reportError(err);
    } finally {
      // 後から始めた描画があれば、途中のままにしておく
      if (seq === renderSeq) rendering = false;
    }
  }

  /**
   * クライアントで描く Renderer（Renderer.mount）なら、その RenderHandle（無ければ作る）。文字列で描くなら null。
   * 危ない出力を宣言した型（inertKeys のブロック）をフレームワークが自分で描くなら、文字列で描く
   * （フレームワークが入れる要素は、文書に入れる前に無害化できない）。描いていたものは、文字列の結果を入れる直前に片付ける
   */
  function mountHandle(): RenderHandle | null {
    if (!renderer.mount) return null;
    const current = (handle ??= renderer.mount(container));
    return inertKeys.some((key) => current.framework(nodes.get(key)?.type ?? "")) ? null : current;
  }

  /** 描いている途中の描画を、反映させずに捨てる（Renderer を差し替えた・Agent を片付けたとき） */
  function abandonRender(): void {
    renderSeq++;
    rendering = false;
  }

  /** 並べ替えのアニメーションをするなら、DOM を差し替える前の各ブロックの位置 */
  function positionsToAnimate(): Map<string, { x: number; y: number }> | null {
    const animate = animateNext && (moveAnimation === "always" || (moveAnimation === "auto" && !prefersReducedMotion()));
    animateNext = false;
    return animate ? blockPositions() : null;
  }

  /** 描いた DOM（とマーカーの範囲）が変わったときに、枠にする要素を集め直す */
  function collectFrames(): void {
    frames = new Map(
      [...container.querySelectorAll(`[${FRAME_ATTRIBUTE}]`)].flatMap((el) => {
        const key = hitTest(el);
        return key === null ? [] : [[key, el] as const];
      }),
    );
  }

  /** 描き終えた後。before は、並べ替えのアニメーションをするときの、描く前の位置 */
  function rendered(before: Map<string, { x: number; y: number }> | null): void {
    // 見るだけのプレビューには、枠・名札・並べ替えの動きが無いので、ブロックの位置を集めない
    if (role === "view") {
      post({ protocol: PROTOCOL, type: "rendered" });
      return;
    }
    collectFrames();
    // ページと同じ位置へスクロールする（"overlay" で開いた最初の描画）。選んだブロックを画面内に出すのは、その後に決める
    if (pendingScroll) {
      scrollTo(pendingScroll.x, pendingScroll.y);
      pendingScroll = null;
    }
    // 動かし始める前（transform の掛かっていない、移った先の位置）で、画面内に出すかを決める
    revealPending();
    if (before) animateMoves(before);
    layoutChanged();
    post({ protocol: PROTOCOL, type: "rendered" });
  }

  /** 親から受け取った画像の URL を作り、使わなくなったものを手放す */
  function syncAssets(assets: Record<string, Blob>): void {
    for (const [from, to] of assetUrls) {
      if (!Object.hasOwn(assets, from)) {
        URL.revokeObjectURL(to);
        assetUrls.delete(from);
      }
    }
    for (const [from, blob] of Object.entries(assets)) {
      if (!assetUrls.has(from)) assetUrls.set(from, URL.createObjectURL(blob));
    }
  }

  /**
   * 木の props のうち、親の仮の URL とちょうど同じ値を、この文書の URL に差し替える（別のオリジンでは親の URL を読めない）。
   * Renderer には読める URL だけが渡り、描いた後の文字列には触らない。差し替えの無い Node は写さずにそのまま返す
   */
  function withLocalAssetUrls(node: ResolvedNode): ResolvedNode {
    if (assetUrls.size === 0) return node;
    let props = node.props;
    for (const [key, value] of Object.entries(node.props)) {
      const local = typeof value === "string" ? assetUrls.get(value) : undefined;
      if (local !== undefined) props = { ...props, [key]: local };
    }
    let slots = node.slots;
    for (const [name, children] of Object.entries(node.slots)) {
      const mapped = children.map(withLocalAssetUrls);
      if (mapped.some((child, i) => child !== children[i])) slots = { ...slots, [name]: mapped };
    }
    return props === node.props && slots === node.slots ? node : { ...node, props, slots };
  }

  function rectOf(key: string | null): DOMRect | null {
    const range = key === null ? undefined : ranges.get(key);
    if (!range || range.depth === 0) return null; // ルート（ページ全体）は枠を出さない
    return range.rect();
  }

  /**
   * 描いた DOM の中の Node の範囲。クライアントで描く Renderer が位置を知らせるなら（RenderHandle.locate）それを、
   * ほかはマーカーを使う（scanned は、無害化のときに集めたマーカー）
   */
  function findRanges(scanned?: Map<string, MarkerRange> | null): Map<string, NodeRange> {
    const located = handle?.locate?.();
    // マーカーの深さは、描いた DOM の入れ子から（描き直しが遅れている間も、今の DOM と合う）。Renderer が知らせた位置は、木から求める
    // （React では外側と内側の Node が同じ要素を持ちうるので、DOM からは決まらない）
    if (!located) return new Map([...(scanned ?? scanMarkers(container))].map(([key, m]) => [key, nodeRange(key, markerLocation(m), m.depth)]));
    return new Map([...located].map(([key, location]) => [key, nodeRange(key, location, depthOf(key))]));
  }

  /**
   * 位置から Node の範囲を作る。箱を持たない display: contents の要素は子に展開して測る。
   * 描き方が枠の要素を決めていれば（離れた箱をまとめると広すぎるとき。タブの開いたパネルなど）、それを枠にし、それを動かす
   */
  function nodeRange(key: string, location: NodeLocation, depth: number): NodeRange {
    return {
      key,
      depth,
      contains: (node) => location.contains(node),
      rect: () => {
        const frame = frames.get(key);
        if (frame) return frame.getBoundingClientRect();
        return unionRect([...location.rects(), ...boxes(location.elements()).map((el) => el.getBoundingClientRect())]);
      },
      elements: () => {
        const frame = frames.get(key);
        return frame ? [frame] : boxes(location.elements());
      },
    };
  }

  /** 木の中の深さ（ルートが 0） */
  function depthOf(key: string): number {
    let depth = 0;
    for (let parent = parents.get(key); parent !== undefined; parent = parents.get(parent)) depth++;
    return depth;
  }

  /** outer の Node が inner の Node の祖先か */
  function isAncestor(outer: string, inner: string): boolean {
    for (let parent = parents.get(inner); parent !== undefined; parent = parents.get(parent)) if (parent === outer) return true;
    return false;
  }

  // ── 並べ替えのアニメーション（FLIP）──
  // 描き直す前と後のブロックの位置を比べ、前の位置から今の位置へ滑らせる。
  // Web Animations API で transform を足すだけなので、サイトの要素の style も CSS も書き換えない

  /** 各ブロックの、いまの左上の位置 */
  function blockPositions(): Map<string, { x: number; y: number }> {
    const positions = new Map<string, { x: number; y: number }>();
    for (const key of ranges.keys()) {
      const rect = rectOf(key);
      if (rect) positions.set(key, { x: rect.left, y: rect.top });
    }
    return positions;
  }

  function animateMoves(before: Map<string, { x: number; y: number }>): void {
    // 位置の変わったブロックのうち、外側のものだけを動かす（中のブロックは外側と一緒に動く）
    const moved = [...ranges.values()]
      .sort((a, b) => a.depth - b.depth)
      .flatMap((range) => {
        const from = before.get(range.key);
        const to = rectOf(range.key);
        if (!from || !to) return [];
        const dx = from.x - to.left;
        const dy = from.y - to.top;
        return Math.abs(dx) < 1 && Math.abs(dy) < 1 ? [] : [{ range, dx, dy }];
      });
    const outer: typeof moved = [];
    for (const m of moved) {
      if (!outer.some((o) => isAncestor(o.range.key, m.range.key))) outer.push(m);
    }
    const animations = outer.flatMap(({ range, dx, dy }) =>
      // 枠の要素を決めた Node（タブのパネル。入れ物は display: contents で動かせない）は、枠の要素を動かす
      range.elements().map((el) =>
        el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "translate(0, 0)" }], {
          duration: MOVE_DURATION,
          easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
          composite: "add", // サイトの CSS の transform に足す
        }),
      ),
    );
    if (animations.length === 0) return;
    // 動いている間も、選択枠と覆いをブロックに付いて行かせる（そのフレームの位置で描く）
    following++;
    if (!followFrame) followFrame = requestAnimationFrame(follow);
    void Promise.allSettled(animations.map((a) => a.finished)).then(() => {
      following--;
      layoutChanged();
    });
  }

  /** 動いているアニメーションの組の数と、それに付いて Overlay を描くフレーム */
  let following = 0;
  let followFrame = 0;
  function follow(): void {
    gapCache = null;
    drawOverlay();
    followFrame = following > 0 && !destroyed ? requestAnimationFrame(follow) : 0;
  }

  function kindOf(key: string | null): BlockKind {
    const type = key === null ? undefined : nodes.get(key)?.type;
    return type !== undefined && templateTypes.has(type) ? "template" : "block";
  }

  /**
   * key の Node を示す位置の Node。描いた木にあるのに描いていない（範囲の無い）Node は、範囲のある最も近い祖先の中にあるとみなす
   * （畳んだブロックの中、描き方が子を描かないブロックの中など）。描いた木に無い Node（描く前・足したばかりで描く途中）は key のまま
   */
  function shownKeyOf(key: string | null): string | null {
    if (key === null || ranges.has(key) || !drawn.nodes.has(key)) return key;
    for (let at = drawn.parents.get(key); at !== undefined; at = drawn.parents.get(at)) if (ranges.has(at)) return at;
    return key;
  }

  /** Node の名札（型の表示名）。型の表示名が無ければ undefined */
  function labelOf(key: string | null): string | undefined {
    return key === null ? undefined : labels[nodes.get(key)?.type ?? ""];
  }

  /**
   * 選択中のブロックを ↑↓（ツールバーと Alt+↑↓）で動かせるか。その場で編集している間と、選んでいるブロックを描いていない
   * （畳んだブロックの中など）間は動かさない（動くのは見えていないブロックなので）
   */
  function shownMoves(): BlockMoves {
    return editing || !selectionDrawn() ? null : moves;
  }

  /** 選んでいるブロックを描いているか。描いていなければ（畳んだブロックの中など）、↑↓ と Delete を効かせない */
  function selectionDrawn(): boolean {
    return shownKeyOf(selected) === selected;
  }

  /** 選択中のブロックを画面内に出すよう頼まれていて、その位置がわかれば、画面の外にあるときだけスクロールする */
  function revealPending(rect = rectOf(shownKeyOf(pendingReveal))): void {
    if (pendingReveal === null || pendingReveal !== selected || !rect) return;
    pendingReveal = null;
    if (rect.top < 0 || rect.bottom > innerHeight) {
      scrollBy({ top: rect.top - innerHeight / 3, behavior: "smooth" });
    }
  }

  /** Overlay（選択・ホバーの枠、名札、テンプレート固有ブロックの覆い）を、いまの位置で描く */
  function drawOverlay(): void {
    // 見るだけのプレビューには、枠・名札・印を出さない
    if (role === "view") return;
    // 位置をすべて読んでから書く（読み書きを交互にすると、そのたびにレイアウトの計算が走る）。
    // テンプレート固有ブロックの覆いは、その場で編集している間はそのブロックだけ外す（文字を見やすくする）
    const tints = templateKeys.flatMap((key) => (key === editing?.key ? [] : tintRects(key)));
    // 表示条件の印。選択中のブロックは、印の位置にツールバー（↑↓）を出すので、名札の中に出す
    // 選択中のブロックを描いていなければ（畳んだブロックの中など）、描いている祖先に枠を出す（↑↓ は出さない。動くのは見えていないブロックなので）
    const shown = shownKeyOf(selected);
    const inside = shown !== selected;
    const badges = conditionKeys.flatMap((key) => (key === shown ? [] : (rectOf(key) ?? [])));
    const selectedRect = rectOf(shown);
    const hoveredRect = hovered !== shown ? rectOf(hovered) : null;
    const gapOf = (point: InsertionPoint | null): Gap | null => (point ? (gaps().find((gap) => samePoint(gap.point, point)) ?? null) : null);
    const selectedGap = gapOf(insertion);
    const hoverGap = samePoint(hoveredGap, insertion) ? null : gapOf(hoveredGap);
    // 描いていないブロックを選んでいれば、名札にどのブロックの中かを書く
    const label = inside ? `${labelOf(selected) ?? ""}（${labelOf(shown) ?? ""}の中）` : labelOf(selected);
    overlay.tint(tints);
    overlay.badges(badges);
    overlay.place("selected", selectedRect, {
      text: label && editing ? `${label}を編集中` : label,
      kind: kindOf(selected),
      conditional: selected !== null && !inside && !collapsed.has(selected) && !!nodes.get(selected)?.when?.length,
      editing: editing !== null,
      // その場で編集している間は、文字のツールバーと重ならないよう出さない
      moves: shownMoves(),
    });
    overlay.place("hover", hoveredRect, { kind: kindOf(hovered) });
    overlay.gap("selected", selectedGap);
    overlay.gap("hover", hoverGap);
    revealPending(selectedRect);
  }

  let frame = 0;
  /** 次のフレームで Overlay を描く（同じフレームの中で何度呼んでも 1 回だけ描く） */
  function updateOverlay(): void {
    if (destroyed) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(drawOverlay);
  }

  /** ブロックの位置が変わりうるとき（描き直し・スクロール・大きさの変化）。測ったブロックの間を捨てて、Overlay を描き直す */
  function layoutChanged(): void {
    gapCache = null;
    updateOverlay();
  }

  /**
   * テンプレート固有ブロックの覆いの位置。中に利用者のブロックがあれば、その上下の部分だけにする
   * （利用者のブロックまでテンプレートの部分に見えないように。中のブロックは縦に並ぶものとして、上端から下端までを外す）
   */
  function tintRects(key: string): DOMRect[] {
    const rect = rectOf(key);
    const node = nodes.get(key);
    if (!rect || !node) return [];
    // 各 Slot の最初と最後のブロックだけを測る（縦に並ぶので、その上端と下端で足りる）
    const inner = Object.keys(blockSlots[node.type] ?? {})
      .flatMap((slot) => {
        const children = node.slots[slot] ?? [];
        return children.length > 1 ? [children[0]!, children.at(-1)!] : children;
      })
      .flatMap((child) => rectOf(child.key) ?? []);
    if (inner.length === 0) return [rect];
    const top = Math.min(...inner.map((r) => r.top));
    const bottom = Math.max(...inner.map((r) => r.bottom));
    return [
      new DOMRect(rect.left, rect.top, rect.width, top - rect.top),
      new DOMRect(rect.left, bottom, rect.width, rect.bottom - bottom),
    ].filter((r) => r.height > 0);
  }

  /**
   * ブロックの間（ブロックを入れる場所）。ブロックを置ける Slot の、隣り合うブロックの間と、先頭のブロックの前。
   * 数の上限に達した Slot（ブロックが 1 つ入ったマスなど）は除く。位置は画面の座標。
   * 間の真ん中（先頭の前は少し上）に線を引く。ブロックの位置が変わるまで、測った結果を使い回す
   */
  function gaps(): Gap[] {
    if (gapCache) return gapCache;
    const { scale } = previewView();
    const found: Gap[] = [];
    for (const node of nodes.values()) {
      for (const [slot, max] of Object.entries(blockSlots[node.type] ?? {})) {
        const children = node.slots[slot] ?? [];
        if (max !== null && children.length >= max) continue;
        const rects = children.map((child) => rectOf(child.key));
        rects.forEach((next, i) => {
          const prev = i > 0 ? rects[i - 1] : null;
          if (!next) return;
          const y = prev ? (prev.bottom + next.top) / 2 : next.top - 4 / scale;
          found.push({
            point: { parent: node.id, slot, after: i > 0 ? children[i - 1]!.id : null },
            left: Math.min(prev?.left ?? next.left, next.left),
            right: Math.max(prev?.right ?? next.right, next.right),
            y,
            // 線の上下 GAP_REACH px のうち、ブロックの中は端の GAP_EDGE px まで（ブロックの中のクリックは、ブロックを選ぶ）
            top: Math.max(y - GAP_REACH / scale, prev ? prev.bottom - GAP_EDGE / scale : -Infinity),
            bottom: Math.min(y + GAP_REACH / scale, next.top + GAP_EDGE / scale),
            above: prev ? { key: children[i - 1]!.key, edge: prev.bottom } : null,
            below: { key: children[i]!.key, edge: next.top },
          });
        });
      }
    }
    return (gapCache = found);
  }

  /**
   * 画面の (x, y) にある、ブロックの間。重なるときは、いちばん内側（幅の狭いもの）。
   * 間のほかの部分のクリックは、これまでどおり入れ物を選ぶ。選択中のブロックの端は、文字を編集できるよう拾わない
   */
  function gapAt(x: number, y: number): Gap | null {
    let best: Gap | null = null;
    for (const gap of gaps()) {
      const top = gap.above?.key === selected ? Math.max(gap.top, gap.above.edge) : gap.top;
      const bottom = gap.below.key === selected ? Math.min(gap.bottom, gap.below.edge) : gap.bottom;
      if (x < gap.left || x > gap.right || y < top || y > bottom) continue;
      if (!best || gap.right - gap.left < best.right - best.left) best = gap;
    }
    return best;
  }

  /** 要素を含む Node のうち、いちばん内側のもの */
  function hitTest(target: EventTarget | null): string | null {
    if (!(target instanceof Node) || !container.contains(target)) return null;
    let best: NodeRange | null = null;
    for (const range of ranges.values()) {
      if ((!best || range.depth > best.depth) && range.contains(target)) best = range;
    }
    return best?.key ?? null;
  }

  // ── 編集中だけの見え方（タブの切り替えなど）──

  /**
   * key の Node と祖先を、それぞれの親で最後に選んだ子にする（view）。描き方が読む親（タブ）で、見せる子が変わったら true（描き直す）。
   * ほかの親（ページ・枠線など）の見え方も覚えるが、描いた結果には効かないので描き直さない（選ぶたびに描き直さないように）。
   * 初めに開いている子を選んだときも、見せる子は変わらないので描き直さない。描いている途中なら、見え方が変わればいつも true
   */
  function showPath(key: string | null): boolean {
    let changed = false;
    for (let child = key; child !== null; ) {
      const parent = parents.get(child);
      if (parent === undefined) break;
      if (view.get(parent) !== child) {
        view.set(parent, child);
        if (rendering || (viewShown.has(parent) && viewShown.get(parent) !== child)) changed = true;
      }
      child = parent;
    }
    return changed;
  }

  // ── その場での編集 ──

  /** target を含む、key の Node のその場で編集できる要素 */
  function editableAt(target: EventTarget | null, key: string): HTMLElement | null {
    const element = target instanceof Element ? target.closest<HTMLElement>(`[${EDITABLE_ATTRIBUTE}]`) : null;
    return element && container.contains(element) && hitTest(element) === key ? element : null;
  }

  function firstEditable(key: string): HTMLElement | null {
    for (const element of container.querySelectorAll<HTMLElement>(`[${EDITABLE_ATTRIBUTE}]`)) {
      if (hitTest(element) === key) return element;
    }
    return null;
  }

  /** 編集を始める。この props の形式を受け持つプラグインが無ければ false */
  function startEditing(key: string, element: HTMLElement, at?: { x: number; y: number }): boolean {
    const node = nodes.get(key);
    const prop = element.getAttribute(EDITABLE_ATTRIBUTE);
    if (!node || prop === null) return false;
    const format = inline[node.type]?.[prop];
    const plugin = editors.find((p) => p.format === format);
    if (!plugin) {
      if (format !== undefined && !warnedFormats.has(format)) {
        warnedFormats.add(format);
        console.warn(`tajushin: 形式 "${format}" の編集 UI がありません（startPreviewAgent の editors に足してください）`);
      }
      return false;
    }

    stopEditing();
    const current = node.props[prop];
    const value = typeof current === "string" ? current : "";
    const session: Editing = { key, id: node.id, prop, element, restore: keepElement(element) };
    editing = session;
    hovered = null;
    if (selected !== key) {
      selected = key;
      post({ protocol: PROTOCOL, type: "select", key });
    }
    post({ protocol: PROTOCOL, type: "editing", active: true });
    try {
      const editor = plugin.mount(element, {
        value,
        at,
        onChange(next) {
          if (editing !== session) return;
          post({ protocol: PROTOCOL, type: "setProp", id: session.id, prop, value: next });
        },
        onExit() {
          if (editing === session) stopEditing();
        },
        target: { id: node.id, type: node.type, prop },
        anchors: () => collectAnchors(element),
        capabilities,
      });
      if (editing === session) session.editor = editor;
      else editor.destroy(); // mount の途中で終わった
    } catch (err) {
      reportError(err);
      stopEditing();
      return false;
    }
    updateOverlay();
    return true;
  }

  /**
   * ページ内リンクの候補。描いたページの、id を持つ要素（編集している要素の中は除く）。
   * 名前は要素の文字（無ければ id）と、それを含むブロックの名札
   */
  function collectAnchors(editingElement: HTMLElement): InlineAnchor[] {
    const seen = new Set<string>();
    const out: InlineAnchor[] = [];
    for (const element of container.querySelectorAll<HTMLElement>("[id]")) {
      if (!element.id || seen.has(element.id) || editingElement.contains(element)) continue;
      seen.add(element.id);
      const key = hitTest(element);
      const block = labelOf(key);
      const name = textPrefix(element, 30) || `#${element.id}`;
      out.push({ id: element.id, label: block ? `${name}（${block}）` : name });
    }
    return out;
  }

  /** 編集を終え、Renderer の出力で描き直す */
  function stopEditing(): void {
    const session = editing;
    if (!session) return;
    editing = null;
    try {
      session.editor?.destroy();
    } catch (err) {
      console.error(err);
    }
    session.restore();
    post({ protocol: PROTOCOL, type: "editing", active: false });
    requestRender();
    layoutChanged(); // 編集している間に文字の量が変わり、ブロックの位置がずれている
  }

  // ── 入力: プレビューの中ではサイト本来の動作（リンク遷移・送信）を止め、選択に使う ──

  const onClick = (e: MouseEvent): void => {
    if (isOwnUi(e)) return;
    const target = e.target;
    // 見るだけのプレビューでは、クリックはサイトのまま（タブ・ディスクロージャーが動く）。iframe がほかのページへ移らないよう、リンクの遷移だけ止める
    if (role === "view") {
      // Shadow DOM の中のリンク（Web Component）は、target が影の外の要素になるので、イベントの経路で探す
      if (e.composedPath().some((node) => node instanceof Element && node.matches("a[href], area[href]"))) e.preventDefault();
      return;
    }
    if (editing && target instanceof Node && editing.element.contains(target)) {
      // 編集中の要素の中はエディタに任せる。リンクの遷移だけ止める
      if (target instanceof Element && target.closest("a")) e.preventDefault();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    // ブロックの間をクリックしたら、そこをブロックを入れる場所に選ぶ
    const gap = editing ? null : gapAt(e.clientX, e.clientY);
    if (gap) {
      post({ protocol: PROTOCOL, type: "selectInsertion", insertion: gap.point });
      return;
    }
    const key = hitTest(target);
    // 選択中のブロックの文字をもう一度クリックしたら、その場で編集を始める
    if (key !== null && key === selected && !editing) {
      const element = editableAt(target, key);
      if (element && startEditing(key, element, { x: e.clientX, y: e.clientY })) return;
    }
    // 閉じたタブの文字（パネル）を押したら、親の返事を待たずにそのタブを開く
    if (!editing && showPath(key)) requestRender();
    post({ protocol: PROTOCOL, type: "select", key });
  };
  const onPointerDown = (): void => {
    pointerDown = true;
  };
  const onPointerUp = (): void => {
    pointerDown = false;
    if (!renderPending) return;
    renderPending = false;
    setTimeout(() => void render(), 0); // click を先に処理させる
  };
  const onSubmit = (e: Event): void => e.preventDefault();
  const onPointerMove = (e: PointerEvent): void => {
    if (role === "view") return;
    // ブロックの間の上では、ブロックではなく間を示す
    const gap = editing || isOwnUi(e) ? null : (gapAt(e.clientX, e.clientY)?.point ?? null);
    const key = gap ? null : hitTest(e.target);
    if (key !== hovered || !samePoint(gap, hoveredGap)) {
      hovered = key;
      hoveredGap = gap;
      updateOverlay();
    }
  };
  const onPointerLeave = (): void => {
    hovered = null;
    hoveredGap = null;
    updateOverlay();
  };
  const onKeyDown = (e: KeyboardEvent): void => {
    // 見るだけのプレビューのキーは、サイトのまま（親に送らない）
    if (role === "view") return;
    // エディタが処理したキー（Enter で編集を終えたときなど）と、サイトの入力欄でのキーは扱わない
    if (e.defaultPrevented || isOwnUi(e) || isEditable(e.target)) return;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    let command: PreviewCommand | null = null;
    if (mod && key === "z") command = e.shiftKey ? "redo" : "undo";
    else if (mod && key === "y") command = "redo";
    // 消すのは見えているブロックだけ（選んでいるブロックを描いていなければ、消さない。↑↓ と同じ）
    else if (!mod && (e.key === "Delete" || e.key === "Backspace")) command = selectionDrawn() ? "delete" : null;
    // Alt+↑・Alt+↓ で選択中のブロックを動かす（リストの項目と同じキー）
    else if (!mod && e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown") && !editing) {
      // 動かせるブロック（ツールバーの ↑↓ を出すもの）だけ。グリッドのマスなどは並べ替えない
      const up = e.key === "ArrowUp";
      const allowed = shownMoves();
      if (up ? allowed?.up : allowed?.down) command = up ? "moveUp" : "moveDown";
    }
    else if (!mod && e.key === "Enter" && selected !== null && !editing) {
      // Enter で選択中のブロックの文字を編集し始める
      const element = firstEditable(selected);
      if (element && startEditing(selected, element)) {
        e.preventDefault();
        return;
      }
    }
    if (command) {
      e.preventDefault();
      post({ protocol: PROTOCOL, type: "command", command });
    }
  };
  /**
   * 描画のメッセージ（render・show）の木を受け取る。drawn は描く木（render では、画像の URL をこの文書のものにしたもの）。
   * 中身を描く場所の class は、描く前に足す（足すだけ。同じプレビューでは変わらない）
   */
  function acceptTree(message: { tree: ResolvedNode; context?: ConditionContext; rootClass?: string[]; inertTypes: string[] }, drawn: ResolvedNode): void {
    if (message.rootClass?.length) container.classList.add(...message.rootClass);
    tree = drawn;
    context = message.context;
    ({ nodes, parents } = collectNodes(message.tree));
    inertKeys = keysOfTypes(nodes, new Set(message.inertTypes));
  }

  const onMessage = (e: MessageEvent): void => {
    if (e.source !== window.parent || e.origin !== parentOrigin || !isProtocolMessage(e.data)) return;
    const message = e.data as ToPreview;
    switch (message.type) {
      case "show": {
        if (role === "edit") break;
        if (role === null) {
          role = "view";
          // サイトの処理が失敗しても、描画は続ける（動き（開閉・タブ）が付かないだけにする）
          try {
            const off = options.onViewStart?.(container);
            if (typeof off === "function") offViewStart = off;
          } catch (err) {
            reportError(err);
          }
        }
        acceptTree(message, message.tree);
        requestRender();
        break;
      }
      case "render": {
        if (role === "view") break;
        role = "edit";
        if (message.assets) syncAssets(message.assets); // 省いたときは前に受け取ったもののまま
        acceptTree(message, withLocalAssetUrls(message.tree));
        labels = message.labels;
        inline = message.inline;
        templateTypes = new Set(message.templateTypes);
        blockSlots = message.blockSlots;
        moves = message.moves;
        insertion = message.insertion;
        // 無くなった Node の見え方は捨てる
        for (const key of view.keys()) if (!nodes.has(key)) view.delete(key);
        templateKeys = keysOfTypes(nodes, templateTypes);
        collapsed = new Map(
          Object.entries(message.collapsed ?? {}).flatMap(([key, note]) => {
            const type = nodes.get(key)?.type;
            return type === undefined ? [] : [[key, { label: labelOf(key) ?? type, note }]];
          }),
        );
        // 畳んだブロックは、行に条件を書くので印を付けない
        conditionKeys = [...nodes].flatMap(([key, node]) => (node.when?.length && !collapsed.has(key) ? [key] : []));
        capabilities = message.capabilities;
        // 印は描画のメッセージごとに決め直す（描画が飛ばされても、後の別の描き直しに持ち越さない）
        animateNext = message.animate === true;
        if (message.reveal) pendingReveal = message.selected;
        if (message.scroll) {
          pendingScroll = message.scroll;
          reportScroll = true;
        }
        if (editing && message.echo) {
          updateOverlay(); // 打った内容が親から戻ってきただけ。描き直すと編集が途切れる
          break;
        }
        selected = message.selected;
        // この後に描き直すので、変わったかは見ない。元に戻す・やり直すで変わった Node は、選択より後に開く（そちらを見せる）
        showPath(selected);
        for (const key of message.show ?? []) showPath(key);
        if (editing) stopEditing(); // 描き直しもここで頼む
        else requestRender();
        break;
      }
      case "view":
        // 編集画面での見え方（倍率・見えている範囲）。UI（Overlay・ツールバー）を描き直す（previewView を見るものに知らせる）
        setPreviewView(message);
        break;
      case "suspend":
        // 隠す。その場の編集を終え（打った値は送ってある）、ポインタの下の表示を消す
        stopEditing();
        onPointerLeave();
        break;
      case "select":
        selected = message.key;
        moves = message.moves;
        insertion = message.insertion;
        if (editing && editing.key !== selected) stopEditing();
        if (message.reveal) pendingReveal = message.key;
        if (showPath(selected) && !editing) requestRender();
        updateOverlay();
        break;
    }
  };

  let viewScale = previewView().scale;
  const offView = onPreviewView((next) => {
    // 枠や名札の位置は倍率でだけ変わる（見えている範囲は、装飾のツールバーだけが使う）
    if (next.scale === viewScale) return;
    viewScale = next.scale;
    layoutChanged();
  });
  const resizeObserver = new ResizeObserver(layoutChanged);
  resizeObserver.observe(container);
  // クライアントで描くとき、部品が自分で描き直したら（非同期に読んだデータなど）、マーカーと枠を集め直す
  const domObserver = new MutationObserver(() => {
    if (!handle || editing || committing || role === "view") return;
    ranges = findRanges();
    collectFrames();
    layoutChanged();
  });
  domObserver.observe(container, { childList: true, subtree: true });
  document.addEventListener("click", onClick, true);
  document.addEventListener("pointerdown", onPointerDown, true);
  document.addEventListener("pointerup", onPointerUp, true);
  document.addEventListener("pointercancel", onPointerUp, true);
  document.addEventListener("submit", onSubmit, true);
  document.addEventListener("pointermove", onPointerMove, { passive: true });
  document.documentElement.addEventListener("pointerleave", onPointerLeave);
  document.addEventListener("keydown", onKeyDown);
  addEventListener("scroll", layoutChanged, { capture: true, passive: true });
  // 文書のスクロールだけを受ける（要素のスクロールは window まで上がらない）
  addEventListener("scroll", onDocumentScroll, { passive: true });
  addEventListener("resize", layoutChanged);
  addEventListener("message", onMessage);

  /** 文書のスクロールの位置を、描くフレームごとに 1 回まで親に知らせる（render で scroll を受けたプレビューだけ） */
  function onDocumentScroll(): void {
    if (!reportScroll || scrollReportFrame !== 0) return;
    scrollReportFrame = requestAnimationFrame(() => {
      scrollReportFrame = 0;
      post({ protocol: PROTOCOL, type: "scroll", x: scrollX, y: scrollY });
    });
  }

  post({ protocol: PROTOCOL, type: "ready" });

  return {
    addEditor(plugin) {
      editors.push(plugin);
    },
    setRenderer(next) {
      renderer = next;
      abandonRender();
      handle?.destroy();
      handle = null;
      if (editing) stopEditing();
      else requestRender();
    },
    destroy() {
      destroyed = true;
      offViewStart?.();
      abandonRender();
      for (const url of assetUrls.values()) URL.revokeObjectURL(url);
      cancelAnimationFrame(followFrame);
      const session = editing;
      editing = null;
      session?.editor?.destroy();
      cancelAnimationFrame(frame);
      offView();
      resizeObserver.disconnect();
      domObserver.disconnect();
      handle?.destroy();
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("pointerup", onPointerUp, true);
      document.removeEventListener("pointercancel", onPointerUp, true);
      document.removeEventListener("submit", onSubmit, true);
      document.removeEventListener("pointermove", onPointerMove);
      document.documentElement.removeEventListener("pointerleave", onPointerLeave);
      document.removeEventListener("keydown", onKeyDown);
      removeEventListener("scroll", layoutChanged, { capture: true });
      removeEventListener("scroll", onDocumentScroll);
      cancelAnimationFrame(scrollReportFrame);
      removeEventListener("resize", layoutChanged);
      removeEventListener("message", onMessage);
      overlay.destroy();
    },
  };
}

/** 描いた HTML から、いつでも外す要素。innerHTML で入れていたときと同じく、スクリプトは動かさない */
const ALWAYS_REMOVED = "script";
/**
 * 無害化するブロックがあるとき、ページ全体から外す要素。ページの基準の URL・再読み込み（base・meta）と、
 * SVG のアニメーションで href などを書き換えるもの
 */
const INERT_REMOVED = "script, base, meta, set, animate, animatemotion, animatetransform";
/** 無害化するブロックの中で、目印に置き換える埋め込み */
const INERT_EMBEDS = "iframe, frame, frameset, object, embed, applet";
/** URL を値に取る属性。javascript: などの URL は外す */
const URL_ATTRIBUTES = new Set(["href", "src", "action", "formaction", "xlink:href", "data", "poster", "background"]);

/**
 * 描いた HTML（<template> で解析した、まだ文書に入れていないもの）を無害化する（CORE_DESIGN.md 10.4）。
 * 危ない出力を宣言した型（inertKeys のブロック）があるときは、ページ全体から on* 属性・srcdoc・javascript: の URL と
 * INERT_REMOVED を外し、そのブロックの中の埋め込みを目印に置き換える。ページ全体から外すのは、表の中に置いた要素が
 * 解析で表の前へ出されるなど、ブロックの範囲の外へ動くことがあるため。無害化するブロックが無ければ、スクリプトだけを外す
 */
function makeInert(root: DocumentFragment, inertKeys: readonly string[], whole = false): Map<string, MarkerRange> | null {
  if (inertKeys.length === 0) {
    for (const el of root.querySelectorAll(ALWAYS_REMOVED)) el.remove();
    return null;
  }
  for (const el of root.querySelectorAll(INERT_REMOVED)) el.remove();
  for (const el of root.querySelectorAll("*")) {
    if (!el.hasAttributes()) continue;
    for (const name of el.getAttributeNames()) {
      const lower = name.toLowerCase();
      if (lower.startsWith("on") || lower === "srcdoc" || (URL_ATTRIBUTES.has(lower) && isScriptUrl(el.getAttribute(name)!))) {
        el.removeAttribute(name);
      }
    }
  }
  const ranges = scanMarkers(root);
  const inert = inertKeys.flatMap((key) => ranges.get(key) ?? []);
  // whole（木のブロックがどれも描かれているはずのもの）で、範囲の分からないブロックがあれば、埋め込みをすべて置き換える
  // （安全な側に倒す）。HTML の部分ごとに通すときは、そのブロックが部分の外にあるだけのことがあるので、こうしない
  const all = whole && inertKeys.some((key) => !ranges.has(key));
  for (const el of root.querySelectorAll(INERT_EMBEDS)) {
    if (all || inert.some((range) => inRange(range, el))) el.replaceWith(embedPlaceholder(el));
  }
  return ranges;
}

/**
 * 要素の中身と属性を覚え、元に戻す関数を返す。その場の編集 UI は要素の中身を差し替え、終えると空にするので、
 * 終えたら編集の前の形に戻す。クライアントで描く Renderer（フレームワーク）の要素は、フレームワークが覚えている形に戻さないと、
 * 次の描き直しの差分が正しく当たらない。編集した値は、この後の描き直しで入る
 */
function keepElement(element: Element): () => void {
  const children = [...element.childNodes];
  const attributes = [...element.attributes].map((a) => [a.name, a.value] as const);
  return () => {
    for (const name of element.getAttributeNames()) {
      if (!attributes.some(([n]) => n === name)) element.removeAttribute(name);
    }
    for (const [name, value] of attributes) if (element.getAttribute(name) !== value) element.setAttribute(name, value);
    element.replaceChildren(...children);
  };
}

/** javascript: などの、開くとスクリプトが動く URL か（スキームの読み方は safeUrl と同じ） */
function isScriptUrl(value: string): boolean {
  const scheme = urlScheme(value);
  return scheme === "javascript" || scheme === "vbscript";
}

/** node が、マーカーの範囲の中（開始と終了の間）にあるか */
function inRange(range: MarkerRange, node: globalThis.Node): boolean {
  return (
    (range.start.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 &&
    (range.end.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_PRECEDING) !== 0
  );
}

/** 要素の文字の先頭 max 文字（空白は詰める。長ければ … を付ける）。大きな要素でも、要る分の文字だけを読む */
function textPrefix(element: Element, max: number): string {
  const walker = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let text = "";
  for (let node = walker.nextNode(); node && text.length <= max; node = walker.nextNode()) {
    text = (text + (node.nodeValue ?? "")).replace(/\s+/g, " ");
  }
  text = text.trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** 外した埋め込みの代わりに置く目印。編集画面のプレビューでだけ出る */
function embedPlaceholder(el: Element): HTMLElement {
  const box = el.ownerDocument.createElement("div");
  box.setAttribute("data-tajushin-inert", "");
  box.style.cssText =
    "padding:12px;border:1px dashed #8f93ad;border-radius:4px;background:#f7f6fb;color:#5a5f78;font:12px/1.5 system-ui,sans-serif;";
  box.textContent = `埋め込み（${el.localName}）は、編集画面では表示しません`;
  return box;
}

/**
 * 文書に CSP の meta を入れる（<head> の先頭）。後から入れた meta の CSP も、それ以降に始まる読み込み・実行に効く。
 * 先に読み込まれたもの（この Agent 自身など）には効かない
 */
function addCsp(policy: string): void {
  const meta = document.createElement("meta");
  meta.httpEquiv = "Content-Security-Policy";
  meta.content = policy;
  document.head.prepend(meta);
}

/** 並べ替えのアニメーションの長さ（ミリ秒） */
const MOVE_DURATION = 240;

/**
 * OS の「視差効果・アニメーションを減らす」設定がオンか。moveAnimation が "auto" のとき、オンなら並べ替えを動かして見せない。
 * 読み込んだときではなく使うときに調べる（このモジュールをブラウザの外で import しても落ちないように）
 */
function prefersReducedMotion(): boolean {
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** マーカーの対が示す位置 */
function markerLocation(marker: MarkerRange): NodeLocation {
  return {
    contains: (node) => inRange(marker, node),
    rects: () => {
      const r = document.createRange();
      r.setStartAfter(marker.start);
      r.setEndBefore(marker.end);
      return [r.getBoundingClientRect()];
    },
    elements: () => elementsIn(marker),
  };
}

/** 箱を持たない display: contents の要素を、子の要素に展開する（Range も getClientRects も、その要素の箱を数えない） */
function boxes(elements: readonly Element[]): Element[] {
  return elements.flatMap((el) => (getComputedStyle(el).display === "contents" ? boxes([...el.children]) : [el]));
}

/** 矩形を合わせた矩形。無ければ null */
function unionRect(rects: readonly DOMRect[]): DOMRect | null {
  const boxes = rects.filter((r) => r.width > 0 || r.height > 0);
  if (boxes.length === 0) return rects[0] ?? null;
  const left = Math.min(...boxes.map((r) => r.left));
  const top = Math.min(...boxes.map((r) => r.top));
  const right = Math.max(...boxes.map((r) => r.right));
  const bottom = Math.max(...boxes.map((r) => r.bottom));
  return new DOMRect(left, top, right - left, bottom - top);
}

/** マーカーの間にある要素（ブロックの最上位の要素）。ブロックは要素を複数持つこともある */
function elementsIn(range: MarkerRange): Element[] {
  const elements: Element[] = [];
  for (let n = range.start.nextSibling; n && n !== range.end; n = n.nextSibling) {
    if (n instanceof Element) elements.push(n);
  }
  return elements;
}

function findRoot(): HTMLElement {
  const root = document.querySelector<HTMLElement>(`[${ROOT_ATTRIBUTE}]`);
  if (!root) throw new Error(`描く場所がありません。要素に ${ROOT_ATTRIBUTE} を付けてください`);
  return root;
}

/** container の中のマーカー（<!--tj:KEY--> … <!--/tj:KEY-->）を対にして集める */
export function scanMarkers(root: globalThis.Node): Map<string, MarkerRange> {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_COMMENT);
  const stack: { key: string; start: Comment; depth: number }[] = [];
  const found = new Map<string, MarkerRange>();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const marker = markerOf((node as Comment).data);
    if (marker && !marker.end) {
      stack.push({ key: marker.key, start: node as Comment, depth: stack.length });
    } else if (marker) {
      const key = marker.key;
      const open = stack.pop();
      if (!open || open.key !== key) {
        console.warn(`[tajushin] マーカーの対応が崩れています: ${key}`);
        continue;
      }
      found.set(key, { ...open, end: node as Comment });
    }
  }
  return found;
}

function isEditable(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement)
  );
}

/** プラグインの UI（ツールバーなど）で起きたイベントか */
function isOwnUi(e: Event): boolean {
  return e.composedPath().some((target) => target instanceof Element && target.hasAttribute(UI_ATTRIBUTE));
}

/** 型が types にある Node のキー */
function keysOfTypes(nodes: ReadonlyMap<string, ResolvedNode>, types: ReadonlySet<string>): string[] {
  return [...nodes].flatMap(([key, node]) => (types.has(node.type) ? [key] : []));
}

/** 木の Node（キー → Node）と、親（キー → 親のキー）を、1 回たどって集める */
function collectNodes(tree: ResolvedNode): { nodes: Map<string, ResolvedNode>; parents: Map<string, string> } {
  const nodes = new Map<string, ResolvedNode>();
  const parents = new Map<string, string>();
  const walk = (node: ResolvedNode): void => {
    nodes.set(node.key, node);
    for (const children of Object.values(node.slots)) {
      for (const child of children) {
        parents.set(child.key, node.key);
        walk(child);
      }
    }
  };
  walk(tree);
  return { nodes, parents };
}

/** 表示条件のあるブロックの印の中身（ブロックの外の札と、選択中の名札の中） */
const CONDITION_BADGE = `${CONDITION_ICON}表示条件`;

/**
 * container の子を rects と同じ数にそろえ（足りなければ create で作り、多ければ後ろから消す）、i 番目の子を rects[i] に置く
 */
function syncChildren(
  container: HTMLElement,
  rects: readonly DOMRect[],
  create: () => HTMLElement,
  place: (child: HTMLElement, rect: DOMRect) => void,
): void {
  while (container.children.length < rects.length) container.append(create());
  while (container.children.length > rects.length) container.lastElementChild!.remove();
  rects.forEach((rect, i) => place(container.children[i] as HTMLElement, rect));
}

/**
 * 選択とホバーの枠と、テンプレート固有ブロックの覆いと、表示条件のあるブロックの印（Overlay）。
 * サイトの CSS（body > :last-child など）に影響させず、サイトの CSS にも影響されないよう、createUiHost に置く。
 * どれもサイトの要素には触らず、ブロックの位置に重ねて描くだけ（クリックは下へ通す）。
 * 編集画面がプレビューを縮めて見せているときは、全体を倍率の逆数で描き（名札・ボタン・線の太さを画面の大きさのままにする）、
 * 位置と大きさは文書の座標に倍率を掛けて置く（CORE_DESIGN.md 10.7）
 */
function createOverlay(handlers: { onCommand(command: PreviewCommand): void }) {
  const { host, shadow } = createUiHost(document, "tajushin-overlay", {
    style: "inset:0;pointer-events:none;transform-origin:0 0;",
    css: `
      :host { --block: #2448c8; --template: #4a36c8; --condition: #9a6700; }
      [hidden] { display: none !important; }
      .box { position: fixed; box-sizing: border-box; pointer-events: none; border-radius: 2px; }
      .hover { outline: 1px dashed var(--block); outline-offset: 2px; }
      .selected { outline: 2px solid var(--block); outline-offset: 2px; }
      .box.template { outline-color: var(--template); }
      .selected.template .label { background: var(--template); }
      /* その場で編集している間は、選択中（青・瑠璃）と見分けられるよう水色（濃い方）にする */
      .selected.editing { outline-color: #0a7fa3; }
      .selected.editing .label { background: #0a7fa3; }
      .label {
        position: absolute; left: -4px; bottom: 100%; margin-bottom: 4px;
        display: inline-flex; align-items: center; gap: 4px;
        background: var(--block); color: #fff; font: 600 11px/18px system-ui, sans-serif;
        padding: 0 6px; border-radius: 3px; white-space: nowrap;
      }
      .label svg { flex: none; width: 12px; height: 12px; }
      /* 選択中のブロックのツールバー（↑↓）。枠の右上に出す。ボタンだけはクリックを受ける */
      .tools {
        position: absolute; right: -4px; bottom: 100%; margin-bottom: 4px;
        display: inline-flex; gap: 2px; pointer-events: auto;
      }
      .tools button {
        display: grid; place-items: center; width: 24px; height: 20px; padding: 0;
        border: 0; border-radius: 3px; background: var(--block); color: #fff; cursor: pointer;
      }
      .tools button:hover:not(:disabled) { filter: brightness(1.15); }
      .tools button:disabled { opacity: 0.45; cursor: default; }
      .tools button:focus-visible { outline: 2px solid #fff; outline-offset: -3px; }
      .selected.template .tools button { background: var(--template); }
      /* ブロックの間（ブロックを入れる場所）。ポインタの下は細い線、選んだ場所は太い線と「ここに追加」 */
      .gap { position: fixed; height: 0; pointer-events: none; border-top: 2px dashed var(--block); }
      .gap::before {
        content: "+"; position: absolute; left: -9px; top: -10px; width: 16px; height: 16px; border-radius: 50%;
        background: var(--block); color: #fff; font: 700 13px/16px system-ui, sans-serif; text-align: center;
      }
      .gap.selected { border-top: 3px solid var(--block); }
      .gap.selected::after {
        content: "ここに追加"; position: absolute; left: 12px; top: -22px; padding: 0 6px; border-radius: 3px;
        background: var(--block); color: #fff; font: 600 11px/18px system-ui, sans-serif; white-space: nowrap;
      }
      /*
       * 表示条件のあるブロックの印（公開ページでは出ないことがある、と分かるように）。ブロックの外の右上に、小さな札を出す
       * （中に出すと本文に重なる）。選択中のブロックは、そこにツールバー（↑↓）を出すので、名札の中に出す（.cond）
       */
      .badge, .cond {
        display: inline-flex; align-items: center; gap: 3px; padding: 0 5px; border-radius: 3px;
        background: var(--condition); color: #fff; font: 600 10px/16px system-ui, sans-serif; white-space: nowrap;
      }
      .badge { position: fixed; transform: translate(-100%, -100%); margin: -3px 0 0 2px; opacity: 0.9; }
      .badge svg, .cond svg { width: 11px; height: 11px; }
      .label .cond { margin: 0 -4px 0 2px; }
      /* テンプレート固有ブロックの覆い。少し灰色にし、斜線で「テンプレートの部分」とわかるようにする */
      .tint {
        background:
          repeating-linear-gradient(135deg, rgb(90 95 120 / 0.10) 0 6px, transparent 6px 12px),
          rgb(90 95 120 / 0.10);
        outline: 1px dashed color-mix(in srgb, var(--template) 45%, transparent); outline-offset: 2px;
      }`,
    html: `
      <div class="tints"></div>
      <div class="badges"></div>
      <div class="box hover" hidden></div>
      <div class="box selected" hidden>
        <span class="label"><span class="icon"></span><span class="text"></span><span class="cond" hidden>${CONDITION_BADGE}</span></span>
        <span class="tools" hidden>
          <button type="button" class="up" title="上へ (Alt+↑)" aria-label="ブロックを上へ">${MOVE_UP_ICON}</button>
          <button type="button" class="down" title="下へ (Alt+↓)" aria-label="ブロックを下へ">${MOVE_DOWN_ICON}</button>
        </span>
      </div>
      <div class="gap hover" hidden></div>
      <div class="gap selected" hidden></div>`,
  });
  const boxes = {
    hover: shadow.querySelector<HTMLElement>(".hover")!,
    selected: shadow.querySelector<HTMLElement>(".selected")!,
  };
  const tints = shadow.querySelector<HTMLElement>(".tints")!;
  const badges = shadow.querySelector<HTMLElement>(".badges")!;
  const label = shadow.querySelector<HTMLElement>(".label")!;
  const labelIcon = shadow.querySelector<HTMLElement>(".label .icon")!;
  const labelText = shadow.querySelector<HTMLElement>(".label .text")!;
  const labelCondition = shadow.querySelector<HTMLElement>(".label .cond")!;
  const tools = shadow.querySelector<HTMLElement>(".tools")!;
  const upButton = shadow.querySelector<HTMLButtonElement>(".tools .up")!;
  const downButton = shadow.querySelector<HTMLButtonElement>(".tools .down")!;
  upButton.addEventListener("click", () => handlers.onCommand("moveUp"));
  downButton.addEventListener("click", () => handlers.onCommand("moveDown"));
  // 押してもフォーカスを移さない（ボタンにフォーカスが残ると、プレビューのキー操作が効かず、Enter・Space でまた動く）
  tools.addEventListener("mousedown", (e) => e.preventDefault());
  const gapLines = {
    hover: shadow.querySelector<HTMLElement>(".gap.hover")!,
    selected: shadow.querySelector<HTMLElement>(".gap.selected")!,
  };
  let labelKind: BlockKind | null = null;
  let scale = 1;
  const applyScale = (next: number): void => {
    if (next === scale) return;
    scale = next;
    host.style.transform = next === 1 ? "" : `scale(${1 / next})`;
  };
  applyScale(previewView().scale);
  // 置き直すのは Agent（見え方が変わると、測り直して描き直す）
  const offView = onPreviewView((view) => applyScale(view.scale));

  function setRect(box: HTMLElement, rect: DOMRect): void {
    box.style.left = `${rect.left * scale}px`;
    box.style.top = `${rect.top * scale}px`;
    box.style.width = `${rect.width * scale}px`;
    box.style.height = `${Math.max(rect.height * scale, 4)}px`;
  }

  return {
    /**
     * 枠を置く。kind でテンプレート固有ブロックの色にする。
     * text は名札（選択中だけ）、conditional は表示条件のあるブロック（名札に印を足す）、
     * editing はその場で編集している最中（選択中の枠の色を変える）
     */
    place(
      which: keyof typeof boxes,
      rect: DOMRect | null,
      options: { kind: BlockKind; text?: string; conditional?: boolean; editing?: boolean; moves?: BlockMoves },
    ): void {
      const box = boxes[which];
      if (!rect) {
        box.hidden = true;
        return;
      }
      box.hidden = false;
      setRect(box, rect);
      box.classList.toggle("template", options.kind === "template");
      if (which === "selected") {
        label.hidden = !options.text;
        labelText.textContent = options.text ?? "";
        labelCondition.hidden = !options.conditional;
        if (labelKind !== options.kind) {
          labelKind = options.kind;
          labelIcon.innerHTML = blockIcon(options.kind);
        }
        box.classList.toggle("editing", options.editing ?? false);
        const moves = options.moves ?? null;
        tools.hidden = moves === null;
        upButton.disabled = !moves?.up;
        downButton.disabled = !moves?.down;
      }
    },
    /** ブロックの間を示す線を置く（無ければ隠す） */
    gap(which: keyof typeof gapLines, gap: { left: number; right: number; y: number } | null): void {
      const line = gapLines[which];
      line.hidden = gap === null;
      if (!gap) return;
      line.style.left = `${gap.left * scale}px`;
      line.style.top = `${gap.y * scale - 1}px`;
      line.style.width = `${(gap.right - gap.left) * scale}px`;
    },
    /** テンプレート固有ブロックの覆いを、渡した位置に置き直す */
    tint(rects: readonly DOMRect[]): void {
      syncChildren(tints, rects, () => Object.assign(document.createElement("div"), { className: "box tint" }), setRect);
    },
    /** 表示条件のあるブロックの印を、渡した位置（ブロックの矩形）の外の右上に置き直す */
    badges(rects: readonly DOMRect[]): void {
      syncChildren(
        badges,
        rects,
        () => Object.assign(document.createElement("span"), { className: "badge", innerHTML: CONDITION_BADGE }),
        (badge, rect) => {
          badge.style.left = `${rect.right * scale}px`;
          badge.style.top = `${rect.top * scale}px`;
        },
      );
    },
    destroy(): void {
      offView();
      host.remove();
    },
  };
}
