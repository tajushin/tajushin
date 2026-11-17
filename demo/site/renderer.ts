import { checkPropValue, type Json, type PropSpec } from "tajushin/core";
import {
  HTML_BLOCK,
  HTML_DL,
  HTML_INLINE,
  HTML_LIST,
  createHtmlRenderer,
  editableProp,
  escapeHtml,
  type RenderContext,
  propString,
  safeImageUrl,
  type HtmlComponent,
  safeUrl,
  sanitizeHtml,
} from "tajushin/renderer";
import { button, disclosure, divider, frame, grid, heading, image, list, page, text } from "./definitions";
import { templateBlockComponents } from "./template-blocks";

// サイトが用意する Renderer。公開画面とプレビューで同じものを使う。
// このファイルを保存すると、HMR で公開画面とプレビューの両方が描き直される

// ── 余白（全ブロック共通の設定） ──

/** 余白の props と、CSS の変数の辺の名前 */
const MARGIN_SIDES = [
  ["marginTop", "top"],
  ["marginBottom", "bottom"],
  ["marginLeft", "left"],
  ["marginRight", "right"],
] as const;
/** ブロックの余白の props → ページの共通の余白の props */
const PAGE_KEYS = {
  marginTop: "blockMarginTop",
  marginBottom: "blockMarginBottom",
  marginLeft: "blockMarginLeft",
  marginRight: "blockMarginRight",
} as const;
/** 余白の設定を持つブロックの型 */
const BLOCK_DEFINITIONS = [heading, text, button, image, grid, disclosure, list, divider, frame];

/**
 * 余白の設定を持つブロックの描き方を包み、描いた HTML の一番外側の要素に block クラスと余白の変数（--block-margin-*）を足す。
 * 変数を渡すのは、値のある辺と、型ごとの既定のある辺（見出しの上など）だけ。ほかの辺は site.css が共通の余白を使う
 */
function withBlockMargins(components: Record<string, HtmlComponent>): Record<string, HtmlComponent> {
  const wrapped = { ...components };
  for (const def of BLOCK_DEFINITIONS) {
    const component = components[def.type];
    if (!component) continue;
    const specs: Readonly<Record<string, PropSpec>> = def.props;
    wrapped[def.type] = async (args) => addBlockAttributes(await component(args), marginVars(specs, args.props));
  }
  return wrapped;
}

function marginVars(specs: Readonly<Record<string, PropSpec>>, props: ResolvedProps): string[] {
  return MARGIN_SIDES.flatMap(([key, side]) => {
    const spec = specs[key];
    if (spec?.kind !== "number") return [];
    const value = props[key];
    if (value !== undefined && checkPropValue(spec, value) === null) return [`--block-margin-${side}: ${value}rem`];
    return spec.inherit === undefined ? [`--block-margin-${side}: ${spec.default}rem`] : [];
  });
}

/** HTML の先頭の要素に block クラスを足し、style に vars を足す（描いた要素が無ければそのまま） */
function addBlockAttributes(html: string, vars: string[]): string {
  return html.replace(/^<([a-zA-Z][\w-]*)([^>]*)>/, (_tag, name: string, attrs: string) => {
    let out = /\sclass="/.test(attrs) ? attrs.replace(/\sclass="/, ' class="block ') : `${attrs} class="block"`;
    if (vars.length > 0) {
      const added = vars.join("; ");
      out = /\sstyle="/.test(out) ? out.replace(/\sstyle="([^"]*)"/, (_s, style: string) => ` style="${style}; ${added}"`) : `${out} style="${added}"`;
    }
    return `<${name}${out}>`;
  });
}


