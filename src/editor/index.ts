import {
  DEVICE_CONDITION,
  PERIOD_CONDITION,
  Session,
  conditionError,
  conditionsOf,
  isCondition,
  isFixedTemplateBlock,
  isPropVisible,
  isRestricted,
  isShownInTemplate,
  isShown,
  resolve,
  type BlockSet,
  type Condition,
  type ConditionKind,
  type Definition,
  type Location as NodeLocation,
  type Node as TjNode,
  type NodeId,
  type BooleanProp,
  type ColorProp,
  type ImageProp,
  type Json,
  type NumberProp,
  type Op,
  type PropSpec,
  type PropsPlan,
  type SlotSpec,
  type Registry,
  type RootId,
  type Transaction,
  type TypeName,
  validValue,
} from "../core/index";
import { CONDITION_ICON, MOVE_DOWN_ICON, MOVE_UP_ICON, blockIcon, strokeIcon } from "../preview/icons";
import {
  PROTOCOL,
  type BlockMoves,
  type FromPreview,
  type BlockSlots,
  type InsertionPoint,
  type PreviewCommand,
} from "../preview/protocol";
import type { AssetDriver, StorageAdapter } from "../storage/index";
import { DEFAULT_IMAGE_ACCEPT, PendingAssets } from "./assets";
import { choiceDialog, confirmDialog, type ConfirmDialogOptions, type DialogChoice } from "./dialog";
import editorCss from "./editor.css?inline";
import framesCss from "./frames.css?inline";
import { collapsedNotes, conditionNote, withParticle, type CollapseOptions } from "./collapse";
import {
  createPreviewFrames,
  inertTypesOf,
  newPreviewFrame,
  previewName as framePreviewName,
  type PreviewFrame as BasePreviewFrame,
} from "./frames";
import { mountPreviewWith, type EditorInternals, type MountPreviewOptions, type OpenedEditor, type PreviewHandle } from "./mount-preview";
import { nextZoomLevel, previewEntries, zoomPercent, type PreviewOption } from "./previews";
import { assertSecureContext } from "./secure-context";
import { inheritedFromPage, resolvePreviewSource, type PreviewSource } from "./template";
import { editorTexts, type EditorTexts, type SaveMode } from "./texts";

export { alertDialog, confirmDialog, type AlertDialogOptions, type ConfirmDialogOptions } from "./dialog";
export type { PreviewOption } from "./previews";
export { EDITOR_TEXTS, type EditorTexts, type SaveMode } from "./texts";
export type { MountPreviewBaseOptions, MountPreviewOptions, PreviewEditOptions, PreviewHandle } from "./mount-preview";
export type { PreviewZoom } from "./previews";
export type { PreviewHtml, PreviewSource, PreviewUrl } from "./template";

// 管理画面に組み込む Editor（CORE_DESIGN.md 10.1・13 章）。
// 編集中の状態の正本（Session）はここが持ち、プレビュー iframe には Resolved Tree を送るだけ

/** mountEditor の設定。プレビューは preview（1 つだけ）か previews（切り替えるもの）の、どちらか一方を渡す */
export type MountEditorOptions = MountEditorBaseOptions & MountEditorPreviews;

/** プレビューの渡し方。preview と previews のどちらか一方だけ（両方・どちらも無しは、型の検査で断る） */
export type MountEditorPreviews =
  | {
      /**
       * プレビュー iframe に読み込むもの。サイトのページ・テンプレートのページの URL か、テンプレートの HTML。
       * どちらも Preview Agent を起動し、中身を描く場所を決めておく
       */
      preview: PreviewSource;
      previews?: never;
    }
  | {
      preview?: never;
      /**
       * 切り替えて見せるプレビュー（端末ごとのページなど）。先頭を初めに見せ、2 つ以上あればツールバーで切り替える。
       * プレビューごとに iframe を持ち、初めて見せるときに読み込む（隠しても残す）。切り替えても編集の状態（取り消しの履歴・
       * 選んでいるブロック・未保存の変更）は変わらない
       */
      previews: readonly PreviewOption[];
    };

/** mountEditor の設定のうち、プレビューの渡し方のほか */
export interface MountEditorBaseOptions {
  /** Editor を置く要素。中に Shadow DOM を作る */
  container: HTMLElement;
  registry: Registry;
  storage: StorageAdapter;
  rootId: RootId;
  /**
   * プレビューに読み込むテンプレートの名前。そのテンプレートのブロック（テンプレート固有ブロックと、
   * テンプレートが提供する追加できるブロック）だけを表示し、編集できるようにする。
   * テンプレートを使わない（サイトのページをそのまま読み込む）ときは省く
   */
  template?: string;
  /** パレットで、テンプレートが提供するブロックの見出しにする名前。省くとテンプレートの名前 */
  templateLabel?: string;
  /**
   * パレットに見出しを付けてまとめるブロックセット。パレットには、ブロックセット（並べた順）→ テンプレートが提供するブロック →
   * 土台のブロックセット（base。基本ブロックセットなど）の順に出す。どのセットにも入っていないブロックは、先頭の
   * 「カスタムブロック」（blockSets を省いたときは「ブロック」）にまとめる
   */
  blockSets?: readonly BlockSet[];
  /**
   * 画像（kind: "image" の props）の保存先。公開する URL の頭と、公開パスの決め方（自動・指定・どちらでも）も持つ。
   * Editor を開くときに決め、開いている間は変えない。省くと画像を選べない
   */
  assets?: AssetDriver;
  /** パレットに出す型のグループ */
  paletteGroups?: readonly string[];
  /**
   * インスペクタの「表示条件」で選べる端末（core:device の条件に入れる名前と、表示名）。
   * 名前は、公開ページで描くときに渡す端末（resolve・renderPublished の context.device、applyConditions の context.device）と揃える。
   * 既定は PC（"pc"）とスマートフォン（"sp"）。空にすると、端末の条件の欄を出さない（期間の欄は出す）
   */
  devices?: readonly DeviceOption[];
  /**
   * この編集画面で許す capabilities（Definition の capabilities。"raw-html" など）。
   * 許していないものを宣言した型は、追加・編集できない（パレットに出さず、インスペクタとその場の編集で変えられない。
   * 移動と削除はできる）。編集する人の役割に合わせて渡す。省くと、すべて許す。
   * 画面で隠すだけなので、保存の API（サーバ）でも同じ権限を検査する
   */
  allowedCapabilities?: readonly string[];
  /**
   * 「保存」が何をするか（CORE_DESIGN.md 13.2）。"save"（既定）は Storage に保存する。"apply" は本文を呼び出し元に返すだけ（反映）で、
   * 保存は呼び出し元が後で行う（Storage は呼び出し元のメモリ。tajushin/storage の createMemoryStorageAdapter など）。
   * ボタン・知らせ・閉じるときの確認の文言が「反映」の言い方になり、版がぶつかったときに「ほかの場所で更新された」とは言わない
   */
  saveMode?: SaveMode;
  /** 保存まわりの文言の差し替え。省いたものは saveMode の既定（EDITOR_TEXTS）のまま */
  texts?: Partial<EditorTexts>;
  /**
   * 置き方（CORE_DESIGN.md 13.3・13.4）。"dialog"（既定）は画面全体を覆い、背面のページを操作できなくする（showModal）。
   * "inline" は container の中に置き、大きさ（高さ）はサイトの CSS で決める。背面（管理画面）は止めず、Ctrl+Z などのキーは
   * Editor の中にフォーカスがあるときだけ受け、Esc では閉じない（ドロワーを閉じるだけ）。
   * "overlay" は "dialog" と同じく画面全体を覆い、プレビューをウィンドウと同じ大きさ・ページと同じスクロール位置で描いて、
   * ツールバー・パレット・インスペクタをその上のドロワーにする。閉じたら、プレビューのスクロール位置をページに戻す
   */
  placement?: EditorPlacement;
  /** 閉じたときに呼ぶ。saved は、1 度でも保存（"apply" では反映）したか */
  onClose?: (result: { saved: boolean }) => void;
}

/** Editor の置き方（mountEditor の placement） */
export type EditorPlacement = "dialog" | "inline" | "overlay";

/** 表示条件で選べる端末（mountEditor の devices） */
export interface DeviceOption {
  /** core:device の条件に入れる名前 */
  value: string;
  /** インスペクタに出す名前 */
  label: string;
}

/** mountEditor の devices の既定 */
export const DEFAULT_DEVICES: readonly DeviceOption[] = [
  { value: "pc", label: "PC" },
  { value: "sp", label: "スマートフォン" },
];

export interface EditorHandle {
  /**
   * 閉じる。未保存の変更があれば確認のダイアログ（保存して閉じる・破棄して閉じる・編集を続ける）を出す。
   * 閉じたら true、閉じなかったら（編集を続ける・保存できなかった）false で解決する
   */
  close(): Promise<boolean>;
  /**
   * 保存する（saveMode が "apply" なら反映する）。「保存」のボタンと同じ。できたら true、できなければ false（理由はツールバーに出る）。
   * 変更が無ければ、保存せずに true。保存している途中なら、終わるのを待ってから確かめ直す。閉じた後は何もせずに true。
   * 管理画面の「保存する」が、送る前に呼ぶ（CORE_DESIGN.md 13.3.4）
   */
  save(): Promise<boolean>;
  /** 保存（"apply" では反映）していない変更があるか。閉じた後は false */
  readonly dirty: boolean;
}

export async function mountEditor(options: MountEditorOptions): Promise<EditorHandle> {
  return (await openEditor(options)).handle;
}

/**
 * 見るだけのプレビューを置く（CORE_DESIGN.md 10.8）。edit() で、同じ枠に Editor を開ける（13.3.3）。
 * Editor を開く関数を渡すのはここだけにして、mount-preview.ts から index.ts を読み込まない（読み込みが輪にならないように）
 */
export function mountPreview(options: MountPreviewOptions): PreviewHandle {
  return mountPreviewWith(options, openEditor);
}

