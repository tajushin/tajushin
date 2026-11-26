import { hasInertOutput, type Registry, type RootSnapshot } from "../core/index";
import { PROTOCOL, type FromPreview } from "../preview/protocol";
import { resolvePublished, withoutPendingConditions } from "../renderer/index";
import { VERSION } from "../version";
import { createPreviewFrames, newPreviewFrame, type PreviewFrame } from "./frames";
import framesCss from "./frames.css?inline";
import type { MountEditorPreviews } from "./index";
import { previewEntries, type PreviewZoom } from "./previews";
import { inheritedFromPage } from "./template";

// 見るだけのプレビュー（CORE_DESIGN.md 10.8）。Editor を開かずに、管理画面の枠にプレビューだけを出す。
// プレビューのページは Editor のものと同じでよく、Preview Agent は show のメッセージで、公開したときの見え方で描く

/** mountPreview の設定。プレビューは preview（1 つだけ）か previews（切り替えるもの）の、どちらか一方を渡す（mountEditor と同じ形） */
export type MountPreviewOptions = MountPreviewBaseOptions & MountEditorPreviews;

/** mountPreview の設定のうち、プレビューの渡し方のほか */
export interface MountPreviewBaseOptions {
  /** 置く場所。中に Shadow DOM を作り、iframe をこの要素の大きさに合わせる（高さはサイトの CSS で決める） */
  container: HTMLElement;
  registry: Registry;
  /** 描くテンプレートの名前（mountEditor と同じ）。テンプレートを使わないときは省く */
  template?: string;
  /** 倍率（CORE_DESIGN.md 10.7）。"fit"（既定）は、幅（width）のあるプレビューが枠より広ければ、枠の幅に収まるまで縮める */
  zoom?: PreviewZoom;
  /** 読み込めない・版が違う・描けないとき。省くとコンソールに出す */
  onError?: (error: Error) => void;
}

export interface PreviewHandle {
  /**
   * 描く（公開したときの見え方。表示条件は、見せているプレビューの文脈で評価する。文脈に now が無ければ、描くときの日時）。
   * 何度呼んでもよく、最後に渡したものを描く。読み込み中なら、読み込めたときに描く。隠しているプレビューには、見せるときに描く
   */
  show(snapshot: RootSnapshot): void;
  /** 見せるプレビューを切り替える（previews の name）。無い名前なら例外を投げる */
  select(name: string): void;
  /** 見せているプレビューの倍率を変える */
  setZoom(zoom: PreviewZoom): void;
  destroy(): void;
}

/** 見るだけのプレビュー 1 つ */
interface ViewFrame extends PreviewFrame {
  /** previews の name（preview のときは空） */
  name: string;
  /** 最後に描かせた内容（同じものを見せ直すときは送らない） */
  shown: RootSnapshot | null;
}

export function mountPreview(options: MountPreviewOptions): PreviewHandle {
  const { registry } = options;
  const zoom = options.zoom ?? "fit";
  checkZoom(zoom);
  const names = options.previews?.map((p) => p.name) ?? [""];
  const frames: ViewFrame[] = previewEntries(options, []).map((entry, i) => ({ ...newPreviewFrame(entry, zoom), name: names[i]!, shown: null }));
  /** 危ない出力を宣言した型。プレビューは、これらを描いた HTML を無害化してから入れる（Editor のプレビューと同じ） */
  const inertTypes = registry.list().flatMap((d) => (hasInertOutput(d) ? [d.type] : []));
  const switchable = frames.length > 1;

  const host = document.createElement("div");
  host.className = "tajushin-preview";
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = framesCss + PREVIEW_CSS;
  const frameBox = document.createElement("div");
  frameBox.className = "frames";
  const stage = document.createElement("div");
  stage.className = "stage";
  stage.append(frameBox);
  shadow.append(style, stage);
  options.container.append(host);

  let snapshot: RootSnapshot | null = null;
  let destroyed = false;
  let showFrame = 0;

  const report = (err: unknown): void => {
    const error = err instanceof Error ? err : new Error(String(err));
    if (options.onError) options.onError(error);
    else console.error(error);
  };

  const previews = createPreviewFrames(frames, {
    frameBox,
    stage,
    page: inheritedFromPage(document),
    title: (frame) => (switchable ? `プレビュー「${frame.entry.label}」` : "プレビュー"),
    mismatchMessage: (version) =>
      `プレビューの tajushin の版（${version}）がこのページの版（${VERSION}）と違うため、プレビューに描けません。` +
      "プレビューのページが読む tajushin を、このページと同じ版にしてください",
    onMessage,
    onMismatch: (frame) => report(new Error(frame.mismatch!)),
  });

  function onMessage(frame: ViewFrame, message: FromPreview): void {
    if (message.type === "ready") {
      // 読み込み直したら（HMR の全体再読み込みなど）、描き直してもらう
      frame.shown = null;
      if (frame === previews.active) scheduleShow();
    } else if (message.type === "error") {
      report(new Error(`${frame.entry.label}の描画に失敗しました: ${message.message}`));
    }
  }

  /** 見せているプレビューに、最後に渡された内容を描かせる（同じフレームの中で何度呼んでも 1 回だけ） */
  function scheduleShow(): void {
    cancelAnimationFrame(showFrame);
    showFrame = requestAnimationFrame(() => {
      const frame = previews.active;
      if (destroyed || !snapshot || !frame.ready || frame.shown === snapshot) return;
      try {
        const context = { ...frame.entry.context, now: frame.entry.context?.now ?? new Date().toISOString() };
        const resolved = resolvePublished(snapshot, { registry, template: options.template, context });
        // 評価できない条件のブロックは出さない（applyConditions と同じ）。ルートには条件が付かないので、null にはならない
        const tree = withoutPendingConditions(resolved);
        if (!tree) return;
        previews.send({
          protocol: PROTOCOL,
          type: "show",
          tree,
          context,
          rootClass: frame.entry.rootClass.length > 0 ? frame.entry.rootClass : undefined,
          inertTypes,
        });
        frame.shown = snapshot;
      } catch (err) {
        report(err);
      }
    });
  }

  function activate(frame: ViewFrame): void {
    previews.activate(frame);
    if (frame.iframe) scheduleShow();
    else previews.load(frame).catch(report); // 読み込めば ready が来て、描かせる
  }

  activate(frames[0]!);

  return {
    show(next) {
      snapshot = next;
      scheduleShow();
    },
    select(name) {
      const frame = frames.find((f) => f.name === name);
      if (!frame || !options.previews) throw new Error(`プレビューがありません: ${name}`);
      if (frame !== previews.active && !destroyed) activate(frame);
    },
    setZoom(next) {
      checkZoom(next);
      previews.setZoom(previews.active, next);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cancelAnimationFrame(showFrame);
      previews.destroy();
      host.remove();
    },
  };
}

function checkZoom(zoom: PreviewZoom): void {
  if (zoom !== "fit" && !(typeof zoom === "number" && Number.isFinite(zoom) && zoom > 0)) {
    throw new Error(`zoom は "fit" か正の数にしてください: ${String(zoom)}`);
  }
}

/** 置いた要素の大きさいっぱいに、プレビューの枠を出す。枠より広いプレビューは横にスクロールする */
const PREVIEW_CSS = `
  :host { all: initial; display: block; width: 100%; height: 100%; }
  * { box-sizing: border-box; }
  .stage { height: 100%; overflow: auto; }
`;
