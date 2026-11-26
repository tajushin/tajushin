import {
  PROTOCOL,
  isProtocolMessage,
  otherProtocolVersion,
  versionLabel,
  type FromPreview,
  type ToPreview,
} from "../preview/protocol";
import { VERSION } from "../version";
import { zoomScale, type PreviewEntry, type PreviewZoom } from "./previews";
import { resolvePreviewSource, type InheritedFromPage } from "./template";

// プレビューの iframe を扱う部分（CORE_DESIGN.md 10.6.2・10.7・10.8）。mountEditor と mountPreview で共通に使う。
// プレビューごとに iframe を 1 つ持ち、初めて見せるときに読み込む。読み込み方（URL・HTML のテンプレート）、版の違いの検査、
// 倍率を掛けた枠と、見え方（view）のメッセージを受け持つ。何を描かせるかは、使う側が決める

/** プレビュー 1 つと、その iframe の状態 */
export interface PreviewFrame {
  entry: PreviewEntry;
  /** iframe を入れる、倍率を掛けた大きさの枠。初めて見せるまでは null */
  box: HTMLElement | null;
  /** 初めて見せるまでは null */
  iframe: HTMLIFrameElement | null;
  /** プレビューのオリジン（iframe を作るときに決まる） */
  origin: string;
  /** 読み込み方を決めている途中か、決めたもの（失敗したら null に戻し、次に見せるときにやり直す） */
  loading: Promise<void> | null;
  /** Agent が起動して、メッセージを受け付けるか */
  ready: boolean;
  /** プレビューの tajushin が違う版のときの知らせ（プレビューには描かない） */
  mismatch: string | null;
  /** 倍率（幅に合わせるなら "fit"）。プレビューごとに持つ */
  zoom: PreviewZoom;
  /** 今掛けている倍率（zoom が "fit" なら、枠の幅から求めたもの） */
  scale: number;
  /** プレビューに最後に知らせた見え方（倍率と見えている範囲）。同じなら送らない。読み込み直したら空にする */
  sentView: string;
}

/** プレビューの状態の初め */
export function newPreviewFrame(entry: PreviewEntry, zoom: PreviewZoom = "fit"): PreviewFrame {
  return { entry, box: null, iframe: null, origin: "", loading: null, ready: false, mismatch: null, zoom, scale: 1, sentView: "" };
}

export type ResolvedPreviewSource = Awaited<ReturnType<typeof resolvePreviewSource>>;

export interface PreviewFramesOptions<F extends PreviewFrame> {
  /** iframe の枠を重ねて置く要素（.frames） */
  frameBox: HTMLElement;
  /** 枠をスクロールさせる要素。倍率を掛けたプレビューが広ければ、横にスクロールする */
  stage: HTMLElement;
  /** このページの import map と nonce。HTML のテンプレートに引き継ぐ */
  page: InheritedFromPage;
  /** iframe の title */
  title(frame: F): string;
  /** 版の違いの知らせの文（version はプレビューの版の表し方） */
  mismatchMessage(version: string): string;
  /** プレビューからのメッセージ（ready は、読み込みの状態と見え方を合わせてから渡す） */
  onMessage(frame: F, message: FromPreview): void;
  /** 版の違いが分かったとき（frame.mismatch に知らせを入れてある） */
  onMismatch(frame: F): void;
  /** 倍率を掛け直したとき */
  onZoom?(frame: F): void;
}

export interface PreviewFrames<F extends PreviewFrame> {
  /** 見せているプレビュー */
  readonly active: F;
  /** frame を見せる（ほかは visibility: hidden にする。大きさとスクロールの位置を保つ） */
  activate(frame: F): void;
  /** 読み込み方を決めて iframe を作る（html の関数はここで呼ぶ）。失敗したら、次に呼んだときにやり直す */
  load(frame: F): Promise<void>;
  /** 読み込み方を決めてある iframe を作る */
  create(frame: F, source: ResolvedPreviewSource): void;
  /** 見せているプレビューに送る（読み込み中なら送らない） */
  send(message: ToPreview): void;
  sendTo(frame: F, message: ToPreview): void;
  setZoom(frame: F, zoom: PreviewZoom): void;
  destroy(): void;
}