/** Editor を開く。mountEditor と、mountPreview の edit() が使う（edit() だけが internals を渡す） */
async function openEditor(options: MountEditorOptions, internals: EditorInternals = {}): Promise<OpenedEditor> {
  // HTTPS か localhost でだけ開く。HTTP では途中で分かりにくい例外になるので、何も作らないうちに断る（secure-context.ts）
  assertSecureContext();
  /** 開く前にフォーカスのあった要素（「編集」のボタンなど）。閉じたら戻す。Root を読む間に動かされる前に取る */
  const opener = deepActiveElement();
  const { registry, storage } = options;
  const placement = checkPlacement(options.placement);
  /** 管理画面の枠の中に置くか（placement: "inline"） */
  const placedInline = placement === "inline";
  /** ページに重ねるか（placement: "overlay"。CORE_DESIGN.md 13.4） */
  const placedOverlay = placement === "overlay";
  const devices = options.devices ?? DEFAULT_DEVICES;
  /** 保存まわりの文言（保存の使い方の既定に、texts を上書きしたもの） */
  const text = editorTexts(options.saveMode, options.texts);
  const frames: PreviewFrame[] = previewEntries(
    options,
    devices.map((d) => d.value),
  ).map((entry) => ({ ...newPreviewFrame(entry), sentAssets: -1, reveal: false, scroll: null, sendScroll: false }));
  /** プレビューを切り替えられるか（2 つ以上あるか）。ツールバーの切り替えと、プレビューの呼び方を決める */
  const switchable = frames.length > 1;
  /** 文脈を持つプレビューがあるか。あれば、出ないブロックを畳む（ツールバーの切り替えと、インスペクタの説明もそれに合わせる） */
  const hasContext = frames.some((frame) => frame.entry.context !== undefined);
  /** プレビューの呼び方（知らせ・iframe の名前）。1 つだけなら名前を付けない */
  const previewName = (frame: PreviewFrame): string => framePreviewName(frame, frames);
  /** このページの import map と nonce。HTML のテンプレートにも引き継ぐ */
  const page = inheritedFromPage(document);
  /** 初めに見せるプレビュー。edit() では、見るだけのプレビューで見せていたものを、その倍率で見せる */
  const { initial } = internals;
  const initialFrame = initial && frames.find((frame) => frame.entry.name === initial.preview);
  if (initialFrame) initialFrame.zoom = initial.zoom;
  const firstFrame = initialFrame ?? frames[0]!;
  const [snapshot, firstSource] = await Promise.all([
    storage.load(options.rootId),
    resolvePreviewSource(firstFrame.entry.source, location.href, page),
  ]);
  if (!snapshot) throw new Error(`Root が見つかりません: ${options.rootId}`);
  const session = new Session(registry, snapshot);
  /** 編集中に選んだ画像。保存するまでメモリに置く */
  const assets = options.assets ? new PendingAssets(registry, options.assets) : null;
  const paletteGroups = options.paletteGroups ?? ["block"];
  /**
   * 描画と、並べ替えで数える Node を決める（ほかのテンプレートのテンプレート固有ブロックは外す）。
   * 表示条件は評価しない（context を渡さない）。条件にかかわらず描いて、選んで直せるようにする
   */
  const resolveOptions = { registry, template: options.template };
  const labels = Object.fromEntries(registry.list().map((d) => [d.type, d.editor.label]));
  /** テンプレート固有ブロックの型。プレビューで見分けられるように描く */
  const templateTypes = registry.list().flatMap((d) => (isFixedTemplateBlock(d) ? [d.type] : []));
  /** 危ない出力を宣言した型。プレビューは、これらを描いた HTML を無害化してから入れる */
  const inertTypes = inertTypesOf(registry);
  /** この編集画面で許していない capabilities を宣言した型か。追加・編集させない（移動・削除はできる） */
  const notAllowed = (def: Definition): boolean => isRestricted(def.capabilities, options.allowedCapabilities);

  /** 型ごとの、プレビューでその場で編集する props（リッチテキストと inline の文字列）と、その形式 */
  const inline: Record<TypeName, Record<string, string>> = {};
  for (const def of registry.list()) {
    if (notAllowed(def)) continue; // 編集させない型は、その場の編集もさせない
    for (const [key, spec] of Object.entries(def.props)) {
      const format = spec.kind === "richText" ? spec.format : spec.kind === "string" && spec.inline ? "text" : null;
      if (format !== null) (inline[def.type] ??= {})[key] = format;
    }
  }

  /** 型ごとの、数値の入力欄の中に描く真偽値（toggle）の props のキー。単独の入力欄は出さない */
  const toggleKeys: Record<TypeName, Set<string>> = {};
  /** 型ごとの、ブロックを置ける（blocks の）Slot と、その数の上限。プレビューがブロックの間を選べるようにする */
  const slotLimits: BlockSlots = {};
  for (const def of registry.list()) {
    for (const [slot, spec] of Object.entries(def.slots)) {
      if (spec.kind === "blocks") (slotLimits[def.type] ??= {})[slot] = spec.max ?? null;
    }
    toggleKeys[def.type] = new Set(Object.values(def.props).flatMap((spec) => (spec.kind === "number" && spec.toggle ? [spec.toggle.prop] : [])));
  }

  let selectedId: NodeId | null = null;
  /**
   * インスペクタで開いている、開け閉めできる欄（組の props・表示条件）の名前。初めは閉じている。
   * インスペクタは選び直すたびに作り直すので、開け閉めはここに覚えておき、別のブロックを選んでもそのままにする
   */
  const openSections = new Set<string>();
  /** 選んでいる、ブロックを入れる場所（プレビューでブロックの間を選んだとき）。ブロックを選ぶと外れる */
  let insertion: InsertionPoint | null = null;
  let savedOnce = false;
  let destroyed = false;
  /**
   * いま適用している変更の出どころ。インスペクタから変えたときはインスペクタを作り直さず（入力中のフォーカスを保つ）、
   * プレビューから変えたときはプレビューに描き直させない（その場での編集が途切れる）
   */
  let changeFrom: "inspector" | "preview" | null = null;

  // ───────────── UI ─────────────

  const host = document.createElement("div");
  host.className = "tajushin-editor";
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = framesCss + editorCss;

  const undoButton = toolbarButton("undo", "元に戻す", "元に戻す (Ctrl+Z)");
  const redoButton = toolbarButton("redo", "やり直す", "やり直す (Ctrl+Shift+Z)");
  // 取っ手（開け閉めのボタン）の文言は、ドロワーの見出しと同じにする
  const paletteToggle = drawerToggle("palette", "ブロックを追加");
  const inspectorToggle = drawerToggle("inspector", "設定");
  /** ドロワーを開いている間、プレビューに重ねる幕。押すとドロワーを閉じる */
  const scrim = h("div", { class: "scrim" });
  const status = h("span", { class: "status" });
  const saveButton = h("button", { type: "button", class: "primary" }, text.save);
  const closeButton = h("button", { type: "button" }, "閉じる");
  /**
   * パレットの「表示する端末を絞る」（CORE_DESIGN.md 10.6.6）。開閉できる欄に、devices の端末ごとのチェックボックスを並べ、
   * チェックした端末にだけ出すブロックとして足す（足すブロックに端末の条件を付ける）。初めはすべてチェックしてあり、すべてなら条件を付けない
   * （端末で絞らないブロックになり、後から devices に足した端末にも出る）。どれもチェックしていない状態にはしない（最後の 1 つは外せない）。
   * devices が空なら出さない。保存しない。見せているプレビューとは別に選ぶので、プレビューを切り替えても外さない
   */
  // 見た目はスイッチ（editor.css の .switch）。最後の 1 つを押せなくしても、オンのまま色で分かるように
  const deviceInputs = devices.map((device) => ({
    device,
    input: h("input", { type: "checkbox", role: "switch", class: "switch", checked: "" }),
  }));
  const onlyDevice = h(
    "details",
    { class: "palette-set only-device" },
    h("summary", {}, "表示する端末を絞る"),
    h(
      "div",
      { class: "palette-blocks" },
      h("p", { class: "hint" }, "チェックした端末にだけ出すブロックとして足します。"),
      ...deviceInputs.map(({ device, input }) => h("label", { class: "checkbox" }, input, device.label)),
    ),
  );
  /** 欄を閉じているときに、見出しの下に出す、絞っている端末（すべてチェックしてあれば出さない） */
  const onlyDeviceChosen = h("p", { class: "only-device-chosen", hidden: "" });
  const onlyDeviceBox = h("div", {}, onlyDevice, onlyDeviceChosen);
  onlyDeviceBox.hidden = devices.length === 0;
  for (const { input } of deviceInputs) input.addEventListener("change", updateOnlyDevice);
  onlyDevice.addEventListener("toggle", updateOnlyDevice);
  /**
   * パレットとインスペクタの中身（スクロールする部分）。aside は、"overlay" ではドロワーの取っ手も入れ、取っ手を aside の外へはみ出させるので、
   * aside 自体はスクロールさせない（はみ出したものが切れる）
   */
  const paletteBody = h("div", { class: "drawer-body" }, h("h2", {}, "ブロックを追加"), onlyDeviceBox);
  const palette = h("aside", { class: "palette", id: "palette" }, paletteBody);
  const inspectorBody = h("div", { class: "drawer-body" });
  const inspector = h("aside", { class: "inspector", id: "inspector" }, inspectorBody);
  /** プレビューの iframe を重ねて置く場所。見せていないものは visibility: hidden にする（大きさとスクロールの位置を保つ） */
  const frameBox = h("div", { class: "frames" });
  /** プレビューの枠。倍率を掛けたプレビューが枠より広ければ、横にスクロールする */
  const stage = h("main", { class: "stage" }, frameBox);
  /** プレビューの切り替え（2 つ以上あるときだけ出す） */
  const previewSwitch = h("div", { class: "preview-switch", role: "group", "aria-label": "プレビュー" });
  /**
   * 見せているプレビューの文脈で表示条件を満たさないブロックを、名札だけの行に畳むか（CORE_DESIGN.md 10.6.4）。
   * ツールバーで切り替える（条件の付け忘れを探すときなどに、すべてをそのまま描く）。保存せず、プレビューを切り替えても保つ
   */
  let collapseUnshown = true;
  /**
   * プレビューの倍率（CORE_DESIGN.md 10.7）。縮小・今の倍率（押すと 100%）・拡大と、幅に合わせるかの切り替え。
   * 倍率はプレビューごとに持ち、保存しない。初めは幅に合わせる
   */
  const zoomOutButton = h("button", { type: "button", title: "縮小", "aria-label": "縮小" }, "−");
  const zoomValue = h("button", { type: "button", class: "zoom-value", title: "100% にする" }, "100%");
  const zoomInButton = h("button", { type: "button", title: "拡大", "aria-label": "拡大" }, "＋");
  const zoomGroup = h("div", { class: "zoom", role: "group", "aria-label": "プレビューの倍率" }, zoomOutButton, zoomValue, zoomInButton);
  const fitToggle = toolbarButton("fit", "幅に合わせる", "幅に合わせる: プレビューの幅が枠より広ければ、枠の幅に収まるまで縮める（50% まで）");
  // 使う機会が少ないので、幅によらずアイコンだけにする（名前は読み上げと title で伝える。editor.css）
  fitToggle.classList.add("fit-toggle", "icon-only");
  zoomOutButton.addEventListener("click", () => stepZoom(-1));
  zoomInButton.addEventListener("click", () => stepZoom(1));
  zoomValue.addEventListener("click", () => previews.setZoom(previews.active, 1));
  fitToggle.addEventListener("click", () => previews.setZoom(previews.active, previews.active.zoom === "fit" ? 1 : "fit"));
  /** 畳むかの切り替え。文脈を持つプレビューがあるときだけ出す */
  const collapseToggle = toolbarButton(
    "collapse",
    "出ないブロックを畳む",
    "出ないブロックを畳む: 今のプレビューで表示条件を満たさないブロックを、名札だけの行に畳む",
  );
  collapseToggle.classList.add("icon-only"); // 「幅に合わせる」と同じく、アイコンだけにする
  collapseToggle.setAttribute("aria-pressed", "true");
  collapseToggle.addEventListener("click", () => {
    collapseUnshown = !collapseUnshown;
    collapseToggle.setAttribute("aria-pressed", String(collapseUnshown));
    scheduleRender();
  });
  const collapseOptions: CollapseOptions = {
    kindOf: (kind) => registry.condition(kind),
    deviceLabel: (name) => deviceOf(name)?.label ?? name,
  };
  if (switchable) {
    for (const frame of frames) {
      const button = h("button", { type: "button", "aria-pressed": "false" }, frame.entry.label);
      button.addEventListener("click", () => void showPreview(frame));
      previewSwitch.append(button);
    }
  }

  for (const set of paletteSets()) {
    const list = h("div", { class: "palette-blocks" });
    for (const def of set.blocks) {
      const button = h("button", { type: "button" }, `＋ ${def.editor.label}`);
      // 追加できたら、パレットのドロワーを閉じる（Editor が狭いとき）
      button.addEventListener("click", () => {
        if (addBlock(def.type) && openDrawers.has("palette")) setDrawer("palette", false);
      });
      list.append(button);
    }
    paletteBody.append(h("details", { class: "palette-set", open: "" }, h("summary", {}, set.label), list));
  }

  /**
   * パレットに出すブロックセット（並べる順）と、それぞれの追加できるブロック。
   * ブロックセット（blockSets の順）→ テンプレートが提供するブロック → 土台のブロックセット（base）。どのセットにも入っていない
   * ブロックは先頭にまとめる。テンプレート固有ブロック・ほかのテンプレートのブロック・パレットのグループに無い型は出さない
   */
  function paletteSets(): { label: string; blocks: Definition[] }[] {
    const inPalette = (def: Definition): boolean =>
      def.groups.some((g) => paletteGroups.includes(g)) &&
      !isFixedTemplateBlock(def) &&
      !notAllowed(def) &&
      isShownInTemplate(def, options.template);
    const sets = options.blockSets ?? [];
    const listed = new Set(sets.flatMap((set) => set.blocks.map((def) => def.type)));
    const fromTemplate = registry.list().filter((def) => def.template !== undefined && inPalette(def) && !listed.has(def.type));
    const others = registry.list().filter((def) => def.template === undefined && inPalette(def) && !listed.has(def.type));
    // セットの Definition は、Registry に登録したもの（同じ型名で差し替えたものも）に引き直す
    const pick = (blocks: readonly Definition[]): Definition[] =>
      blocks.flatMap((def) => {
        const registered = registry.get(def.type);
        return registered && inPalette(registered) ? [registered] : [];
      });
    return [
      { label: sets.length > 0 ? "カスタムブロック" : "ブロック", blocks: others },
      ...sets.filter((set) => !set.base).map((set) => ({ label: set.label, blocks: pick(set.blocks) })),
      { label: options.templateLabel ?? options.template ?? "", blocks: fromTemplate },
      ...sets.filter((set) => set.base).map((set) => ({ label: set.label, blocks: pick(set.blocks) })),
    ].filter((set) => set.blocks.length > 0);
  }

  /**
   * ツールバーの下にぶら下げる取っ手（"overlay" でだけ置く。CORE_DESIGN.md 13.4.2）。左端がパレット、右端がインスペクタの
   * ドロワーの開け閉め（ツールバーの中の開け閉めのボタンを、ここへ移す）、その間がツールバーを畳む・出す取っ手。
   * どの取っ手も持ち主の中に入れ、持ち主と一緒に動かす（ツールバーを畳む取っ手は header、ドロワーの取っ手はそれぞれの aside）。
   * 畳むと、ページのプレビューと、ツールバーを出す取っ手だけが見える（開いているドロワーも閉じ、左右の取っ手は隠す）
   */
  const toolbarToggle = h("button", { type: "button", class: "toolbar-tab toolbar-toggle", "aria-expanded": "true" });
  if (placedOverlay) {
    paletteToggle.classList.add("toolbar-tab");
    inspectorToggle.classList.add("toolbar-tab");
    palette.prepend(paletteToggle);
    inspector.prepend(inspectorToggle);
  }
  const toolbarItems = [
    h("span", { class: "brand" }, iconSpan(EDITING_ICON, "brand-icon"), "tajushin"),
    h("span", { class: "page-id" }, `ページ: ${session.rootId}`),
    ...(placedOverlay ? [] : [paletteToggle]),
    ...(switchable ? [previewSwitch] : []),
    // 倍率の操作の右に、使う機会の少ない切り替え（幅に合わせる・出ないブロックを畳む）をアイコンだけで並べる
    zoomGroup,
    fitToggle,
    ...(hasContext ? [collapseToggle] : []),
    h("span", { class: "spacer" }),
    status,
    ...(placedOverlay ? [] : [inspectorToggle]),
    undoButton,
    redoButton,
    saveButton,
    closeButton,
  ];
  /**
   * "overlay" のツールバーのボタンの列。header は、この列と、その下の段のツールバーを畳む取っ手を並べる（editor.css の grid）。
   * 畳むときは header ごと上へずらし、この列だけを止める（取っ手は使えるまま）
   */
  const toolbarRow = placedOverlay ? h("div", { class: "toolbar-row" }, ...toolbarItems) : null;
  const toolbar = h("header", { class: "toolbar" }, ...(toolbarRow ? [toolbarRow, toolbarToggle] : toolbarItems));
  const app = h("div", { class: "app" }, toolbar, palette, stage, inspector, scrim);
  /**
   * 編集画面。"dialog" と "overlay" では showModal() で開き、背面のページを操作できなくする（Tab・スクリーンリーダーも Editor の中だけを回る）。
   * "inline" では container の中の領域にし、背面は止めない（CORE_DESIGN.md 13.3.2）。
   * どれも、開いたらフォーカスを Editor に移し、閉じたら開く前の要素（「編集」のボタンなど）に戻す
   */
  const screenAttrs = { class: "screen", "aria-label": "tajushin の編集画面" };
  const dialog = placedInline ? null : h("dialog", screenAttrs, app);
  const screen: HTMLElement = dialog ?? h("div", { ...screenAttrs, role: "region" }, app);
  if (placement !== "dialog") host.dataset.placement = placement; // editor.css
  shadow.append(style, screen);
  options.container.append(host);
  dialog?.showModal();
  // 中のフォーカスできない所を押しても、フォーカスが Editor の外へ抜けないようにする（"inline" で Ctrl+Z などを受け続けるため）
  screen.tabIndex = -1;
  /**
   * 隠して開いているか（mountPreview の edit()。CORE_DESIGN.md 13.3.3）。見せているプレビューが初めて描けるか、版が違うと
   * 分かるか、SHOW_TIMEOUT たったら見せる。隠している間は、フォーカスも移さない（隠している要素にはフォーカスが移らない）。
   * "overlay" も、プレビューが描けてスクロール位置を合わせるまで隠す（それまでは下のページが見えている。13.4.2）
   */
  let hiddenUntilShown = internals.onShown !== undefined || placedOverlay;
  if (hiddenUntilShown) {
    screen.toggleAttribute("data-hidden", true); // editor.css
    screen.inert = true;
  } else focusScreen();
  const showTimer = hiddenUntilShown ? window.setTimeout(showHidden, SHOW_TIMEOUT) : 0;
  /** 隠して開いた Editor を見せ、onShown を呼んでから（置いた側が、重ねた要素の inert を外せるように）フォーカスを移す */
  function showHidden(): void {
    if (!hiddenUntilShown || destroyed) return;
    hiddenUntilShown = false;
    clearTimeout(showTimer);
    screen.removeAttribute("data-hidden");
    screen.inert = false;
    internals.onShown?.();
    focusScreen();
  }
  /** 見せているプレビューが描けた・描けなかった（理由をツールバーで読めるように）・版が違うと分かったとき */
  function notifyShown(frame: PreviewFrame): void {
    if (frame === previews.active) showHidden();
  }
  /**
   * Editor にフォーカスを移す。"inline" では、開くまでの間（Root を読む間・プレビューが描けるまで）に管理画面のほかの欄へ
   * 移していたら、そのままにする（打っている途中の入力と、その欄での Ctrl+Z を奪わない）
   */
  function focusScreen(): void {
    const active = deepActiveElement();
    if (placedInline && active !== null && active !== document.body && active !== opener) return;
    screen.focus({ preventScroll: placement !== "dialog" });
  }

  /**
   * プレビューの iframe（読み込み・版の検査・倍率の枠・見え方。frames.ts）。メッセージなどの listener を付けるので、
   * 編集画面を開けてから作る（開けずに例外を投げたときに、listener を残さない）
   */
  const previews = createPreviewFrames(frames, {
    frameBox,
    stage,
    page,
    hostName: "編集画面",
    onMessage: onPreviewMessage,
    onMismatch: (frame) => {
      updateToolbar();
      notifyShown(frame); // 描けないことは、見せたツールバーで知らせる
    },
    onZoom: (frame) => {
      if (frame === previews.active) updateZoom();
    },
  });
  previews.activate(firstFrame);
  void previews.load(firstFrame, firstSource);
  updateFrames();

  /**
   * "overlay" で、ページとスクロール位置を合わせるプレビュー（CORE_DESIGN.md 13.4.3）。初めに見せるもので、幅を決めていないもの
   * （幅の違うプレビューの位置は、ページの位置と対応しない）。読み込んだら今のページの位置へスクロールさせ、閉じたら、その最後の位置へ
   * ページをスクロールさせる
   */
  const scrollFrame = placedOverlay && firstFrame.entry.width === undefined ? firstFrame : null;
  if (scrollFrame) scrollFrame.scroll = { x: scrollX, y: scrollY };

  // 画面全体を覆うときは、編集中に下のページをスクロールさせない（"inline" では管理画面のまま）
  const root = document.documentElement;
  const previousOverflow = root.style.overflow;
  const previousGutter = root.style.getPropertyValue("scrollbar-gutter");
  // "overlay" では、ページのスクロールバーの幅を残す（消えると、重ねたプレビューを見せるまでの間に、下のページが横にずれる）
  if (placedOverlay && innerWidth > root.clientWidth) root.style.setProperty("scrollbar-gutter", "stable");
  if (!placedInline) root.style.overflow = "hidden";

  // ───────────── プレビューとのやり取り ─────────────

  /** 見せているプレビューに合わせて、切り替えのボタンを変える */
  function updateFrames(): void {
    frames.forEach((frame, i) => previewSwitch.children[i]?.setAttribute("aria-pressed", String(frame === previews.active)));
  }

  /**
   * プレビューを切り替える。編集の状態（Session・選択・ブロックを入れる場所）は変えず、見せる iframe だけを替える。
   * 隠したプレビューには描画を送らず、見せるときに今の木を送る
   */
  async function showPreview(next: PreviewFrame): Promise<void> {
    if (next === previews.active || destroyed) return;
    // 隠すプレビューのその場の編集を終えさせ、それまでの編集を取り消しの 1 回にまとめる
    previews.send({ protocol: PROTOCOL, type: "suspend" });
    session.sealHistory();
    const previous = previews.active;
    // 見せたプレビューでは、選んでいるブロックを画面内に出す（プレビューごとにページの形が違うので、スクロールの量は写さない）
    next.reveal = true;
    activate(next);
    if (next.iframe) return;
    try {
      await previews.load(next); // 読み込めば ready が来て、描画を送る
    } catch (err) {
      console.error(err);
      setStatus(`${previewName(next)}を読み込めませんでした: ${err instanceof Error ? err.message : String(err)}`);
      if (previews.active === next && !destroyed) activate(previous);
    }
  }

  /** frame を見せる（iframe の見せ方・ボタン・ツールバーを合わせ、読み込んであれば今の木で描かせる。まだなら ready で描かせる） */
  function activate(frame: PreviewFrame): void {
    previews.activate(frame);
    updateFrames();
    updateZoom();
    updateToolbar();
    scheduleRender(); // 読み込み中なら、scheduleRender は送らずに、ready の描画に持ち越す
  }

  /**
   * 型の表示条件（Definition の when）で決まる端末の名前（core:device の in。いくつもあれば、どれにも入っているもの）。
   * 型に端末の条件が無ければ null（どの端末にも出うる）
   */
  function typeDevices(def: Definition | undefined): string[] | null {
    let names: string[] | null = null;
    for (const condition of def?.when ?? []) {
      if (condition.kind !== DEVICE_CONDITION.kind || !isValidCondition(condition)) continue;
      const list = condition.in as string[];
      names = names === null ? [...list] : names.filter((name) => list.includes(name));
    }
    return names;
  }

  /** 端末の名前から、devices の端末を引く */
  function deviceOf(name: string | undefined): DeviceOption | undefined {
    return devices.find((d) => d.value === name);
  }

  /** パレットの「表示する端末を絞る」でチェックしている端末（devices の順） */
  function chosenDevices(): DeviceOption[] {
    return deviceInputs.flatMap(({ device, input }) => (input.checked ? [device] : []));
  }

  /**
   * 「表示する端末を絞る」の表示を、チェックに合わせる。最後の 1 つは外せなくする。欄を閉じていて、すべてはチェックしていなければ、
   * 見出しの下に絞っている端末を並べる（閉じていても、絞っていることが分かるように）
   */
  function updateOnlyDevice(): void {
    const chosen = chosenDevices();
    for (const { input } of deviceInputs) {
      input.disabled = input.checked && chosen.length === 1;
      input.title = input.disabled ? "どれか 1 つは選んでおく必要があるため、外せません" : "";
    }
    const narrowed = chosen.length < devices.length;
    onlyDeviceChosen.hidden = onlyDevice.open || !narrowed;
    onlyDeviceChosen.textContent = narrowed ? `${chosen.map((d) => d.label).join("・")}のみ` : "";
  }


  // ───────────── 倍率（CORE_DESIGN.md 10.7） ─────────────

  /** 見せているプレビューを、縮小・拡大の次の段にする */
  function stepZoom(direction: -1 | 1): void {
    const next = nextZoomLevel(previews.active.scale, direction);
    if (next !== null) previews.setZoom(previews.active, next);
  }

  /** ツールバーの倍率の表示を、見せているプレビューに合わせる */
  function updateZoom(): void {
    zoomValue.textContent = `${zoomPercent(previews.active.scale)}%`;
    zoomOutButton.disabled = nextZoomLevel(previews.active.scale, -1) === null;
    zoomInButton.disabled = nextZoomLevel(previews.active.scale, 1) === null;
    fitToggle.setAttribute("aria-pressed", String(previews.active.zoom === "fit"));
  }

  let renderFrame = 0;
  /** 次に送る描画に入る変更が、すべてプレビューからのものか */
  let renderEcho = true;
  /**
   * 次に送る描画が、↑↓ での並べ替えを含むか。プレビューに動かして見せてもらい、移った先を画面内に出してもらう
   * （選択の通知で頼むと、プレビューは描き直す前の位置で判断してしまう）
   */
  let renderMoved = false;
  /** 次に送る描画で、プレビューに開いて見せてもらう Node（元に戻す・やり直すで変わったもの。閉じたタブの中でも見えるように） */
  let renderShow = new Set<NodeId>();
  function scheduleRender(echo = false): void {
    renderEcho &&= echo;
    cancelAnimationFrame(renderFrame);
    renderFrame = requestAnimationFrame(() => {
      const frame = previews.active;
      // 読み込み中のプレビューには送らない。送れない描画の印（開いて見せる Node・並べ替え）は捨てずに、読み込めたとき
      // （ready で描かせる）の描画に持ち越す
      if (!frame.ready) return;
      const tree = resolve(session.root, resolveOptions);
      const sendAssets = assets !== null && assets.version !== frame.sentAssets;
      previews.send({
        protocol: PROTOCOL,
        type: "render",
        tree,
        selected: selectedId,
        labels,
        inline,
        templateTypes,
        inertTypes,
        capabilities: options.allowedCapabilities ? [...options.allowedCapabilities] : undefined,
        blockSlots: slotLimits,
        moves: movesOf(selectedId),
        insertion,
        echo: renderEcho,
        animate: renderMoved,
        reveal: renderMoved || frame.reveal,
        show: renderShow.size > 0 ? [...renderShow] : undefined,
        assets: sendAssets ? assets.files() : undefined,
        context: frame.entry.context,
        rootClass: frame.entry.rootClass.length > 0 ? frame.entry.rootClass : undefined,
        // Resolve では評価しない（木にはすべて残す）。プレビューの文脈で満たさないブロックを、行に畳ませる
        collapsed: collapseUnshown && frame.entry.context ? collapsedNotes(tree, frame.entry.context, collapseOptions) : undefined,
        // 読み込んで最初の描画で、ページと同じ位置へスクロールさせる（"overlay"。プレビューはその後の位置を scroll で知らせる）
        scroll: frame.sendScroll && frame.scroll ? frame.scroll : undefined,
      });
      frame.sendScroll = false;
      renderEcho = true;
      renderMoved = false;
      renderShow = new Set();
      if (sendAssets) frame.sentAssets = assets.version;
      frame.reveal = false;
    });
  }

  /** プレビューからのメッセージ（版の検査と、読み込みの状態・見え方は frames.ts が済ませてある） */
  function onPreviewMessage(frame: PreviewFrame, message: FromPreview): void {
    // 見せていないプレビューからは、読み込みの知らせ・その場の編集（隠す前に打った値と、編集の区切り）・エラーだけを受ける
    if (frame !== previews.active && !FROM_HIDDEN_PREVIEW.has(message.type)) return;
    switch (message.type) {
      case "ready": // iframe を読み込み直したとき（HMR の全体再読み込みなど）にも来る
        frame.sentAssets = -1;
        // スクロール位置を合わせるプレビューなら、次の描画で最後の位置へスクロールさせる（読み込み直しても位置を保つ）
        frame.sendScroll = frame.scroll !== null;
        // 隠しているプレビューには、見せるときに送る
        if (frame === previews.active) {
          updateToolbar();
          scheduleRender();
        }
        break;
      case "select":
        select(message.key);
        break;
      case "selectInsertion":
        selectInsertion(message.insertion);
        break;
      case "command":
        runCommand(message.command);
        break;
      case "setProp":
        setInlineProp(message.id, message.prop, message.value);
        break;
      case "editing":
        // その場での編集 1 回を、undo の履歴の 1 つにまとめる
        session.sealHistory();
        break;
      case "error":
        setStatus(`${previewName(frame)}の描画に失敗しました: ${message.message}`);
        notifyShown(frame);
        break;
      case "rendered":
        notifyShown(frame);
        break;
      case "scroll":
        if (frame === scrollFrame) frame.scroll = { x: message.x, y: message.y };
        break;
    }
  }

  // ───────────── 操作 ─────────────

  function select(id: NodeId | null, reveal = false): void {
    selectedId = id !== null && session.get(id) ? id : null;
    insertion = null;
    renderInspector();
    sendSelection(reveal);
  }

  /** ブロックを入れる場所（ブロックの間）を選ぶ。ブロックの選択は外れる */
  function selectInsertion(point: InsertionPoint): void {
    if (!insertionExists(point)) return;
    selectedId = null;
    insertion = point;
    renderInspector();
    sendSelection(false);
  }

  function sendSelection(reveal: boolean): void {
    previews.send({ protocol: PROTOCOL, type: "select", key: selectedId, reveal, moves: movesOf(selectedId), insertion });
  }

  /**
   * ブロックを、表示している兄弟の前・後ろへ動かせるか。動かせない Node（ルート・グリッドのマス・
   * 動かせないテンプレート固有ブロック（movable: false）とそれを含むブロック）は null
   */
  function movesOf(id: NodeId | null): BlockMoves {
    if (id === null || isFillChild(id) || session.canMove(id) !== null) return null;
    const visible = visibleSiblings(id);
    if (!visible || visible.index < 0) return null;
    return { up: visible.index > 0, down: visible.index < visible.siblings.length - 1 };
  }

  function report(result: { ok: true } | { ok: false; error: string }): boolean {
    if (!result.ok) setStatus(result.error);
    return result.ok;
  }

  /** ブロックを追加して選ぶ。追加できたら true */
  function addBlock(type: TypeName): boolean {
    if (confirming) return false;
    const target = insertion ? insertionTarget(insertion, type) : findInsertionPoint(type);
    if (typeof target === "string") {
      setStatus(target);
      return false;
    }
    const node = registry.createNode(type);
    // 「表示する端末を絞る」で絞っていれば（すべてはチェックしていなければ）、その端末の条件を付けて足す
    // （1 つの変更なので、取り消しも 1 回で済む）。すべてなら条件を付けない（後から devices に足した端末にも出る）
    const all = chosenDevices();
    const chosen = all.length < devices.length ? all : [];
    // 型の表示条件で、その型が出ない端末は外す。どれも出ない端末なら付けない（付けると、どの端末にも出ないブロックになる）
    const allowed = typeDevices(registry.get(type));
    const shown = allowed === null ? chosen : chosen.filter((d) => allowed.includes(d.value));
    const skipped = chosen.length > 0 && shown.length === 0;
    const names = shown.map((d) => d.label).join("・");
    if (shown.length > 0) node.when = [{ kind: DEVICE_CONDITION.kind, in: shown.map((d) => d.value) }];
    const ok = report(
      session.apply({
        ops: [{ op: "insert", ...target, node }],
        meta: { label: shown.length > 0 ? `${labels[type]}を追加（${withParticle(names, "だけ")}）` : `${labels[type]}を追加` },
      }),
    );
    if (ok) select(node.id, true);
    if (ok && skipped) {
      const chosenNames = chosen.map((d) => d.label).join("・");
      setStatus(`${labels[type]}は、型の表示条件で${withParticle(chosenNames, "には出ない")}ため、端末の条件を付けずに足しました`);
    }
    return ok;
  }

  /**
   * 置き場所を探す。見つからなければ理由を返す。次の順に探す:
   * 1. 選択中の Node が空の入れ物（中身の無いディスクロージャーなど）なら、その中
   * 2. 選択中のブロックの後ろ
   * 3. 選択中の Node の中の、空きのある置き場所（空いたマスなど）
   * 4. 祖先のブロックの後ろ（近い順。マスの中のブロックを選んでいたら、そのグリッドの後ろ）
   * 5. ルートの末尾
   */
  function findInsertionPoint(type: TypeName): InsertionPoint | string {
    const selected = selectedId !== null ? session.get(selectedId) : undefined;
    if (selected) {
      const inside = insideTarget(selected, type);
      if (inside !== null && blocksSlots(selected).some(({ children }) => children.length === 0)) return inside;
      const after = afterTarget(selected.id, type);
      if (after) return after;
      if (inside !== null) return inside;
      for (const ancestor of session.ancestors(selected.id)) {
        const target = afterTarget(ancestor.id, type);
        if (target) return target;
      }
    }
    return insideTarget(session.root, type) ?? `${labels[type] ?? type} を置ける場所がありません`;
  }

  /** 選んだ、ブロックを入れる場所。置けなければ理由を返す */
  function insertionTarget(point: InsertionPoint, type: TypeName): InsertionPoint | string {
    if (!insertionExists(point)) return "選んだ場所が無くなりました。もう一度ブロックの間を選んでください";
    return session.canInsert(point.parent, point.slot, type)?.message ?? point;
  }

  /** ブロックを入れる場所が今もあるか（元に戻すなどで、親や基準のブロックが消えていないか） */
  function insertionExists(point: InsertionPoint): boolean {
    const parent = session.get(point.parent);
    if (!parent || !isBlocksSlot(parent.type, point.slot)) return false;
    return point.after === null || (parent.slots?.[point.slot] ?? []).some((n) => n.id === point.after);
  }

  /** type の slot が、利用者がブロックを足す（blocks の）Slot か。マスなどを置く parts の Slot には足さない */
  function isBlocksSlot(type: TypeName, slot: string): boolean {
    // in では "constructor" など Object の性質も当たる。プレビューから来た slot の名前をそのまま調べるので、自分の性質だけを見る
    return Object.hasOwn(slotLimits[type] ?? {}, slot);
  }

  /** id のブロックの後ろ。置けなければ（マスなどの Part の後ろ・埋まった Slot も）null */
  function afterTarget(id: NodeId, type: TypeName): InsertionPoint | null {
    const loc = blocksLocation(id);
    if (!loc || session.canInsert(loc.parent, loc.slot, type) !== null) return null;
    return { parent: loc.parent, slot: loc.slot, after: id };
  }

  /** id の Node が、ブロックを置く（blocks の）Slot にあれば、その位置。ルート・マスなどの Part は null */
  function blocksLocation(id: NodeId): NodeLocation | null {
    const loc = session.locate(id);
    const parent = loc && session.get(loc.parent);
    return parent && isBlocksSlot(parent.type, loc.slot) ? loc : null;
  }

  /**
   * node の中の、置ける blocks の Slot の末尾。空きがあり型も合うのに入れ子の制限で置けない
   * （グリッドの中のグリッドの中のグリッドなど）なら、ほかの場所に黙って置かずに理由を返す
   */
  function insideTarget(node: TjNode, type: TypeName): InsertionPoint | string | null {
    for (const { slot, children } of blocksSlots(node)) {
      const refusal = session.canInsert(node.id, slot, type);
      if (refusal === null) return { parent: node.id, slot, after: children.at(-1)?.id ?? null };
      if (refusal.code === "nesting") return refusal.message;
    }
    return null;
  }

  /** node の blocks の Slot と、そこにある子 */
  function blocksSlots(node: TjNode): { slot: string; spec: SlotSpec; children: readonly TjNode[] }[] {
    const def = registry.get(node.type);
    return Object.entries(def?.slots ?? {}).flatMap(([slot, spec]) =>
      spec.kind === "blocks" ? [{ slot, spec, children: node.slots?.[slot] ?? [] }] : [],
    );
  }

  /**
   * id の Node が、親の props で数の決まる子（グリッドのマスなど、fill の子）か。
   * 利用者は削除・並べ替えしない（親の props に合わせて Session.planProps が足し引きする）
   */
  function isFillChild(id: NodeId): boolean {
    const loc = session.locate(id);
    return loc !== null && registry.get(session.get(loc.parent)!.type)?.slots[loc.slot]?.fill !== undefined;
  }

  /** 同じ Slot の、プレビューに表示している兄弟と、その中での位置 */
  function visibleSiblings(id: NodeId): { loc: NodeLocation; siblings: TjNode[]; index: number } | null {
    const loc = session.locate(id);
    if (!loc) return null;
    const siblings = loc.siblings.filter((n) => isShown(n, resolveOptions));
    return { loc, siblings, index: siblings.findIndex((n) => n.id === id) };
  }

  /**
   * 表示している兄弟の 1 つ前・後ろへ移す。表示していない Node（ほかのテンプレートのテンプレート固有ブロック）は
   * 数えないので、↑↓ の 1 回で必ず見た目の位置が 1 つ変わる
   */
  function moveBy(id: NodeId, delta: -1 | 1): void {
    if (isFillChild(id)) return; // マスなどは並べ替えない（movesOf と同じ。プレビューのキーからも来る）
    const visible = visibleSiblings(id);
    if (!visible || visible.index < 0) return;
    const { loc } = visible;
    const target = visible.siblings[visible.index + delta];
    if (!target) return;
    let after: NodeId | null;
    if (delta < 0) {
      // target のすぐ前に入れる
      const at = loc.siblings.indexOf(target);
      after = at > 0 ? loc.siblings[at - 1]!.id : null;
    } else {
      after = target.id; // target のすぐ後ろに入れる
    }
    renderMoved = true; // この変更で描き直すときに、動かして見せ、移った先を画面内に出す
    if (!report(session.apply({ ops: [{ op: "move", id, parent: loc.parent, slot: loc.slot, after }] }))) {
      renderMoved = false;
    }
  }

  function removeNode(id: NodeId): void {
    const visible = visibleSiblings(id);
    if (!visible) return; // ルートは消さない
    if (isFillChild(id)) {
      // マスは、親の props（列・行の数）に合わせて増減する
      setStatus(`${labels[session.get(id)!.type] ?? "この部分"}は削除できません`);
      return;
    }
    const next = visible.siblings[visible.index + 1]?.id ?? visible.siblings[visible.index - 1]?.id ?? null;
    if (report(session.apply({ ops: [{ op: "remove", id }], meta: { label: "削除" } }))) select(next);
  }

  /**
   * props を 1 つ変える。入力中の 1 文字ずつを、出どころと props ごとに undo の 1 つにまとめる。
   * 子の数が props で決まる Node（グリッドの列・行の数など）は、子の足し引きも一緒に行う
   */
  function setProp(id: NodeId, key: string, value: Json, from: "inspector" | "preview" = "inspector"): void {
    const plan = session.planProps(id, { [key]: value });
    if (plan.ops.length > 1 || plan.confirm !== undefined) {
      void reshape(id, key, value, plan);
      return;
    }
    // ほかの入力欄の出し分け（visibleWhen）が変わったときだけ、インスペクタを作り直す
    // （スライダーを動かしている間・文字を打っている間に、入力欄を差し替えないように）
    const shown = from === "inspector" && selectedId === id ? shownProps(id) : null;
    applyFrom(from, { ops: plan.ops, meta: { merge: `${from}:${id}:${key}` } });
    if (shown !== null && shownProps(id) !== shown) renderInspector(key);
  }

  /** インスペクタに入力欄を出す props か（hidden でなく、visibleWhen を満たすもの） */
  function inInspector(def: Definition, key: string, props: TjNode["props"]): boolean {
    return !def.props[key]!.hidden && isPropVisible(def, key, props);
  }

  /** インスペクタに入力欄を出す props のキー（visibleWhen を満たすもの）をつないだ文字列 */
  function shownProps(id: NodeId): string {
    const node = session.get(id);
    const def = node && registry.get(node.type);
    return def ? Object.keys(def.props).filter((key) => inInspector(def, key, node.props)).join() : "";
  }

  /**
   * 子の足し引きや、ほかの props の写し替え（Definition の adjust）を伴う props の変更。
   * 消える子に中身があるか、adjust が確かめる文言を返したら、確かめてから適用する。やめたら、インスペクタを今の値に戻す
   */
  async function reshape(id: NodeId, key: string, value: Json, plan: PropsPlan): Promise<void> {
    const lost = plan.dropped.reduce((n, child) => n + blockCount(child), 0);
    // 消える子（グリッドのマスなど）の名前は、その型の表示名
    const part = labels[plan.dropped[0]?.type ?? ""] ?? "部分";
    // 中身が空でも、設定を変えてある子（タブの文字を入れたパネルなど）が消えるなら確かめる
    const edited = plan.dropped.map(editedProps).filter((labels) => labels.length > 0);
    const editedLabels = [...new Set(edited.flat())].join("・");
    const warning =
      (lost > 0 ? `消える${part}に入っている ${lost} 個のブロックが、中身ごと消えます。` : "") +
      (edited.length > 0 ? `消える${part}のうち ${edited.length} 個は、${editedLabels}を変えてあります。` : "") +
      (plan.confirm ?? "");
    if (warning) {
      const ok = await ask({
        title: lost > 0 ? "ブロックが消えます" : "内容が消えます",
        message: `${warning}（「元に戻す」で戻せます）`,
        confirmLabel: "消して変える",
        cancelLabel: "やめる",
        danger: true,
        parent: shadow,
      });
      if (!ok) {
        if (selectedId === id) renderInspector(key);
        return;
      }
      // 確かめている間に変わっていてもよいよう、作り直す
      plan = session.planProps(id, { [key]: value });
    }
    session.sealHistory();
    const label = `${registry.get(session.get(id)?.type ?? "")?.props[key]?.label ?? key}を変更`;
    // 作り直しは下で 1 回だけ行う（入力欄にフォーカスを戻すため）
    applyFrom("inspector", { ops: plan.ops, meta: { label } });
    if (selectedId === id) renderInspector(key);
  }

  /** 変更を、出どころ（インスペクタ・プレビュー）の印を付けて適用する。印を見て、変更の通知でインスペクタを作り直さない */
  function applyFrom(from: "inspector" | "preview", tx: Transaction): void {
    changeFrom = from;
    try {
      report(session.apply(tx));
    } finally {
      changeFrom = null;
    }
  }

  /** node の props のうち、既定から変えてあるものの表示名（インスペクタに出さない props は除く） */
  function editedProps(node: TjNode): string[] {
    const def = registry.get(node.type);
    if (!def) return [];
    return Object.entries(def.props).flatMap(([key, spec]) => {
      const value = node.props[key];
      return inInspector(def, key, node.props) && value !== undefined && JSON.stringify(value) !== JSON.stringify(spec.default)
        ? [spec.label]
        : [];
    });
  }

  /** node の blocks の Slot にあるブロックの数（中のブロックの中は数えない） */
  function blockCount(node: TjNode): number {
    return blocksSlots(node).reduce((n, { children }) => n + children.length, 0);
  }

  /** プレビューでのその場の編集を反映する。iframe からの値なので、その場で編集できる props かを確かめる */
  function setInlineProp(id: NodeId, key: string, value: unknown): void {
    const node = session.get(id);
    if (!node || typeof value !== "string" || inline[node.type]?.[key] === undefined) return;
    setProp(id, key, value, "preview");
  }

  function runCommand(command: PreviewCommand): void {
    if (command === "undo") session.undo();
    else if (command === "redo") session.redo();
    else if (selectedId === null) return;
    else if (command === "delete") removeNode(selectedId);
    else moveBy(selectedId, command === "moveUp" ? -1 : 1);
  }

  /** 保存している間（画像のアップロード中を含む）。二重の保存と、閉じることを止める */
  let saving = false;
  /** 保存している途中の save() の結果。handle の save() が、終わるのを待ってから確かめ直すのに使う */
  let saveInFlight: Promise<boolean> | null = null;

  /** 保存する（「保存」のボタン・Ctrl+S・閉じるときの確認）。保存している途中なら何もせずに false */
  function save(): Promise<boolean> {
    if (saving) return Promise.resolve(false);
    const run = saveNow();
    saveInFlight = run;
    const settle = (): void => {
      if (saveInFlight === run) saveInFlight = null;
    };
    run.then(settle, settle);
    return run;
  }

  /**
   * 呼び出し元からの保存（EditorHandle の save。CORE_DESIGN.md 13.3.1）。管理画面の「保存する」が、送る前に呼ぶ。
   * 保存している途中なら終わるのを待ち、変更が残っていれば保存する。変更が無ければ保存せずに true。閉じた後は何もせずに true
   * （保存していない変更は、閉じるときに破棄を選んだもの）
   */
  async function saveFromCaller(): Promise<boolean> {
    while (saveInFlight) await saveInFlight;
    if (destroyed || !session.dirty) return true;
    return save();
  }

  async function saveNow(): Promise<boolean> {
    session.sealHistory();
    const snap = session.snapshot();
    const version = session.version;
    saving = true;
    updateToolbar();
    try {
      try {
        // 先に画像を置く（ページの内容だけが保存されて、画像の無い URL を指すことのないように）
        await assets?.publish(snap);
      } catch (err) {
        console.error(err);
        setStatus(text.assetsFailed(err instanceof Error ? err.message : String(err)));
        return false;
      }
      let result: Awaited<ReturnType<StorageAdapter["save"]>>;
      try {
        result = await storage.save(snap, snap.revision);
      } catch (err) {
        // 通信の失敗・ログインが切れたなど。内容は保存していないものとして残る（もう一度保存できる）
        console.error(err);
        setStatus(text.saveFailed(err instanceof Error ? err.message : String(err)));
        return false;
      }
      if (!result.ok) {
        setStatus(text.conflict);
        return false;
      }
      // 保存を待つ間に変えた分は、保存していないものとして残す
      session.markSaved(result.revision, version);
      savedOnce = true;
      setStatus(text.saved);
      return true;
    } finally {
      saving = false;
      // 公開した画像の公開パスを、入力欄から公開する URL の表示に変える（途中で失敗しても、公開できた分は変える）
      for (const refresh of fieldRefreshers) refresh();
      updateToolbar();
    }
  }

  /** 確認のダイアログを出している間は、ほかの操作（キー操作・もう一度閉じる）を受け付けない */
  let confirming = false;

  /** ダイアログを出し、答えを返す。出している間は confirming にし、ダイアログが失敗しても必ず戻す */
  async function whileConfirming<T>(dialog: Promise<T>): Promise<T> {
    confirming = true;
    try {
      return await dialog;
    } finally {
      confirming = false;
    }
  }

  /** 確認のダイアログ */
  function ask(options: ConfirmDialogOptions): Promise<boolean> {
    return whileConfirming(confirmDialog(options));
  }

  /** 選択のダイアログ。Editor の中に置く（Editor を外したら一緒に消える） */
  function choose<T extends string>(title: string, message: string, choices: DialogChoice<T>[]): Promise<T | "cancel"> {
    return whileConfirming(choiceDialog({ title, message, choices, parent: shadow }));
  }

  /**
   * 閉じる。保存していない変更があれば、保存して閉じる・破棄して閉じる・編集を続けるを選ばせる（CORE_DESIGN.md 13.2.3）。
   * 最初のフォーカスは「編集を続ける」（Enter をうっかり押しても、破棄も保存もしない。保存すると、すぐ公開されるサイトがある）
   */
  async function close(): Promise<boolean> {
    if (confirming || destroyed) return false;
    if (saving) {
      setStatus(text.busy);
      return false;
    }
    if (session.dirty) {
      const choice = await choose(text.closeTitle, text.closeMessage, [
        { value: "discard", label: text.discardAndClose, variant: "danger", apart: true },
        { value: "cancel", label: text.keepEditing, autofocus: true },
        { value: "save", label: text.saveAndClose, variant: "primary" },
      ]);
      if (choice === "cancel" || destroyed) return false;
      if (choice === "save") {
        // 保存できなければ閉じない（理由はツールバーに出ている）。確かめている間に呼び出し元の保存（EditorHandle の save）が
        // 始まっていれば、終わるのを待ってから保存する。保存を待つ間に変えた分があれば、もう一度確かめる
        if (!(await saveFromCaller())) return false;
        if (session.dirty) return close();
      }
    }
    destroy();
    // "overlay" では、プレビューで見ていた位置へページをスクロールさせる（onClose でページを描き直すなら、その後の位置はサイトが直す）
    if (scrollFrame?.scroll) scrollTo(scrollFrame.scroll.x, scrollFrame.scroll.y);
    try {
      options.onClose?.({ saved: savedOnce });
    } finally {
      restoreFocus(); // onClose で、開く前の要素（無効にしていた「編集」のボタンなど）を使えるようにしてから戻す
    }
    return true;
  }

  // ───────────── 表示の更新 ─────────────

  /** 一時的な通知（保存しました・エラーなど）。消えたら未保存かどうかの表示に戻る */
  let notice: string | null = null;
  let noticeTimer = 0;
  function setStatus(text: string): void {
    notice = text;
    clearTimeout(noticeTimer);
    noticeTimer = window.setTimeout(() => {
      notice = null;
      updateToolbar();
    }, 4000);
    updateToolbar();
  }

  function updateToolbar(): void {
    undoButton.disabled = !session.canUndo;
    redoButton.disabled = !session.canRedo;
    saveButton.disabled = saving || !session.dirty;
    closeButton.disabled = saving;
    const message = notice ?? previews.active.mismatch;
    status.textContent = message ?? (session.dirty ? text.dirty : "");
    // Editor が狭いときは、保存しました・エラーなどの通知だけを出す（未保存かどうかは「保存」が押せるかで分かる）
    status.toggleAttribute("data-notice", message !== null);
  }

  /** インスペクタの入力欄（props のキーごと）。プレビューで編集した値を映すため */
  let controls = new Map<string, HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>();

  /** 保存した後に、インスペクタを作り直さずに表示を更新する入力欄（画像の公開パス） */
  let fieldRefreshers: (() => void)[] = [];

  /** インスペクタを作り直す。focusKey を渡すと、その props の入力欄にフォーカスを戻す */
  function renderInspector(focusKey?: string): void {
    inspectorBody.replaceChildren();
    controls = new Map();
    fieldRefreshers = [];
    const node = selectedId !== null ? session.get(selectedId) : undefined;
    if (insertion) {
      const parent = session.get(insertion.parent);
      const where = parent && parent !== session.root ? `${labels[parent.type] ?? parent.type}の中の` : "";
      inspectorBody.append(
        h("h2", {}, "ブロックを入れる場所"),
        h("p", { class: "hint" }, `${where}ブロックの間を選んでいます。左の「ブロックを追加」で選ぶと、ここに入ります。`),
      );
      return;
    }
    if (!node) {
      inspectorBody.append(
        h("h2", {}, "設定"),
        h(
          "p",
          { class: "hint" },
          "プレビューのブロックをクリックすると、ここで内容を編集できます。ブロックの間をクリックすると、そこにブロックを追加できます。",
        ),
      );
      return;
    }
    const def = registry.get(node.type);
    const isTemplate = def !== undefined && isFixedTemplateBlock(def);
    const kind = isTemplate ? "template" : "block";
    const crumbs = breadcrumb(node.id);
    if (crumbs) inspectorBody.append(crumbs);
    // アイコンはプレビューの選択枠の名札と同じもの（固定の SVG 文字列）
    const icon = h("span", { class: "icon" });
    icon.innerHTML = blockIcon(kind);
    const title = h("p", { class: `node-title ${kind}` }, icon, def?.editor.label ?? `不明な型（${node.type}）`);
    if (isTemplate) title.append(h("span", { class: "tag" }, "テンプレート固有"));
    inspectorBody.append(title);
    if (!def) {
      inspectorBody.append(h("p", { class: "hint" }, "この型の Definition が登録されていないため編集できません。"));
      return;
    }
    if (isTemplate) {
      inspectorBody.append(
        h(
          "p",
          { class: "hint note" },
          def.movable === false
            ? "テンプレート固有ブロックです。設定の変更はできますが、移動・追加・削除はできません。"
            : "テンプレート固有ブロックです。設定の変更と移動はできますが、追加・削除はできません。",
        ),
      );
    }
    const restricted = notAllowed(def);
    if (restricted) {
      inspectorBody.append(
        h("p", { class: "hint note" }, "この種類のブロック（任意の HTML など）を編集する権限がありません。移動と削除はできます。"),
      );
    } else {
      // 組（group）の props は、組でない props の後ろに、組ごとに見出しを付けてまとめる
      const groups = new Map<string, [string, PropSpec][]>();
      for (const [key, spec] of Object.entries(def.props)) {
        // hidden の props は出さない。数値の欄の中に描く真偽値（toggle）も、単独の欄は出さない
        if (!inInspector(def, key, node.props) || toggleKeys[def.type]?.has(key)) continue;
        if (spec.group === undefined) inspectorBody.append(field(node, key, spec));
        else groups.set(spec.group, [...(groups.get(spec.group) ?? []), [key, spec]]);
      }
      for (const [name, entries] of groups) inspectorBody.append(propGroup(node, name, entries));
    }
    // 中にブロックを置ける Node（マスなど）が空なら、追加のしかたを案内する
    for (const { spec, children } of blocksSlots(node)) {
      if (children.length > 0) continue;
      const where = spec.label ?? "中";
      inspectorBody.append(h("p", { class: "hint note" }, `${where}は空です。左の「ブロックを追加」で選ぶと、ここに入ります。`));
    }
    // 表示条件を付けられるかは Session が決める（ブロックを置く場所の Node だけ。テンプレート固有ブロックには付けない）。
    // 付けられなくても、型の表示条件（Definition の when）があれば、変えられないものとして見せる
    if (session.canSetWhen(node.id) === null && !restricted) inspectorBody.append(conditionsSection(node, def));
    else if (def?.when?.length) inspectorBody.append(conditionsDisclosure(def));
    if (focusKey !== undefined) controls.get(focusKey)?.focus();
    const moves = movesOf(node.id);
    if (moves) {
      const up = h("button", { type: "button" }, buttonIcon("up"), "上へ");
      const down = h("button", { type: "button" }, buttonIcon("down"), "下へ");
      up.disabled = !moves.up;
      down.disabled = !moves.down;
      up.addEventListener("click", () => moveBy(node.id, -1));
      down.addEventListener("click", () => moveBy(node.id, 1));
      const buttons = h("div", { class: "action-buttons" }, up, down);
      if (session.canRemove(node.id) === null) {
        const del = h("button", { type: "button", class: "danger" }, buttonIcon("delete"), "削除");
        del.addEventListener("click", () => removeNode(node.id));
        buttons.append(del);
      }
      // ブロックそのものの操作（中の文字や項目の操作と見分けるため、見出しを付ける）
      inspectorBody.append(h("section", { class: "actions" }, h("h2", {}, "ブロック操作"), buttons));
    }
  }

  /**
   * 組（group）の props の欄と、組の操作のボタン。値の無くてよい数値（optional）があれば「既定に戻す」を、
   * ルートの値を使う数値（inherit）があり、ルートの型がその props を持てば「全ブロックをこの〇〇に揃える」を付ける（ルートそのものには付けない）
   */
  function propGroup(node: TjNode, name: string, entries: [string, PropSpec][]): HTMLElement {
    const section = disclosure(`group:${name}`, name, "prop-group");
    for (const [key, spec] of entries) section.append(field(node, key, spec));
    const buttons = h("div", { class: "action-buttons" });
    const optional = entries.flatMap(([key, spec]) => (spec.kind === "number" && spec.optional ? [key] : []));
    if (optional.length > 0) {
      /** 値のある（既定でない）props */
      const overridden = (): string[] => {
        const current = session.get(node.id);
        return current ? optional.filter((key) => Object.hasOwn(current.props, key)) : [];
      };
      const reset = h("button", { type: "button" }, "既定に戻す");
      const refresh = (): void => {
        reset.disabled = overridden().length === 0;
      };
      refresh();
      // 組の入力欄で値を変えたら（入力欄の処理で適用した後に、組まで伝わる）、有効・無効を更新する
      section.addEventListener("input", refresh);
      section.addEventListener("change", refresh);
      reset.addEventListener("click", () => {
        report(session.apply({ ops: [{ op: "setProps", id: node.id, unset: overridden() }], meta: { label: `${name}を既定に戻す` } }));
      });
      buttons.append(reset);
    }
    // 共通の値を持つのはルートの props。ルートの型にその props が無ければ（ページが共通の余白を持たないなど）、揃えられない
    const rootProps = registry.get(session.root.type)?.props ?? {};
    const inherited = entries.flatMap(([key, spec]) =>
      spec.kind === "number" && spec.inherit !== undefined && Object.hasOwn(rootProps, spec.inherit) ? [{ key, spec }] : [],
    );
    if (inherited.length > 0 && node !== session.root) {
      const align = h("button", { type: "button" }, `全ブロックをこの${name}に揃える`);
      align.addEventListener("click", () => void alignAll(node, name, inherited));
      buttons.append(align);
    }
    if (buttons.childElementCount > 0) section.append(buttons);
    return section;
  }

  /**
   * node の組の値（今使っている値）を、ルートの共通の値（inherit）にし、全 Node の個別の値を消す。確かめてから 1 つの変更で行う
   */
  async function alignAll(node: TjNode, name: string, inherited: { key: string; spec: NumberProp }[]): Promise<void> {
    if (confirming) return;
    const ok = await ask({
      title: `全ブロックの${name}を揃えますか？`,
      message: `このブロックの${name}を全ブロック共通の値にし、ほかのブロックで個別に変えた${name}を消します（「元に戻す」で戻せます）。`,
      confirmLabel: "揃える",
      parent: shadow,
    });
    if (!ok) return;
    const current = session.get(node.id);
    if (!current) return;
    const set: { [key: string]: Json } = {};
    for (const { key, spec } of inherited) set[spec.inherit!] = numberValue(current, key, spec);
    const ops: Op[] = [{ op: "setProps", id: session.root.id, set }];
    // 各 Node で、揃えたルートの props を inherit で指す props の値を消す（型ごとに props の名前が違っても揃う）
    const walk = (n: TjNode): void => {
      const props = n === session.root ? {} : (registry.get(n.type)?.props ?? {});
      const unset = Object.entries(props).flatMap(([key, spec]) =>
        spec.kind === "number" && spec.inherit !== undefined && Object.hasOwn(set, spec.inherit) && Object.hasOwn(n.props, key) ? [key] : [],
      );
      if (unset.length > 0) ops.push({ op: "setProps", id: n.id, unset });
      for (const children of Object.values(n.slots ?? {})) children.forEach(walk);
    };
    walk(session.root);
    report(session.apply({ ops, meta: { label: `全ブロックの${name}を揃える` } }));
  }

  /**
   * インスペクタの、開け閉めできる欄。見出しの title を押すと開け閉めする。初めは閉じていて、
   * 開け閉めは key ごとに openSections に覚える（別のブロックを選んで作り直しても、同じ key の欄は同じ状態で出る）
   */
  function disclosure(key: string, title: string, className: string): HTMLDetailsElement {
    const section = h("details", { class: className }, h("summary", {}, h("h2", {}, title)));
    section.open = openSections.has(key);
    section.addEventListener("toggle", () => {
      if (section.open) openSections.add(key);
      else openSections.delete(key);
    });
    return section;
  }

  // ───────────── 表示条件 ─────────────

  /** 条件の値が正しいか（Session と同じ規則）。正しくない条件は Session が受け付けない */
  function isValidCondition(value: unknown): value is Condition {
    return conditionError(value, (kind) => registry.condition(kind)) === null;
  }

  /**
   * 表示条件の欄（端末・期間）。値は Node の when に入れる（props ではない）。
   * サイト独自の条件（標準でない種類）は、ここでは変えずに残す。値の崩れた条件（保存したデータが崩れたもの）は知らせ、
   * 端末・期間を変えたときに外す（Session が受け付けないため）
   */
  function conditionsSection(node: TjNode, def: Definition | undefined): HTMLElement {
    const when = conditionsOf(node.when);
    const standard = (kind: ConditionKind): Condition | undefined =>
      when.find((c): c is Condition => isValidCondition(c) && c.kind === kind.kind);
    const device = standard(DEVICE_CONDITION);
    const section = conditionsDisclosure(def);
    if (devices.length > 0 || device) section.append(deviceField(node.id, device, typeDevices(def)));
    section.append(periodField(node.id, standard(PERIOD_CONDITION)));
    const others = when.filter(
      (c): c is Condition => isValidCondition(c) && c.kind !== DEVICE_CONDITION.kind && c.kind !== PERIOD_CONDITION.kind,
    );
    if (others.length > 0) {
      const names = others.map((c) => registry.condition(c.kind)?.label ?? c.kind).join("・");
      section.append(h("p", { class: "hint note" }, `サイト独自の条件（${names}）も付いています。ここでは変えられません。`));
    }
    if (when.some((c) => !isValidCondition(c))) {
      section.append(
        h("p", { class: "hint error" }, "値の崩れた条件が付いているため、公開ページには表示されません。端末か期間を変えると外れます。"),
      );
    }
    const inEditor = hasContext
      ? "今のプレビューで満たさないブロックを、名札だけの行に畳みます（ツールバーで切り替えられます）。"
      : "条件にかかわらず表示します。";
    section.append(h("p", { class: "hint" }, `公開ページでは、条件をすべて満たすときだけ表示します。編集画面では、${inEditor}`));
    return section;
  }

  /**
   * 表示条件の欄（開け閉めは、どのブロックでも同じ状態で出る）。型で決まる表示条件（Definition の when）があれば、
   * 変えられないものとして先に書く（テンプレートで決まっている）
   */
  function conditionsDisclosure(def: Definition | undefined): HTMLDetailsElement {
    const section = disclosure("conditions", "表示条件", "prop-group conditions");
    if (def?.when?.length) {
      const notes = def.when.map((c) => conditionNote(c, collapseOptions)).join("・");
      section.append(h("p", { class: "hint note" }, `この型の表示条件: ${notes}（テンプレートで決まっていて、ここでは変えられません）`));
    }
    return section;
  }

  /**
   * 表示する端末のチェックボックス。すべて選ぶと端末の条件を外す（端末にかかわらず表示する）。
   * 選べる端末に無い名前の条件（devices を空にしたサイトの、保存した条件など）も外せるよう、外すボタンを付ける
   */
  function deviceField(id: NodeId, current: Condition | undefined, allowed: string[] | null): HTMLElement {
    // current は check に通った条件なので、in は端末の名前の配列
    const chosen = current ? (current.in as string[]) : null;
    /** 型の表示条件で決まる端末（allowed）と、選んだ端末が重ならなければ（どの端末にも出ない）、知らせる */
    const conflict = h("p", { class: "hint error" });
    const checkConflict = (names: readonly string[] | null): void => {
      conflict.textContent =
        allowed !== null && names !== null && !names.some((name) => allowed.includes(name))
          ? "この型の表示条件と合わせると、どの端末にも出ません。表示する端末を選び直してください。"
          : "";
    };
    checkConflict(chosen);
    // 保存した条件に、devices に無い名前があれば、それも選べるように出す（黙って落とさない）
    const extra = (chosen ?? []).filter((name) => !deviceOf(name)).map((name) => ({ value: name, label: name }));
    const boxes = [...devices, ...extra].map((option) => {
      const input = h("input", { type: "checkbox" });
      input.checked = chosen === null || chosen.includes(option.value);
      return { option, input };
    });
    for (const { input } of boxes) {
      input.addEventListener("change", () => {
        const checked = boxes.filter((b) => b.input.checked).map((b) => b.option.value);
        if (checked.length === 0) {
          input.checked = true;
          setStatus("表示する端末を 1 つ以上選んでください");
          return;
        }
        const all = checked.length === boxes.length;
        setCondition(id, DEVICE_CONDITION.kind, all ? null : { kind: DEVICE_CONDITION.kind, in: checked });
        checkConflict(all ? null : checked);
      });
    }
    const clear = h("button", { type: "button" }, "端末の条件を外す");
    clear.addEventListener("click", () => {
      for (const { input } of boxes) input.checked = true;
      setCondition(id, DEVICE_CONDITION.kind, null);
      checkConflict(null);
    });
    return h(
      "div",
      { class: "field" },
      h("span", {}, "表示する端末"),
      h("div", { class: "checkbox-row" }, ...boxes.map(({ option, input }) => h("label", { class: "checkbox" }, input, h("span", {}, option.label)))),
      h("p", { class: "hint" }, "すべて選ぶと、端末にかかわらず表示します。"),
      conflict,
      h("div", { class: "action-buttons" }, clear),
    );
  }

  /** 表示する期間（開始・終了の日時）。どちらも空なら期間の条件を外す */
  function periodField(id: NodeId, current: Condition | undefined): HTMLElement {
    // 年は 4 桁まで（datetime-local は 6 桁の年も受け付けるが、core:period の日時の形に合わない）
    const start = h("input", { type: "datetime-local", max: MAX_DATE_TIME });
    const end = h("input", { type: "datetime-local", max: MAX_DATE_TIME });
    // 保存した値と、それを入力欄に出した値。変えなかった側は保存した値（秒・時差）のまま残す
    const stored = { start: current?.start, end: current?.end };
    const shown = {
      start: typeof stored.start === "string" ? localDateTime(stored.start) : "",
      end: typeof stored.end === "string" ? localDateTime(stored.end) : "",
    };
    start.value = shown.start;
    end.value = shown.end;
    const error = h("p", { class: "hint error" });
    const read = (input: HTMLInputElement, key: "start" | "end"): Json | undefined =>
      input.value === shown[key] ? stored[key] : input.value ? zonedDateTime(input.value) : undefined;
    const apply = (): void => {
      error.textContent = "";
      if (start.validity.rangeOverflow || end.validity.rangeOverflow) {
        error.textContent = "日時は 9999 年 12 月 31 日までで入力してください";
        return;
      }
      const from = read(start, "start");
      const to = read(end, "end");
      if (from === undefined && to === undefined) {
        setCondition(id, PERIOD_CONDITION.kind, null);
        return;
      }
      const condition: Condition = { kind: PERIOD_CONDITION.kind };
      if (from !== undefined) condition.start = from;
      if (to !== undefined) condition.end = to;
      // 入力欄の値はどれも正しい日時なので、通らないのは開始と終了の前後が逆のときだけ
      if (PERIOD_CONDITION.check(condition) !== null) {
        error.textContent = "終了は開始より後の日時にしてください";
        return;
      }
      setCondition(id, PERIOD_CONDITION.kind, condition);
    };
    start.addEventListener("change", apply);
    end.addEventListener("change", apply);
    const clear = h("button", { type: "button" }, "期間を外す");
    clear.addEventListener("click", () => {
      start.value = "";
      end.value = "";
      apply();
    });
    return h(
      "div",
      { class: "field" },
      h("span", {}, "表示する期間"),
      h("label", { class: "period-row" }, h("span", {}, "開始"), start),
      h("label", { class: "period-row" }, h("span", {}, "終了"), end),
      error,
      h(
        "p",
        { class: "hint" },
        `空欄の側は限りがありません。開始の日時から表示し、終了の日時になったら表示しなくなります。時刻は、このブラウザの時刻帯（${timeZoneLabel()}）で入力します。`,
      ),
      h("div", { class: "action-buttons" }, clear),
    );
  }

  /**
   * Node の表示条件のうち、kind の種類のものを condition にする（null なら外す）。ほかの種類の条件はそのまま残す。
   * 値の崩れた条件は Session が受け付けないので外す（外したら、知らせを消すためにインスペクタを作り直す）
   */
  function setCondition(id: NodeId, kind: string, condition: Condition | null): void {
    const current = conditionsOf(session.get(id)?.when);
    const at = current.findIndex((c) => isCondition(c) && c.kind === kind);
    const next = current.filter((c) => isValidCondition(c) && c.kind !== kind);
    if (condition) next.splice(at < 0 ? next.length : Math.min(at, next.length), 0, condition);
    // 変わらなければ（期間の無いブロックで「期間を外す」を押したなど）、履歴に積まず、未保存にもしない
    if (JSON.stringify(next) === JSON.stringify(current)) return;
    session.sealHistory();
    // インスペクタは作り直さない（入力欄のフォーカスを保つ）。入力欄はもう新しい値を表している
    applyFrom("inspector", { ops: [{ op: "setWhen", id, when: next }], meta: { label: "表示条件を変更" } });
    if (selectedId === id && current.some((c) => !isValidCondition(c))) renderInspector();
  }

  /** 数値の props の、今使っている値。値が無ければ、ルートの共通の値（inherit）か既定 */
  function numberValue(node: TjNode, key: string, spec: NumberProp): number {
    if (Object.hasOwn(node.props, key)) return validValue(spec, node.props[key]);
    const inherited = spec.inherit !== undefined ? session.root.props[spec.inherit] : undefined;
    return typeof inherited === "number" ? inherited : spec.default;
  }

  /** 選んだ Node の祖先（ルートを除く）を並べ、押すとその祖先を選ぶ。祖先が無ければ null */
  function breadcrumb(id: NodeId): HTMLElement | null {
    const ancestors = session.ancestors(id).filter((node) => node !== session.root).reverse();
    if (ancestors.length === 0) return null;
    const nav = h("nav", { class: "breadcrumb", "aria-label": "選んだブロックの位置" });
    for (const ancestor of ancestors) {
      const button = h("button", { type: "button" }, labels[ancestor.type] ?? ancestor.type);
      button.addEventListener("click", () => select(ancestor.id, true));
      nav.append(button, h("span", { "aria-hidden": "true" }, "›"));
    }
    nav.append(h("span", { class: "current" }, labels[session.get(id)!.type] ?? session.get(id)!.type));
    return nav;
  }

  /** プレビューで編集した値を、作り直さずに（入力欄の状態を保って）インスペクタの入力欄に映す */
  function syncInspector(): void {
    const node = selectedId !== null ? session.get(selectedId) : undefined;
    if (!node) return;
    // プレビューから変わるのは、その場で編集する文字列の props だけ
    for (const [key, control] of controls) {
      const value = node.props[key];
      if (typeof value === "string" && control.value !== value) control.value = value;
    }
  }

  function field(node: TjNode, key: string, spec: PropSpec): HTMLElement {
    if (spec.kind === "image") return imageField(node, key, spec);
    if (spec.kind === "boolean") return booleanField(node, key, spec);
    if (spec.kind === "color") return colorField(node, key, spec);
    if (spec.kind === "number") return numberField(node, key, spec);
    if (spec.kind === "richText") {
      return h(
        "div",
        { class: "field" },
        h("span", {}, spec.label),
        h(
          "p",
          { class: "hint" },
          "プレビューで直接編集します。選んだブロックの文字をクリックするか Enter キーで編集を始め、Esc かほかの場所をクリックすると終わります。",
        ),
        ...specHint(spec),
      );
    }
    const value = validValue(spec, node.props[key]);
    let control: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
    if (spec.kind === "enum") {
      control = h("select", {}, ...spec.options.map((o) => h("option", { value: o.value }, o.label)));
    } else if (spec.kind === "string" && spec.multiline) {
      control = h("textarea", {});
    } else {
      // url も相対 URL を受けたいので type="url" にはしない
      control = h("input", { type: "text", ...(spec.kind === "url" ? { inputmode: "url", spellcheck: "false" } : {}) });
    }
    control.value = value;
    controls.set(key, control);
    control.addEventListener("input", () => setProp(node.id, key, control.value));
    control.addEventListener("change", () => session.sealHistory());
    const hint = spec.kind === "string" && spec.inline ? [h("p", { class: "hint" }, "プレビューで直接編集することもできます。")] : [];
    return h("label", { class: "field" }, h("span", {}, spec.label), control, ...hint, ...specHint(spec));
  }

  /** 色の入力欄。選んでいる間の色は 1 つずつ undo の履歴にまとめ、決めたら区切る */
  function colorField(node: TjNode, key: string, spec: ColorProp): HTMLElement {
    const control = h("input", { type: "color" });
    control.value = validValue(spec, node.props[key]);
    const output = h("output", {}, control.value);
    controls.set(key, control);
    control.addEventListener("input", () => {
      output.textContent = control.value;
      setProp(node.id, key, control.value);
    });
    control.addEventListener("change", () => session.sealHistory());
    return h("label", { class: "field" }, h("span", {}, spec.label), h("span", { class: "color-input" }, control, output), ...specHint(spec));
  }

  function booleanField(node: TjNode, key: string, spec: BooleanProp): HTMLElement {
    return h("div", { class: "field" }, checkbox(node, key, spec.label).label, ...specHint(spec));
  }

  /**
   * 真偽値の props（key）のチェックボックス。押すたびに undo の履歴を区切る。
   * onChange は値を変えた後に呼ぶ（数値の toggle が数値の入力欄を無効にするため）
   */
  function checkbox(
    node: TjNode,
    key: string,
    text: string,
    onChange?: (checked: boolean) => void,
  ): { label: HTMLLabelElement; input: HTMLInputElement } {
    const spec = registry.get(node.type)?.props[key];
    const input = h("input", { type: "checkbox" });
    input.checked = spec?.kind === "boolean" ? validValue(spec, node.props[key]) : false;
    controls.set(key, input);
    input.addEventListener("change", () => {
      setProp(node.id, key, input.checked);
      session.sealHistory();
      onChange?.(input.checked);
    });
    return { label: h("label", { class: "checkbox" }, input, h("span", {}, text)), input };
  }

  /** Definition に書いた入力欄の説明 */
  function specHint(spec: PropSpec): HTMLElement[] {
    return spec.hint ? [h("p", { class: "hint" }, spec.hint)] : [];
  }

  /**
   * 数値の入力欄。slider ならスライダーと今の値を出す。
   * ドラッグ中の値は 1 つずつ undo の履歴にまとめ、手を離したら区切る
   */
  function numberField(node: TjNode, key: string, spec: NumberProp): HTMLElement {
    const value = numberValue(node, key, spec);
    if (spec.select) return numberSelect(node, key, spec, value);
    const control = h("input", {
      type: spec.slider ? "range" : "number",
      min: String(spec.min),
      max: String(spec.max),
      step: String(spec.step ?? 1),
    });
    control.value = String(value);
    const unit = spec.unit ?? "";
    const output = h("output", {}, `${value}${unit}`);
    controls.set(key, control);
    // 値の無い数値（optional）は、既定（共通の値・型ごとの既定）を使っていると見出しに添える。動かしたら外す
    const label = h("span", {}, spec.label);
    if (spec.optional && typeof node.props[key] !== "number") label.append(h("span", { class: "tag-default" }, "既定"));
    control.addEventListener("input", () => {
      const next = control.valueAsNumber;
      if (!Number.isFinite(next)) return; // 数値の入力欄を空にしている途中
      const clamped = Math.min(spec.max, Math.max(spec.min, next));
      output.textContent = `${clamped}${unit}`;
      label.querySelector(".tag-default")?.remove();
      setProp(node.id, key, clamped);
    });
    control.addEventListener("change", () => {
      session.sealHistory();
      // 範囲の外の値は丸めて入れたので、入力欄にも丸めた値を映す
      const stored = session.get(node.id)?.props[key];
      if (typeof stored === "number") control.value = String(stored);
    });
    // 入力欄の行。スライダーは、今の値（幅をそろえて右詰め）を左に置いて横に並べる。数値の入力欄は単位を後ろに置く
    const row = spec.slider ? h("span", { class: "slider-row" }, output, control) : h("span", { class: "number-input" }, control, unit);
    const toggle = spec.toggle;
    if (toggle) {
      // この数値を使わない状態（チェック中）は、数値の入力欄だけを無効にし、値の代わりに toggle.text を出す
      const show = (off: boolean): void => {
        control.disabled = off;
        output.textContent = off ? toggle.text : `${control.value}${unit}`;
      };
      const box = checkbox(node, toggle.prop, toggle.label, show);
      show(box.input.checked);
      // 見出し・チェックボックス・入力欄の行の順に縦に並べる（チェックボックスの label を外側の label に入れ子にしない）
      control.setAttribute("aria-label", spec.label);
      if (!spec.slider) label.append(" ", output);
      return h("div", { class: "field" }, label, box.label, row, ...specHint(spec));
    }
    return h("label", { class: "field" }, label, row, ...specHint(spec));
  }

  /** 数値の選択肢（min〜max を step 刻み）。選び直すたびに undo の履歴を区切る */
  function numberSelect(node: TjNode, key: string, spec: NumberProp, value: number): HTMLElement {
    const step = spec.step ?? 1;
    const unit = spec.unit ?? "";
    const options: HTMLOptionElement[] = [];
    // 刻みが小数でも誤差をためないよう、何個目かから値を求める（小数第 10 位で丸める）
    const count = Math.floor((spec.max - spec.min) / step + 1e-9);
    for (let i = 0; i <= count; i++) {
      const n = Number((spec.min + i * step).toFixed(10));
      options.push(h("option", { value: String(n) }, `${n}${unit}`));
    }
    const control = h("select", {}, ...options);
    control.value = String(value);
    controls.set(key, control);
    control.addEventListener("change", () => {
      setProp(node.id, key, Number(control.value));
      session.sealHistory();
    });
    return h("label", { class: "field" }, h("span", {}, spec.label), control, ...specHint(spec));
  }

  /** 画像の入力欄。選んだファイルはメモリに置き、値には仮の URL を入れる（保存するときに公開する URL に置き換わる） */
  function imageField(node: TjNode, key: string, spec: ImageProp): HTMLElement {
    const accept = spec.accept ?? DEFAULT_IMAGE_ACCEPT;
    const thumb = h("div", { class: "image-thumb" });
    const input = h("input", { type: "file", accept, hidden: "" });
    const choose = h("button", { type: "button" }, "画像を選ぶ…");
    const clear = h("button", { type: "button" }, "外す");
    const path = h("div", { class: "image-path" });
    let shown = "";
    const show = (url: string): void => {
      shown = url;
      thumb.replaceChildren(url ? h("img", { src: url, alt: "" }) : h("span", {}, "画像がありません"));
      clear.disabled = !url;
      path.replaceChildren(...imagePath(url));
    };
    fieldRefreshers.push(() => path.replaceChildren(...imagePath(shown)));
    const set = (url: string): void => {
      setProp(node.id, key, url);
      session.sealHistory(); // 選び直しを 1 回ずつ取り消せるように
      show(url);
    };
    const pick = (file: File | undefined): void => {
      if (!file || !assets) return;
      if (!matchesAccept(file, accept)) {
        setStatus(`この種類のファイルは選べません: ${file.name}`);
        return;
      }
      set(assets.add(file));
    };
    show(validValue(spec, node.props[key]));
    choose.addEventListener("click", () => input.click());
    clear.addEventListener("click", () => set(""));
    input.addEventListener("change", () => {
      pick(input.files?.[0]);
      input.value = ""; // 同じファイルをもう一度選んでも change が来るように
    });
    // サムネイルにファイルを落としても選べる
    thumb.addEventListener("dragover", (e) => {
      if (!assets) return;
      e.preventDefault();
      thumb.classList.add("dragover");
    });
    thumb.addEventListener("dragleave", () => thumb.classList.remove("dragover"));
    thumb.addEventListener("drop", (e) => {
      e.preventDefault();
      thumb.classList.remove("dragover");
      pick(e.dataTransfer?.files[0]);
    });
    const hints: HTMLElement[] = [];
    if (!assets) {
      choose.disabled = true;
      hints.push(h("p", { class: "hint" }, "画像の保存先（mountEditor の assets）が指定されていないため、画像を選べません。"));
    }
    return h(
      "div",
      { class: "field" },
      h("span", {}, spec.label),
      thumb,
      h("div", { class: "image-actions" }, choose, clear),
      path,
      input,
      ...hints,
      ...specHint(spec),
    );
  }

  /**
   * 画像の公開パスの欄。まだ公開していない画像で、公開パスを指定できる方式なら入力欄を、
   * 公開した（保存した）画像なら公開する URL を出す
   */
  function imagePath(url: string): HTMLElement[] {
    if (!url || !assets) return [];
    const info = assets.info(url);
    if (!info) return [h("p", { class: "hint url" }, url)]; // 保存済みの画像（値が公開する URL）
    if (info.published) return [h("p", { class: "hint url" }, info.published)];
    if (assets.naming === "auto") {
      return [h("p", { class: "hint" }, "公開する URL は、保存するときに中身から自動で決まります。")];
    }
    const input = h("input", {
      type: "text",
      spellcheck: "false",
      placeholder: assets.naming === "either" ? "空欄なら自動で決まります" : "例: news/photo.jpg",
    });
    input.value = info.path;
    const error = h("p", { class: "hint error" });
    const check = (): void => {
      error.textContent = assets.checkPath(input.value) ?? "";
    };
    input.addEventListener("input", () => {
      assets.setPath(url, input.value);
      check();
    });
    check();
    return [
      h(
        "label",
        { class: "field" },
        h("span", {}, "公開パス"),
        h("span", { class: "path-input" }, h("span", { class: "base" }, assets.baseUrl), input),
      ),
      error,
      h("p", { class: "hint" }, "拡張子を省くと、ファイルの種類から付けます。公開パスは保存した後は変えられません。"),
    ];
  }

  // ───────────── イベント ─────────────

  const unsubscribe = session.subscribe(({ changed, cause }) => {
    // 元に戻す・やり直すは選択を変えないので、変わった Node をプレビューに開いてもらう（閉じたタブの中の変更も見えるように）
    if (cause !== "apply") for (const id of changed) renderShow.add(id);
    scheduleRender(changeFrom === "preview");
    updateToolbar();
    // undo などで選択中の Node・ブロックを入れる場所が消えていたら選択を外す
    if ((selectedId !== null && !session.get(selectedId)) || (insertion && !insertionExists(insertion))) select(null);
    else if (changeFrom === null) renderInspector();
    else if (changeFrom === "preview") syncInspector();
  });

  function onKeyDown(e: KeyboardEvent): void {
    if (confirming) return; // 確認のダイアログに任せる（Esc で閉じる・Enter でボタンを押す）
    const target = e.composedPath()[0];
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) {
      return; // 入力欄の中ではブラウザ本来の取り消しを使う
    }
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (mod && key === "z") {
      e.preventDefault();
      runCommand(e.shiftKey ? "redo" : "undo");
    } else if (mod && key === "y") {
      e.preventDefault();
      runCommand("redo");
    } else if (mod && key === "s") {
      e.preventDefault();
      void save();
    }
  }

  function onBeforeUnload(e: BeforeUnloadEvent): void {
    if (session.dirty) e.preventDefault();
  }

  /** Esc などの閉じる要求。ドロワーを開いていたら、まずドロワーを閉じる。開いていなければ「閉じる」と同じ（未保存なら確認する） */
  function requestClose(): void {
    if (openDrawers.size > 0) closeDrawers();
    else void close();
  }
  // dialog の既定（そのまま閉じる）は止める。"inline" では、Esc はドロワーを閉じるだけで、Editor は閉じない
  // （枠の中の UI が Esc 1 つで自分ごと閉じに行くのは思いがけないため。CORE_DESIGN.md 13.3.2）
  screen.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || confirming || (placedInline && openDrawers.size === 0)) return;
    e.preventDefault();
    requestClose();
  });

  // ───────────── Editor が狭いときのドロワー ─────────────

  /**
   * プレビューの上に開くパネル。Editor の幅が、パレットは 960px 以下、インスペクタは 640px 以下でドロワーになる（editor.css）。
   * 広いときは data-drawer が付いていても見た目は変わらない。"overlay" では、幅によらずどちらもドロワー（CORE_DESIGN.md 13.4.2）。
   * label は閉じているときの取っ手の文字、arrow は "overlay" で開いているときの取っ手の文字（ドロワーを閉じる向き）
   */
  const drawers = {
    palette: { panel: paletteBody, toggle: paletteToggle, label: paletteToggle.textContent ?? "", arrow: "◀" },
    inspector: { panel: inspectorBody, toggle: inspectorToggle, label: inspectorToggle.textContent ?? "", arrow: "▶" },
  };
  type DrawerName = keyof typeof drawers;
  // 取っ手の文字を矢印に替えても、読み上げの名前は変えない
  if (placedOverlay) for (const { toggle, label } of Object.values(drawers)) toggle.setAttribute("aria-label", label);
  /** 開いているドロワー（開いた順）。"overlay" で Editor が広いときは、パレットとインスペクタを同時に開ける。ほかは 1 つまで */
  const openDrawers = new Set<DrawerName>();
  /** パレットとインスペクタを同時に開けるか（"overlay" で、Editor の幅が広いとき。プレビューを覆いすぎない） */
  const canOpenBoth = (): boolean => placedOverlay && widthStep === "wide";
  /** ドロワーを開く・閉じる。同時に開けないときは、開くとほかを閉じる */
  function setDrawer(name: DrawerName, open: boolean, moveFocus = true): void {
    if (open === openDrawers.has(name)) return;
    if (open && !canOpenBoth()) openDrawers.clear();
    if (open) openDrawers.add(name);
    else openDrawers.delete(name);
    updateDrawers();
    if (!moveFocus) return;
    // 開いたらドロワーの中へ、閉じたら開け閉めのボタンへフォーカスを移す
    if (open) drawers[name].panel.querySelector<HTMLElement>("button, summary, input, select, textarea")?.focus();
    else drawers[name].toggle.focus();
  }
  /** 開いているドロワーをすべて閉じる。フォーカスは、最後に開いたドロワーの開け閉めのボタンへ移す */
  function closeDrawers(moveFocus = true): void {
    const last = [...openDrawers].at(-1);
    openDrawers.clear();
    updateDrawers();
    if (moveFocus && last) drawers[last].toggle.focus();
  }
  /** 開いているドロワーを、data-drawer（空白で区切った名前。editor.css）と開け閉めのボタンに写す */
  function updateDrawers(): void {
    if (openDrawers.size > 0) app.dataset.drawer = [...openDrawers].join(" ");
    else delete app.dataset.drawer;
    for (const [name, { toggle, label, arrow }] of Object.entries(drawers)) {
      const open = openDrawers.has(name as DrawerName);
      toggle.setAttribute("aria-expanded", String(open));
      if (!placedOverlay) continue;
      toggle.textContent = open ? arrow : label;
      toggle.title = open ? "閉じる" : "";
    }
  }
  for (const name of ["palette", "inspector"] as const) {
    drawers[name].toggle.addEventListener("click", () => setDrawer(name, !openDrawers.has(name)));
  }
  scrim.addEventListener("click", () => closeDrawers());

  /** ツールバーを畳んでいるか（"overlay"） */
  let toolbarHidden = false;
  /** ツールバーを畳む・出す（"overlay"）。取っ手の文字と読み上げの名前も替える。フォーカスは押した取っ手のまま */
  function setToolbarHidden(hidden: boolean): void {
    toolbarHidden = hidden;
    if (hidden) closeDrawers(false);
    app.toggleAttribute("data-toolbar-hidden", hidden); // editor.css（左右の取っ手も隠す）
    if (toolbarRow) toolbarRow.inert = hidden;
    const label = hidden ? "ツールバーを出す" : "ツールバーを隠す";
    // 畳んだら tajushin の編集中のアイコン（バッジ）を出し、ページの上で編集していることが一目で分かるようにする。
    // 幅は開け閉めで変えない（editor.css）ので、取っ手は横に動かない
    toolbarToggle.replaceChildren(hidden ? iconSpan(EDITING_ICON, "toolbar-toggle-icon") : "▲");
    toolbarToggle.setAttribute("aria-label", label);
    toolbarToggle.title = `${label}（ドラッグか ← → で左右に動かせる）`;
    toolbarToggle.setAttribute("aria-expanded", String(!hidden));
  }
  setToolbarHidden(false);

  /**
   * ツールバーを畳む・出す取っ手の横の位置（0 が動ける範囲の左端、1 が右端）。ページの見たいところに重ならないよう、
   * ドラッグか ← → で左右に動かせる。動ける範囲は、ツールバーを出しているときは左右の取っ手の間、畳んでいるときは Editor の幅いっぱい
   * （editor.css の --tab-min・--tab-max）。閉じて開き直しても、ページを読み込み直すまでは保つ（handlePosition）
   */
  function placeHandle(position: number): void {
    handlePosition = Math.min(1, Math.max(0, position));
    toolbarToggle.style.setProperty("--handle-position", String(handlePosition));
  }
  placeHandle(handlePosition);
  /**
   * 取っ手の左端が動ける範囲（Editor の左端からの px）。editor.css の --tab-min・--tab-max と同じ。
   * ツールバーを出していれば、左右の取っ手（開いたドロワーの取っ手はドロワーの外の端）の間。畳んでいるときも、閉じた左右の取っ手の間
   * （左右の取っ手は隠れるが、範囲を変えると、開け閉めのたびに取っ手が横に動く）
   */
  function handleRange(): { min: number; max: number } {
    const area = app.getBoundingClientRect();
    const css = getComputedStyle(app);
    const gap = parseFloat(css.getPropertyValue("--tab-gap"));
    if (toolbarHidden) {
      const side = parseFloat(css.getPropertyValue("--tab-side"));
      return { min: side + gap, max: area.width - side - gap };
    }
    return {
      min: paletteToggle.getBoundingClientRect().right - area.left + gap,
      max: inspectorToggle.getBoundingClientRect().left - area.left - gap,
    };
  }
  /** ドラッグの始まり（押した位置と、そのときの取っ手の左端）。動かしたら moved。押していなければ null */
  let handleDrag: { pointerX: number; left: number; moved: boolean } | null = null;
  toolbarToggle.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    delete toolbarToggle.dataset.dragged; // 前のドラッグの後に click が来なかったときの印を残さない
    handleDrag = { pointerX: e.clientX, left: toolbarToggle.getBoundingClientRect().left, moved: false };
    toolbarToggle.setPointerCapture(e.pointerId);
  });
  toolbarToggle.addEventListener("pointermove", (e) => {
    if (!handleDrag) return;
    const dx = e.clientX - handleDrag.pointerX;
    // 少し動いただけなら、押しただけ（ツールバーを畳む・出す）とみなす
    if (!handleDrag.moved && Math.abs(dx) < HANDLE_DRAG_THRESHOLD) return;
    handleDrag.moved = true;
    toolbarToggle.dataset.dragging = ""; // editor.css（位置の動きを止める）
    const area = app.getBoundingClientRect();
    const { min, max } = handleRange();
    const room = max - min - toolbarToggle.offsetWidth;
    if (room > 0) placeHandle((handleDrag.left + dx - area.left - min) / room);
  });
  const endHandleDrag = (): void => {
    // 動かしたなら、続けて来る click でツールバーを畳まない・出さない
    if (handleDrag?.moved) toolbarToggle.dataset.dragged = "";
    // 位置の動きを戻す前に、最後に動かした位置を確定させる（同じフレームで戻すと、最後の一歩が前の位置から動いて見える）
    void getComputedStyle(toolbarToggle).left;
    delete toolbarToggle.dataset.dragging;
    handleDrag = null;
  };
  toolbarToggle.addEventListener("pointerup", endHandleDrag);
  toolbarToggle.addEventListener("pointercancel", endHandleDrag);
  toolbarToggle.addEventListener("click", () => {
    if (toolbarToggle.hasAttribute("data-dragged")) {
      delete toolbarToggle.dataset.dragged;
      return;
    }
    setToolbarHidden(!toolbarHidden);
  });
  toolbarToggle.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    placeHandle(handlePosition + (e.key === "ArrowLeft" ? -HANDLE_KEY_STEP : HANDLE_KEY_STEP));
  });
  // Editor の幅がドロワーになる境目をまたいだら閉じる。画面の幅ではなく Editor の幅で見る（editor.css の @container と同じく、
  // .screen の内容の幅。CORE_DESIGN.md 13.3.2）。初めの段は、大きさの監視が最初に知らせたとき（描く前）に決める
  let widthStep: ReturnType<typeof editorWidthStep> | undefined;
  const widthObserver = new ResizeObserver(([entry]) => {
    const width = entry!.contentBoxSize[0]!.inlineSize;
    // 描いていない間（置いた枠を display: none にしたときなど）は 0 になる。狭いとはみなさず、前の段のままにする
    if (width === 0) return;
    const next = editorWidthStep(width);
    if (next === widthStep) return;
    if (widthStep !== undefined) closeDrawers(false);
    widthStep = next;
    // 640px 以下では倍率の操作を出さない（editor.css）ので、幅に合わせる（戻せない倍率のまま残さない。edit() で引き継いだ倍率も）
    if (next === "narrow") for (const frame of frames) if (frame.zoom !== "fit") previews.setZoom(frame, "fit");
  });
  widthObserver.observe(screen);
  dialog?.addEventListener("cancel", (e) => {
    e.preventDefault();
    requestClose();
  });
  // それでもブラウザが閉じた（閉じる要求を止めきれなかった）ときは、開き直して閉じる手順を踏む。
  // destroy() で閉じたときは、close が届く前に Editor を外しているので何もしない
  dialog?.addEventListener("close", () => {
    if (!dialog.isConnected) return;
    dialog.showModal();
    void close();
  });

  undoButton.addEventListener("click", () => session.undo());
  redoButton.addEventListener("click", () => session.redo());
  saveButton.addEventListener("click", () => void save());
  closeButton.addEventListener("click", () => void close());
  // Ctrl+Z などのキー。"dialog" は背面を止めているので、ページのどこで押しても Editor へのキーとして受ける。
  // "inline" は、Editor の中にフォーカスがあるときだけ受ける（管理画面のほかの場所のキーを横取りしない）。
  // プレビューの中で押したキーは、どちらでも iframe から command で送られてくる
  const keyTarget: Pick<HTMLElement, "addEventListener" | "removeEventListener"> = placedInline ? screen : window;
  const { handle, release: releaseHandle } = releasableHandle({ close, save: saveFromCaller, dirty: () => session.dirty });
  keyTarget.addEventListener("keydown", onKeyDown);
  addEventListener("beforeunload", onBeforeUnload);

  function destroy(): void {
    destroyed = true;
    releaseHandle();
    cancelAnimationFrame(renderFrame);
    clearTimeout(noticeTimer);
    clearTimeout(showTimer);
    unsubscribe();
    keyTarget.removeEventListener("keydown", onKeyDown);
    removeEventListener("beforeunload", onBeforeUnload);
    previews.destroy();
    widthObserver.disconnect();
    if (!placedInline) root.style.overflow = previousOverflow;
    if (placedOverlay) root.style.setProperty("scrollbar-gutter", previousGutter);
    dialog?.close();
    host.remove();
    assets?.destroy();
  }

  /** 閉じたら、フォーカスを開く前の要素に戻す。onClose などがほかへ移していたら（Editor の外にあれば）、そのままにする */
  function restoreFocus(): void {
    const active = document.activeElement;
    if (active !== null && active !== document.body) return;
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
  }

  updateToolbar();
  updateOnlyDevice();
  renderInspector();
  return {
    handle,
    destroy: () => {
      if (destroyed) return;
      destroy();
      restoreFocus();
    },
  };
}

