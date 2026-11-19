import type { Definition } from "../../core/index";
import { HTML_DL_FORMAT, HTML_LIST_FORMAT, html, type HtmlComponent } from "../../renderer/index";
import { blockComponent, type CommonRegions } from "../shared/component";
import { editable, propSpecs, richText, valid } from "../shared/props";
import { list } from "./definition";

const TAGS = new Set(["ul", "ol", "dl"]);

/**
 *   <ul class="tajushin-list"><li>…</li></ul>
 *   <dl class="tajushin-list tajushin-list--dl tajushin-list--stacked"><div><dt>…</dt><dd>…</dd></div></dl>
 * 公開時、項目が無ければ何も出さない。区画は共通のもの（attrs・wrap）だけ（ul・ol・dl がその場で編集する要素なので、中は変えられない）
 */
export function listComponent(def: Definition = list, regions: CommonRegions = {}): HtmlComponent {
  const specs = propSpecs(def, { marker: "enum", items: "richText", entries: "richText", layout: "enum", termWidth: "number" });
  return blockComponent(
    def,
    ({ props, ctx }) => {
      const marker = valid(specs.marker, props.marker);
      const tag = TAGS.has(marker) ? marker : "ul";
      // 値は項目（li）・組（div）だけ。許したタグだけに絞ってから、ul・ol・dl で包む
      const dl = tag === "dl";
      const key = dl ? "entries" : "items";
      const value = richText(props[key], dl ? HTML_DL_FORMAT : HTML_LIST_FORMAT, ctx);
      if (ctx.mode === "publish" && !value) return "";
      const classes = ["tajushin-list"];
      let style: string | null = null;
      if (dl) {
        const layout = valid(specs.layout, props.layout);
        classes.push("tajushin-list--dl", `tajushin-list--${layout}`);
        if (layout === "side") style = `--tajushin-term-width: ${valid(specs.termWidth, props.termWidth)}%`;
      }
      // 編集時は空でも要素を出す。ul・ol・dl そのものをその場で編集する（中身は値だけにする）
      const styleAttr = style === null ? "" : html` style="${style}"`;
      return html`<${tag} class="${classes.join(" ")}"${styleAttr}${editable(ctx, key, "（空のリスト）")}>${value}</${tag}>`;
    },
    regions,
  );
}
