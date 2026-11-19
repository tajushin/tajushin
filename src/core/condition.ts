import type { Condition, Json } from "./types";

// 表示条件（CORE_DESIGN.md 7 章）。条件の種類・標準の種類（端末・期間）・評価。
// Resolve（runtime）と、公開ページで条件を評価する tajushin/client の両方が使うので、ほかのファイルを読まない
// （配布物では tajushin-client.min.js に入り、tajushin.min.js がそれを読む。scripts/package-layout.ts）

/**
 * 表示条件を評価する文脈。値のある項目の条件だけを評価する。
 * 値が無い（CDN にキャッシュする HTML で端末が決まらない、保存するときに描くので閲覧の時刻がわからない、など）条件は、
 * 評価せずに Resolved Tree に残す
 */
export interface ConditionContext {
  /** 端末の名前（"pc"・"sp" など。どの名前を使い、どう見分けるかはサイトが決める）。core:device を評価する */
  device?: string;
  /** 今の日時（ISO 8601。"2026-12-01T00:00:00+09:00" など）。core:period を評価する */
  now?: string;
  /** サイトが登録した条件の種類が使う値 */
  [key: string]: Json | undefined;
}

/** 表示条件の種類（Registry に登録する） */
export interface ConditionKind {
  /** 種類の名前。"名前空間:名前" の形。"core:" は本体が予約 */
  kind: string;
  /** 編集画面に出す名前 */
  label: string;
  /** 条件の値が正しいかを見る。正しくなければ理由を返す（Session が拒否する。hard の検査） */
  check(condition: Condition): string | null;
  /**
   * 文脈で条件を満たすか。評価に使う値が文脈に無ければ undefined（評価せずに残す）。
   * check に通った条件だけを渡す
   */
  evaluate(condition: Condition, context: ConditionContext): boolean | undefined;
  /**
   * 評価の結果が変わりうる日時（ISO 8601）。期間の始まりと終わりなど。nextConditionChange が、
   * 描いた HTML・キャッシュを作り直す時刻を求めるのに使う。時刻で変わらない種類は省く
   */
  changesAt?(condition: Condition): readonly string[];
}

/** 型名・表示条件の種類の名前の形 */
const NAMESPACED_NAME = /^[a-z][a-z0-9-]*:[a-z][a-z0-9-]*$/;

/**
 * 型名・表示条件の種類の名前を検査する。"名前空間:名前" の形にし、"core:" は本体が予約している。
 * what は例外の文に入れる名前の呼び方（"型名" など）
 */
export function checkName(name: string, what: string): void {
  if (!NAMESPACED_NAME.test(name)) throw new Error(`${what}は "名前空間:名前" の形にしてください: ${name}`);
  if (name.startsWith("core:")) throw new Error(`"core:" は本体が予約しています: ${name}`);
}

/**
 * 日時の形。時差（Z か ±hh:mm）を必ず付ける。付けないと、評価する場所（サーバ・閲覧するブラウザ）の時刻帯で
 * 意味が変わるため
 */
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;

/**
 * 日時の文字列を時刻（ミリ秒）にする。形が違えば NaN。
 * 存在しない日（2 月 30 日など）も NaN にする（Date.parse は翌月に繰り越して読むため）
 */
function timeOf(value: Json | undefined): number {
  if (typeof value !== "string" || !DATE_TIME.test(value)) return NaN;
  const [year, month, day] = value.slice(0, 10).split("-").map(Number) as [number, number, number];
  if (new Date(Date.UTC(year, month - 1, day)).getUTCDate() !== day) return NaN;
  return Date.parse(value);
}

/**
 * 評価する文脈を検査する。now は条件の日時と同じく時差つきに限る。
 * 形の違う now を黙って「値が無い」として扱うと、期間の条件のあるブロックがすべて評価されずに残り、気付きにくいため
 */
export function checkContext(context: ConditionContext): void {
  if (context.now !== undefined && !Number.isFinite(timeOf(context.now))) {
    throw new Error(`context.now は時差つきの日時（"2026-12-01T00:00:00+09:00" や toISOString() の形）にしてください: ${context.now}`);
  }
}

/** 端末で出し分ける。{ kind: "core:device", in: ["sp"] } は、端末が sp のときだけ描く */
export const DEVICE_CONDITION: ConditionKind = {
  kind: "core:device",
  label: "端末",
  check(condition) {
    const names = condition.in;
    return Array.isArray(names) && names.length > 0 && names.every((name) => typeof name === "string" && name !== "")
      ? null
      : "in は端末の名前（空でない文字列）を 1 つ以上並べた配列にしてください";
  },
  evaluate(condition, context) {
    if (context.device === undefined) return undefined;
    return (condition.in as Json[]).includes(context.device);
  },
};