/** フォーカスのある要素。Shadow DOM の中にあれば、その中の要素（document.activeElement は、一番外の host を返す） */
function deepActiveElement(): Element | null {
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active;
}

/**
 * 隠して開いた Editor（mountPreview の edit()）のプレビューが描けないまま、この時間がたったら見せる（ミリ秒）。
 * Preview Agent が起動しないページ（URL の間違いなど）でも、隠れたまま止まらないように
 */
const SHOW_TIMEOUT = 5000;

/**
 * "overlay" の、ツールバーを畳む・出す取っ手の横の位置（0 が動ける範囲の左端、1 が右端。CORE_DESIGN.md 13.4.2）。
 * Editor を閉じて開き直しても保つ（ページを読み込み直したら、中央に戻る。どこにも保存しない）
 */
let handlePosition = 0.5;
/** 取っ手をドラッグとみなす、動かした量（px）。これより少なければ押しただけ */
const HANDLE_DRAG_THRESHOLD = 4;
/** ← → で取っ手を動かす量（端から端までに対する割合） */
const HANDLE_KEY_STEP = 0.05;

/**
 * 呼び出し元に返す EditorHandle。閉じたら（release）中身を手放し、閉じた後の値を返す。
 * 中身は Editor の状態（Session・画面）を抱えた関数なので、handle を持ち続けられても、閉じた Editor を残さないように
 */
