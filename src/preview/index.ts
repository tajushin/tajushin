import type { ResolvedNode } from "../core/index";
import { EDITABLE_ATTRIBUTE, type Renderer } from "../renderer/index";
import { UI_ATTRIBUTE, type InlineEditor, type InlineEditorPlugin } from "./inline";
import { PROTOCOL, isProtocolMessage, type FromPreview, type ToPreview } from "./protocol";

export { UI_ATTRIBUTE } from "./inline";
export type { InlineEditor, InlineEditorOptions, InlineEditorPlugin } from "./inline";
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
}

export interface PreviewAgent {
  /** Renderer を差し替えて描き直す（HMR 用） */
  setRenderer(renderer: Renderer): void;
  destroy(): void;
}

interface MarkerRange {
  key: string;
  start: Comment;
  end: Comment;
  /** 入れ子の深さ。0 がルート */
  depth: number;
}

/** その場で編集している最中の props */
interface Editing {
  key: string;
  id: string;
  prop: string;
  element: HTMLElement;
  editor?: InlineEditor;
  /** 親に送った値。親から戻ってきた描画がこのどれかなら、自分の編集の反映なので描き直さない */
  sent: Set<string>;
}

export function startPreviewAgent(options: PreviewAgentOptions): PreviewAgent {
  if (window.parent === window) throw new Error("Preview Agent は iframe の中で起動してください");
  const container = options.container ?? findRoot();
  // srcdoc の文書では location.origin が "null" になるので、引き継いだオリジン（self.origin）を使う
  const parentOrigin = options.parentOrigin ?? self.origin;
  let renderer = options.renderer;
  const editors = options.editors ?? [];

  let tree: ResolvedNode | null = null;
  let labels: Record<string, string> = {};
  let inline: Record<string, Record<string, string>> = {};
  let nodes = new Map<string, ResolvedNode>();
  let ranges = new Map<string, MarkerRange>();
  let selected: string | null = null;
  let hovered: string | null = null;
  let pendingReveal: string | null = null;
  let renderSeq = 0;
  let editing: Editing | null = null;
  /** ボタンを押している間は DOM を差し替えない（押した要素が消えるとクリックが失われる） */
  let pointerDown = false;
  let renderPending = false;

  const overlay = createOverlay();

  function post(message: FromPreview): void {
    window.parent.postMessage(message, parentOrigin);
  }

  function requestRender(): void {
    if (pointerDown) renderPending = true;
    else void render();
  }

  async function render(): Promise<void> {
    if (!tree || editing) return;
    const seq = ++renderSeq;
    try {
      const html = await renderer.renderToString(tree, { mode: "edit" });
      if (seq !== renderSeq || editing) return; // 後から来た描画と、その場での編集を優先する
      container.innerHTML = html;
      ranges = scanMarkers(container);
      updateOverlay();
      post({ protocol: PROTOCOL, type: "rendered" });
    } catch (err) {
      console.error(err);
      post({ protocol: PROTOCOL, type: "error", message: err instanceof Error ? err.message : String(err) });
    }
  }

  function rectOf(key: string | null): DOMRect | null {
    const range = key === null ? undefined : ranges.get(key);
    if (!range || range.depth === 0) return null; // ルート（ページ全体）は枠を出さない
    const r = document.createRange();
    r.setStartAfter(range.start);
    r.setEndBefore(range.end);
    return r.getBoundingClientRect();
  }

  let frame = 0;
  function updateOverlay(): void {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const selectedRect = rectOf(selected);
      const label = selected ? labels[nodes.get(selected)?.type ?? ""] : undefined;
      overlay.place("selected", selectedRect, label && editing ? `${label}を編集中` : label);
      overlay.place("hover", hovered !== selected ? rectOf(hovered) : null);
      if (pendingReveal !== null && pendingReveal === selected && selectedRect) {
        pendingReveal = null;
        if (selectedRect.top < 0 || selectedRect.bottom > innerHeight) {
          scrollBy({ top: selectedRect.top - innerHeight / 3, behavior: "smooth" });
        }
      }
    });
  }

  /** 要素を含む Node のうち、いちばん内側のもの */
  function hitTest(target: EventTarget | null): string | null {
    if (!(target instanceof Node) || !container.contains(target)) return null;
    let best: MarkerRange | null = null;
    for (const range of ranges.values()) {
      const afterStart = range.start.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING;
      const beforeEnd = range.end.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_PRECEDING;
      if (afterStart && beforeEnd && (!best || range.depth > best.depth)) best = range;
    }
    return best?.key ?? null;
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
    if (!plugin) return false;

    stopEditing();
    const current = node.props[prop];
    const value = typeof current === "string" ? current : "";
    const session: Editing = { key, id: node.id, prop, element, sent: new Set([value]) };
    editing = session;
    hovered = null;
    if (selected !== key) {
      selected = key;
      post({ protocol: PROTOCOL, type: "select", key });
    }
    post({ protocol: PROTOCOL, type: "editing", id: node.id, prop, active: true });
    try {
      const editor = plugin.mount(element, {
        value,
        at,
        onChange(next) {
          if (editing !== session) return;
          session.sent.add(next);
          post({ protocol: PROTOCOL, type: "setProp", id: session.id, prop, value: next });
        },
        onExit() {
          if (editing === session) stopEditing();
        },
      });
      if (editing === session) session.editor = editor;
      else editor.destroy(); // mount の途中で終わった
    } catch (err) {
      console.error(err);
      post({ protocol: PROTOCOL, type: "error", message: err instanceof Error ? err.message : String(err) });
      stopEditing();
      return false;
    }
    updateOverlay();
    return true;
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
    post({ protocol: PROTOCOL, type: "editing", id: session.id, prop: session.prop, active: false });
    requestRender();
    updateOverlay();
  }

  // ── 入力: プレビューの中ではサイト本来の動作（リンク遷移・送信）を止め、選択に使う ──

  const onClick = (e: MouseEvent): void => {
    if (isOwnUi(e)) return;
    const target = e.target;
    if (editing && target instanceof Node && editing.element.contains(target)) {
      // 編集中の要素の中はエディタに任せる。リンクの遷移だけ止める
      if (target instanceof Element && target.closest("a")) e.preventDefault();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    const key = hitTest(target);
    // 選択中のブロックの文字をもう一度クリックしたら、その場で編集を始める
    if (key !== null && key === selected && !editing) {
      const element = editableAt(target, key);
      if (element && startEditing(key, element, { x: e.clientX, y: e.clientY })) return;
    }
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
    const key = hitTest(e.target);
    if (key !== hovered) {
      hovered = key;
      updateOverlay();
    }
  };
  const onPointerLeave = (): void => {
    hovered = null;
    updateOverlay();
  };
  const onKeyDown = (e: KeyboardEvent): void => {
    if (isOwnUi(e) || isEditable(e.target)) return; // サイトの入力欄では通常どおり打てるようにする
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    let command: "undo" | "redo" | "delete" | null = null;
    if (mod && key === "z") command = e.shiftKey ? "redo" : "undo";
    else if (mod && key === "y") command = "redo";
    else if (!mod && (e.key === "Delete" || e.key === "Backspace")) command = "delete";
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
  const onMessage = (e: MessageEvent): void => {
    if (e.source !== window.parent || e.origin !== parentOrigin || !isProtocolMessage(e.data)) return;
    const message = e.data as ToPreview;
    switch (message.type) {
      case "render": {
        const previous = tree;
        tree = message.tree;
        labels = message.labels;
        inline = message.inline;
        nodes = collectNodes(message.tree);
        if (editing && previous && isOwnEdit(previous, message.tree, editing)) {
          updateOverlay(); // 打った内容が親から戻ってきただけ。描き直すと編集が途切れる
          break;
        }
        selected = message.selected;
        if (editing) stopEditing(); // 描き直しもここで頼む
        else requestRender();
        break;
      }
      case "select":
        selected = message.key;
        if (editing && editing.key !== selected) stopEditing();
        if (message.reveal) pendingReveal = message.key;
        updateOverlay();
        break;
    }
  };

  const resizeObserver = new ResizeObserver(updateOverlay);
  resizeObserver.observe(container);
  document.addEventListener("click", onClick, true);
  document.addEventListener("pointerdown", onPointerDown, true);
  document.addEventListener("pointerup", onPointerUp, true);
  document.addEventListener("pointercancel", onPointerUp, true);
  document.addEventListener("submit", onSubmit, true);
  document.addEventListener("pointermove", onPointerMove, { passive: true });
  document.documentElement.addEventListener("pointerleave", onPointerLeave);
  document.addEventListener("keydown", onKeyDown);
  addEventListener("scroll", updateOverlay, { capture: true, passive: true });
  addEventListener("resize", updateOverlay);
  addEventListener("message", onMessage);

  post({ protocol: PROTOCOL, type: "ready" });

  return {
    setRenderer(next) {
      renderer = next;
      if (editing) stopEditing();
      else requestRender();
    },
    destroy() {
      const session = editing;
      editing = null;
      session?.editor?.destroy();
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("pointerup", onPointerUp, true);
      document.removeEventListener("pointercancel", onPointerUp, true);
      document.removeEventListener("submit", onSubmit, true);
      document.removeEventListener("pointermove", onPointerMove);
      document.documentElement.removeEventListener("pointerleave", onPointerLeave);
      document.removeEventListener("keydown", onKeyDown);
      removeEventListener("scroll", updateOverlay, { capture: true });
      removeEventListener("resize", updateOverlay);
      removeEventListener("message", onMessage);
      overlay.destroy();
    },
  };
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
    const data = (node as Comment).data;
    if (data.startsWith("tj:")) {
      stack.push({ key: data.slice(3), start: node as Comment, depth: stack.length });
    } else if (data.startsWith("/tj:")) {
      const key = data.slice(4);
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

function collectNodes(tree: ResolvedNode): Map<string, ResolvedNode> {
  const map = new Map<string, ResolvedNode>();
  const walk = (node: ResolvedNode): void => {
    map.set(node.key, node);
    for (const children of Object.values(node.slots)) children.forEach(walk);
  };
  walk(tree);
  return map;
}

/**
 * next が、previous から「編集中の props が、自分が送った値のどれかに変わった」だけのものか。
 * 打つたびに親へ送った値は、少し遅れて描画の依頼として戻ってくる。
 * 送った順に戻るとは限らないので、最新の値だけでなく送ったすべての値と比べる
 */
export function isOwnEdit(
  previous: ResolvedNode,
  next: ResolvedNode,
  editing: { key: string; prop: string; sent: ReadonlySet<string> },
): boolean {
  const value = collectNodes(next).get(editing.key)?.props[editing.prop];
  if (typeof value !== "string" || !editing.sent.has(value)) return false;
  const before = collectNodes(previous).get(editing.key)?.props[editing.prop];
  return JSON.stringify(replaceProp(next, editing.key, editing.prop, before)) === JSON.stringify(previous);
}

function replaceProp(node: ResolvedNode, key: string, prop: string, value: ResolvedNode["props"][string] | undefined): ResolvedNode {
  const slots: ResolvedNode["slots"] = {};
  for (const [name, children] of Object.entries(node.slots)) {
    slots[name] = children.map((child) => replaceProp(child, key, prop, value));
  }
  if (node.key !== key) return { ...node, slots };
  const props = { ...node.props };
  if (value === undefined) delete props[prop];
  else props[prop] = value;
  return { ...node, props, slots };
}

/**
 * Overlay は Shadow DOM に入れ、<body> の外（<html> の直下）に置く。
 * サイトの CSS（body > :last-child など）に影響させないため
 */
function createOverlay() {
  const host = document.createElement("tajushin-overlay");
  host.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483647;display:block;";
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `
    <style>
      .box { position: fixed; box-sizing: border-box; pointer-events: none; border-radius: 2px; }
      .box[hidden] { display: none; }
      .hover { outline: 1px dashed #0969da; outline-offset: 2px; }
      .selected { outline: 2px solid #0969da; outline-offset: 2px; }
      .label {
        position: absolute; left: -4px; bottom: 100%; margin-bottom: 4px;
        background: #0969da; color: #fff; font: 600 11px/18px system-ui, sans-serif;
        padding: 0 6px; border-radius: 3px; white-space: nowrap;
      }
      .label:empty { display: none; }
    </style>
    <div class="box hover" hidden></div>
    <div class="box selected" hidden><span class="label"></span></div>`;
  document.documentElement.append(host);
  const boxes = {
    hover: shadow.querySelector<HTMLElement>(".hover")!,
    selected: shadow.querySelector<HTMLElement>(".selected")!,
  };
  const label = shadow.querySelector<HTMLElement>(".label")!;

  return {
    place(which: keyof typeof boxes, rect: DOMRect | null, text?: string): void {
      const box = boxes[which];
      if (!rect) {
        box.hidden = true;
        return;
      }
      box.hidden = false;
      box.style.left = `${rect.left}px`;
      box.style.top = `${rect.top}px`;
      box.style.width = `${rect.width}px`;
      box.style.height = `${Math.max(rect.height, 4)}px`;
      if (which === "selected") label.textContent = text ?? "";
    },
    destroy(): void {
      host.remove();
    },
  };
}