export function createPreviewFrames<F extends PreviewFrame>(frames: readonly F[], options: PreviewFramesOptions<F>): PreviewFrames<F> {
  const { frameBox, stage } = options;
  let active = frames[0]!;
  let destroyed = false;

  function create(frame: F, source: ResolvedPreviewSource): void {
    // iframe は、倍率を掛けた大きさの枠（box）に入れる（transform は描く大きさを変えるだけなので、並べる大きさは枠で決める。frames.css）
    const iframe = document.createElement("iframe");
    iframe.title = options.title(frame);
    const box = document.createElement("div");
    box.className = "frame";
    box.append(iframe);
    if (frame.entry.width !== undefined) {
      box.dataset.width = "";
      box.style.setProperty("--frame-width", `${frame.entry.width}px`);
    }
    if ("src" in source) iframe.src = source.src;
    else iframe.srcdoc = source.srcdoc;
    frame.box = box;
    frame.iframe = iframe;
    frame.origin = source.origin;
    frameBox.append(box);
    applyZoom(frame);
    showActive();
  }

  function load(frame: F): Promise<void> {
    frame.loading ??= resolvePreviewSource(frame.entry.source, location.href, options.page).then(
      (source) => {
        if (!destroyed) create(frame, source);
      },
      (err: unknown) => {
        frame.loading = null;
        throw err;
      },
    );
    return frame.loading;
  }

  /** 隠した iframe は visibility: hidden（frames.css）。Tab でも入らず、読み上げにも出ない */
  function showActive(): void {
    for (const frame of frames) frame.box?.toggleAttribute("data-hidden", frame !== active);
  }

  function sendTo(frame: F, message: ToPreview): void {
    if (frame.ready) frame.iframe?.contentWindow?.postMessage(message, frame.origin);
  }

  /** 枠に倍率を掛ける（幅に合わせるなら、今の枠の幅から求め直す）。プレビューに見え方を知らせる */
  function applyZoom(frame: F): void {
    frame.scale = zoomScale(frame.zoom, frame.entry.width, frameBox.clientWidth);
    frame.box?.style.setProperty("--scale", String(frame.scale));
    sendView(frame);
    options.onZoom?.(frame);
  }

  /**
   * プレビューに、見え方（倍率と、枠に見えている横の範囲）を知らせる。変わったときだけ送る。
   * プレビューは、自分の UI を倍率の逆数で描いて画面での大きさを保ち、ツールバーを見えている範囲に置く
   */
  function sendView(frame: F): void {
    if (!frame.ready || !frame.box) return;
    const { scale } = frame;
    const box = frame.box.getBoundingClientRect();
    const viewLeft = stage.getBoundingClientRect().left + stage.clientLeft;
    const viewRight = viewLeft + stage.clientWidth;
    // 文書の座標（iframe の左端から、倍率を掛ける前の px）にする
    const left = Math.floor((Math.max(box.left, viewLeft) - box.left) / scale);
    const right = Math.ceil((Math.min(box.right, viewRight) - box.left) / scale);
    const key = `${scale} ${left} ${right}`;
    if (key === frame.sentView) return;
    frame.sentView = key;
    sendTo(frame, { protocol: PROTOCOL, type: "view", scale, left, right });
  }

  // 枠の幅が変わったら（画面の大きさ・ドロワー）、幅に合わせているプレビューの倍率を求め直す
  const resizeObserver = new ResizeObserver(() => {
    for (const frame of frames) if (frame.box) applyZoom(frame);
  });
  resizeObserver.observe(frameBox);
  // 枠を横にスクロールしたら、見えている範囲を知らせ直す（フレームごとにまとめる）
  let viewFrame = 0;
  const onScroll = (): void => {
    cancelAnimationFrame(viewFrame);
    viewFrame = requestAnimationFrame(() => {
      for (const frame of frames) sendView(frame);
    });
  };
  stage.addEventListener("scroll", onScroll, { passive: true });

  function onMessage(e: MessageEvent): void {
    const frame = frames.find((f) => f.iframe !== null && e.source === f.iframe.contentWindow);
    if (!frame || e.origin !== frame.origin) return;
    const other = otherProtocolVersion(e.data);
    if (other !== null) {
      // メッセージの中身は版ごとに違うので、やり取りしない（docs/guide/compatibility.md）
      frame.ready = false;
      const label = versionLabel(other);
      if (frame.mismatch === null) console.error(`[tajushin] プレビューの tajushin が ${label}、このページが ${VERSION} で、版が違います`);
      frame.mismatch = options.mismatchMessage(label);
      options.onMismatch(frame);
      return;
    }
    if (!isProtocolMessage(e.data)) return;
    const message = e.data as FromPreview;
    if (message.type === "ready") {
      // iframe を読み込み直したとき（HMR の全体再読み込みなど）にも来る
      frame.ready = true;
      frame.mismatch = null;
      // 見え方は、隠しているプレビューにも送る（Agent は等倍・全体が見えているとして起動する）
      frame.sentView = "";
      sendView(frame);
    }
    options.onMessage(frame, message);
  }
  addEventListener("message", onMessage);

  return {
    get active() {
      return active;
    },
    activate(frame) {
      active = frame;
      showActive();
    },
    load,
    create,
    send: (message) => sendTo(active, message),
    sendTo,
    setZoom(frame, zoom) {
      frame.zoom = zoom;
      applyZoom(frame);
    },
    destroy() {
      destroyed = true;
      removeEventListener("message", onMessage);
      resizeObserver.disconnect();
      stage.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(viewFrame);
    },
  };
}
