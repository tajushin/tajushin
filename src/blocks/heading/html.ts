import type { Definition } from "../../core/index";
import { HTML_INLINE_FORMAT, html, type HtmlComponent } from "../../renderer/index";
import { blockComponent, region, type CommonRegions, type Region } from "../shared/component";
import { editable, propSpecs, richText, valid } from "../shared/props";
import { heading } from "./definition";

export interface HeadingRegions extends CommonRegions {
  /** 見出しの要素（h1〜h6）の中身。base は見出しの文字の要素（編集時はその場で編集する要素） */
  content?: Region;
}

const TAGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);

/**
 *   <h2 class="tajushin-heading"><span class="tajushin-heading__text">…</span></h2>
 * 公開時、文字が空なら何も出さない
 */
export function headingComponent(def: Definition = heading, regions: HeadingRegions = {}): HtmlComponent {
  const specs = propSpecs(def, { text: "richText", level: "enum" });
  return blockComponent(
    def,
    (args) => {
      const { props, ctx } = args;
      const level = valid(specs.level, props.level);
      const tag = TAGS.has(level) ? level : "h2";
      const value = richText(props.text, HTML_INLINE_FORMAT, ctx);
      if (ctx.mode === "publish" && !value) return "";
      // 編集時は空でも出す（選べるように、その場で書けるように）。文字の要素の中身は値だけにする
      const text = html`<span class="tajushin-heading__text"${editable(ctx, "text", "（空の見出し）")}>${value}</span>`;
      return html`<${tag} class="tajushin-heading">${region(regions.content, args, text)}</${tag}>`;
    },
    regions,
  );
}
