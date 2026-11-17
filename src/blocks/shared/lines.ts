// 線の props（区切り線と枠線で共通）。描き方は CSS の変数で渡すので、サイトは装飾を足して使える

/** 線の種類・太さ・色の props。二重線は太さ 3px 以上で二重に見える */
export function lineProps(defaults: { style: "solid" | "dashed" | "dotted" | "double"; width: number }) {
  return {
    lineStyle: {
      kind: "enum",
      label: "線の種類",
      options: [
        { value: "solid", label: "実線" },
        { value: "dashed", label: "破線" },
        { value: "dotted", label: "点線" },
        { value: "double", label: "二重線" },
      ],
      default: defaults.style,
    },
    lineWidth: { kind: "number", label: "線の太さ", default: defaults.width, min: 1, max: 10, unit: "px", slider: true },
    lineColor: { kind: "color", label: "線の色", default: "#b5aea2" },
  } as const;
}

/** 見出しの props。線に重ねて出し、線の上の位置は最初の行の揃えで決まる */
export const lineTitleProp = {
  kind: "richText",
  format: "html-inline",
  label: "見出し",
  default: "",
  hint: "編集中のツールバーで中央・右に揃えると、見出しが線の中央・右に移ります。",
} as const;