export const renderer = createHtmlRenderer(withBlockMargins({
  // 全ブロック共通の余白を、CSS の変数（--page-block-margin-*）で渡す。各ブロックの余白の既定になる
  "demo:page": ({ props, slots }) => {
    const vars = MARGIN_SIDES.map(([key, side]) => `--page-block-margin-${side}: ${valid(page.props[PAGE_KEYS[key]]!, props[PAGE_KEYS[key]])}rem`);
    return `<div class="page" style="${vars.join("; ")}">${slots.main ?? ""}</div>`;
  },

  "demo:heading": ({ props, ctx }) => {
    const level = HEADING_LEVELS.has(propString(props.level)) ? propString(props.level) : "h2";
    const html = sanitizeHtml(propString(props.text), HTML_INLINE);
    const empty = isEmpty(html);
    if (ctx.mode === "publish") return empty ? "" : `<${level} class="heading">${html}</${level}>`;
    return `<${level} class="heading${empty ? " heading--empty" : ""}"${editableProp(ctx, "text")}>${empty ? "" : html}</${level}>`;
  },

  "demo:text": ({ props, ctx }) => {
    // 保存された HTML は、許したタグだけに絞ってから出す
    const html = sanitizeHtml(propString(props.text), HTML_BLOCK);
    const empty = isEmpty(html);
    if (ctx.mode === "publish") return empty ? "" : `<div class="text">${html}</div>`;
    // 編集時は空でも要素を出す（選べるように、その場で書けるように）。中身は値だけにする
    return `<div class="text${empty ? " text--empty" : ""}"${editableProp(ctx, "text")}>${empty ? "" : html}</div>`;
  },

  "demo:button": ({ props, ctx }) => {
    const variant = propString(props.variant) === "secondary" ? "secondary" : "primary";
    const href = escapeHtml(safeUrl(propString(props.href, "#")));
    const label = escapeHtml(propString(props.label));
    // ラベルはその場で編集できる。中身はエスケープした値だけにする
    return `<p class="button-block"><a class="button button--${variant}" href="${href}"${editableProp(ctx, "label")}>${label}</a></p>`;
  },

  // #region image
  "demo:image": ({ props, ctx }) => {
    // 編集中に選んだまだ保存していない画像は blob: の URL になっている。safeImageUrl はそれも通す
    const src = escapeHtml(safeImageUrl(propString(props.src)));
    const alt = escapeHtml(propString(props.alt));
    // 幅の上限は figure に掛ける（キャプションも画像の幅で折り返す）。100% なら何も付けない
    const width = valid(image.props.width, props.width);
    const align = valid(image.props.align, props.align);
    const classes = ["image", `image--${align}`, ...(src ? [] : ["image--empty"])].join(" ");
    const style = width < 100 ? ` style="--image-width: ${width}%"` : "";
    const figure = `<figure class="${classes}"${style}>`;
    // キャプションは見出しと同じ、リンクの無いリッチテキスト。許したタグだけに絞ってから出す
    const html = sanitizeHtml(propString(props.caption), HTML_INLINE);
    const caption = isEmpty(html) ? "" : html;
    if (ctx.mode === "publish") {
      if (!src) return "";
      const figcaption = caption ? `<figcaption>${caption}</figcaption>` : "";
      return `${figure}<img src="${src}" alt="${alt}" loading="lazy">${figcaption}</figure>`;
    }
    // 編集時は、画像が無くても枠を出し、キャプションが空でもその場で書けるようにする
    const img = src ? `<img src="${src}" alt="${alt}">` : `<div class="image__empty">画像を選んでください</div>`;
    const empty = caption ? "" : " image__caption--empty";
    return `${figure}${img}<figcaption class="image__caption${empty}"${editableProp(ctx, "caption")}>${caption}</figcaption></figure>`;
  },
  // #endregion image

  // #region grid
  "demo:grid": ({ props, slots, ctx }) => {
    const columns = valid(grid.props.columns, props.columns);
    const columnGap = valid(grid.props.columnGap, props.columnGap);
    const rowGap = valid(grid.props.rowGap, props.rowGap);
    const stack = valid(grid.props.narrow, props.narrow) === "stack";
    // 列の幅は CSS の変数で渡す（狭い画面で 1 列にするとき、サイトの CSS が上書きできるように）。値はどれも検査した数値から作る
    const style = `--grid-columns: ${gridColumns(props, columns, columnGap)}; --grid-column-gap: ${columnGap}px; --grid-row-gap: ${rowGap}px`;
    // 編集時は、グリッドの内側に掴める余白を付ける（間隔が 0 だとマスで埋まり、グリッド自身を選べなくなるため）
    const classes = ["grid", ...(stack ? ["grid--stack"] : []), ...(ctx.mode === "edit" ? ["grid--edit"] : [])].join(" ");
    return `<div class="${classes}" style="${style}">${slots.cells ?? ""}</div>`;
  },

  "demo:grid-cell": ({ node, slots, ctx }) => {
    const content = slots.content ?? "";
    // 編集時は、空いたマスにも枠を出す（選んでブロックを追加できるように）
    if (ctx.mode === "edit" && (node.slots.content ?? []).length === 0) {
      return `<div class="grid__cell grid__cell--empty">空きマス</div>`;
    }
    return `<div class="grid__cell">${content}</div>`;
  },
  // #endregion grid

  // #region disclosure
  "demo:disclosure": ({ node, props, slots, ctx }) => {
    const level = valid(disclosure.props.level, props.level);
    const title = sanitizeHtml(propString(props.title), HTML_INLINE);
    const empty = isEmpty(title);
    const icon = `<span class="disclosure__icon" aria-hidden="true"></span>`;
    const content = slots.content ?? "";
    // 中身。外側（panel）の grid-template-rows を 0fr ↔ 1fr で切り替え、内側（inner）を overflow: hidden で切り取る
    const panel = (attrs: string, body: string) =>
      `<div class="disclosure__panel"${attrs}><div class="disclosure__inner"><div class="disclosure__body">${body}</div></div></div>`;

    if (ctx.mode === "edit") {
      // 編集時は常に開き、見出しはボタンにしない（ボタンの中ではその場で編集できない。クリックは選択に使う）
      const titleClass = `disclosure__title${empty ? " disclosure__title--empty" : ""}`;
      const body = (node.slots.content ?? []).length > 0 ? content : `<p class="disclosure__empty">中身なし</p>`;
      return (
        `<div class="disclosure disclosure--open">` +
        `<${level} class="disclosure__heading"><span class="disclosure__toggle">` +
        `<span class="${titleClass}"${editableProp(ctx, "title")}>${empty ? "" : title}</span>${icon}</span></${level}>` +
        panel("", body) +
        `</div>`
      );
    }
    const open = valid(disclosure.props.initial, props.initial) === "open";
    const id = escapeHtml(`disclosure-${node.key}`);
    return (
      `<div class="disclosure${open ? " disclosure--open" : ""}">` +
      `<${level} class="disclosure__heading">` +
      `<button type="button" class="disclosure__toggle" aria-expanded="${open}" aria-controls="${id}">` +
      `<span class="disclosure__title">${title}</span>${icon}</button></${level}>` +
      panel(` id="${id}"`, content) +
      `</div>`
    );
  },
  // #endregion disclosure

  // #region list
  "demo:list": ({ props, ctx }) => {
    const tag = valid(list.props.marker, props.marker);
    // 値は項目（li）・組（div）だけ。許したタグだけに絞ってから、ul・ol・dl で包む
    const dl = tag === "dl";
    const key = dl ? "entries" : "items";
    const html = sanitizeHtml(propString(props[key]), dl ? HTML_DL : HTML_LIST);
    const empty = isEmpty(html);
    const classes = ["list"];
    let style = "";
    if (dl) {
      const layout = valid(list.props.layout, props.layout);
      classes.push("list--dl", `list--${layout}`);
      if (layout === "side") style = ` style="--term-width: ${valid(list.props.termWidth, props.termWidth)}%"`;
    }
    if (ctx.mode === "publish") return empty ? "" : `<${tag} class="${classes.join(" ")}"${style}>${html}</${tag}>`;
    // 編集時は空でも要素を出す。ul・ol・dl そのものをその場で編集する（中身は値だけにする）
    if (empty) classes.push("list--empty");
    return `<${tag} class="${classes.join(" ")}"${style}${editableProp(ctx, key)}>${empty ? "" : html}</${tag}>`;
  },
  // #endregion list

  // #region lines
  "demo:divider": ({ node, props, ctx }) => {
    const vars = lineVars("divider", divider.props, props).join("; ");
    const title = lineTitle("divider", node.key, props, ctx);
    if (ctx.mode === "publish" && !title.html) return `<hr class="divider" style="${vars}">`;
    // 見出しがあるときと編集時は、線と見出しを包む。編集時は線の上下に掴める余白を付ける（余白の分だけ外側の余白を減らし、
    // 見た目の位置は変えない）
    const named = title.id ? ` aria-labelledby="${title.id}"` : "";
    const edit = ctx.mode === "edit" ? " divider-box--edit" : "";
    return `<div class="divider-box${edit}" style="${vars}"><hr class="divider"${named}>${title.html}</div>`;
  },

  "demo:frame": ({ node, props, slots, ctx }) => {
    const vars = [
      ...lineVars("frame", frame.props, props),
      `--frame-padding: ${valid(frame.props.padding, props.padding)}px`,
      `--frame-radius: ${valid(frame.props.radius, props.radius)}px`,
    ].join("; ");
    const empty = (node.slots.content ?? []).length === 0;
    // 編集時は、中身が空でも枠を出す（選んでブロックを追加できるように）
    const content = ctx.mode === "edit" && empty ? `<p class="frame__empty">中身なし</p>` : (slots.content ?? "");
    // 見出しは上の線に重ねる。見出しがあれば、それを枠（role="group"）の名前にする
    const title = lineTitle("frame", node.key, props, ctx);
    const group = title.id ? ` role="group" aria-labelledby="${title.id}"` : "";
    return `<div class="frame${title.html ? " frame--titled" : ""}" style="${vars}"${group}>${title.html}${content}</div>`;
  },
  // #endregion lines

  // テンプレート固有ブロック（そのテンプレートで開いたときだけ描かれる）
  ...templateBlockComponents,
}));

