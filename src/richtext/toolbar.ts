import { toggleMark } from "prosemirror-commands";
import type { Attrs, Mark, MarkType, Schema } from "prosemirror-model";
import type { Command } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { strokeIcon } from "../preview/icons";
import { createUiHost, onPreviewView, previewView } from "../preview/inline";
import {
  HIGHLIGHT_HEIGHTS,
  escapeHtml,
  highlightBackground,
  normalizeHexColor,
  parseHighlightBackground,
  safeUrl,
  type HighlightHeight,
  type TextAlign,
} from "../renderer/html";
import {
  LINK_ATTRIBUTES,
  NEW_TAB_ATTRS,
  emptyMarkAttrs,
  toggleAttrs,
  type ColorChoice,
  type ColorRole,
  type MarkAttrs,
  type MarkControl,
  type TextMark,
} from "../renderer/text-format";
import {
  canAlign,
  clearFormatting,
  currentAlign,
  hasFormatting,
  hasMovableItems,
  linkRange,
  markActive,
  markAt,
  moveItem,
  movableItem,
  setAlign,
  setMark,
  textMarkOf,
} from "./commands";

// 編集中の要素の上に出すツールバー。サイトの CSS に影響されないよう Shadow DOM に入れ、<html> の直下に置く。
// 形式の宣言の、マークごとの部品（control）からボタンとパネルを作る。利用者に許されていない装飾の部品は出さない

export interface ToolbarOptions {
  /** 編集中の ProseMirror（ツールバーより後に作るので関数で受ける） */
  view: () => EditorView;
  /** 編集する形式のスキーマ。マークの spec に形式の宣言が入っている */
  schema: Schema;
  /** 編集している要素。色の役割の、実際に効いている色（CSS 変数）をここで読む */
  element: HTMLElement;
  /** 利用者がその装飾を付け外しできるか */
  canEdit(type: MarkType): boolean;
  /** 利用者がその属性を編集できるか */
  canEditAttribute(mark: TextMark, name: string): boolean;
  /** ページ内リンクの候補 */
  anchors(): readonly { id: string; label: string }[];
  /** パレットの差し替え（文字の色・背景色）。好きな色を許す（custom）マークにだけ効く */
  textColors?: readonly ColorChoice[];
  highlightColors?: readonly ColorChoice[];
}

export interface Toolbar {
  host: HTMLElement;
  /** 編集中の要素に合わせて置き直す（次のフレームで） */
  place(): void;
  /** 選択範囲の装飾をボタンの状態に映す */
  update(): void;
  /** リンクのパネルを開く（カーソルがリンクの中なら、そのリンクを直す）。リンクを付けられなければ何もしない */
  openLink(): void;
  /** カラーピッカーを開いている間は true（ピッカーにフォーカスが移っても編集を終えない） */
  pickerOpen(): boolean;
  destroy(): void;
}

type Of<K extends MarkControl["kind"]> = Extract<MarkControl, { kind: K }>;

/** 形式のマーク 1 つと、その部品 */
interface Entry<K extends MarkControl["kind"] = MarkControl["kind"]> {
  mark: TextMark;
  type: MarkType;
  control: Of<K>;
}

/**
 * 文字の色・背景色のパネル。役割は、宣言の classes.role の同じ位置の class で書く（背景色の高さも classes.height の同じ位置）。
 * 役割の見本の色は、class と同じ名前の CSS 変数がこの要素で持つ値（無ければ宣言の既定の色）。パネルを開くときに読み直す
 */
interface ColorPanel {
  entry: Entry<"color" | "highlight">;
  colors: readonly ColorChoice[];
  toggle: HTMLButtonElement;
  panel: HTMLElement;
  roleSwatches: { button: HTMLButtonElement; role: ColorRole; token: string; color: string }[];
  /** パレットの色の見本（color は "#rrggbb"。「色なし」は null） */
  swatches: { button: HTMLButtonElement; color: string | null }[];
  picker: HTMLInputElement | null;
  heights: { button: HTMLButtonElement; height: HighlightHeight; token: string | null; sample: HTMLElement }[];
  glyph: HTMLElement;
  /** 次に背景色を塗る高さ */
  height: HighlightHeight;
}

/** リンクのパネル */
interface LinkPanel {
  entry: Entry<"link">;
  toggle: HTMLButtonElement;
  panel: HTMLFormElement;
  url: HTMLInputElement;
  anchors: HTMLSelectElement | null;
  newTab: HTMLInputElement | null;
  fields: { name: string; input: HTMLInputElement }[];
  classes: { group: string; select: HTMLSelectElement }[];
  remove: HTMLButtonElement;
}

