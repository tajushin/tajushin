import type { ConditionContext, ResolvedNode } from "../core/index";
import { VERSION } from "../version";

// Editor（親）とプレビュー iframe の間のメッセージ（CORE_DESIGN.md 10.3）。
// 同じオリジンでも、やり取りはこのメッセージだけで行う

/** メッセージの印の頭。版が変わっても変えない（違う版の相手を見分けるため） */
const PROTOCOL_PREFIX = "tajushin-preview/";

/**
 * メッセージの印。tajushin の版を入れる。編集画面とプレビューは同じ版どうしでだけやり取りし、
 * メッセージの中身は版ごとに変わってよい（docs/guide/compatibility.md）
 */
export const PROTOCOL = `${PROTOCOL_PREFIX}${VERSION}`;

type Message<T extends string, B = {}> = { protocol: typeof PROTOCOL; type: T } & B;

/** ブロックを入れる場所（Slot の中の、after の後ろ。after が null なら先頭）。Node は ID で指す */
export interface InsertionPoint {
  parent: string;
  slot: string;
  after: string | null;
}

/** 選択中のブロックを、前・後ろへ動かせるか。動かせないブロック（グリッドのマスなど）は null */
export type BlockMoves = { up: boolean; down: boolean } | null;

/** 型ごとの、ブロックを置ける（blocks の）Slot と、その数の上限（無ければ null） */
export type BlockSlots = Record<string, Record<string, number | null>>;

/** プレビューから親に頼む操作（Ctrl+Z などのキー、ブロック用のツールバー） */
export type PreviewCommand = "undo" | "redo" | "delete" | "moveUp" | "moveDown";

/** 親 → iframe */
export type ToPreview =
  | Message<
      "render",
      {
        tree: ResolvedNode;
        selected: string | null;
        labels: Record<string, string>;
        /** 型ごとの、その場で編集できる props と、その値の形式（props のキー → format） */
        inline: Record<string, Record<string, string>>;
        /** テンプレート固有ブロックの型。プレビューでは覆いを掛け、名札の色とアイコンを変えて見分けられるようにする */
        templateTypes: string[];
        /**
         * 危ない出力を宣言した型（capabilities の "raw-html"・"script"）。描いた木にあれば、プレビューは描いた HTML を
         * 無害化してから入れる（on* 属性・javascript: の URL などをページ全体から、埋め込みをその型のブロックの中から外す）
         */
        inertTypes: string[];
        /**
         * 利用者に許した capabilities（mountEditor の allowedCapabilities）。省いたらすべて許す。
         * その場の編集 UI は、許されていない装飾・属性の部品を出さない（CORE_DESIGN.md 13.1.6）
         */
        capabilities?: string[];
        /** プレビューは、この Slot の中のブロックの間を選べるようにする（上限に達した Slot は除く） */
        blockSlots: BlockSlots;
        /** 選択中のブロックを動かせるか（ブロック用のツールバーの ↑↓） */
        moves: BlockMoves;
        /** 選んでいる、ブロックを入れる場所（ブロックを選んでいるときは null） */
        insertion: InsertionPoint | null;
        /**
         * この描画が、プレビューから送られたその場での編集（setProp）だけを反映したものか。
         * 編集中の Agent は描き直さない（画面はもうその内容になっていて、描き直すと編集が途切れる）
         */
        echo: boolean;
        /** ブロックを並べ替えた結果の描画か。プレビューは位置の変わったブロックを動かして見せる */
        animate?: boolean;
        /** 描いた後に、選択中のブロック（selected）を画面内に出すか。移った先の位置で決める */
        reveal?: boolean;
        /**
         * 元に戻す・やり直すで変わった Node のキー。プレビューは、選択の祖先に続けて、これらの祖先の見え方も変える
         * （閉じたタブの中が変わったら、そのタブを開く。選択は変えない）
         */
        show?: string[];
        /**
         * 編集中に選んだ、まだ保存していない画像（仮の URL → 中身）。props の値には仮の URL が入っている。
         * 別のオリジンのプレビューは親の仮の URL を読めないので、中身から自分の URL を作って差し替える。
         * 増えたとき（と、プレビューを読み込み直したとき）だけ送る。省いたら前に送ったもののまま
         */
        assets?: Record<string, Blob>;
        /** 見せているプレビューの文脈（mountEditor の previews の context）。Renderer に RenderContext.context で渡す */
        context?: ConditionContext;
        /** 中身を描く場所（container）に足す class（mountEditor の rootClass）。描く前に足す */
        rootClass?: string[];
        /**
         * 畳むブロック（見せているプレビューの文脈で、表示条件を満たさないもの）のキー → 満たさなかった条件の文言（「SP のみ」など）。
         * プレビューは、その Node を名札と文言の細い行で描く（RenderContext.collapsed）。省けば畳まない
         */
        collapsed?: Record<string, string>;
        /**
         * 描いた後に、文書をこの位置（文書の座標の px）へスクロールしてから rendered を返す（placement: "overlay" で、ページと位置を
         * 合わせる。CORE_DESIGN.md 13.4.3）。読み込んで最初の描画にだけ付く。受けたプレビューは、その後のスクロールを scroll で知らせる
         */
        scroll?: { x: number; y: number };
      }
    >
  | Message<"select", { key: string | null; reveal: boolean; moves: BlockMoves; insertion: InsertionPoint | null }>
  /**
   * 編集画面での見え方（CORE_DESIGN.md 10.7）。scale はこの iframe に掛けている倍率（CSS の transform。1 が等倍）、
   * left・right は枠に見えている横の範囲（文書の座標）。読み込んだとき（ready）と、変わったとき（倍率・枠の大きさ・枠の横の
   * スクロール）に来る。プレビューは、自分の UI（Overlay・ツールバー）を倍率の逆数で描き、ツールバーを見えている範囲に置く
   */
  | Message<"view", { scale: number; left: number; right: number }>
  /**
   * 見るだけのプレビュー（mountPreview。CORE_DESIGN.md 10.8）の描画。tree は親がプレビューの文脈で Resolve し、評価できない条件の
   * ブロックを除いたもの（条件は残っていない）。プレビューは公開モードで描き、枠・名札・選択・その場の編集は出さない。
   * 最初に受けたのが show なら、そのプレビューは見るだけになる（render は受けない）
   */
  | Message<
      "show",
      {
        tree: ResolvedNode;
        /** プレビューの文脈。Renderer に RenderContext.context で渡す */
        context?: ConditionContext;
        /** 中身を描く場所（container）に足す class（rootClass）。描く前に足す */
        rootClass?: string[];
        /** 危ない出力を宣言した型。描いた木にあれば、描いた HTML を無害化してから入れる（render と同じ） */
        inertTypes: string[];
      }
    >
  /**
   * 親がほかのプレビューに切り替えて、このプレビューを隠す。その場の編集を終え（打った値は送ってある）、ポインタの下の表示を消す。
   * 隠している間は描画のメッセージが来ない。また見せるときに、今の木で描画のメッセージが来る
   */
  | Message<"suspend">;