function releasableHandle(live: { close(): Promise<boolean>; save(): Promise<boolean>; dirty(): boolean }): {
  handle: EditorHandle;
  release(): void;
} {
  let impl: typeof live | null = live;
  return {
    handle: {
      close: () => impl?.close() ?? Promise.resolve(false),
      save: () => impl?.save() ?? Promise.resolve(true),
      get dirty() {
        return impl?.dirty() ?? false;
      },
    },
    release: () => {
      impl = null;
    },
  };
}

/** 編集画面のプレビュー 1 つと、その iframe の状態 */
interface PreviewFrame extends BasePreviewFrame {
  /** 送った画像の版（PendingAssets.version）。プレビューを読み込み直したら送り直す */
  sentAssets: number;
  /** 次の描画で、選んでいるブロックを画面内に出してもらうか（切り替えて見せたとき） */
  reveal: boolean;
  /** ページとスクロール位置を合わせるプレビュー（"overlay"）の、最後のスクロール位置。合わせないプレビューは null */
  scroll: { x: number; y: number } | null;
  /** 次の描画で、scroll の位置へスクロールしてもらうか（読み込んだとき） */
  sendScroll: boolean;
}

/**
 * 見せていないプレビューから受けるメッセージ。隠す前にその場の編集で打った値と、編集の区切りと、スクロールの位置は、切り替えた後に届くことがある。
 * 選択・操作の意図は捨てる（見えていないところで選択を変えない）
 */