const HEIGHT_LABELS: Record<HighlightHeight, string> = { hairline: "細線", bold: "太線", half: "半分", full: "全体" };
/** 行の揃えのボタン。アイコンは行の並び（揃えた側に寄せた横線。[左端, 右端] を上から 4 本） */
const ALIGN_BUTTONS: { align: TextAlign; title: string; lines: [number, number][] }[] = [
  { align: "left", title: "左詰め (Ctrl+Shift+L)", lines: [[2, 14], [2, 10], [2, 14], [2, 8]] },
  { align: "center", title: "中央 (Ctrl+Shift+E)", lines: [[2, 14], [4, 12], [2, 14], [5, 11]] },
  { align: "right", title: "右詰め (Ctrl+Shift+R)", lines: [[2, 14], [6, 14], [2, 14], [8, 14]] },
];

/**
 * 項目を動かすボタンのアイコン。項目（横棒）と、動く向きの太い矢印。
 * 上へは横棒の上に上向きの矢印、下へは横棒の下に下向きの矢印
 */
const MOVE_ICONS = {
  up: '<rect x="2" y="11.5" width="12" height="2.75" rx="1.25" fill="currentColor"/><path d="M8 9.25V2.25M4.25 6 8 2.25 11.75 6"/>',
  down: '<rect x="2" y="1.75" width="12" height="2.75" rx="1.25" fill="currentColor"/><path d="M8 6.75v7M4.25 10 8 13.75 11.75 10"/>',
};

function moveIcon(dir: keyof typeof MOVE_ICONS): string {
  return strokeIcon(MOVE_ICONS[dir], { strokeWidth: 2.25, size: "16" });
}

function alignIcon(lines: [number, number][]): string {
  const d = lines.map(([x1, x2], i) => `M${x1} ${3 + i * 3.5}H${x2}`).join("");
  return `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="${d}" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" fill="none"/></svg>`;
}

const TOGGLE_ORDER: readonly (TextMark["standard"] & string)[] = ["strong", "italic", "underline"];

function toggleRank(mark: TextMark): number {
  const i = mark.standard ? TOGGLE_ORDER.indexOf(mark.standard) : -1;
  return i < 0 ? TOGGLE_ORDER.length : i;
}

/** ProseMirror のキーの名前（"Mod-b"）を、案内の形（"Ctrl+B"）にする */
function keyLabel(key: string): string {
  return key
    .split("-")
    .map((part, i, all) => (i === all.length - 1 ? part.toUpperCase() : part === "Mod" ? "Ctrl" : part))
    .join("+");
}

