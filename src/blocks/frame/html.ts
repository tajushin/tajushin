import type { Definition } from "../../core/index";
import { html, type HtmlComponent } from "../../renderer/index";
import { blockComponent, region, type CommonRegions, type Region } from "../shared/component";
import { LINE_KINDS, lineTitle, lineVars } from "../shared/lines-html";
import { propSpecs, valid } from "../shared/props";
import { frame } from "./definition";

export interface FrameRegions extends CommonRegions {
  /** 上の線に重ねる見出しの入れ物（tajushin-line-title）の中身。base は見出しの文字の要素（編集時はその場で編集する要素） */
  title?: Region;
  /** 中身。base は中のブロックを描いた HTML（編集時、中身が空なら「中身なし」の目印） */
  content?: Region;
}

/**
 *   <div class="tajushin-frame tajushin-slot"><span class="tajushin-line-title …">…</span>（中のブロック）</div>
 * 線の種類・太さ・色と内側の余白・角丸は、CSS の変数（--tajushin-frame-*）で渡す
 */
export function frameComponent(def: Definition = frame, regions: FrameRegions = {}): HtmlComponent {
  const specs = propSpecs(def, { title: "richText", ...LINE_KINDS, padding: "number", radius: "number" });
  return blockComponent(
    def,
    (args) => {
      const { node, props, slots, ctx } = args;
      const vars = [
        ...lineVars("frame", specs, props),
        `--tajushin-frame-padding: ${valid(specs.padding, props.padding)}px`,
        `--tajushin-frame-radius: ${valid(specs.radius, props.radius)}px`,
      ].join("; ");
      const empty = (node.slots.content ?? []).length === 0;
      // 編集時は、中身が空でも枠を出す（選んでブロックを追加できるように）
      const content =
        ctx.mode === "edit" && empty ? html`<p class="tajushin-frame__empty">中身なし</p>` : slots.content ?? html``;
      // 見出しは上の線に重ねる。見出しがあれば、それを枠（role="group"）の名前にする
      const title = lineTitle("frame", args, regions.title);
      const group = title.id ? html` role="group" aria-labelledby="${title.id}"` : "";
      const classes = `tajushin-frame tajushin-slot${title.html ? " tajushin-frame--titled" : ""}`;
      return html`<div class="${classes}" style="${vars}"${group}>${title.html}${region(regions.content, args, content)}</div>`;
    },
    regions,
  );
}
