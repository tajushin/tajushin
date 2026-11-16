import {
  Session,
  isShown,
  resolve,
  type Location as NodeLocation,
  type Node as TjNode,
  type NodeId,
  type ImageProp,
  type Json,
  type NumberProp,
  type PropSpec,
  type Registry,
  type RootId,
  type TypeName,
} from "../core/index";
import { blockIcon } from "../preview/icons";
import { PROTOCOL, isProtocolMessage, type FromPreview, type ToPreview } from "../preview/protocol";
import type { AssetDriver, StorageAdapter } from "../storage/index";
import { DEFAULT_IMAGE_ACCEPT, PendingAssets } from "./assets";
import { confirmDialog } from "./dialog";
import editorCss from "./editor.css?inline";
import { resolvePreviewSource, type PreviewSource } from "./template";

export { alertDialog, confirmDialog, type AlertDialogOptions, type ConfirmDialogOptions } from "./dialog";
export type { PreviewHtml, PreviewSource, PreviewUrl } from "./template";

// 管理画面に組み込む Editor（CORE_DESIGN.md 10.1・13 章）。
// 編集中の状態の正本（Session）はここが持ち、プレビュー iframe には Resolved Tree を送るだけ

export interface MountEditorOptions {
  /** Editor を置く要素。中に Shadow DOM を作る */
  container: HTMLElement;
  registry: Registry;
  storage: StorageAdapter;
  rootId: RootId;
  /**
   * プレビュー iframe に読み込むもの。サイトのページ・テンプレートのページの URL か、テンプレートの HTML。
   * どちらも Preview Agent を起動し、中身を描く場所を決めておく
   */
  preview: PreviewSource;
  /**
   * プレビューに読み込むテンプレートの名前。そのテンプレートのテンプレート固有ブロックだけを表示し、編集できるようにする。
   * テンプレートを使わない（サイトのページをそのまま読み込む）ときは省く
   */
  template?: string;
  /**
   * 画像（kind: "image" の props）の保存先。公開する URL の頭と、公開パスの決め方（自動・指定・どちらでも）も持つ。
   * Editor を開くときに決め、開いている間は変えない。省くと画像を選べない
   */
  assets?: AssetDriver;
  /** パレットに出す型のグループ */
  paletteGroups?: readonly string[];
  onClose?: (result: { saved: boolean }) => void;
}

export interface EditorHandle {
  /** 未保存の変更があれば確認のダイアログを出してから閉じる。閉じたら true で解決する */
  close(): Promise<boolean>;
}

