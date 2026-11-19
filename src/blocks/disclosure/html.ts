import type { Definition } from "../../core/index";
import { HTML_INLINE_FORMAT, html, rawHtml, type HtmlComponent, type SafeHtml } from "../../renderer/index";
import { blockComponent, region, type CommonRegions, type Region } from "../shared/component";
import { editable, propSpecs, richText, valid } from "../shared/props";
import { disclosure } from "./definition";

export interface DisclosureRegions extends CommonRegions {
  /** 開閉のボタンの中の見出しの文字。base は文字の要素（編集時はその場で編集する要素） */
  title?: Region;
  /** 開閉の印。base は印の要素（下向きの山形） */
  icon?: Region;
  /** 中身。base は中のブロックを描いた HTML（編集時、中身が空なら「中身なし」の目印） */
  content?: Region;
}

const TAGS = new Set(["h2", "h3", "h4", "h5", "h6"]);

/**
 *   <div class="tajushin-disclosure">
 *     <h3 class="tajushin-disclosure__heading"><button class="tajushin-disclosure__toggle" aria-expanded="false">
 *       <span class="tajushin-disclosure__title">…</span><span class="tajushin-disclosure__icon"></span></button></h3>
 *     <div class="tajushin-disclosure__panel"><div class="tajushin-disclosure__inner">
 *       <div class="tajushin-disclosure__body tajushin-slot">（中のブロック）</div></div></div>
 *   </div>
 * 公開時の開閉は enableDisclosures（tajushin/blocks/client）が行う。編集時は常に開き、見出しはボタンにしない
 * （ボタンの中ではその場で編集できない。クリックは選択に使う）
 */
export function disclosureComponent(def: Definition = disclosure, regions: DisclosureRegions = {}): HtmlComponent {
  const specs = propSpecs(def, { title: "richText", level: "enum", initial: "enum" });
  return blockComponent(
    def,
    (args) => {
      const { node, props, slots, ctx } = args;
      const level = valid(specs.level, props.level);
      const tag = TAGS.has(level) ? level : "h3";
      const value = richText(props.title, HTML_INLINE_FORMAT, ctx);
      const icon = region(regions.icon, args, html`<span class="tajushin-disclosure__icon" aria-hidden="true"></span>`);
      // 中身。外側（panel）の grid-template-rows を 0fr ↔ 1fr で切り替え、内側（inner）を overflow: hidden で切り取る
      const panel = (id: string | null, body: SafeHtml): SafeHtml => {
        const idAttr = id === null ? "" : html` id="${id}"`;
        const content = region(regions.content, args, body);
        return html`<div class="tajushin-disclosure__panel"${idAttr}><div class="tajushin-disclosure__inner"><div class="tajushin-disclosure__body tajushin-slot">${content}</div></div></div>`;
      };

      if (ctx.mode === "edit") {
        const title = region(regions.title, args, html`<span class="tajushin-disclosure__title"${editable(ctx, "title", "（空の見出し）")}>${value}</span>`);
        const body =
          (node.slots.content ?? []).length > 0 ? slots.content ?? html`` : html`<p class="tajushin-disclosure__empty">中身なし</p>`;
        return html`<div class="tajushin-disclosure tajushin-disclosure--open"><${tag} class="tajushin-disclosure__heading"><span class="tajushin-disclosure__toggle">${title}${icon}</span></${tag}>${panel(null, body)}</div>`;
      }
      const open = valid(specs.initial, props.initial) === "open";
      const id = `tajushin-disclosure-${node.key}`;
      const title = region(regions.title, args, html`<span class="tajushin-disclosure__title">${value}</span>`);
      return html`<div class="tajushin-disclosure${open ? " tajushin-disclosure--open" : ""}"><${tag} class="tajushin-disclosure__heading"><button type="button" class="tajushin-disclosure__toggle" aria-expanded="${String(open)}" aria-controls="${id}">${title}${icon}</button></${tag}>${panel(id, slots.content ?? html``)}</div>`;
    },
    regions,
  );
}