export function createToolbar(doc: Document, options: ToolbarOptions): Toolbar {
  const view = options.view;
  const entries: Entry[] = Object.values(options.schema.marks).flatMap((type) => {
    const mark = textMarkOf(type.spec);
    return mark && options.canEdit(type) ? [{ mark, type, control: mark.control }] : [];
  });
  const ofKind = <K extends MarkControl["kind"]>(...kinds: K[]): Entry<K>[] =>
    entries.filter((e) => (kinds as string[]).includes(e.control.kind)) as unknown as Entry<K>[];
  // 切り替えは、標準のもの（重要・斜体・下線）をいつもの並びで先に、ほかは宣言の順に
  const toggles = ofKind("toggle").sort((a, b) => toggleRank(a.mark) - toggleRank(b.mark));
  const choices = ofKind("choice");
  // 文字の色を背景色より先に
  const colorEntries = ofKind("color", "highlight").sort((a, b) => Number(a.control.kind === "highlight") - Number(b.control.kind === "highlight"));
  const linkEntries = ofKind("link");
  let open: string | null = null;
  let picking = false;
  /** 項目を動かすボタンの説明に今使っている名前（項目・用語・説明）。変わったときだけ説明を書き換える */
  let movedUnit: string | null = null;
  let destroyed = false;

  const esc = escapeHtml;
  const button = (className: string, title: string, label: string, extra = ""): string =>
    `<button type="button" class="${className}" title="${esc(title)}"${extra}>${label}</button>`;

  // ── 組み立て ──

  const toggleHtml = toggles
    .map(({ mark, control }) =>
      button(
        `toggle glyph-${mark.standard ?? "custom"}`,
        `${control.title ?? mark.label}${control.key ? ` (${keyLabel(control.key)})` : ""}`,
        `<span class="glyph">${esc(control.glyph ?? mark.label)}</span>`,
        ` data-mark="${esc(mark.name)}" aria-label="${esc(mark.label)}"`,
      ),
    )
    .join("");
  const choiceHtml = choices
    .map(({ mark, control }) =>
      control.choices
        .map((c) =>
          button("choice", c.title ?? `${mark.label}: ${c.label}`, esc(c.label), ` data-mark="${esc(mark.name)}" data-value="${esc(c.value ?? "")}"`),
        )
        .join(""),
    )
    .join('<span class="sep"></span>');
  const colorHtml = colorEntries
    .map(({ mark, control }) =>
      button(
        `open open-${control.kind}`,
        mark.label,
        `<span class="glyph ${control.kind}-glyph">A</span>`,
        ` data-panel="${esc(mark.name)}" aria-expanded="false" aria-label="${esc(mark.label)}"`,
      ),
    )
    .join("");
  const linkHtml = linkEntries
    .map(({ mark }) => button("open open-link", `${mark.label} (Ctrl+K)`, esc(mark.label), ` data-panel="${esc(mark.name)}" aria-expanded="false"`))
    .join("");
  const groups = [
    toggleHtml,
    choiceHtml,
    colorHtml,
    canAlign(options.schema)
      ? ALIGN_BUTTONS.map((b) => button("align", b.title, alignIcon(b.lines), ` data-align="${b.align}" aria-label="${b.title}"`)).join("")
      : "",
    linkHtml,
    hasMovableItems(options.schema)
      ? // 説明（title・aria-label）は、カーソルの位置で動かすもの（項目・用語・説明）が変わるので update() で付ける
        button("move move-up", "", moveIcon("up")) + button("move move-down", "", moveIcon("down"))
      : "",
    button("clear", "書式を取り消す (Ctrl+\\)", '<span class="glyph clear-glyph">T</span>', ' aria-label="書式を取り消す"'),
  ];

  const { host, shadow } = createUiHost(doc, "tajushin-richtext-toolbar", {
    // 最初に置き場所を決めるまで隠す。編集画面がプレビューを縮めて見せていれば、倍率の逆数で描く（左上を基準に。place）
    style: "visibility:hidden;transform-origin:0 0;",
    css: CSS,
    html: `
      <div class="bar">
        <div class="row">${groups.filter(Boolean).join('<span class="sep"></span>')}</div>
        ${colorEntries.map((e) => colorPanelHtml(e, paletteOf(e))).join("")}
        ${linkEntries.map((e) => linkPanelHtml(e, options.canEditAttribute)).join("")}
      </div>`,
  });

  const $ = <T extends Element = HTMLButtonElement>(selector: string, root: ParentNode = shadow) => root.querySelector<T>(selector);
  const $$ = <T extends Element = HTMLButtonElement>(selector: string, root: ParentNode = shadow) => [...root.querySelectorAll<T>(selector)];
  const bar = $<HTMLElement>(".bar")!;
  const row = $<HTMLElement>(".row")!;
  /** パネル（マークの名前 → 要素）と、それを開くボタン */
  const panels = new Map($$<HTMLElement>(".panel").map((panel) => [panel.dataset.panel!, panel]));
  const openButtons = $$(".open");
  const toggleOf = (name: string) => openButtons.find((b) => b.dataset.panel === name)!;
  const byMark = (selector: string, name: string) => $$(selector).filter((b) => b.dataset.mark === name);
  const toggleButtons = toggles.map((entry) => ({ entry, button: byMark(".toggle", entry.mark.name)[0]! }));
  const choiceButtons = choices.map((entry) => ({ entry, buttons: byMark(".choice", entry.mark.name) }));
  const clearButton = $(".clear")!;
  const moveUpButton = $(".move-up");
  const moveDownButton = $(".move-down");
  const alignButtons = $$("[data-align]");

  const colorPanels: ColorPanel[] = colorEntries.map((entry) => {
    const { mark, control } = entry;
    const panel = panels.get(mark.name)!;
    const heights = control.kind === "highlight" ? control.heights : [];
    const p: ColorPanel = {
      entry,
      colors: paletteOf(entry),
      toggle: toggleOf(mark.name),
      panel,
      roleSwatches: $$(".swatch.role", panel).map((button, i) => ({
        button,
        role: control.roles[i]!,
        token: mark.classes!.role![i]!,
        color: control.roles[i]!.color,
      })),
      swatches: $$(".swatch:not(.role)", panel).map((button) => ({ button, color: normalizeHexColor(button.dataset.color ?? "") })),
      picker: $<HTMLInputElement>("input[type=color]", panel),
      heights: $$("[data-height]", panel).map((button, i) => ({
        button,
        height: heights[i]!,
        token: mark.classes?.height?.[i] ?? null,
        sample: $<HTMLElement>(".sample", button)!,
      })),
      glyph: $<HTMLElement>(".glyph", toggleOf(mark.name))!,
      height: heights.includes("half") ? "half" : (heights[0] ?? "half"),
    };
    readRoleColors(p);
    return p;
  });
  const linkPanels: LinkPanel[] = linkEntries.map((entry) => {
    const panel = panels.get(entry.mark.name) as HTMLFormElement;
    return {
      entry,
      toggle: toggleOf(entry.mark.name),
      panel,
      url: $<HTMLInputElement>("input[name=href]", panel)!,
      anchors: $<HTMLSelectElement>("select[name=anchors]", panel),
      newTab: $<HTMLInputElement>("input[name=newTab]", panel),
      fields: $$<HTMLInputElement>("input[data-attribute]", panel).map((input) => ({ name: input.dataset.attribute!, input })),
      classes: $$<HTMLSelectElement>("select[data-group]", panel).map((select) => ({ group: select.dataset.group!, select })),
      remove: $(".remove", panel)!,
    };
  });

  const run = (command: Command): void => {
    command(view().state, view().dispatch);
  };

  // ボタンを押してもエディタからフォーカスを外さない（入力欄・選択肢とピッカーは除く）。
  // 開いているパネルは、色・高さ・その中の入力欄と、パネルを開くボタン以外を押したら閉じる
  shadow.addEventListener("mousedown", (e) => {
    const target = e.composedPath()[0];
    if (!(target instanceof Element && target.closest("input, select"))) e.preventDefault();
  });
  // mousedown で閉じると、続く click がパネルの下のページに抜けて選択が外れるので、click で閉じる
  shadow.addEventListener("click", (e) => {
    const target = e.composedPath()[0];
    if (open && !(target instanceof Element && target.closest(KEEP_PANEL_OPEN))) closePanel();
  });
  // ツールバーの外（編集中の文字など）を押しても閉じる
  const onDocumentMouseDown = (e: MouseEvent): void => {
    if (open && !e.composedPath().includes(host)) closePanel(false);
  };
  doc.addEventListener("mousedown", onDocumentMouseDown, true);

  for (const { entry, button: b } of toggleButtons) {
    b.addEventListener("click", () => run(toggleMark(entry.type, toggleAttrs(entry.mark))));
  }
  for (const { entry, buttons } of choiceButtons) {
    for (const b of buttons) {
      b.addEventListener("click", () => {
        const value = b.dataset.value || null;
        run(setMark(entry.type, value === null ? null : { ...emptyMarkAttrs(entry.mark), [entry.control.attr]: value }));
      });
    }
  }
  for (const b of alignButtons) b.addEventListener("click", () => run(setAlign(b.dataset.align as TextAlign)));
  clearButton.addEventListener("click", () => run(clearFormatting(options.canEdit)));
  moveUpButton?.addEventListener("click", () => run(moveItem(-1)));
  moveDownButton?.addEventListener("click", () => run(moveItem(1)));

  // ── 文字の色・背景色 ──

  /** 色の部品の、マークの属性。役割は class、パレットの色と色ピッカーの色は style（宣言の検査に通らなければ null） */
  function colorAttrs(p: ColorPanel, choice: { role: string } | { color: string }): Attrs | null {
    const { mark, control } = p.entry;
    const attrs = emptyMarkAttrs(mark);
    const highlight = control.kind === "highlight";
    if ("role" in choice) {
      attrs.role = choice.role;
      if (highlight) attrs.height = p.heights.find((h) => h.height === p.height)?.token ?? null;
      return attrs;
    }
    const property = highlight ? "background-image" : "color";
    const value = mark.styles?.[property]?.(highlight ? highlightBackground(choice.color, p.height) : choice.color) ?? null;
    return value ? { ...attrs, [property]: value } : null;
  }

  /** 選択範囲の色（役割の class か "#rrggbb"）と、背景色の高さ */
  function currentColor(p: ColorPanel, mark: Mark | null): { role: string | null; color: string | null; height: HighlightHeight | null } {
    if (!mark) return { role: null, color: null, height: null };
    const attrs = mark.attrs as MarkAttrs;
    if (attrs.role) return { role: attrs.role, color: null, height: p.heights.find((h) => h.token === attrs.height)?.height ?? null };
    if (p.entry.control.kind === "highlight") {
      const bg = parseHighlightBackground(attrs["background-image"] ?? "");
      return { role: null, color: bg?.color ?? null, height: bg?.height ?? null };
    }
    return { role: null, color: attrs.color ?? null, height: null };
  }

  /**
   * 役割の見本の色を、この要素で実際に効いている色に読み直す（class と同じ名前の CSS 変数。無ければ宣言の既定の色）。
   * ページの CSS は打つたびには変わらないので、作るときとパネルを開くときだけ読む
   */
  function readRoleColors(p: ColorPanel): void {
    const style = p.roleSwatches.length > 0 ? getComputedStyle(options.element) : null;
    for (const s of p.roleSwatches) {
      s.color = style?.getPropertyValue(`--${s.token}`).trim() || s.role.color;
      s.button.style.setProperty("--swatch", s.color);
    }
  }

  for (const p of colorPanels) {
    p.toggle.addEventListener("click", () => setPanel(open === p.entry.mark.name ? null : p.entry.mark.name));
    for (const s of p.roleSwatches) {
      s.button.addEventListener("click", () => {
        if (isSelected(s.button)) return closePanel();
        run(setMark(p.entry.type, colorAttrs(p, { role: s.token })));
      });
    }
    for (const { button: swatch, color } of p.swatches) {
      swatch.addEventListener("click", () => {
        if (isSelected(swatch)) return closePanel();
        if (!color) return run(setMark(p.entry.type, null));
        const attrs = colorAttrs(p, { color });
        if (attrs) run(setMark(p.entry.type, attrs));
      });
    }
    const picker = p.picker;
    if (picker) {
      picker.addEventListener("input", () => {
        const attrs = colorAttrs(p, { color: picker.value });
        if (attrs) run(setMark(p.entry.type, attrs));
      });
      // カラーピッカーはブラウザの別の窓で開くことがあり、その間はフォーカスが外れたように見える
      picker.addEventListener("click", () => (picking = true));
      picker.addEventListener("change", () => {
        picking = false;
        view().focus();
      });
      picker.addEventListener("blur", () => (picking = false));
    }
    for (const { button: b, height } of p.heights) {
      b.addEventListener("click", () => {
        if (isSelected(b)) return closePanel();
        p.height = height;
        // すでに背景色があれば、その色のまま高さだけ変える
        const now = currentColor(p, markAt(view().state, p.entry.type));
        const attrs = now.role ? colorAttrs(p, { role: now.role }) : now.color ? colorAttrs(p, { color: now.color }) : null;
        if (attrs) run(setMark(p.entry.type, attrs));
        else update();
      });
    }
  }

  // ── リンク ──

  function openLink(p: LinkPanel = linkPanels[0]!): void {
    if (!p) return;
    const existing = linkRange(view().state, p.entry.type);
    if (!existing && view().state.selection.empty) return;
    const attrs = (existing?.mark.attrs ?? {}) as MarkAttrs;
    p.url.value = attrs.href ?? "";
    p.url.removeAttribute("aria-invalid");
    if (p.anchors) {
      const anchors = options.anchors();
      p.anchors.replaceChildren(
        new Option("ページ内のブロック…", ""),
        ...anchors.map((a) => new Option(a.label, `#${a.id}`)),
      );
      p.anchors.disabled = anchors.length === 0;
      p.anchors.value = "";
    }
    if (p.newTab) p.newTab.checked = attrs.target === NEW_TAB_ATTRS.target;
    for (const { name, input } of p.fields) {
      input.value = attrs[name] ?? "";
      input.removeAttribute("aria-invalid");
    }
    for (const { group, select } of p.classes) select.value = attrs[group] ?? "";
    p.remove.hidden = !existing;
    setPanel(p.entry.mark.name);
    p.url.focus();
  }

  for (const p of linkPanels) {
    const { mark, type } = p.entry;
    p.toggle.addEventListener("click", () => (open === mark.name ? closePanel() : openLink(p)));
    p.anchors?.addEventListener("change", () => {
      if (p.anchors!.value) p.url.value = p.anchors!.value;
    });
    p.panel.addEventListener("submit", (e) => {
      e.preventDefault();
      const href = p.url.value.trim();
      const checked = href && safeUrl(href) === href ? mark.attributes!.href!.check(href) : null;
      if (!checked) {
        p.url.setAttribute("aria-invalid", "true");
        return;
      }
      // 今のリンクの属性（入力欄を出していない、権限の要る属性を含む）を土台に、入力欄の分だけ変える
      const state = view().state;
      const existing = linkRange(state, type);
      const attrs: MarkAttrs = { ...emptyMarkAttrs(mark), ...((existing?.mark.attrs ?? {}) as MarkAttrs), href: checked };
      if (p.newTab) Object.assign(attrs, p.newTab.checked ? NEW_TAB_ATTRS : { target: null, rel: null });
      let invalid = false;
      for (const { name, input } of p.fields) {
        const raw = input.value.trim();
        const value = raw ? mark.attributes![name]!.check(raw) : null;
        if (raw && value === null) {
          input.setAttribute("aria-invalid", "true");
          invalid = true;
        }
        attrs[name] = value;
      }
      if (invalid) return;
      for (const { group, select } of p.classes) attrs[group] = select.value || null;
      const range = existing ?? state.selection;
      view().dispatch(state.tr.removeMark(range.from, range.to, type).addMark(range.from, range.to, type.create(attrs)));
      closePanel();
    });
    p.remove.addEventListener("click", () => {
      const range = linkRange(view().state, type);
      if (range) view().dispatch(view().state.tr.removeMark(range.from, range.to, type));
      closePanel();
    });
    $(".cancel", p.panel)!.addEventListener("click", () => closePanel());
    for (const input of [p.url, ...p.fields.map((f) => f.input)]) {
      input.addEventListener("input", () => input.removeAttribute("aria-invalid"));
    }
  }

  shadow.addEventListener("keydown", (e) => {
    if ((e as KeyboardEvent).key === "Escape" && open) {
      e.preventDefault();
      closePanel();
    }
  });

  // ── 開閉と表示 ──

  function setPanel(next: string | null): void {
    open = next;
    for (const [name, panel] of panels) panel.hidden = name !== next;
    for (const b of openButtons) b.setAttribute("aria-expanded", String(b.dataset.panel === next));
    const p = colorPanels.find((c) => c.entry.mark.name === next);
    if (p) {
      readRoleColors(p);
      p.height = currentColor(p, markAt(view().state, p.entry.type)).height ?? p.height;
    }
    update();
  }

  /** パネルを閉じる。focus: エディタにフォーカスを戻す（エディタを押して閉じるときは要らない） */
  function closePanel(focus = true): void {
    setPanel(null);
    if (focus) view().focus();
  }

  // 置き場所を決めるには配置を読むので、打つたびに読まず、フレームごとにまとめる
  let placeFrame = 0;
  function schedulePlace(): void {
    cancelAnimationFrame(placeFrame);
    placeFrame = requestAnimationFrame(place);
  }

  // 編集画面でのプレビューの見え方（倍率・見えている範囲）が変わったら、置き直す
  const offView = onPreviewView(schedulePlace);

  function place(): void {
    if (destroyed) return;
    // 文書の座標で置く。倍率の逆数で描くので、文書の座標での大きさは、描く前の大きさ（offset*）を倍率で割ったもの。
    // 間は画面の px で同じにする。横は、編集画面の枠に見えている範囲（枠を横にスクロールしているときは iframe の一部）に収める
    const { scale, left: visibleLeft, right: visibleRight } = previewView();
    const px = (n: number): number => n / scale;
    const rect = view().dom.getBoundingClientRect();
    const size = { width: px(row.offsetWidth), height: px(row.offsetHeight) };
    // 選択枠の上（ラベルの反対側の右端）に置く。上に入らなければ下に置く
    let top = rect.top - size.height - px(8);
    const above = top >= px(4);
    if (!above) top = rect.bottom + px(8);
    const left = Math.max(visibleLeft + px(4), Math.min(rect.right - size.width, visibleRight - size.width - px(4)));
    host.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)${scale === 1 ? "" : ` scale(${1 / scale})`}`;
    host.style.visibility = "";
    // パネルは文字に重ならない向きに開く。上に入らなければ下に開く
    const panel = open ? panels.get(open) : undefined;
    const panelHeight = panel ? px(panel.offsetHeight) : 0;
    bar.dataset.dir = above && top - panelHeight - px(4) >= px(4) ? "up" : "down";
  }

  function update(): void {
    if (destroyed) return;
    const state = view().state;
    for (const { entry, button: b } of toggleButtons) b.setAttribute("aria-pressed", String(markActive(state, entry.type)));
    for (const { entry, buttons } of choiceButtons) {
      const value = ((markAt(state, entry.type)?.attrs ?? {}) as MarkAttrs)[entry.control.attr] ?? "";
      for (const b of buttons) b.setAttribute("aria-pressed", String((b.dataset.value ?? "") === value));
    }

    const align = currentAlign(state);
    for (const b of alignButtons) b.setAttribute("aria-pressed", String(b.dataset.align === align));

    for (const p of colorPanels) {
      const now = currentColor(p, markAt(state, p.entry.type));
      let shown: string | null = now.color;
      for (const s of p.roleSwatches) {
        s.button.setAttribute("aria-pressed", String(now.role === s.token));
        if (now.role === s.token) shown = s.color;
      }
      for (const s of p.swatches) s.button.setAttribute("aria-pressed", String(now.role === null && s.color === now.color));
      if (p.picker && !picking) p.picker.value = now.color ?? p.colors[0]?.color ?? "#000000";
      if (p.entry.control.kind === "highlight") {
        p.glyph.style.backgroundImage = shown && now.height ? highlightBackground(shown, now.height) : "none";
        const sampleColor = shown ?? p.colors[0]?.color ?? p.roleSwatches[0]?.color ?? "#fff176";
        for (const { button: b, height, sample } of p.heights) {
          b.setAttribute("aria-pressed", String(height === p.height));
          sample.style.backgroundImage = highlightBackground(sampleColor, height);
        }
      } else {
        p.toggle.style.setProperty("--current", shown ?? "currentColor");
      }
    }

    clearButton.disabled = !hasFormatting(state, options.canEdit);
    // 動かすもの（項目・用語・説明）はカーソルの位置で決まるので、説明もそれに合わせる（変わったときだけ書き換える）
    const item = movableItem(state);
    const unit = item?.label ?? "項目";
    for (const [b, can, key, word] of [
      [moveUpButton, item?.up === true, "↑", "上へ"],
      [moveDownButton, item?.down === true, "↓", "下へ"],
    ] as const) {
      if (!b) continue;
      b.disabled = !can;
      if (unit !== movedUnit) {
        b.title = `${unit}を${word} (Alt+${key})`;
        b.setAttribute("aria-label", `${unit}を${word}`);
      }
    }
    movedUnit = unit;

    for (const p of linkPanels) {
      const inLink = linkRange(state, p.entry.type) !== null;
      p.toggle.setAttribute("aria-pressed", String(inLink));
      p.toggle.title = `${inLink ? `${p.entry.mark.label}を直す` : p.entry.mark.label} (Ctrl+K)`;
      p.toggle.disabled = !inLink && state.selection.empty && open !== p.entry.mark.name;
    }
    schedulePlace();
  }

  /** パレット（差し替えは、好きな色を許すマークにだけ効く） */
  function paletteOf(entry: Entry<"color" | "highlight">): readonly ColorChoice[] {
    const override = entry.control.kind === "highlight" ? options.highlightColors : options.textColors;
    return override && entry.control.custom ? override : entry.control.colors;
  }

  return {
    host,
    place: schedulePlace,
    update,
    openLink: () => openLink(),
    pickerOpen: () => picking,
    destroy(): void {
      destroyed = true;
      cancelAnimationFrame(placeFrame);
      offView();
      doc.removeEventListener("mousedown", onDocumentMouseDown, true);
      host.remove();
    },
  };
}

/** 押してもパネルを閉じないもの: 色見本・高さ・ピッカー・リンクの入力欄と、パネルを開くボタン（開閉は自分で行う） */
const KEEP_PANEL_OPEN = ".swatch, [data-height], .picker, form, .open";

/** 選んでいる色の見本・高さか（もう一度押したらパネルを閉じる） */
function isSelected(button: HTMLElement): boolean {
  return button.getAttribute("aria-pressed") === "true";
}

/** 文字の色・背景色のパネル。役割の見本の色は、開いたときにページで効いている色を入れる */
function colorPanelHtml({ mark, control }: Entry<"color" | "highlight">, colors: readonly ColorChoice[]): string {
  const esc = escapeHtml;
  const highlight = control.kind === "highlight";
  const swatch = (className: string, label: string, data: string, color = ""): string =>
    `<button type="button" class="${className}" ${data} title="${esc(label)}" aria-label="${esc(label)}"${
      color ? ` style="--swatch:${esc(color)}"` : ""
    }></button>`;
  const heights =
    control.kind === "highlight"
    ? `<div class="heights">${control.heights
        .map((h) => `<button type="button" data-height="${h}"><span class="sample">あ</span>${HEIGHT_LABELS[h]}</button>`)
        .join("")}</div>`
    : "";
  const roles =
    control.roles.length > 0
      ? `<p class="section">役割（ページの色）</p><div class="swatches">${control.roles
          .map((r) => swatch("swatch role", r.label, `data-role="${esc(r.name)}"`, r.color))
          .join("")}</div>`
      : "";
  const none = swatch("swatch none", highlight ? "背景色なし" : "既定の色", 'data-color=""');
  const palette = colors.map((c) => swatch("swatch", c.label, `data-color="${esc(c.color)}"`, c.color)).join("");
  const picker = control.custom ? '<label class="picker"><input type="color" /> その他の色</label>' : "";
  const hint = highlight ? "選んでいる高さか色をもう一度クリックすると閉じます" : "選んでいる色をもう一度クリックすると閉じます";
  return `
    <div class="panel" data-panel="${esc(mark.name)}" hidden>
      ${heights}
      ${roles}
      ${roles ? '<p class="section">色</p>' : ""}
      <div class="swatches">${none}${palette}</div>
      ${picker}
      <p class="hint">${hint}</p>
    </div>`;
}

/** リンクのパネル。宣言した追加の属性と class の入力欄は、編集できる人にだけ出す */
function linkPanelHtml({ mark, control }: Entry<"link">, canEditAttribute: (mark: TextMark, name: string) => boolean): string {
  const esc = escapeHtml;
  const fields = Object.entries(mark.attributes ?? {})
    .filter(([name]) => !LINK_ATTRIBUTES.includes(name) && canEditAttribute(mark, name))
    .map(
      ([name, rule]) =>
        `<label class="field"><span>${esc(rule.label ?? name)}</span><input type="text" spellcheck="false" data-attribute="${esc(name)}" /></label>`,
    )
    .join("");
  const classes = Object.entries(mark.classes ?? {})
    .map(
      ([group, names]) =>
        `<label class="field"><span>${esc(group)}</span><select data-group="${esc(group)}"><option value="">なし</option>${names
          .map((n) => `<option value="${esc(n)}">${esc(n)}</option>`)
          .join("")}</select></label>`,
    )
    .join("");
  return `
    <form class="panel link-panel" data-panel="${esc(mark.name)}" hidden>
      <div class="url-row">
        <input type="text" name="href" inputmode="url" spellcheck="false" placeholder="https://" aria-label="${esc(mark.attributes?.href?.label ?? "リンク先")}" />
      </div>
      ${control.anchors ? '<select name="anchors" aria-label="ページ内のブロック"></select>' : ""}
      ${control.newTab ? '<label class="check"><input type="checkbox" name="newTab" /> 新しいタブで開く</label>' : ""}
      ${fields}${classes}
      <div class="actions">
        <button type="button" class="remove">外す</button>
        <span class="spacer"></span>
        <button type="button" class="cancel">取消</button>
        <button type="submit" class="apply">設定</button>
      </div>
    </form>`;
}

const CSS = `
  :host { all: initial; }
  .bar {
    position: relative;
    font: 13px/1 system-ui, sans-serif; color: #1f2328;
  }
  .row, .panel {
    background: #fff; border: 1px solid #d0d7de; border-radius: 6px;
    box-shadow: 0 4px 12px rgb(0 0 0 / 0.12);
  }
  .row { display: flex; align-items: center; gap: 2px; padding: 3px; }
  .sep { width: 1px; height: 18px; margin: 0 3px; background: #d0d7de; }
  button {
    min-width: 28px; height: 26px; padding: 0 6px; border: 0; border-radius: 4px;
    background: transparent; color: inherit; font: inherit; cursor: pointer;
  }
  button:hover:not(:disabled) { background: #f3f4f6; }
  button[aria-pressed="true"], button[aria-expanded="true"] { background: #ddf4ff; color: #0969da; }
  button:disabled { color: #8c959f; cursor: default; }
  .glyph-italic .glyph { font-style: italic; font-family: Georgia, serif; }
  .glyph-underline .glyph { text-decoration: underline; }
  .align, .move { display: inline-grid; place-items: center; padding: 0; }
  .glyph { display: inline-block; padding: 0 3px; font-weight: 600; line-height: 16px; }
  .toggle .glyph { font-weight: inherit; }
  .glyph-strong .glyph { font-weight: 700; }
  .color-glyph { border-bottom: 3px solid var(--current, currentColor); }
  .clear-glyph { position: relative; font-family: Georgia, serif; }
  .clear-glyph::after {
    content: ""; position: absolute; left: -1px; right: -1px; top: 50%;
    border-top: 1.5px solid currentColor; transform: rotate(-45deg);
  }
  .hint { margin: 0; color: #59636e; font-size: 11px; }
  .section { margin: 0; color: #59636e; font-size: 11px; }

  .panel {
    position: absolute; right: 0; padding: 8px;
    display: flex; flex-direction: column; gap: 8px;
  }
  .panel[hidden] { display: none; }
  .bar[data-dir="up"] .panel { bottom: calc(100% + 4px); }
  .bar[data-dir="down"] .panel { top: calc(100% + 4px); }
  .swatches { display: grid; grid-template-columns: repeat(5, 24px); gap: 6px; }
  .swatch {
    min-width: 0; width: 24px; height: 24px; padding: 0; border-radius: 4px;
    background: var(--swatch); box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.15);
  }
  .swatch:hover:not(:disabled) { background: var(--swatch); box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.4); }
  .swatch[aria-pressed="true"] { background: var(--swatch); outline: 2px solid #0969da; outline-offset: 1px; }
  .swatch.role { border-radius: 50%; }
  .swatch.none, .swatch.none:hover, .swatch.none[aria-pressed="true"] {
    background: linear-gradient(to top right, #fff calc(50% - 1px), #cf222e calc(50% - 1px) calc(50% + 1px), #fff calc(50% + 1px));
  }
  .heights { display: flex; gap: 4px; }
  .heights button { display: flex; flex-direction: column; align-items: center; gap: 3px; height: auto; padding: 4px 6px; font-size: 11px; }
  .sample { font-size: 16px; line-height: 1.2; padding: 0 2px; }
  .picker { display: flex; align-items: center; gap: 6px; cursor: pointer; white-space: nowrap; }
  .picker input { width: 28px; height: 22px; padding: 0; border: 1px solid #d0d7de; border-radius: 4px; background: none; cursor: pointer; }

  .link-panel { width: 280px; gap: 6px; }
  .link-panel input[type="text"], .link-panel select {
    width: 100%; height: 26px; padding: 0 6px; box-sizing: border-box;
    border: 1px solid #d0d7de; border-radius: 4px; font: inherit; background: #fff;
  }
  .link-panel input[aria-invalid="true"] { border-color: #cf222e; outline-color: #cf222e; }
  .field { display: flex; flex-direction: column; gap: 3px; color: #59636e; font-size: 11px; }
  .check { display: flex; align-items: center; gap: 6px; }
  .actions { display: flex; align-items: center; gap: 4px; }
  .spacer { flex: 1; }
  .remove { color: #cf222e; }
  .apply { background: #0969da; color: #fff; }
  .apply:hover:not(:disabled) { background: #0860ca; }
`;
