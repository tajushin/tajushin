import type { ResolvedNode } from "tajushin/core";
import type { EditorPlacement } from "tajushin/editor";
import { renderer } from "./renderer";

// LP の外枠（ヘッダー・フッター）。tajushin が描くのは本文の場所（.lp-root）だけ。
// 公開ページでは renderer.Content が保存した内容を描き、プレビューでは Preview Agent がその要素に描く
// （プレビューでは中身を React に描かせない。Agent が別の React のルートを置く）

export function App({
  tree,
  preview,
  onEdit,
  onReset,
}: {
  tree: ResolvedNode | null;
  preview: boolean;
  onEdit(placement: EditorPlacement): void;
  onReset(): void;
}) {
  return (
    <>
      <header className="lp-header">
        <a className="lp-brand" href="./">
          <span className="lp-brand__mark" aria-hidden="true">
            ✓
          </span>
          タスク帳
        </a>
        {!preview && (
          <nav className="lp-nav">
            <a className="lp-nav__link" href="../">
              デモのトップ
            </a>
            <a className="lp-nav__link" href="../vue-lp/">
              Vue の LP
            </a>
            <a className="lp-nav__link" href="../svelte-lp/">
              Svelte の LP
            </a>
            <a className="lp-nav__link" href="../docs/">
              ドキュメント
            </a>
            {/* data-lp-control は、編集画面を開いている間に押せなくするボタン（demo/lp/host.ts） */}
            <button type="button" className="lp-button lp-button--quiet" data-lp-control onClick={onReset}>
              初期の内容に戻す
            </button>
            <button type="button" className="lp-button lp-button--outline" data-lp-control onClick={() => onEdit("dialog")}>
              全画面で編集
            </button>
            <button type="button" className="lp-button" data-lp-control onClick={() => onEdit("inline")}>
              ページの中で編集
            </button>
          </nav>
        )}
      </header>
      <main className="lp-content">
        {/* プレビューでは中身を描かない（Agent が置く React のルートが持つ） */}
        <div className="lp-root">{!preview && tree && <renderer.Content tree={tree} />}</div>
      </main>
      <footer className="lp-footer">
        <p>タスク帳（tajushin のデモのための架空のサービス）。この LP は React の部品と、tajushin の基本ブロックで描いています。</p>
      </footer>
    </>
  );
}
