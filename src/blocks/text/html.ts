import type { Definition } from "../../core/index";
import { HTML_BLOCK_FORMAT, html, type HtmlComponent } from "../../renderer/index";
import { blockComponent, type CommonRegions } from "../shared/component";
import { editable, propSpecs, richText } from "../shared/props";
import { text } from "./definition";

/**
 *   <div class="tajushin-text"><p>…</p></div>
 * 公開時、本文が空なら何も出さない。区画は共通のもの（attrs・wrap）だけ（div がその場で編集する要素なので、中は変えられない）
 */
export function textComponent(def: Definition = text, regions: CommonRegions = {}): HtmlComponent {
  propSpecs(def, { text: "richText" });
  return blockComponent(
    def,
    ({ props, ctx }) => {
      // 保存された HTML は、許したタグだけに絞ってから出す
      const value = richText(props.text, HTML_BLOCK_FORMAT, ctx);
      if (ctx.mode === "publish" && !value) return "";
      // 編集時は空でも要素を出す（選べるように、その場で書けるように）。中身は値だけにする
      return html`<div class="tajushin-text"${editable(ctx, "text", "（空のテキスト）")}>${value}</div>`;
    },
    regions,
  );
}
