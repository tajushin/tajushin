import { editable, headingComponent, valid } from "tajushin/blocks/html";
import { html, propString } from "tajushin/renderer";
import { accentHeading } from "./definition";

// 装飾見出しの描き方。見出しの描き方に、自分の Definition と上書きする区画を渡す
//   attrs   … 一番外の要素（h1〜h6）に、装飾のクラスと線の色（CSS の変数）を足す
//   content … 見出しの文字の前に、上の小さな文字を足す（編集時は空でも出し、その場で書けるようにする）

export const accentHeadingComponent = headingComponent(accentHeading, {
  attrs: ({ props }) => ({
    class: "demo-accent-heading",
    style: `--demo-accent: ${valid(accentHeading.props.accent, props.accent)}`,
  }),
  content: ({ props, ctx }, base) => {
    const eyebrow = propString(props.eyebrow);
    if (ctx.mode === "publish" && !eyebrow) return base;
    const small = html`<small class="demo-accent-heading__eyebrow"${editable(ctx, "eyebrow", "（上の小さな文字）")}>${eyebrow}</small>`;
    return html`${small}${base}`;
  },
});