/** iframe → 親 */
export type FromPreview =
  | Message<"ready">
  | Message<"rendered">
  | Message<"select", { key: string | null }>
  | Message<"command", { command: PreviewCommand }>
  /** ブロックの間（ブロックを入れる場所）を選んだ */
  | Message<"selectInsertion", { insertion: InsertionPoint }>
  /** その場での編集で props の値が変わった。編集中は打つたびに来る */
  | Message<"setProp", { id: string; prop: string; value: string }>
  /** その場での編集を始めた・終えた。親は undo の履歴の区切りに使う */
  | Message<"editing", { active: boolean }>
  /** 文書がスクロールした（render で scroll を受けたプレビューだけが、描くフレームごとに 1 回まで送る） */
  | Message<"scroll", { x: number; y: number }>
  | Message<"error", { message: string }>;

export function isProtocolMessage(data: unknown): data is { protocol: typeof PROTOCOL; type: string } {
  return (
    typeof data === "object" &&
    data !== null &&
    (data as { protocol?: unknown }).protocol === PROTOCOL &&
    typeof (data as { type?: unknown }).type === "string"
  );
}

/** 違う版の tajushin の相手（プレビューか編集画面）からのメッセージなら、相手の版。そうでなければ null */
export function otherProtocolVersion(data: unknown): string | null {
  const protocol = typeof data === "object" && data !== null ? (data as { protocol?: unknown }).protocol : undefined;
  if (typeof protocol !== "string" || !protocol.startsWith(PROTOCOL_PREFIX) || protocol === PROTOCOL) return null;
  return protocol.slice(PROTOCOL_PREFIX.length);
}

/**
 * 違う版の相手の版（otherProtocolVersion の値）を、知らせに出す形にする。版の印を入れる前の tajushin は "tajushin-preview/1"
 * を送るので、版の番号の形でなければ「版の印を入れる前の、古いもの」と書く（「1」と出すと、新しい版に見える）
 */
export function versionLabel(version: string): string {
  return /^\d+\.\d+\.\d+/.test(version) ? version : "版の印を入れる前の、古いもの";
}