const HEADING_LEVELS = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);

/**
 * グリッドの grid-template-columns。列ごとに、1fr にした列は残りを分ける幅、そうでない列は % の幅にする（どれも 1fr なら等幅）。
 * % は列の間隔を除いた横幅に対する割合にする（50% と 50% でちょうど収まる）
 */
function gridColumns(props: ResolvedProps, columns: number, columnGap: number): string {
  const tracks: string[] = [];
  // columns は検査した値（1〜4）なので、fr1〜4・percent1〜4 はどれもある
  for (let i = 1; i <= columns; i++) {
    const fr = gridProps[`fr${i}`]!;
    const percent = gridProps[`percent${i}`]!;
    if (valid(fr, props[`fr${i}`]) !== false) {
      tracks.push("minmax(0, 1fr)");
      continue;
    }
    const ratio = Number(valid(percent, props[`percent${i}`])) / 100;
    tracks.push(`calc((100% - ${(columns - 1) * columnGap}px) * ${ratio})`);
  }
  return tracks.join(" ");
}

type ResolvedProps = Readonly<Record<string, Json>>;


/**
 * 線に重ねる見出し（区切り線・枠線）。線の上の位置は、CSS が最初の行の揃え（text-align）から決める（編集中に揃えを変えてもすぐ動く）。
 * 編集時は空でも出す（その場で書けるように）。公開時は見出しがあるときだけ出し、名前に使う id を返す
 */
