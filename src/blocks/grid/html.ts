import type { Definition, Json } from "../../core/index";
import { html, type HtmlComponent } from "../../renderer/index";
import { blockComponent, type CommonRegions } from "../shared/component";
import { propSpec, propSpecs, valid } from "../shared/props";
import { GRID_MAX_COLUMNS, grid, gridCell, gridColumnKeys } from "./definition";

/**
 *   <div class="tajushin-grid" style="--tajushin-grid-columns: …">（マス）</div>
 * 列の幅と間隔は CSS の変数（--tajushin-grid-*）で渡す（狭い画面で 1 列にするとき、CSS が上書きできるように）。
 * 区画は共通のもの（attrs・wrap）だけ
 */
export function gridComponent(def: Definition = grid, regions: CommonRegions = {}): HtmlComponent {
  const specs = propSpecs(def, { columns: "number", columnGap: "number", rowGap: "number", narrow: "enum" });
  // 列ごとの幅の props（1 列目から順に）
  const columnSpecs = Array.from({ length: GRID_MAX_COLUMNS }, (_, i) => {
    const { percent, fr } = gridColumnKeys(i + 1);
    return { percent, fr, percentSpec: propSpec(def, percent, "number"), frSpec: propSpec(def, fr, "boolean") };
  });
  /**
   * grid-template-columns。列ごとに、1fr にした列は残りを分ける幅、そうでない列は % の幅にする（どれも 1fr なら等幅）。
   * % は列の間隔を除いた横幅に対する割合にする（50% と 50% でちょうど収まる）。
   * 幅の props の無い列（派生で列の数の上限を上げたときの 5 列目からなど）は 1fr にする
   */
  const columnTracks = (props: Readonly<Record<string, Json>>, columns: number, columnGap: number): string => {
    const tracks: string[] = [];
    for (let i = 0; i < columns; i++) {
      const column = columnSpecs[i];
      if (!column || valid(column.frSpec, props[column.fr])) {
        tracks.push("minmax(0, 1fr)");
        continue;
      }
      const ratio = valid(column.percentSpec, props[column.percent]) / 100;
      tracks.push(`calc((100% - ${(columns - 1) * columnGap}px) * ${ratio})`);
    }
    return tracks.join(" ");
  };
  return blockComponent(
    def,
    ({ props, slots, ctx }) => {
      const columns = valid(specs.columns, props.columns);
      const columnGap = valid(specs.columnGap, props.columnGap);
      const rowGap = valid(specs.rowGap, props.rowGap);
      const stack = valid(specs.narrow, props.narrow) === "stack";
      // 値はどれも検査した数値から作る
      const style = `--tajushin-grid-columns: ${columnTracks(props, columns, columnGap)}; --tajushin-grid-column-gap: ${columnGap}px; --tajushin-grid-row-gap: ${rowGap}px`;
      // 編集時は、グリッドの内側に掴める余白を付ける（間隔が 0 だとマスで埋まり、グリッド自身を選べなくなるため）
      const classes = `tajushin-grid${stack ? " tajushin-grid--stack" : ""}${ctx.mode === "edit" ? " tajushin-grid--edit" : ""}`;
      return html`<div class="${classes}" style="${style}">${slots.cells ?? ""}</div>`;
    },
    regions,
  );
}

/**
 *   <div class="tajushin-grid__cell tajushin-slot">（中のブロック）</div>
 * 編集時は、空いたマスにも枠を出す（選んでブロックを追加できるように）
 */
export function gridCellComponent(def: Definition = gridCell, regions: CommonRegions = {}): HtmlComponent {
  return blockComponent(
    def,
    ({ node, slots, ctx }) => {
      if (ctx.mode === "edit" && (node.slots.content ?? []).length === 0) {
        return html`<div class="tajushin-grid__cell tajushin-grid__cell--empty">空きマス</div>`;
      }
      return html`<div class="tajushin-grid__cell tajushin-slot">${slots.content ?? ""}</div>`;
    },
    regions,
  );
}
