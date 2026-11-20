import { useState } from "react";
import { useTajushin, type ReactBlockProps } from "tajushin/react";
import { initialOf, isLongQuote, stars } from "../../lp/cards";
import type { testimonialCard } from "../../lp/definitions";
import { classes } from "./classes";

/**
 * お客様の声のカード。公開ページでは、長い声を 4 行で切り、「続きを読む」で開く（部品が持つ状態。描き直しても保つ）。
 * 編集中は切らずに全部を出す（その場で編集できるように）
 */
export function TestimonialCard({ quote, name, role, photo, rating }: ReactBlockProps<typeof testimonialCard>) {
  const tj = useTajushin();
  const [expanded, setExpanded] = useState(false);
  const long = isLongQuote(quote);
  const clamped = tj.mode === "publish" && long && !expanded;
  return (
    <figure className={classes("lp-voice", tj.block.className)} style={tj.block.style}>
      <p className="lp-voice__stars" aria-label={`5 段階中 ${rating}`}>
        {stars(rating)}
      </p>
      <blockquote
        className={classes("lp-voice__quote", clamped && "lp-voice__quote--clamped")}
        {...tj.editable("quote", "声")}
        dangerouslySetInnerHTML={{ __html: quote }}
      />
      {tj.mode === "publish" && long && (
        <button type="button" className="lp-voice__more" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? "閉じる" : "続きを読む"}
        </button>
      )}
      <figcaption className="lp-voice__person">
        {photo ? (
          <img className="lp-voice__photo" src={photo} alt="" />
        ) : (
          <span className="lp-voice__avatar" aria-hidden="true">
            {initialOf(name)}
          </span>
        )}
        <span className="lp-voice__who">
          <span className="lp-voice__name" {...tj.editable("name", "名前")}>
            {name}
          </span>
          {(tj.mode === "edit" || role) && (
            <span className="lp-voice__role" {...tj.editable("role", "肩書き")}>
              {role}
            </span>
          )}
        </span>
      </figcaption>
    </figure>
  );
}
