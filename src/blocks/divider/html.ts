import type { Definition } from "../../core/index";
import { html, type HtmlComponent } from "../../renderer/index";
import { blockComponent, type CommonRegions, type Region } from "../shared/component";
import { LINE_KINDS, lineTitle, lineVars } from "../shared/lines-html";
import { propSpecs } from "../shared/props";
import { divider } from "./definition";

export interface DividerRegions extends CommonRegions {
  /** 線に重ねる見出しの入れ物（tajushin-line-title）の中身。base は見出しの文字の要素（編集時はその場で編集する要素） */
  title?: Region;
}

/**
 *   <hr class="tajushin-divider">（公開時、見出しが無いとき）
 *   <div class="tajushin-divider-box"><hr class="tajushin-divider"><span class="tajushin-line-title …">…</span></div>
 * 線の種類・太さ・色は、CSS の変数（--tajushin-divider-*）で渡す
 */
export function dividerComponent(def: Definition = divider, regions: DividerRegions = {}): HtmlComponent {
  const specs = propSpecs(def, { title: "richText", ...LINE_KINDS });
  return blockComponent(
    def,
    (args) => {
      const { props, ctx } = args;
      const vars = lineVars("divider", specs, props).join("; ");
      const title = lineTitle("divider", args, regions.title);
      if (ctx.mode === "publish" && !title.html) return html`<hr class="tajushin-divider" style="${vars}">`;
      // 見出しがあるときと編集時は、線と見出しを包む。編集時は線の上下に掴める余白を付ける（余白の分だけ外側の余白を減らし、
      // 見た目の位置は変えない）
      const named = title.id ? html` aria-labelledby="${title.id}"` : "";
      const classes = `tajushin-divider-box${ctx.mode === "edit" ? " tajushin-divider-box--edit" : ""}`;
      return html`<div class="${classes}" style="${vars}"><hr class="tajushin-divider"${named}>${title.html}</div>`;
    },
    regions,
  );
}