const FROM_HIDDEN_PREVIEW: ReadonlySet<FromPreview["type"]> = new Set(["ready", "setProp", "editing", "error", "rendered", "scroll"]);

/**
 * ブロック操作のボタンのアイコン（線の太さと SVG の path）。上へ・下へは太い矢印にし、
 * リストの項目を動かすボタン（横棒の付いた矢印）と見分けられる形にする。削除はゴミ箱
 */
const BUTTON_ICONS = {
  up: MOVE_UP_ICON,
  down: MOVE_DOWN_ICON,
  delete: strokeIcon(
    '<path d="M2.5 4.25h11M6 4.25V2.75a.75.75 0 0 1 .75-.75h2.5a.75.75 0 0 1 .75.75v1.5M4 4.25l.65 8.9A1.5 1.5 0 0 0 6.15 14.5h3.7a1.5 1.5 0 0 0 1.5-1.35L12 4.25M6.75 7v4.5M9.25 7v4.5"/>',
    { strokeWidth: 1.75, size: "14" },
  ),
};

/** ツールバーのボタンのアイコン（Editor が狭いときに、文字の代わりに出す） */
const TOOLBAR_ICONS = {
  undo: strokeIcon('<path d="M5.5 4 2.5 7l3 3"/><path d="M2.75 7H10a3.25 3.25 0 0 1 0 6.5H8"/>', { strokeWidth: 1.75, size: "16" }),
  redo: strokeIcon('<path d="m10.5 4 3 3-3 3"/><path d="M13.25 7H6a3.25 3.25 0 0 0 0 6.5h2"/>', { strokeWidth: 1.75, size: "16" }),
  /** 出ないブロックを畳む（表示条件の印と同じ目） */
  collapse: CONDITION_ICON,
  /** 幅に合わせる（両端の縦線の間に、左右の矢印） */
  fit: strokeIcon('<path d="M2 3v10M14 3v10"/><path d="M4.75 8h6.5"/><path d="m6.5 6-2 2 2 2M9.5 6l2 2-2 2"/>', { strokeWidth: 1.5, size: "16" }),
};