export async function mountEditor(options: MountEditorOptions): Promise<EditorHandle> {
  const { registry, storage } = options;
  const [snapshot, previewSource] = await Promise.all([
    storage.load(options.rootId),
    resolvePreviewSource(options.preview, location.href),
  ]);
  if (!snapshot) throw new Error(`Root が見つかりません: ${options.rootId}`);
  const session = new Session(registry, snapshot);
  /** 編集中に選んだ画像。保存するまでメモリに置く */
  const assets = options.assets ? new PendingAssets(registry, options.assets) : null;
  const previewOrigin = previewSource.origin;
  const paletteGroups = options.paletteGroups ?? ["block"];
  /** 描画と、並べ替えで数える Node を決める（ほかのテンプレートのテンプレート固有ブロックは外す） */
  const resolveOptions = { registry, template: options.template };
  const labels = Object.fromEntries(registry.list().map((d) => [d.type, d.editor.label]));
  /** テンプレート固有ブロックの型。プレビューで見分けられるように描く */
  const templateTypes = registry.list().flatMap((d) => (d.template !== undefined ? [d.type] : []));
  /** 型ごとの、プレビューでその場で編集する props（リッチテキストと inline の文字列）と、その形式 */
  const inline: Record<TypeName, Record<string, string>> = {};
  for (const def of registry.list()) {
    for (const [key, spec] of Object.entries(def.props)) {
      const format = spec.kind === "richText" ? spec.format : spec.kind === "string" && spec.inline ? "text" : null;
      if (format !== null) (inline[def.type] ??= {})[key] = format;
    }
  }

  let selectedId: NodeId | null = null;
  let previewReady = false;
  let savedOnce = false;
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
  style.textContent = editorCss;

  const undoButton = h("button", { type: "button", title: "元に戻す (Ctrl+Z)" }, "元に戻す");
  const redoButton = h("button", { type: "button", title: "やり直す (Ctrl+Shift+Z)" }, "やり直す");
  const status = h("span", { class: "status" });
  const saveButton = h("button", { type: "button", class: "primary" }, "保存");
  const closeButton = h("button", { type: "button" }, "閉じる");
  const palette = h("aside", { class: "palette" }, h("h2", {}, "ブロックを追加"));
  const inspector = h("aside", { class: "inspector" });
  const iframe = h("iframe", { title: "プレビュー" });
  if ("src" in previewSource) iframe.src = previewSource.src;
  else iframe.srcdoc = previewSource.srcdoc;

  for (const def of registry.list()) {
    // テンプレート固有ブロックは追加できない
    if (def.template !== undefined || !def.groups.some((g) => paletteGroups.includes(g))) continue;
    const button = h("button", { type: "button" }, `＋ ${def.editor.label}`);
    button.addEventListener("click", () => addBlock(def.type));
    palette.append(button);
  }

  shadow.append(
    style,
    h(
      "div",
      { class: "app" },
      h(
        "header",
        { class: "toolbar" },
        h("span", { class: "brand" }, "tajushin"),
        h("span", { class: "page-id" }, `ページ: ${session.rootId}`),
        h("span", { class: "spacer" }),
        status,
        undoButton,
        redoButton,
        saveButton,
        closeButton,
      ),
      palette,
      h("main", { class: "stage" }, iframe),
      inspector,
    ),
  );
  options.container.append(host);

  // 編集中は下のページをスクロールさせない
  const previousOverflow = document.documentElement.style.overflow;
  document.documentElement.style.overflow = "hidden";

  // ───────────── プレビューとのやり取り ─────────────

  function send(message: ToPreview): void {
    if (previewReady) iframe.contentWindow?.postMessage(message, previewOrigin);
  }

  let renderFrame = 0;
  /** 次に送る描画に入る変更が、すべてプレビューからのものか */
  let renderEcho = true;
  /**
   * 次に送る描画が、↑↓ での並べ替えを含むか。プレビューに動かして見せてもらい、移った先を画面内に出してもらう
   * （選択の通知で頼むと、プレビューは描き直す前の位置で判断してしまう）
   */
  let renderMoved = false;
  /** プレビューに送った画像の版（PendingAssets.version）。プレビューを読み込み直したら送り直す */
  let sentAssets = -1;
  function scheduleRender(echo = false): void {
    renderEcho &&= echo;
    cancelAnimationFrame(renderFrame);
    renderFrame = requestAnimationFrame(() => {
      const tree = resolve(session.root, resolveOptions);
      const sendAssets = previewReady && assets !== null && assets.version !== sentAssets;
      send({
        protocol: PROTOCOL,
        type: "render",
        tree,
        selected: selectedId,
        labels,
        inline,
        templateTypes,
        echo: renderEcho,
        animate: renderMoved,
        reveal: renderMoved,
        assets: sendAssets ? assets.files() : undefined,
      });
      renderEcho = true;
      renderMoved = false;
      if (sendAssets) sentAssets = assets.version;
    });
  }

  function onMessage(e: MessageEvent): void {
    if (e.source !== iframe.contentWindow || e.origin !== previewOrigin || !isProtocolMessage(e.data)) return;
    const message = e.data as FromPreview;
    switch (message.type) {
      case "ready": // iframe を読み込み直したとき（HMR の全体再読み込みなど）にも来る
        previewReady = true;
        sentAssets = -1;
        scheduleRender();
        break;
      case "select":
        select(message.key);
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
        setStatus(`プレビューの描画に失敗しました: ${message.message}`);
        break;
      case "rendered":
        break;
    }
  }

  // ───────────── 操作 ─────────────

  function select(id: NodeId | null, reveal = false): void {
    selectedId = id !== null && session.get(id) ? id : null;
    renderInspector();
    send({ protocol: PROTOCOL, type: "select", key: selectedId, reveal });
  }

  function report(result: { ok: true } | { ok: false; error: string }): boolean {
    if (!result.ok) setStatus(result.error);
    return result.ok;
  }

  function addBlock(type: TypeName): void {
    const target = findInsertTarget(type);
    if (!target) {
      setStatus(`${labels[type] ?? type} を置ける場所がありません`);
      return;
    }
    const node = registry.createNode(type);
    const ok = report(
      session.apply({ ops: [{ op: "insert", ...target, node }], meta: { label: `${labels[type]}を追加` } }),
    );
    if (ok) select(node.id, true);
  }

  /** 選択中のブロックの後ろ → 選択中のブロックの中 → ルートの末尾、の順に置き場所を探す */
  function findInsertTarget(type: TypeName): { parent: NodeId; slot: string; after: NodeId | null } | null {
    const selected = selectedId !== null ? session.get(selectedId) : undefined;
    if (selected) {
      const loc = session.locate(selected.id);
      if (loc) {
        const spec = registry.get(session.get(loc.parent)!.type)?.slots[loc.slot];
        if (spec?.kind === "blocks" && registry.accepts(spec, type)) {
          return { parent: loc.parent, slot: loc.slot, after: selected.id };
        }
      }
      const inside = appendTarget(selected, type);
      if (inside) return inside;
    }
    return appendTarget(session.root, type);
  }

  function appendTarget(node: TjNode, type: TypeName): { parent: NodeId; slot: string; after: NodeId | null } | null {
    const def = registry.get(node.type);
    for (const [slot, spec] of Object.entries(def?.slots ?? {})) {
      if (spec.kind !== "blocks" || !registry.accepts(spec, type)) continue;
      const children = node.slots?.[slot] ?? [];
      return { parent: node.id, slot, after: children.at(-1)?.id ?? null };
    }
    return null;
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
    const next = visible.siblings[visible.index + 1]?.id ?? visible.siblings[visible.index - 1]?.id ?? null;
    if (report(session.apply({ ops: [{ op: "remove", id }], meta: { label: "削除" } }))) select(next);
  }

  /** props を 1 つ変える。入力中の 1 文字ずつを、出どころと props ごとに undo の 1 つにまとめる */
  function setProp(id: NodeId, key: string, value: Json, from: "inspector" | "preview" = "inspector"): void {
    changeFrom = from;
    try {
      report(session.apply({ ops: [{ op: "setProps", id, set: { [key]: value } }], meta: { merge: `${from}:${id}:${key}` } }));
    } finally {
      changeFrom = null;
    }
  }

  /** プレビューでのその場の編集を反映する。iframe からの値なので、その場で編集できる props かを確かめる */
  function setInlineProp(id: NodeId, key: string, value: unknown): void {
    const node = session.get(id);
    if (!node || typeof value !== "string" || inline[node.type]?.[key] === undefined) return;
    setProp(id, key, value, "preview");
  }

  function runCommand(command: "undo" | "redo" | "delete"): void {
    if (command === "undo") session.undo();
    else if (command === "redo") session.redo();
    else if (selectedId !== null) removeNode(selectedId);
  }

  /** 保存している間（画像のアップロード中を含む）。二重の保存と、閉じることを止める */
  let saving = false;

  async function save(): Promise<boolean> {
    if (saving) return false;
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
        setStatus(`画像を保存できませんでした: ${err instanceof Error ? err.message : String(err)}`);
        return false;
      }
      const result = await storage.save(snap, snap.revision);
      if (!result.ok) {
        setStatus("ほかの場所で更新されたため保存できませんでした。閉じて開き直してください。");
        return false;
      }
      // 保存を待つ間に変えた分は、保存していないものとして残す
      session.markSaved(result.revision, version);
      savedOnce = true;
      setStatus("保存しました");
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

  async function close(): Promise<boolean> {
    if (confirming) return false;
    if (saving) {
      setStatus("保存が終わってから閉じてください");
      return false;
    }
    if (session.dirty) {
      confirming = true;
      const discard = await confirmDialog({
        title: "保存していない変更があります",
        message: "閉じると、保存していない変更は失われます。",
        confirmLabel: "破棄して閉じる",
        cancelLabel: "編集を続ける",
        danger: true,
        parent: shadow, // Editor の中に置く（Editor を外したら一緒に消える）
      });
      confirming = false;
      if (!discard) return false;
    }
    destroy();
    options.onClose?.({ saved: savedOnce });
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
    status.textContent = notice ?? (session.dirty ? "未保存の変更があります" : "");
  }

  /** インスペクタの入力欄（props のキーごと）。プレビューで編集した値を映すため */
  let controls = new Map<string, HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>();

  /** 保存した後に、インスペクタを作り直さずに表示を更新する入力欄（画像の公開パス） */
  let fieldRefreshers: (() => void)[] = [];

  function renderInspector(): void {
    inspector.replaceChildren();
    controls = new Map();
    fieldRefreshers = [];
    const node = selectedId !== null ? session.get(selectedId) : undefined;
    if (!node) {
      inspector.append(
        h("h2", {}, "編集"),
        h("p", { class: "hint" }, "プレビューのブロックをクリックすると、ここで内容を編集できます。"),
      );
      return;
    }
    const def = registry.get(node.type);
    const isTemplate = def?.template !== undefined;
    const kind = isTemplate ? "template" : "block";
    // アイコンはプレビューの選択枠の名札と同じもの（固定の SVG 文字列）
    const icon = h("span", { class: "icon" });
    icon.innerHTML = blockIcon(kind);
    const title = h("p", { class: `node-title ${kind}` }, icon, def?.editor.label ?? `不明な型（${node.type}）`);
    if (isTemplate) title.append(h("span", { class: "tag" }, "テンプレート固有"));
    inspector.append(title);
    if (!def) {
      inspector.append(h("p", { class: "hint" }, "この型の Definition が登録されていないため編集できません。"));
      return;
    }
    if (isTemplate) {
      inspector.append(
        h("p", { class: "hint note" }, "テンプレート固有ブロックです。設定の変更と移動はできますが、追加・削除はできません。"),
      );
    }
    for (const [key, spec] of Object.entries(def.props)) {
      inspector.append(field(node, key, spec));
    }
    const visible = visibleSiblings(node.id);
    if (visible) {
      const up = h("button", { type: "button" }, "↑ 上へ");
      const down = h("button", { type: "button" }, "↓ 下へ");
      up.disabled = visible.index <= 0;
      down.disabled = visible.index >= visible.siblings.length - 1;
      up.addEventListener("click", () => moveBy(node.id, -1));
      down.addEventListener("click", () => moveBy(node.id, 1));
      const actions = h("div", { class: "actions" }, up, down);
      if (!isTemplate) {
        const del = h("button", { type: "button", class: "danger" }, "削除");
        del.addEventListener("click", () => removeNode(node.id));
        actions.append(del);
      }
      inspector.append(actions);
    }
  }

  /** プレビューで編集した値を、作り直さずに（入力欄の状態を保って）インスペクタの入力欄に映す */
  function syncInspector(): void {
    const node = selectedId !== null ? session.get(selectedId) : undefined;
    if (!node) return;
    for (const [key, control] of controls) {
      const value = node.props[key];
      const text = typeof value === "number" ? String(value) : value;
      if (typeof text === "string" && control.value !== text) control.value = text;
    }
  }

  function field(node: TjNode, key: string, spec: PropSpec): HTMLElement {
    if (spec.kind === "image") return imageField(node, key, spec);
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
      );
    }
    const current = node.props[key];
    const value = typeof current === "string" ? current : spec.default;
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
    return h("label", { class: "field" }, h("span", {}, spec.label), control, ...hint);
  }

  /**
   * 数値の入力欄。slider ならスライダーと今の値を出す。
   * ドラッグ中の値は 1 つずつ undo の履歴にまとめ、手を離したら区切る
   */
  function numberField(node: TjNode, key: string, spec: NumberProp): HTMLElement {
    const current = node.props[key];
    const value = typeof current === "number" ? current : spec.default;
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
    control.addEventListener("input", () => {
      const next = control.valueAsNumber;
      if (!Number.isFinite(next)) return; // 数値の入力欄を空にしている途中
      const clamped = Math.min(spec.max, Math.max(spec.min, next));
      output.textContent = `${clamped}${unit}`;
      setProp(node.id, key, clamped);
    });
    control.addEventListener("change", () => {
      session.sealHistory();
      // 範囲の外の値は丸めて入れたので、入力欄にも丸めた値を映す
      const stored = session.get(node.id)?.props[key];
      if (typeof stored === "number") control.value = String(stored);
    });
    if (!spec.slider) {
      return h("label", { class: "field" }, h("span", {}, spec.label), h("span", { class: "number-input" }, control, unit));
    }
    return h("label", { class: "field" }, h("span", { class: "number-label" }, spec.label, output), control);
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
    const current = node.props[key];
    show(typeof current === "string" ? current : spec.default);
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

  const unsubscribe = session.subscribe(() => {
    scheduleRender(changeFrom === "preview");
    updateToolbar();
    // undo などで選択中の Node が消えていたら選択を外す
    if (selectedId !== null && !session.get(selectedId)) select(null);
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

  undoButton.addEventListener("click", () => session.undo());
  redoButton.addEventListener("click", () => session.redo());
  saveButton.addEventListener("click", () => void save());
  closeButton.addEventListener("click", () => void close());
  addEventListener("message", onMessage);
  addEventListener("keydown", onKeyDown);
  addEventListener("beforeunload", onBeforeUnload);

  function destroy(): void {
    cancelAnimationFrame(renderFrame);
    clearTimeout(noticeTimer);
    unsubscribe();
    removeEventListener("message", onMessage);
    removeEventListener("keydown", onKeyDown);
    removeEventListener("beforeunload", onBeforeUnload);
    document.documentElement.style.overflow = previousOverflow;
    host.remove();
    assets?.destroy();
  }

  updateToolbar();
  renderInspector();
  return { close };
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
