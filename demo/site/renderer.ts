import { checkPropValue, type Json, type PropSpec } from "tajushin/core";
import {
  HTML_BLOCK,
  HTML_INLINE,
  createHtmlRenderer,
  editableProp,
  escapeHtml,
  propString,
  safeImageUrl,
  safeUrl,
  sanitizeHtml,
} from "tajushin/renderer";
import { GRID_MAX_COLUMNS, grid, image } from "./definitions";
import { templateBlockComponents } from "./template-blocks";

// サイトが用意する Renderer。公開画面とプレビューで同じものを使う。
// このファイルを保存すると、HMR で公開画面とプレビューの両方が描き直される

export const renderer = createHtmlRenderer({
  "demo:page": ({ slots }) => `<div class="page">${slots.main ?? ""}</div>`,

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
      return `<div class="grid__cell grid__cell--empty"><span class="grid__placeholder">空きマス</span></div>`;
    }
    return `<div class="grid__cell">${content}</div>`;
  },
  // #endregion grid

  // #region disclosure
  "demo:disclosure": ({ node, props, slots, ctx }) => {
    const level = DISCLOSURE_LEVELS.has(propString(props.level)) ? propString(props.level) : "h3";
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
    const open = propString(props.initial) === "open";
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

  // テンプレート固有ブロック（そのテンプレートで開いたときだけ描かれる）
  ...templateBlockComponents,
});

const HEADING_LEVELS = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);
const DISCLOSURE_LEVELS = new Set(["h2", "h3", "h4", "h5", "h6"]);

/**
 * グリッドの grid-template-columns。列ごとに、1fr にした列は残りを分ける幅、そうでない列は % の幅にする（どれも 1fr なら等幅）。
 * % は列の間隔を除いた横幅に対する割合にする（50% と 50% でちょうど収まる）
 */
function gridColumns(props: ResolvedProps, columns: number, columnGap: number): string {
  const tracks: string[] = [];
  for (let i = 1; i <= Math.min(columns, GRID_MAX_COLUMNS); i++) {
    const fr = gridProps[`fr${i}`];
    const percent = gridProps[`percent${i}`];
    if (!fr || !percent || valid(fr, props[`fr${i}`]) !== false) {
      tracks.push("minmax(0, 1fr)");
      continue;
    }
    const ratio = Number(valid(percent, props[`percent${i}`])) / 100;
    tracks.push(`calc((100% - ${(columns - 1) * columnGap}px) * ${ratio})`);
  }
  return tracks.join(" ");
}

type ResolvedProps = Readonly<Record<string, Json>>;
/** 列ごとの幅の props（width1〜4・percent1〜4）は名前で引く */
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
