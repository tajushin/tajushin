import type { HtmlComponent } from "../renderer/index";
import { button } from "./button/definition";
import { buttonComponent } from "./button/html";
import { disclosure } from "./disclosure/definition";
import { disclosureComponent } from "./disclosure/html";
import { divider } from "./divider/definition";
import { dividerComponent } from "./divider/html";
import { frame } from "./frame/definition";
import { frameComponent } from "./frame/html";
import { grid, gridCell } from "./grid/definition";
import { gridCellComponent, gridComponent } from "./grid/html";
import { heading } from "./heading/definition";
import { headingComponent } from "./heading/html";
import { image } from "./image/definition";
import { imageComponent } from "./image/html";
import { list } from "./list/definition";
import { listComponent } from "./list/html";
import { tabPanel, tabs } from "./tabs/definition";
import { tabPanelComponent, tabsComponent } from "./tabs/html";
import { text } from "./text/definition";
import { textComponent } from "./text/html";

// 基本ブロックセットの描き方（tajushin/blocks/html）。HTML の文字列で描く（createHtmlRenderer に渡す）。
// どの描き方も「Definition と区画の上書きを受け取って描き方を返す関数」で、派生のブロックはこれに自分の Definition と
// 上書きする区画を渡す。CSS は tajushin/blocks/blocks.css

export { buttonComponent, type ButtonRegions } from "./button/html";
export { disclosureComponent, type DisclosureRegions } from "./disclosure/html";
export { dividerComponent, type DividerRegions } from "./divider/html";
export { frameComponent, type FrameRegions } from "./frame/html";
export { gridCellComponent, gridComponent } from "./grid/html";
export { headingComponent, type HeadingRegions } from "./heading/html";
export { imageComponent, type ImageRegions } from "./image/html";
export { listComponent } from "./list/html";
export { tabPanelComponent, tabsComponent, type TabPanelRegions } from "./tabs/html";
export { textComponent } from "./text/html";
export {
  addAttributes,
  blockAttributes,
  blockComponent,
  commonMarginStyle,
  region,
  type BlockAttributes,
  type CommonRegions,
  type Region,
} from "./shared/component";
export { editable, isEmpty, propSpec, propSpecs, richText, valid } from "./shared/props";

/**
 * 基本ブロックセットの描き方（型名 → 描き方）。createHtmlRenderer に、サイトのページやカスタムブロックの描き方と一緒に渡す
 *
 *   createHtmlRenderer({ "acme:page": …, ...basicBlockComponents, ...customComponents })
 */
export const basicBlockComponents: Readonly<Record<string, HtmlComponent>> = {
  [heading.type]: headingComponent(),
  [text.type]: textComponent(),
  [list.type]: listComponent(),
  [image.type]: imageComponent(),
  [button.type]: buttonComponent(),
  [divider.type]: dividerComponent(),
  [frame.type]: frameComponent(),
  [disclosure.type]: disclosureComponent(),
  [tabs.type]: tabsComponent(),
  [tabPanel.type]: tabPanelComponent(),
  [grid.type]: gridComponent(),
  [gridCell.type]: gridCellComponent(),
};
