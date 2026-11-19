import type { BlockSet, Definition } from "../core/index";
import { button } from "./button/definition";
import { disclosure } from "./disclosure/definition";
import { divider } from "./divider/definition";
import { frame } from "./frame/definition";
import { grid, gridCell } from "./grid/definition";
import { heading } from "./heading/definition";
import { image } from "./image/definition";
import { list } from "./list/definition";
import { tabPanel, tabs } from "./tabs/definition";
import { text } from "./text/definition";

// 基本ブロックセットの Definition（tajushin/blocks）。描き方・DOM に依存しない（Core と、HTML を許したタグに絞る補助だけを読む）。
// サーバでも読める（tsconfig.core.json で検査する）。
// 描き方（HTML）は tajushin/blocks/html、公開ページの動きは tajushin/blocks/client、CSS は tajushin/blocks/blocks.css。
// ブロックごとのフォルダ（tajushin/blocks/heading など）から、1 つずつ読み込むこともできる

export { button } from "./button/definition";
export { disclosure } from "./disclosure/definition";
export { divider } from "./divider/definition";
export { frame } from "./frame/definition";
export { GRID_MAX_COLUMNS, GRID_MAX_ROWS, grid, gridCell } from "./grid/definition";
export { heading } from "./heading/definition";
export { image } from "./image/definition";
export { list } from "./list/definition";
export { TABS_MAX, tabPanel, tabs } from "./tabs/definition";
export { text } from "./text/definition";
export { lineProps, lineTitleProp } from "./shared/lines";
export { commonMarginProps, marginProps } from "./shared/margin";

/**
 * 基本ブロックセットの全 Definition。並びはパレットの順（グリッドのマスとタブのパネルはパレットに出ない）。
 * Registry に、サイトのページの型やカスタムブロックと一緒に渡す
 *
 *   new Registry([page, ...basicBlocks, ...customBlocks])
 */
export const basicBlocks: readonly Definition[] = [
  heading,
  text,
  list,
  image,
  button,
  divider,
  frame,
  disclosure,
  tabs,
  tabPanel,
  grid,
  gridCell,
];

/** 基本ブロックセット。Editor のパレットでは、ほかのブロックセットの下に出す（mountEditor の blockSets） */
export const basicBlockSet: BlockSet = { name: "tajushin:basic", label: "基本ブロックセット", blocks: basicBlocks, base: true };