function lineTitle(name: string, key: string, props: ResolvedProps, ctx: RenderContext): { html: string; id: string | null } {
  const html = sanitizeHtml(propString(props.title), HTML_INLINE);
  const has = !isEmpty(html);
  const classes = `line-title ${name}__title`;
  if (ctx.mode === "edit") {
    return { html: `<span class="${classes}${has ? "" : " line-title--empty"}"${editableProp(ctx, "title")}>${has ? html : ""}</span>`, id: null };
  }
  if (!has) return { html: "", id: null };
  const id = escapeHtml(`${name}-title-${key}`);
  return { html: `<span class="${classes}" id="${id}">${html}</span>`, id };
}

/** 線の種類・太さ・色を、CSS の変数（--{name}-style・-width・-color）にする。値はどれも Definition で検査したもの */
function lineVars(
  name: string,
  specs: { lineStyle: PropSpec; lineWidth: PropSpec; lineColor: PropSpec },
  props: ResolvedProps,
): string[] {
  return [
    `--${name}-style: ${valid(specs.lineStyle, props.lineStyle)}`,
    `--${name}-width: ${valid(specs.lineWidth, props.lineWidth)}px`,
    `--${name}-color: ${valid(specs.lineColor, props.lineColor)}`,
  ];
}
/** 列ごとの幅の props（fr1〜4・percent1〜4）は名前で引く */
const gridProps: Readonly<Record<string, PropSpec>> = grid.props;
/** 値が Definition の props の定義（範囲・選択肢）に合えばその値、合わなければ既定値 */
function valid<S extends PropSpec>(spec: S, value: Json | undefined): Widen<S["default"]> {
  return (value !== undefined && checkPropValue(spec, value) === null ? value : spec.default) as Widen<S["default"]>;
}

/** 既定値のリテラル型（"left"・100 など）を、値の型（string・number）に広げる */
type Widen<T> = T extends number ? number : T extends string ? string : T;

/** 文字も改行も無い HTML か */
function isEmpty(html: string): boolean {
  return !html.replace(/<[^>]*>/g, "").trim() && !html.includes("<br");
}
