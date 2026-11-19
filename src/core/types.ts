/** JSON で表せる値。Node の props はこれに限る（CORE_DESIGN.md 3.1） */
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

/** Node の ID。全体で一意。クライアントで生成する */
export type NodeId = string;
/** Composition Root の ID */
export type RootId = string;
/** 型名。"名前空間:名前" の形。"core:" は本体が予約 */
export type TypeName = string;

/** Composition を構成する要素 1 つ（CORE_DESIGN.md 3.1） */
export interface Node {
  id: NodeId;
  type: TypeName;
  /** この Node が従う Definition の版 */
  version: number;
  /** 中身の意味は Definition と Renderer が決める */
  props: { [key: string]: Json };
  /** 名前付きの子の置き場所 */
  slots?: { [slot: string]: Node[] };
  /**
   * 表示条件（CORE_DESIGN.md 7 章）。すべて満たすときだけ描く（AND）。無ければ常に描く。
   * blocks の Slot に置いた Node だけが持てる（ルート・parts の Slot の子は持てない）
   */
  when?: Condition[];
}

/**
 * 表示条件 1 つ。kind で種類を、ほかのキーで条件の値を持つ（例: { kind: "core:device", in: ["sp"] }）。
 * 種類は Registry に登録し（端末・期間は本体が標準で持つ）、評価は Resolve で行う
 */
export interface Condition {
  kind: string;
  [param: string]: Json;
}

/** 保存・版・変更管理の単位（CORE_DESIGN.md 5.1） */
export interface RootSnapshot {
  format: "tajushin/1";
  id: RootId;
  kind: "page" | "shared";
  /** 保存ごとに増える。楽観ロックに使う。未保存は 0 */
  revision: number;
  node: Node;
}
