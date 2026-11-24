import {
  DEVICE_CONDITION,
  PERIOD_CONDITION,
  conditionError,
  conditionsOf,
  evaluateConditions,
  type Condition,
  type ConditionContext,
  type ConditionKind,
  type ResolvedNode,
} from "../core/index";

// 今のプレビューに出ないブロックを畳む（CORE_DESIGN.md 10.6.4）。
// 編集画面は Resolve で表示条件を評価しない（木にはすべてのブロックが残る）。そのうえで、見せているプレビューの文脈で評価し、
// 満たさないブロックを、中身を描かない細い行にする。評価は親（Editor）がする（条件の種類は Registry にあり、Agent は知らない）

export interface CollapseOptions {
  /** 条件の種類を引く（Registry.condition） */
  kindOf(kind: string): ConditionKind | undefined;
  /** 端末の名前 → 表示名（mountEditor の devices）。無い名前はそのまま出す */
  deviceLabel(name: string): string;
  /** 期間の日時を書く時刻帯。省くと編集する人のブラウザの時刻帯（テストで決めるため） */
  timeZone?: string;
}

/**
 * 畳むブロックのキーと、印の文言（満たさなかった条件。「SP のみ」「12/1 から」など）。
 * 文脈で評価して満たさない（false）ブロックだけを畳む。文脈に値の無い条件（now を渡していないプレビューの期間など）は評価せず、
 * 畳まない。畳んだブロックの中は描かないので、見ない
 */
export function collapsedNotes(tree: ResolvedNode, context: ConditionContext, options: CollapseOptions): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (node: ResolvedNode): void => {
    const when = conditionsOf(node.when);
    if (when.length > 0 && evaluateConditions(when, options.kindOf, context) === false) {
      out[node.key] = unmetNote(when, context, options);
      return;
    }
    for (const children of Object.values(node.slots)) for (const child of children) walk(child);
  };
  walk(tree);
  return out;
}

/** 満たさなかった条件の文言を「・」でつなぐ */
export function unmetNote(when: readonly Condition[], context: ConditionContext, options: CollapseOptions): string {
  const notes: string[] = [];
  for (const condition of when) {
    // 1 つずつ、畳むかを決めたのと同じ規則（evaluateConditions）で評価する。満たさなかったものだけを書く
    if (evaluateConditions([condition], options.kindOf, context) !== false) continue;
    notes.push(conditionNote(condition, options));
  }
  return [...new Set(notes)].join("・");
}

/**
 * 表示条件 1 つの短い文言（「SP のみ」「12/1 から」、サイト独自の種類は label）。畳んだ行の印と、インスペクタの型の条件に使う。
 * 形の崩れた条件・値の正しくない条件は「表示条件の値が正しくありません」（満たさないものとして扱われる）
 */
export function conditionNote(condition: Condition, options: CollapseOptions): string {
  if (conditionError(condition, options.kindOf) !== null) return "表示条件の値が正しくありません";
  if (condition.kind === DEVICE_CONDITION.kind) return onlyIn((condition.in as string[]).map(options.deviceLabel));
  if (condition.kind === PERIOD_CONDITION.kind) return periodNote(condition, options.timeZone);
  return options.kindOf(condition.kind)?.label ?? condition.kind;
}

/** 「SP のみ」「PC・タブレットのみ」。英数字で終わる名前の後ろには空白を入れる */
function onlyIn(labels: readonly string[]): string {
  return withParticle(labels.join("・"), "のみ");
}

/** 名前の後ろに語（「のみ」「だけ」など）を続ける。英数字で終わる名前の後ろには空白を入れる（「SP のみ」「スマートフォンのみ」） */
export function withParticle(name: string, particle: string): string {
  return /[A-Za-z0-9]$/.test(name) ? `${name} ${particle}` : `${name}${particle}`;
}

/** 期間の文言。「12/1〜1/5」「12/1 から」「1/5 まで」。0 時ちょうどでなければ時刻も、今年でなければ年も書く */
function periodNote(condition: Condition, timeZone: string | undefined): string {
  const start = typeof condition.start === "string" ? dateText(condition.start, timeZone) : null;
  const end = typeof condition.end === "string" ? dateText(condition.end, timeZone) : null;
  if (start !== null && end !== null) return `${start}〜${end}`;
  if (start !== null) return `${start} から`;
  return `${end ?? ""} まで`;
}

/** 時刻帯ごとの、日時と年の書き方（Intl.DateTimeFormat は作るのが重いので、使い回す。描くたびに呼ばれる） */
const formats = new Map<string, { date: Intl.DateTimeFormat; year: Intl.DateTimeFormat }>();

function formatsOf(timeZone: string | undefined): { date: Intl.DateTimeFormat; year: Intl.DateTimeFormat } {
  const key = timeZone ?? "";
  let found = formats.get(key);
  if (!found) {
    found = {
      date: new Intl.DateTimeFormat("en-US", {
        timeZone,
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hourCycle: "h23",
      }),
      year: new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric" }),
    };
    formats.set(key, found);
  }
  return found;
}

function dateText(value: string, timeZone: string | undefined): string {
  const { date: format, year } = formatsOf(timeZone);
  const parts = Object.fromEntries(format.formatToParts(new Date(value)).map((part) => [part.type, part.value]));
  const thisYear = year.format(new Date());
  const date = `${parts.year === thisYear ? "" : `${parts.year}/`}${parts.month}/${parts.day}`;
  const hour = Number(parts.hour);
  return hour === 0 && parts.minute === "00" ? date : `${date} ${hour}:${parts.minute}`;
}