/** ツールバーのボタン。Editor が狭いときは文字を隠してアイコンだけにする（aria-label で読み上げは同じ）。title はポインタを載せたときの説明 */
function toolbarButton(name: keyof typeof TOOLBAR_ICONS, label: string, title: string): HTMLButtonElement {
  return h(
    "button",
    { type: "button", title, "aria-label": label },
    iconSpan(TOOLBAR_ICONS[name], "toolbar-icon"),
    h("span", { class: "toolbar-label" }, label),
  );
}

/** Editor が狭いときに、パレット・インスペクタのドロワーを開け閉めするボタン（広いときは出さない） */
function drawerToggle(panelId: "palette" | "inspector", label: string): HTMLButtonElement {
  return h(
    "button",
    { type: "button", class: `drawer-toggle ${panelId}-toggle`, "aria-controls": panelId, "aria-expanded": "false" },
    label,
  );
}

/** placement の値を確かめる。省いたら "dialog" */
function checkPlacement(placement: unknown): EditorPlacement {
  if (placement === undefined || placement === "dialog") return "dialog";
  if (placement === "inline" || placement === "overlay") return placement;
  throw new Error(`placement は "dialog"・"inline"・"overlay" のどれかにしてください: ${String(placement)}`);
}

/**
 * Editor の幅の段。境目は editor.css の @container と同じにする。"medium"（960px 以下）でパレットが、
 * "narrow"（640px 以下）でインスペクタもドロワーになり、倍率の操作を出さない
 */
