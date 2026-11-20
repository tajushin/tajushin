import { useTajushin, type ReactBlockProps } from "tajushin/react";
import type { featureCard } from "../../lp/definitions";
import { classes } from "./classes";
import { FeatureIcon } from "./FeatureIcon";

/** 特長カード。見出しと説明は、プレビューの中でその場で編集できる（tj.editable の属性を付けた要素） */
export function FeatureCard({ icon, title, body }: ReactBlockProps<typeof featureCard>) {
  const tj = useTajushin();
  return (
    <article className={classes("lp-feature", tj.block.className)} style={tj.block.style}>
      <FeatureIcon className="lp-feature__icon" name={icon} />
      <h3 className="lp-feature__title" {...tj.editable("title", "見出し")}>
        {title}
      </h3>
      <div className="lp-feature__body" {...tj.editable("body", "説明")} dangerouslySetInnerHTML={{ __html: body }} />
    </article>
  );
}