/**
 * 期間で出し分ける。{ kind: "core:period", start: "2026-12-01T00:00+09:00", end: "2027-01-01T00:00+09:00" } は、
 * start 以後・end より前だけ描く。start・end のどちらかは省ける（省いた側は限りが無い）
 */
export const PERIOD_CONDITION: ConditionKind = {
  kind: "core:period",
  label: "期間",
  check({ start, end }) {
    if (start === undefined && end === undefined) return "start と end のどちらかを指定してください";
    const from = timeOf(start);
    const to = timeOf(end);
    for (const [name, value, time] of [["start", start, from], ["end", end, to]] as const) {
      if (value !== undefined && !Number.isFinite(time)) return `${name} は時差つきの日時（"2026-12-01T00:00+09:00" の形）にしてください`;
    }
    return from >= to ? "end は start より後にしてください" : null;
  },
  evaluate(condition, context) {
    const now = timeOf(context.now);
    if (!Number.isFinite(now)) return undefined;
    const { start, end } = condition;
    return (start === undefined || timeOf(start) <= now) && (end === undefined || now < timeOf(end));
  },
  changesAt(condition) {
    return [condition.start, condition.end].filter((value): value is string => typeof value === "string");
  },
};

/** 本体が標準で持つ条件の種類。Registry は最初から登録している */
export const STANDARD_CONDITIONS: readonly ConditionKind[] = [DEVICE_CONDITION, PERIOD_CONDITION];

const STANDARD_TABLE: ReadonlyMap<string, ConditionKind> = new Map(STANDARD_CONDITIONS.map((kind) => [kind.kind, kind]));

/**
 * 種類の表（base。省くと標準の種類だけ）に、サイト独自の種類を足した表を返す（base は変えない）。
 * 名前の形・"core:"・二重の登録を検査し、どれかが正しくなければ例外を投げる。
 * Registry（Resolve）と applyConditions（公開ページ）が同じ規則で表を作り、同じ種類で評価するため
 */
export function addConditionKinds(
  kinds: readonly ConditionKind[],
  base: ReadonlyMap<string, ConditionKind> = STANDARD_TABLE,
): Map<string, ConditionKind> {
  const table = new Map(base);
  for (const kind of kinds) {
    checkName(kind.kind, "表示条件の種類");
    if (table.has(kind.kind)) throw new Error(`表示条件の種類が二重に登録されています: ${kind.kind}`);
    table.set(kind.kind, kind);
  }
  return table;
}

/**
 * Node の when（保存したデータ）を、条件の並びとして読む。無ければ空。
 * 配列でない（データが崩れた）ときは、それを 1 つの条件として読む（条件の形でなければ、評価で満たさないものになる）
 */
export function conditionsOf(when: unknown): Condition[] {
  if (when === undefined) return [];
  return Array.isArray(when) ? when : [when as Condition];
}

/**
 * 表示条件 1 つの誤り。正しければ null。形（kind が文字列のオブジェクト）を見て、登録された種類なら、その種類の check で値も見る。
 * 登録されていない種類は形だけを見る（評価は Renderer・公開ページに任せる）。Session と Editor が同じ規則で見る
 */
export function conditionError(value: unknown, kindOf: (kind: string) => ConditionKind | undefined): string | null {
  if (!isCondition(value)) return "表示条件は kind（文字列）を持つオブジェクトにしてください";
  const error = kindOf(value.kind)?.check(value) ?? null;
  return error === null ? null : `表示条件（${value.kind}）: ${error}`;
}

/** 値が表示条件の形（kind が文字列のオブジェクト）か。値の中身は種類ごとの check で見る */
export function isCondition(value: unknown): value is Condition {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    typeof (value as { kind?: unknown }).kind === "string"
  );
}

/**
 * 表示条件の並び（AND）を、文脈で評価する。満たさない条件が 1 つでもあれば false。
 * そうでなければ、評価しなかった条件（文脈に値が無いもの・登録されていない種類）を返す（すべて満たせば空）。
 * 値の不正な条件（形が崩れたもの・check に落ちるもの）は、満たさないものとして扱う
 */
export function evaluateConditions(
  when: readonly Condition[],
  kindOf: (kind: string) => ConditionKind | undefined,
  context: ConditionContext,
): false | Condition[] {
  const pending: Condition[] = [];
  for (const condition of when) {
    // 保存したデータは開くときに検査しないので、形の崩れた条件も来うる
    if (!isCondition(condition)) return false;
    const kind = kindOf(condition.kind);
    if (!kind) {
      pending.push(condition);
      continue;
    }
    if (kind.check(condition) !== null) return false;
    const result = kind.evaluate(condition, context);
    if (result === false) return false;
    if (result === undefined) pending.push(condition);
  }
  return pending;
}