function editorWidthStep(width: number): "wide" | "medium" | "narrow" {
  return width <= 640 ? "narrow" : width <= 960 ? "medium" : "wide";
}

/** ブロック操作のボタンのアイコン */
function buttonIcon(name: keyof typeof BUTTON_ICONS): HTMLElement {
  return iconSpan(BUTTON_ICONS[name], "button-icon");
}

/** 固定の SVG のアイコン。innerHTML で入れる */
function iconSpan(svg: string, className: string): HTMLElement {
  const icon = h("span", { class: className });
  icon.innerHTML = svg;
  return icon;
}

/**
 * tajushin の編集中を表すアイコン（バッジ。brand/svg/app/tajushin-ui-badge.svg の写し。ガイドで「他者のサイトの上に出すとき」の版）。
 * ツールバーの左端と、"overlay" で畳んだツールバーの取っ手に出す。色付きで、紺の円と白い輪を持つので、黒いツールバーの上でも見える。
 * ロゴ本体と違い MIT License なので、編集画面に入れて配ってよい（brand/LICENSE.md）
 */
const EDITING_ICON = `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false" viewBox="0 0 32 32"><path d="M 31.25,16 A 15.25,15.25 0 0 1 16,31.25 15.25,15.25 0 0 1 0.75,16 15.25,15.25 0 0 1 16,0.75 15.25,15.25 0 0 1 31.25,16 Z" fill="#0B1530" /><path d="M 16,0 C 7.172,0 0,7.172 0,16 0,24.828 7.172,32 16,32 24.828,32 32,24.828 32,16 32,7.172 24.828,0 16,0 Z m 0,1.5 C 24.017,1.5 30.5,7.983 30.5,16 30.5,24.017 24.017,30.5 16,30.5 7.983,30.5 1.5,24.017 1.5,16 1.5,7.983 7.983,1.5 16,1.5 Z" fill="#FFFFFF" /><g transform="translate(16 16) scale(0.933) translate(-12 -12)" fill="#5FD3F5"><circle cx="15.444" cy="3.685" r="1.5" /><circle cx="20.315" cy="8.556" r="1.5" /><circle cx="20.315" cy="15.444" r="1.5" /><circle cx="15.444" cy="20.315" r="1.5" /><circle cx="8.556" cy="20.315" r="1.5" /><circle cx="3.685" cy="15.444" r="1.5" /><circle cx="3.685" cy="8.556" r="1.5" /><circle cx="8.556" cy="3.685" r="1.5" /></g><g transform="translate(16 16) scale(0.933) translate(-12 -12)"><g transform="translate(12 12.1) scale(0.13) translate(-2.5 32)"><path d="M 0,-67.199 A 7.7,7.7 0 0 0 -7.699,-59.5 v 46 c 0,9.132 7.567,16.699 16.699,16.699 h 4 A 7.7,7.7 0 0 0 20.699,-4.5 7.7,7.7 0 0 0 13,-12.199 H 9 c -0.809,0 -1.301,-0.492 -1.301,-1.301 v -46 A 7.7,7.7 0 0 0 0,-67.199 Z" fill="#F04E30" /><path d="M -8,-53.199 A 7.7,7.7 0 0 0 -15.699,-45.5 7.7,7.7 0 0 0 -8,-37.801 H 14 A 7.7,7.7 0 0 0 21.699,-45.5 7.7,7.7 0 0 0 14,-53.199 Z" fill="#F04E30" /></g></g></svg>`;

