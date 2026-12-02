import type { Registry, RootSnapshot } from "../core/index";
import { PROTOCOL, type FromPreview } from "../preview/protocol";
import { resolvePublished, withoutPendingConditions } from "../renderer/index";
import { createPreviewFrames, inertTypesOf, newPreviewFrame, previewName, type PreviewFrame } from "./frames";
import framesCss from "./frames.css?inline";
import type { EditorHandle, MountEditorBaseOptions, MountEditorOptions, MountEditorPreviews } from "./index";
import { checkZoom, previewEntries, type PreviewZoom } from "./previews";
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
  /**
   * 同じ枠で Editor を開く（placement: "inline"。CORE_DESIGN.md 13.3.3）。registry・template・preview / previews は mountPreview に
   * 渡したものを使い、見せているプレビューと倍率を引き継ぐ。Editor のプレビューが描けるまでは、このプレビューを見せておく。
   * 閉じたら見るだけに戻し、1 度でも保存（反映）していれば、保存先から読み直して描く。
   * Editor を開けたら（Root を読めたら）解決する。開いている間にもう 1 度呼ぶと reject する
   */
  edit(options: PreviewEditOptions): Promise<EditorHandle>;
  /** 片付ける。edit() で開いた Editor も、確認なしに片付ける（onClose は呼ばない） */
  destroy(): void;
}

/** edit の設定。mountEditor の設定から、mountPreview が持つもの（container・registry・template・preview / previews）と placement を除いたもの */
export type PreviewEditOptions = Omit<MountEditorBaseOptions, "container" | "registry" | "template" | "placement">;

/** Editor を開く（index.ts の openEditor）。index.ts の mountPreview が渡す */
type OpenEditor = (options: MountEditorOptions, internals: EditorInternals) => Promise<OpenedEditor>;

// 以下の 2 つは、index.ts の openEditor と edit() の間だけで使う（tajushin/editor からは出さない）

/** edit() が Editor を開くときだけ使う設定（CORE_DESIGN.md 13.3.3）。mountEditor では渡せない（13.3.5） */
export interface EditorInternals {
  /** 初めに見せるプレビュー（previews の name。preview（1 つだけ）なら undefined）と、その倍率。省くと先頭を、幅に合わせて見せる */
  initial?: { preview: string | undefined; zoom: PreviewZoom };
  /**
   * 見せているプレビューが初めて描けたとき（版が違うと分かったときも）に、1 回だけ呼ぶ。
   * 渡すと、開いてもフォーカスを移さない（隠して開き、呼ばれたら見せてから focus() で移す）
   */
  onShown?: () => void;
}

/** 開いた Editor と、edit() が使う操作 */
export interface OpenedEditor {
  handle: EditorHandle;
  /** Editor にフォーカスを移す（隠して開いたものを見せたとき） */
  focus(): void;
  /** 確認なしに片付ける（onClose は呼ばない）。閉じた後に呼んでも何もしない */
  destroy(): void;
}

/** edit() で開いている Editor */
interface Editing {
  /** Editor を置いた要素（見るだけのプレビューの上に重ねる） */
  box: HTMLElement;
  /** 開けるまでは null */
  opened: OpenedEditor | null;
  /** 描けないまま時間がたったら見せる（REVEAL_TIMEOUT） */
  revealTimer: number;
}

/**
 * edit() で開いた Editor のプレビューが描けないまま、この時間がたったら Editor を見せる（ミリ秒）。
 * Preview Agent が起動しないページ（URL の間違いなど）でも、見るだけのプレビューのまま止まらないように
 */
const REVEAL_TIMEOUT = 5000;

/** 見るだけのプレビュー 1 つ */
interface ViewFrame extends PreviewFrame {
  /** 最後に描かせた内容（同じものを見せ直すときは送らない） */
  shown: RootSnapshot | null;
}

