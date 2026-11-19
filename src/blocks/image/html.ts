import type { Definition } from "../../core/index";
import { HTML_INLINE_FORMAT, html, propString, safeImageUrl, type HtmlComponent } from "../../renderer/index";
import { blockComponent, region, type CommonRegions, type Region } from "../shared/component";
import { editable, propSpecs, richText, valid } from "../shared/props";
import { image } from "./definition";

export interface ImageRegions extends CommonRegions {
  /** 画像。base は img 要素（編集時、画像が無ければ「画像を選んでください」の枠） */
  image?: Region;
  /** キャプション。base は figcaption 要素（公開時、キャプションが空なら空） */
  caption?: Region;
}

/**
 *   <figure class="tajushin-image tajushin-image--left"><img …><figcaption class="tajushin-image__caption">…</figcaption></figure>
 * 公開時、画像が無ければ何も出さない
 */
export function imageComponent(def: Definition = image, regions: ImageRegions = {}): HtmlComponent {
  const specs = propSpecs(def, { src: "image", alt: "string", width: "number", align: "enum", caption: "richText" });
  return blockComponent(
    def,
    (args) => {
      const { props, ctx } = args;
      // 編集中に選んだまだ保存していない画像は blob: の URL になっている。safeImageUrl はそれも通す
      const src = safeImageUrl(propString(props.src));
      if (ctx.mode === "publish" && !src) return "";
      const alt = propString(props.alt);
      // 幅の上限は figure に掛ける（キャプションも画像の幅で折り返す）。100% なら何も付けない
      const width = valid(specs.width, props.width);
      const align = valid(specs.align, props.align);
      const classes = `tajushin-image tajushin-image--${align}${src ? "" : " tajushin-image--empty"}`;
      const style = width < 100 ? html` style="--tajushin-image-width: ${width}%"` : "";
      // キャプションは見出しと同じ、リンクの無いリッチテキスト。許したタグだけに絞ってから出す
      const caption = richText(props.caption, HTML_INLINE_FORMAT, ctx);
      let img;
      let figcaption;
      if (ctx.mode === "publish") {
        img = html`<img src="${src}" alt="${alt}" loading="lazy">`;
        figcaption = caption ? html`<figcaption class="tajushin-image__caption">${caption}</figcaption>` : html``;
      } else {
        // 編集時は、画像が無くても枠を出し、キャプションが空でもその場で書けるようにする
        img = src ? html`<img src="${src}" alt="${alt}">` : html`<div class="tajushin-image__empty">画像を選んでください</div>`;
        figcaption = html`<figcaption class="tajushin-image__caption"${editable(ctx, "caption", "（キャプションなし）")}>${caption}</figcaption>`;
      }
      return html`<figure class="${classes}"${style}>${region(regions.image, args, img)}${region(regions.caption, args, figcaption)}</figure>`;
    },
    regions,
  );
}
