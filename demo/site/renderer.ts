import { createHtmlRenderer, escapeHtml, propString, safeUrl } from "tajushin/renderer";

// サイトが用意する Renderer。公開画面とプレビューで同じものを使う。
// このファイルを保存すると、HMR で公開画面とプレビューの両方が描き直される

export const renderer = createHtmlRenderer({
  "demo:page": ({ slots }) => `<div class="page">${slots.main ?? ""}</div>`,

  "demo:text": ({ props, ctx }) => {
    const text = propString(props.text);
    if (!text.trim()) {
      // 空のテキストは公開時には何も出さない。編集時は選べるように目印を出す
      return ctx.mode === "edit" ? `<div class="text text--empty">（空のテキスト）</div>` : "";
    }
    const paragraphs = text
      .split(/\n{2,}/)
      .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
      .join("");
    return `<div class="text">${paragraphs}</div>`;
  },

  "demo:button": ({ props }) => {
    const variant = propString(props.variant) === "secondary" ? "secondary" : "primary";
    const href = escapeHtml(safeUrl(propString(props.href, "#")));
    const label = escapeHtml(propString(props.label));
    return `<p class="button-block"><a class="button button--${variant}" href="${href}">${label}</a></p>`;
  },
});
