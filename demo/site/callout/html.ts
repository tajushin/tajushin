import { frameComponent, valid } from "tajushin/blocks/html";
import { html } from "tajushin/renderer";
import { callout } from "./definition";

// お知らせ枠の描き方。枠線の描き方に、自分の Definition と上書きする区画を渡す
//   attrs … 一番外の要素に、種類のクラスを足す（背景色は callout.css）
//   title … 見出しの文字の前に、種類の印を足す（見出しがあるときだけ出る）

export const calloutComponent = frameComponent(callout, {
  attrs: ({ props }) => ({ class: `demo-callout demo-callout--${valid(callout.props.tone, props.tone)}` }),
  title: ({ props }, base) => {
    const tone = valid(callout.props.tone, props.tone);
    return html`<span class="demo-callout__mark" aria-hidden="true">${tone === "warning" ? "!" : "i"}</span>${base}`;
  },
});
