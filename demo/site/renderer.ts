import {
  HTML_BLOCK,
  createHtmlRenderer,
  editableProp,
  escapeHtml,
  propString,
  safeUrl,
  sanitizeHtml,
} from "tajushin/renderer";

// サイトが用意する Renderer。公開画面とプレビューで同じものを使う。
// このファイルを保存すると、HMR で公開画面とプレビューの両方が描き直される

export const renderer = createHtmlRenderer({
  "demo:page": ({ slots }) => `<div class="page">${slots.main ?? ""}</div>`,

  "demo:text": ({ props, ctx }) => {
    // 保存された HTML は、許したタグだけに絞ってから出す
    const html = sanitizeHtml(propString(props.text), HTML_BLOCK);
    const empty = !html.replace(/<[^>]*>/g, "").trim() && !html.includes("<br");
    if (ctx.mode === "publish") return empty ? "" : `<div class="text">${html}</div>`;
    // 編集時は空でも要素を出す（選べるように、その場で書けるように）。中身は値だけにする
    return `<div class="text${empty ? " text--empty" : ""}"${editableProp(ctx, "text")}>${empty ? "" : html}</div>`;
  },

  "demo:button": ({ props }) => {
    const variant = propString(props.variant) === "secondary" ? "secondary" : "primary";
    const href = escapeHtml(safeUrl(propString(props.href, "#")));
    const label = escapeHtml(propString(props.label));
    return `<p class="button-block"><a class="button button--${variant}" href="${href}">${label}</a></p>`;
  },
});
