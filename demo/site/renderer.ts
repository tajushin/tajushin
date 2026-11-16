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
import { image } from "./definitions";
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

  // テンプレート固有ブロック（そのテンプレートで開いたときだけ描かれる）
  ...templateBlockComponents,
});

const HEADING_LEVELS = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);
/** 値が Definition の props の定義（範囲・選択肢）に合えばその値、合わなければ既定値 */
function valid<S extends PropSpec>(spec: S, value: Json | undefined): S["default"] {
  return value !== undefined && checkPropValue(spec, value) === null ? (value as S["default"]) : spec.default;
}

/** 文字も改行も無い HTML か */
function isEmpty(html: string): boolean {
  return !html.replace(/<[^>]*>/g, "").trim() && !html.includes("<br");
}
