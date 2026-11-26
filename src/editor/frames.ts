import { hasInertOutput, type Registry } from "../core/index";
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

type ResolvedPreviewSource = Awaited<ReturnType<typeof resolvePreviewSource>>;

export interface PreviewFramesOptions<F extends PreviewFrame> {
  /** iframe の枠を重ねて置く要素（.frames） */
  frameBox: HTMLElement;
  /** 枠をスクロールさせる要素。倍率を掛けたプレビューが広ければ、横にスクロールする */
  stage: HTMLElement;
  /** このページの import map と nonce。HTML のテンプレートに引き継ぐ */
  page: InheritedFromPage;
  /** このページの呼び方（版の違いの知らせに入れる。「編集画面」など） */
  hostName: string;
  /** プレビューからのメッセージ（ready は、読み込みの状態と見え方を合わせてから渡す） */
  onMessage(frame: F, message: FromPreview): void;
  /** 版の違いが分かったとき（frame.mismatch に知らせを入れてある） */
  onMismatch(frame: F): void;
  /** 倍率（zoom か、掛けている倍率）が変わったとき */
  onZoom?(frame: F): void;
}

/** 危ない出力を宣言した型（capabilities）。プレビューは、これらを描いた HTML を無害化してから入れる */
export function inertTypesOf(registry: Registry): string[] {
  return registry.list().flatMap((d) => (hasInertOutput(d) ? [d.type] : []));
}

/** プレビューの呼び方（知らせ・iframe の名前）。プレビューが 1 つだけなら名前を付けない */
export function previewName(frame: PreviewFrame, frames: readonly PreviewFrame[]): string {
  return frames.length > 1 ? `プレビュー「${frame.entry.label}」` : "プレビュー";
}

export interface PreviewFrames<F extends PreviewFrame> {
  /** 見せているプレビュー */
  readonly active: F;
  /** frame を見せる（ほかは visibility: hidden にする。大きさとスクロールの位置を保つ） */
  activate(frame: F): void;
  /**
   * 読み込み方を決めて iframe を作る（html の関数はここで呼ぶ）。失敗したら、次に呼んだときにやり直す。
   * 読み込み方を先に決めてあれば（ほかの読み込みと並べて決めたとき）、source で渡す
   */
  load(frame: F, source?: ResolvedPreviewSource): Promise<void>;
  /** 見せているプレビューに送る（読み込み中なら送らない） */
  send(message: ToPreview): void;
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
    iframe.title = previewName(frame, frames);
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
    applyZoom(frame, availableWidth());
    sendView(frame);
    showActive();
  }

  function load(frame: F, source?: ResolvedPreviewSource): Promise<void> {
    frame.loading ??= (source ? Promise.resolve(source) : resolvePreviewSource(frame.entry.source, location.href, options.page)).then(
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

  /**
   * 枠に倍率を掛ける（幅に合わせるなら、今の枠の幅から求め直す）。書き込むだけで、配置は読まない
   * （いくつもの枠に掛けるときに、読み書きを交互にしてレイアウトの計算を重ねないように。見え方は後で sendView で送る）
   */
  /**
   * 枠の幅（CSS の px）。幅に合わせるときに使う。整数に丸めた clientWidth では、切り上がって 1px 未満はみ出すことがあるので、
   * 丸める前の幅を読む（zoomScale が切り捨てる）
   */
  function availableWidth(): number {
    return frameBox.getBoundingClientRect().width;
  }

  /** available は枠の幅（availableWidth）。いくつもの枠に掛けるときは、1 度測って渡す */
  function applyZoom(frame: F, available: number, zoomChanged = false): void {
    const scale = zoomScale(frame.zoom, frame.entry.width, available);
    const changed = scale !== frame.scale || frame.box?.style.getPropertyValue("--scale") !== String(scale);
    if (changed) {
      frame.scale = scale;
      frame.box?.style.setProperty("--scale", String(scale));
    }
    if (changed || zoomChanged) options.onZoom?.(frame);
  }

  /**
   * 見せているプレビューに、見え方（倍率と、枠に見えている横の範囲）を知らせる。変わったときだけ送る。
   * プレビューは、自分の UI を倍率の逆数で描いて画面での大きさを保ち、ツールバーを見えている範囲に置く。
   * 隠しているプレビューには送らず、見せるときに送る（隠している間の計測と、プレビューの描き直しを省く）
   */
  function sendView(frame: F): void {
    if (frame !== active || !frame.ready || !frame.box) return;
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

  // 枠の幅が変わったら（画面の大きさ・ドロワー）、幅に合わせているプレビューの倍率を求め直す。
  // 隠している枠の大きさも、枠の横のスクロールに効くので、どの枠にも掛ける
  const resizeObserver = new ResizeObserver(() => {
    const available = availableWidth();
    for (const frame of frames) applyZoom(frame, available);
    sendView(active);
  });
  resizeObserver.observe(frameBox);
  // 枠を横にスクロールしたら、見えている範囲を知らせ直す（フレームごとにまとめる）
  let viewFrame = 0;
  const onScroll = (): void => {
    cancelAnimationFrame(viewFrame);
    viewFrame = requestAnimationFrame(() => sendView(active));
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
      if (frame.mismatch === null) console.error(`[tajushin] プレビューの tajushin が ${label}、${options.hostName}が ${VERSION} で、版が違います`);
      frame.mismatch =
        `プレビューの tajushin の版（${label}）が${options.hostName}の版（${VERSION}）と違うため、プレビューに描けません。` +
        `プレビューのページが読む tajushin を、${options.hostName}と同じ版にしてください`;
      options.onMismatch(frame);
      return;
    }
    if (!isProtocolMessage(e.data)) return;
    const message = e.data as FromPreview;
    if (message.type === "ready") {
      // iframe を読み込み直したとき（HMR の全体再読み込みなど）にも来る
      frame.ready = true;
      frame.mismatch = null;
      // Agent は等倍・全体が見えているとして起動するので、送り直す（隠しているプレビューには、見せるときに送る）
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
      sendView(frame);
    },
    load,
    send: (message) => sendTo(active, message),
    setZoom(frame, zoom) {
      frame.zoom = zoom;
      // 幅に合わせるかを切り替えても、掛ける倍率は変わらないことがある（幅の無いプレビュー）ので、いつも知らせる
      applyZoom(frame, availableWidth(), true);
      sendView(frame);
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