/** 見るだけのプレビューを置く。公開するのは index.ts の mountPreview（Editor を開く関数を渡す） */
export function mountPreviewWith(options: MountPreviewOptions, open: OpenEditor): PreviewHandle {
  const { registry } = options;
  const zoom = options.zoom ?? "fit";
  checkZoom(zoom);
  const frames: ViewFrame[] = previewEntries(options, [], "mountPreview").map((entry) => ({ ...newPreviewFrame(entry, zoom), shown: null }));
  /** 危ない出力を宣言した型。プレビューは、これらを描いた HTML を無害化してから入れる（Editor のプレビューと同じ） */
  const inertTypes = inertTypesOf(registry);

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
  /** edit() で開いている Editor。開いている途中（Root を読んでいる間）も入れる */
  let editing: Editing | null = null;
  /** show を呼んだ回数。Editor を閉じた後に読み直した内容で、その後に渡された内容を上書きしないため */
  let shows = 0;

  const report = (err: unknown): void => {
    const error = err instanceof Error ? err : new Error(String(err));
    if (options.onError) options.onError(error);
    else console.error(error);
  };

  const previews = createPreviewFrames(frames, {
    frameBox,
    stage,
    page: inheritedFromPage(document),
    hostName: "このページ",
    onMessage,
    onMismatch: (frame) => report(new Error(frame.mismatch!)),
  });

  function onMessage(frame: ViewFrame, message: FromPreview): void {
    if (message.type === "ready") {
      // 読み込み直したら（HMR の全体再読み込みなど）、描き直してもらう
      frame.shown = null;
      if (frame === previews.active) scheduleShow();
    } else if (message.type === "error") {
      report(new Error(`${previewName(frame, frames)}の描画に失敗しました: ${message.message}`));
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
    ensureLoaded(frame);
    scheduleShow(); // 読み込み中なら、ready が来てから描かせる
  }

  /** まだ読み込んでおらず、読み込み中でもなければ読み込む（前の読み込みに失敗していたら、やり直す） */
  function ensureLoaded(frame: ViewFrame): void {
    if (destroyed || frame.iframe || frame.loading) return;
    previews.load(frame).catch(report); // 読み込めば ready が来て、描かせる
  }

  activate(frames[0]!);

  async function edit(editOptions: PreviewEditOptions): Promise<EditorHandle> {
    if (destroyed) throw new Error("片付けたプレビューでは、編集画面を開けません");
    if (editing) throw new Error("編集画面はもう開いています");
    const box = document.createElement("div");
    box.className = "editor";
    box.toggleAttribute("data-loading", true); // 描けるまで隠す（PREVIEW_CSS）
    shadow.append(box);
    const current: Editing = { box, opened: null, revealTimer: 0 };
    editing = current;
    const previewOptions: MountEditorPreviews = options.previews ? { previews: options.previews } : { preview: options.preview! };
    try {
      current.opened = await open(
        {
          ...editOptions,
          ...previewOptions,
          container: box,
          registry,
          template: options.template,
          placement: "inline",
          onClose: (result) => {
            finishEditing(current);
            // 読み直しは onClose より先に始める（onClose の中で show が呼ばれたら、そちらを描く）
            if (result.saved) reload(editOptions);
            editOptions.onClose?.(result);
          },
        },
        { initial: { preview: previews.active.entry.name, zoom: previews.active.zoom }, onShown: () => reveal(current) },
      );
    } catch (err) {
      finishEditing(current);
      throw err;
    }
    if (editing !== current) {
      // 開いている間に destroy() された
      current.opened.destroy();
      throw new Error("プレビューを片付けたため、編集画面を開きませんでした");
    }
    if (box.hasAttribute("data-loading")) current.revealTimer = window.setTimeout(() => reveal(current), REVEAL_TIMEOUT);
    else current.opened.focus(); // 開けるより先に描けていた
    return current.opened.handle;
  }

  /** edit() で開いた Editor を見せ、見るだけのプレビューを隠す（iframe は残す） */
  function reveal(target: Editing): void {
    clearTimeout(target.revealTimer);
    if (editing !== target || !target.box.hasAttribute("data-loading")) return;
    target.box.removeAttribute("data-loading");
    stage.toggleAttribute("data-editing", true);
    target.opened?.focus();
  }

  /** edit() で開いた Editor の置き場を外し、見るだけのプレビューを見せる（Editor そのものは片付けてあるか、呼んだ側が片付ける） */
  function finishEditing(target: Editing): void {
    clearTimeout(target.revealTimer);
    target.box.remove();
    if (editing !== target) return;
    editing = null;
    stage.removeAttribute("data-editing");
  }

  /** Editor で保存（反映）した内容を、保存先から読み直して描く。その間に show が呼ばれたら、そちらを描く */
  function reload({ storage, rootId }: PreviewEditOptions): void {
    const before = shows;
    storage
      .load(rootId)
      .then((loaded) => {
        if (destroyed || shows !== before) return;
        if (!loaded) throw new Error(`Root が見つかりません: ${rootId}`);
        showSnapshot(loaded);
      })
      .catch(report);
  }

  function showSnapshot(next: RootSnapshot): void {
    snapshot = next;
    // 呼ばれたら描き直す（同じオブジェクトの中身を書き換えて渡されることもある）。隠しているプレビューも、見せるときに描き直す
    for (const frame of frames) frame.shown = null;
    ensureLoaded(previews.active);
    scheduleShow();
  }

  return {
    show(next) {
      shows++;
      showSnapshot(next);
    },
    select(name) {
      const frame = frames.find((f) => f.entry.name === name);
      if (!frame) throw new Error(`プレビューがありません: ${name}`);
      if (destroyed) return;
      if (frame !== previews.active) activate(frame);
      else ensureLoaded(frame);
    },
    setZoom(next) {
      checkZoom(next);
      previews.setZoom(previews.active, next);
    },
    edit,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cancelAnimationFrame(showFrame);
      if (editing) {
        const target = editing;
        finishEditing(target);
        target.opened?.destroy(); // 開いている途中なら、開けたところで edit() が片付ける
      }
      previews.destroy();
      host.remove();
    },
  };
}

/** 置いた要素の大きさいっぱいに、プレビューの枠を出す。枠より広いプレビューは横にスクロールする */
const PREVIEW_CSS = `
  :host { all: initial; display: block; position: relative; width: 100%; height: 100%; }
  * { box-sizing: border-box; }
  .stage { height: 100%; overflow: auto; }
  /* edit() で開いた Editor は、見るだけのプレビューの上に重ねる。描けるまでは隠し、見せたら見るだけのプレビューを隠す（iframe は残す） */
  .editor { position: absolute; inset: 0; }
  /* Editor の :host は all: initial で visibility を戻すので、親から継がせずに Editor の要素そのものに掛ける（外の規則が :host に勝つ） */
  .editor[data-loading] > *, .stage[data-editing] { visibility: hidden; }
`;
