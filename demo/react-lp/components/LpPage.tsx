import { commonMarginStyle } from "tajushin/blocks/html";
import { styleObject, type ReactBlockProps } from "tajushin/react";
import { lpPage } from "../../lp/definitions";

/** LP のページ（ルート）。本文の要素に tajushin-slot（ブロックを縦に並べる入れ物）を付け、全ブロック共通の余白を CSS の変数で渡す */
export function LpPage({ slots, ...props }: ReactBlockProps<typeof lpPage>) {
  return (
    <div className="tajushin-slot lp-main" style={styleObject(commonMarginStyle(props, lpPage))}>
      {slots.main}
    </div>
  );
}
