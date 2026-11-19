import { addConditionKinds, checkContext, evaluateConditions, type ConditionContext, type ConditionKind } from "../core/condition";
import type { Condition } from "../core/types";

// 公開ページで、描いた HTML に残った表示条件を評価する（tajushin/client。CORE_DESIGN.md 7 章）。
// 条件の評価には Resolve と同じ関数（core/condition.ts）を使う。配布物では tajushin-client.min.js に入り、
// ほかのファイルを読まない（サーバで描いた公開ページは、これと tajushin/blocks/client だけを読めばよい）。
// tajushin.min.js（runtime）は、条件の評価関数をここから読む

export * from "../core/condition";
export type { Condition } from "../core/types";

/**
 * 公開モードの HTML の Renderer（createHtmlRenderer）が、評価しなかった表示条件のブロックを入れる <template> に付ける属性。
 * 値は条件の並び（JSON）
 */
export const CONDITION_ATTRIBUTE = "data-tajushin-when";

export interface ApplyConditionsOptions {
  /**
   * 評価する文脈。now を省くと（undefined でも）、今の日時を使う。now の形が違えば例外を投げる（Resolve と同じ）。
   * device を渡さないと core:device の条件は評価できず、そのブロックは出さない
   */
  context?: ConditionContext;
  /** サイト独自の表示条件の種類（Registry.registerConditions に渡したもの）。名前の検査も Registry と同じ */
  conditions?: readonly ConditionKind[];
}

/**
 * root の中の、表示条件を入れた <template> を評価する。満たせば <template> を中身に置き換え、満たさなければ消す。
 * 評価できない条件（文脈に値が無い・種類が無い）のブロックも出さない（消して、コンソールに知らせる）。
 * 中の <template>（入れ子の条件）も続けて評価する。どのブロックを出すかは、同じ文脈で Resolve が評価したときと同じになる
 * （ただし、子の数で描き分ける部品は <template> のある状態で描かれているので、子がすべて消えると空の入れ物が残りうる）。
 * 描き直したら、もう一度呼ぶ
 */
export function applyConditions(root: ParentNode, options: ApplyConditionsOptions = {}): void {
  const kinds = addConditionKinds(options.conditions ?? []);
  const context: ConditionContext = { ...options.context, now: options.context?.now ?? new Date().toISOString() };
  checkContext(context);
  const selector = `template[${CONDITION_ATTRIBUTE}]`;
  const queue = [...root.querySelectorAll<HTMLTemplateElement>(selector)];
  const pending = new Set<string>();
  for (let template = queue.shift(); template; template = queue.shift()) {
    const when = parseConditions(template.getAttribute(CONDITION_ATTRIBUTE));
    const result = when ? evaluateConditions(when, (kind) => kinds.get(kind), context) : false;
    if (result === false || result.length > 0) {
      for (const condition of result || []) pending.add(condition.kind);
      template.remove();
      continue;
    }
    const content = template.content;
    // 中身の <template> は、置き換えた後に評価する（中身の DocumentFragment から探す）
    queue.push(...content.querySelectorAll<HTMLTemplateElement>(selector));
    template.replaceWith(content);
  }
  if (pending.size > 0) {
    console.warn(
      `[tajushin] 評価できない表示条件（${[...pending].join("・")}）のブロックを出しませんでした。` +
        "applyConditions に、context の値（device など）か、conditions の種類を渡してください",
    );
  }
}

/**
 * 属性の値（条件の並びの JSON）を読む。配列でなければ null（そのブロックは出さない）。
 * 中の条件の形は evaluateConditions が見る（崩れた条件は満たさないものとする）
 */
function parseConditions(value: string | null): Condition[] | null {
  try {
    const parsed: unknown = JSON.parse(value ?? "");
    return Array.isArray(parsed) ? (parsed as Condition[]) : null;
  } catch {
    return null;
  }
}
