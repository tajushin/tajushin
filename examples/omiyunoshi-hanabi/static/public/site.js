// site.js（static 版） — 編集できる区画の型（Definition）と描き方（Renderer）。編集画面（editor.js）とプレビュー（page.js）が読む。
// 公開ページは、保存のときに描いた HTML が埋め込まれているので、これを読まない。
// htmx 版の site.js との違いは、特別なお知らせの初めの内容（createFirst）だけ。
//
// 編集できる区画は 2 つ（areas のキーは、config.php の pages の ID と同じ）。区画ごとに 1 つのページとして保存する。
//   alert … 特別なお知らせ欄（index.html の #alert-content）。開催の可否・天気が怪しいとき・緊急の案内の文
//   news  … おしらせ（index.html の #news-content）。見出しと本文の項目の並び
// どちらの区画にも、その区画のために作ったブロックだけを置ける（基本ブロックセットは使わない）。
// 実行委員が直しても、ページの見た目（LP のデザイン）が崩れないように、置けるものと形を絞った。
// 基本ブロックを使わず、ページ（ルート）の型にも余白の props が無いので、tajushin-slot と commonMarginStyle は付けない
// （どちらも基本ブロックの余白のためのもの）。
import { blockComponent, editable, richText } from "tajushin/blocks/html";
import { Registry, defineType } from "tajushin/core";
import { HTML_BLOCK_FORMAT, createHtmlRenderer, html, propString } from "tajushin/renderer";

// ───────────── 特別なお知らせ ─────────────

/** 特別なお知らせの文。段落・太字・リンクなどを使える */
export const alertMessage = defineType({
  type: "omiyunoshi:alert-message",
  version: 1,
  groups: ["block"],
  props: {
    text: { kind: "richText", format: "html-block", label: "文", default: "" },
  },
  slots: {},
  editor: { label: "お知らせの文" },
});

/** 特別なお知らせ欄（ルート）。文を並べる。文が 1 つも無ければ、公開ページでは欄ごと出さない（index.html の CSS） */
export const alertArea = defineType({
  type: "omiyunoshi:alert",
  version: 1,
  groups: [],
  props: {},
  slots: { messages: { kind: "blocks", accept: { types: [alertMessage.type] }, label: "お知らせの文" } },
  editor: { label: "特別なお知らせ" },
});

// ───────────── おしらせ ─────────────

/** おしらせの 1 件。見出しと本文 */
export const newsItem = defineType({
  type: "omiyunoshi:news-item",
  version: 1,
  groups: ["block"],
  props: {
    title: { kind: "string", label: "見出し", default: "", inline: true },
    body: { kind: "richText", format: "html-block", label: "本文", default: "" },
  },
  slots: {},
  editor: { label: "おしらせ" },
});

/** おしらせの一覧（ルート） */
export const newsArea = defineType({
  type: "omiyunoshi:news",
  version: 1,
  groups: [],
  props: {},
  slots: { items: { kind: "blocks", accept: { types: [newsItem.type] }, label: "おしらせ" } },
  editor: { label: "おしらせの一覧" },
});

// ───────────── 描き方 ─────────────

/**
 * 4 つの型の描き方。マークアップと class は、LP（index.html）のもとの HTML と同じにする（CSS は index.html）。
 *   特別なお知らせ: <div class="alert__messages"><div class="alert__text"><p>…</p></div>…</div>
 *   おしらせ:       <ul class="rows"><li><span class="rows__name">見出し</span><div class="rows__body"><p>…</p></div></li>…</ul>
 * 公開時、中身の無い項目は何も出さない。編集時は空でも出し、その場で書けるように目印の文言を出す
 */
export const renderer = createHtmlRenderer({
  [alertArea.type]: ({ slots }) => html`<div class="alert__messages">${slots.messages ?? ""}</div>`,

  [alertMessage.type]: blockComponent(alertMessage, ({ props, ctx }) => {
    // 保存された HTML は、形式の許可リストに通してから出す（richText が sanitizeText に通す）
    const text = richText(props.text, HTML_BLOCK_FORMAT, ctx);
    if (ctx.mode === "publish" && !text) return "";
    return html`<div class="alert__text"${editable(ctx, "text", "（お知らせの文）")}>${text ?? ""}</div>`;
  }),

  [newsArea.type]: ({ slots }) => html`<ul class="rows">${slots.items ?? ""}</ul>`,

  [newsItem.type]: blockComponent(newsItem, ({ props, ctx }) => {
    const title = propString(props.title);
    const body = richText(props.body, HTML_BLOCK_FORMAT, ctx);
    const publish = ctx.mode === "publish";
    if (publish && !title && !body) return "";
    const name = publish && !title ? "" : html`<span class="rows__name"${editable(ctx, "title", "（見出し）")}>${title}</span>`;
    const text = publish && !body ? "" : html`<div class="rows__body"${editable(ctx, "body", "（本文）")}>${body ?? ""}</div>`;
    return html`<li>${name}${text}</li>`;
  }),
});

// ───────────── 区画 ─────────────

const alertRegistry = new Registry([alertArea, alertMessage]);
const newsRegistry = new Registry([newsArea, newsItem]);

/**
 * 区画ごとの設定。キーは config.php の pages の ID（編集画面）と、page.js の ?area=（プレビュー）。
 *   registry   … その区画で使う型。区画ごとに分け、パレットにほかの区画のブロックを出さない
 *   blockSet   … パレットの見出し
 *   createFirst … まだ保存していない区画を初めて開いたときの内容（開くと保存され、公開ページも作り直される）。
 *                 段階 1 の LP と同じ内容にし、index.template.html の印の間の HTML とも同じにする
 *                 （static 版は、特別なお知らせが公開ページに埋め込まれていて、見るときに欄が後から出てずれることが無いので、
 *                 「開催の可否はこのHPでお知らせします。」をふだんから出す）
 */
export const areas = {
  alert: {
    registry: alertRegistry,
    blockSet: { name: "omiyunoshi:alert", label: "特別なお知らせ", blocks: [alertMessage] },
    createFirst() {
      const node = alertRegistry.createNode(alertArea.type);
      node.slots.messages.push(alertRegistry.createNode(alertMessage.type, { text: "<p>開催の可否はこのHPでお知らせします。</p>" }));
      return node;
    },
  },
  news: {
    registry: newsRegistry,
    blockSet: { name: "omiyunoshi:news", label: "おしらせ", blocks: [newsItem] },
    createFirst() {
      const node = newsRegistry.createNode(newsArea.type);
      const item = (title, body) => newsRegistry.createNode(newsItem.type, { title, body: `<p>${body}</p>` });
      node.slots.items.push(
        item("有料席があります", "会場にとても快適に鑑賞できる椅子席（300円）を用意します。"),
        item("当日は交通規制があります", "会場周辺の道路で交通規制を行います。お車でのご来場はご遠慮ください。"),
        item("大会は無事終了しました", "ご来場ありがとうございました。次回の開催日は、決まりしだいこのページでお知らせします。"),
      );
      return node;
    },
  },
};
