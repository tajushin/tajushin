import type { Definition } from "../../core/index";
import { html, propString, safeUrl, type HtmlComponent } from "../../renderer/index";
import { blockComponent, region, type CommonRegions, type Region } from "../shared/component";
import { editable, propSpecs, valid } from "../shared/props";
import { button } from "./definition";

export interface ButtonRegions extends CommonRegions {
  /** リンクの要素（a）の中身。base はラベルの要素（編集時はその場で編集する要素）。アイコンを足すなど */
  label?: Region;
}

/**
 *   <p class="tajushin-button tajushin-button--auto"><a class="tajushin-button__link tajushin-button__link--primary" href="…">
 *     <span class="tajushin-button__label">…</span></a></p>
 * 見た目（variant）の値が、そのまま tajushin-button__link--{値} のクラスに、配置（align）の値が tajushin-button--{値} のクラスになる
 */
export function buttonComponent(def: Definition = button, regions: ButtonRegions = {}): HtmlComponent {
  const specs = propSpecs(def, { label: "string", href: "url", variant: "enum", align: "enum" });
  return blockComponent(
    def,
    (args) => {
      const { props, ctx } = args;
      const variant = valid(specs.variant, props.variant);
      const align = valid(specs.align, props.align);
      const href = safeUrl(propString(props.href, "#"));
      // ラベルはその場で編集できる。中身はエスケープした値だけにする
      const label = html`<span class="tajushin-button__label"${editable(ctx, "label")}>${propString(props.label)}</span>`;
      return html`<p class="tajushin-button tajushin-button--${align}"><a class="tajushin-button__link tajushin-button__link--${variant}" href="${href}">${region(regions.label, args, label)}</a></p>`;
    },
    regions,
  );
}
