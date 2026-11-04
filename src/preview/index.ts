import type { ResolvedNode } from "../core/index";
import type { Renderer } from "../renderer/index";
import { PROTOCOL, isProtocolMessage, type FromPreview, type ToPreview } from "./protocol";

export { PROTOCOL, isProtocolMessage } from "./protocol";
export type { FromPreview, ToPreview } from "./protocol";

// プレビュー iframe の中で動く Preview Agent（CORE_DESIGN.md 10.1）。
// 親から Resolved Tree を受け取って描き、マーカーから Overlay を出し、操作の意図を親に送る

export interface PreviewAgentOptions {
  /** Composition を描く場所 */
  container: HTMLElement;
  renderer: Renderer;
  /** 親（Editor）のオリジン。既定は同じオリジン */
  parentOrigin?: string;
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

export function startPreviewAgent(options: PreviewAgentOptions): PreviewAgent {
  if (window.parent === window) throw new Error("Preview Agent は iframe の中で起動してください");
  const { container } = options;
  const parentOrigin = options.parentOrigin ?? location.origin;
  let renderer = options.renderer;

  let tree: ResolvedNode | null = null;
  let labels: Record<string, string> = {};
  let typeOf = new Map<string, string>();
  let ranges = new Map<string, MarkerRange>();
  let selected: string | null = null;
  let hovered: string | null = null;
  let pendingReveal: string | null = null;
  let renderSeq = 0;

  const overlay = createOverlay();

  function post(message: FromPreview): void {
    window.parent.postMessage(message, parentOrigin);
  }

  async function render(): Promise<void> {
    if (!tree) return;
    const seq = ++renderSeq;
    try {
      const html = await renderer.renderToString(tree, { mode: "edit" });
      if (seq !== renderSeq) return; // 後から来た描画を優先する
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
      overlay.place("selected", selectedRect, selected ? labels[typeOf.get(selected) ?? ""] : undefined);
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

  // ── 入力: プレビューの中ではサイト本来の動作（リンク遷移・送信）を止め、選択に使う ──

  const onClick = (e: MouseEvent): void => {
    e.preventDefault();
    e.stopPropagation();
    post({ protocol: PROTOCOL, type: "select", key: hitTest(e.target) });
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
    if (isEditable(e.target)) return; // サイトの入力欄では通常どおり打てるようにする
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    let command: "undo" | "redo" | "delete" | null = null;
    if (mod && key === "z") command = e.shiftKey ? "redo" : "undo";
    else if (mod && key === "y") command = "redo";
    else if (!mod && (e.key === "Delete" || e.key === "Backspace")) command = "delete";
    if (command) {
      e.preventDefault();
      post({ protocol: PROTOCOL, type: "command", command });
    }
  };
  const onMessage = (e: MessageEvent): void => {
    if (e.source !== window.parent || e.origin !== parentOrigin || !isProtocolMessage(e.data)) return;
    const message = e.data as ToPreview;
    switch (message.type) {
      case "render":
        tree = message.tree;
        labels = message.labels;
        selected = message.selected;
        typeOf = collectTypes(message.tree);
        void render();
        break;
      case "select":
        selected = message.key;
        if (message.reveal) pendingReveal = message.key;
        updateOverlay();
        break;
    }
  };

  const resizeObserver = new ResizeObserver(updateOverlay);
  resizeObserver.observe(container);
  document.addEventListener("click", onClick, true);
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
      void render();
    },
    destroy() {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      document.removeEventListener("click", onClick, true);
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

function collectTypes(tree: ResolvedNode): Map<string, string> {
  const map = new Map<string, string>();
  const walk = (node: ResolvedNode): void => {
    map.set(node.key, node.type);
    for (const children of Object.values(node.slots)) children.forEach(walk);
  };
  walk(tree);
  return map;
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
