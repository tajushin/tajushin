import { useTajushin, type ReactBlockProps } from "tajushin/react";
import type { cardGrid } from "../../lp/definitions";
import { classes } from "./classes";

/** カードの並び。列の数は CSS の変数で渡す。編集時、カードが無ければ目印を出す（選んでカードを足せるように） */
export function CardGrid({ columns, slots }: ReactBlockProps<typeof cardGrid>) {
  const tj = useTajushin();
  const empty = (tj.node.slots.cards ?? []).length === 0;
  return (
    <div className={classes("lp-cards", tj.block.className)} style={{ ...tj.block.style, ["--lp-columns" as string]: columns }}>
      {slots.cards}
      {tj.mode === "edit" && empty && <p className="lp-cards__empty">カードの並び（パレットからカードを足してください）</p>}
    </div>
  );
}
