import { isEmpty } from "tajushin/blocks/html";
import { useTajushin, type ReactBlockProps } from "tajushin/react";
import type { pricingCard } from "../../lp/definitions";
import { classes } from "./classes";

const PERIODS = { month: "/ 月", year: "/ 年", once: "（買い切り）" } as const;

/** 料金カード。含まれるものは箇条書き（html-list。値は li の並びで、ul がその場で編集する要素） */
export function PricingCard({ plan, price, period, features, ctaLabel, ctaUrl, featured }: ReactBlockProps<typeof pricingCard>) {
  const tj = useTajushin();
  return (
    <article className={classes("lp-price", featured && "lp-price--featured", tj.block.className)} style={tj.block.style}>
      {featured && <p className="lp-price__badge">おすすめ</p>}
      <h3 className="lp-price__plan" {...tj.editable("plan", "プラン名")}>
        {plan}
      </h3>
      <p className="lp-price__amount">
        <span className="lp-price__price" {...tj.editable("price", "価格")}>
          {price}
        </span>
        <span className="lp-price__period">{PERIODS[period]}</span>
      </p>
      {(tj.mode === "edit" || !isEmpty(features)) && (
        <ul className="lp-price__features" {...tj.editable("features", "含まれるもの")} dangerouslySetInnerHTML={{ __html: features }} />
      )}
      <a className="lp-price__cta" href={ctaUrl} {...tj.editable("ctaLabel", "ボタンの文字")}>
        {ctaLabel}
      </a>
    </article>
  );
}