/** 期間の入力欄で選べる最後の日時（core:period の日時は、年が 4 桁） */
const MAX_DATE_TIME = "9999-12-31T23:59";

/**
 * datetime-local の値（このブラウザの時刻帯の日時）を、時差つきの ISO 8601（core:period の形）にする。
 * 夏時間の切り替えで存在しない時刻は、ブラウザが読み替えた時刻にする（時差と時刻の組がずれないように）
 */
function zonedDateTime(local: string): string {
  const date = new Date(local);
  return `${formatLocal(date)}${offsetLabel(-date.getTimezoneOffset())}`;
}

/** 時差つきの日時を、datetime-local の値（このブラウザの時刻帯）にする。読めなければ空 */
function localDateTime(iso: string): string {
  const time = Date.parse(iso);
  return Number.isFinite(time) ? formatLocal(new Date(time)) : "";
}

/** 日時を、このブラウザの時刻帯の datetime-local の値（"2026-12-01T09:30" の形）にする */
function formatLocal(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** このブラウザの今の時刻帯（"UTC+09:00" の形） */
function timeZoneLabel(): string {
  return `UTC${offsetLabel(-new Date().getTimezoneOffset())}`;
}

/** UTC からの時差（分）を "+09:00" の形にする */
function offsetLabel(minutes: number): string {
  const abs = Math.abs(minutes);
  return `${minutes >= 0 ? "+" : "-"}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** ファイルが accept（"image/png,image/*,.jpg" の形）に合うか */
function matchesAccept(file: File, accept: string): boolean {
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return accept.split(",").some((raw) => {
    const item = raw.trim().toLowerCase();
    if (item.startsWith(".")) return name.endsWith(item);
    if (item.endsWith("/*")) return type.startsWith(item.slice(0, -1));
    return item === type;
  });
}

/** 小さな DOM 生成の補助 */
function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string>,
  ...children: (globalThis.Node | string)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  el.append(...children);
  return el;
}
