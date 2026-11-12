import {
  HTML_BLOCK,
  HTML_INLINE,
  createHtmlRenderer,
  editableProp,
  escapeHtml,
  propString,
  safeUrl,
  sanitizeHtml,
} from "tajushin/renderer";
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

  // テンプレート固有ブロック（そのテンプレートで開いたときだけ描かれる）
  ...templateBlockComponents,
});

const HEADING_LEVELS = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);

/** 文字も改行も無い HTML か */
function isEmpty(html: string): boolean {
  return !html.replace(/<[^>]*>/g, "").trim() && !html.includes("<br");
}
