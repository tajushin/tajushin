# tajushin — コンセプトと設計指針

## 1. コンセプト

**既存のRenderer、既存のコンポーネント、既存の管理画面を活かしながら、フレームワークに依存しないビジュアル編集を提供する。**

tajushinは、既存のWebアプリケーションやWebサイトに
後付けで導入できる、CompositionベースのCMS基盤である。

既存システムを専用CMSに移行したり、
コンポーネントや管理画面を作り直したりすることを前提としない。

コンテンツの構造と操作をCompositionとして独立させ、
RendererとEditorを差し替え可能にする。

## 2. 設計原則

1. 既存のWebサイト・管理画面・コンポーネントを再利用する。
2. Composition Coreを特定のフレームワークに依存させない。
3. Composition、Renderer、Editor、Storageを分離する。
4. Rendererは利用側が提供できる構成とする。
5. Editorと公開画面で同じRendererを利用する。
6. 既存システムへの後付け導入を可能にする。
7. Definitionとコンテンツ階層の拡張・再編成を可能にする。
8. SSRを必須要件とする。

## 3. アーキテクチャ

### Composition Core

コンテンツの構造と操作を管理する。

- Composition / Block / Part
- Definition / Instance
- Ownership / Reference / Scope
- 階層構造と循環参照の検証
- Definition Migration
- Composition Rootを通じた変更管理

DOMや特定のUIフレームワークに依存しない。

### Renderer

CompositionをHTML/UIとして描画する。

- 利用側がRendererを提供できる。
- Vue / React / Svelte等にAdapterで対応する。
- 既存のコンポーネントを再利用する。
- SSRとクライアント側描画に対応する。
- Rendererを差し替え可能にする。

### Editor

Compositionを視覚的に編集する。

- Blockの追加・削除・移動・入れ子操作
- Partの編集
- Overlayによる選択とハイライト
- Coreの操作APIを通じた変更
- 既存管理画面への組み込み

描画そのものはRendererに委譲する。

### Storage

永続化を独立させ、特定のDBやCMSに依存しない。

## 4. Compositionモデル

- Definition: 型、構造、制約、編集可能な属性
- Instance: Definitionに基づく具体的なコンテンツ
- Block: 配置や階層操作の対象
- Part: Block内部の編集対象
- Composition Root: 変更管理の境界

Definitionは外部から注入・登録可能とする。

Definition自身がMigrationを提供し、
定義変更に伴う既存データの移行に対応する。

Registryと関係モデルによって、
OwnershipとReferenceを明確に区別する。

## 5. コンテンツ階層と再利用

Pageを固定的な最上位モデルにしない。

Organization、Service、Pageなどの階層は、
必要に応じて後付け・再編成できる構造とする。

再利用可能なコンテンツは、
最上位のShared領域で管理する方針。

コンテンツの実体と参照先を分離する。

## 6. 既存サイトへの組み込み

既存HTMLにマウント先、設定情報、
起動Scriptを追加する方式を想定する。

    <div id="..."></div>

    <template id="...">
      <!-- Page情報 -->
    </template>

    <template id="...">
      <!-- Renderer情報 -->
    </template>

    <script
      src="tajushin.js"
      data-app-id="..."
      data-page-id="..."
      data-renderer-id="..."
    ></script>

RendererのJavaScriptをViteで管理する場合、
開発時のHMRが機能する構成を目指す。

## 7. ビジュアルEditor

### iframeプレビュー

編集対象をiframe内に描画する。

- CSSの干渉を防ぐ。
- 公開環境に近い描画を再現する。
- 既存コンポーネントのスタイルを維持する。
- プレビューの拡大縮小に対応する。

HTMLはJavaScriptからiframeへ流し込む方式を想定する。

### Overlay

Block操作用Overlayはiframe内部に配置する。

- 複数ルートDOMを持つBlockに対応する。
- 余分なラッパーdivを必須にしない。
- DOM要素の矩形からOverlay領域を計算する。
- コンテンツやレイアウト変更時に再計算する。
- イベント伝播を制御し、誤操作を抑制する。
- 親Editorとiframe間で座標を変換する。
- 拡大縮小時はscaleを考慮する。

### Script実行と分離

プレビュー内の既存Scriptを動作させる要件がある。

same-origin、sandbox、CSPなどについて、
互換性と安全性の両面から検証する。

iframeだけで完全なセキュリティ分離が
保証されるわけではない。

## 8. 編集ライブラリ

Blockの構造操作とPart内部の編集を分離する。

### Block管理

- 追加
- 削除
- 移動
- 並べ替え
- 入れ子操作

これらはtajushin側で管理する。

Drag & Dropにはdnd-kitを候補とする。

### Part編集

ProseMirror / Tiptapを候補とする。

- リッチテキスト編集
- 独自コンポーネントへの拡張
- Block管理との責務分離

Block全体の階層管理を
リッチテキストEditorに任せない。

Quill v1での独自コンポーネント対応の経験から、
編集モデルの拡張性を重視する。

## 9. 既存技術の活用

検討対象：

- Sanity
- Puck
- GrapesJS
- Craft.js
- Tiptap / ProseMirror
- dnd-kit

これらを丸ごと採用するのではなく、
適切なレイヤーで再利用する。

各製品のEditorとRendererが
自由に交換できるとは限らないため、
必要に応じてAdapterを用意する。

## 10. 既存CMSとの差別化

tajushinの特徴は、以下の組み合わせにある。

- 既存サイトへの後付け導入
- 既存管理画面の再利用
- 既存コンポーネントの再利用
- 利用側が提供するRenderer
- フレームワーク非依存のComposition
- 同一RendererによるWYSIWYG編集
- SSR対応
- Editor / Rendererの交換・拡張

単なるHeadless CMSでも、
特定フレームワーク専用のページビルダーでもない。

**既存の描画基盤を維持したまま、
構造化されたビジュアル編集機能を追加できること**
が中核的な価値である。

## 11. 責務の境界

### Core
- 構造
- 定義
- インスタンス
- 所有・参照関係
- 変更操作
- Migration

### Renderer
- UIコンポーネント
- HTML生成
- フレームワーク統合
- SSR
- CSS適用

### Editor
- 選択状態
- Overlay
- 操作UI
- Drag & Drop
- Part編集UI
- Coreへの変更要求

この境界を守ることが、
フレームワーク非依存性と
既存資産の再利用を両立させる基本条件となる。

## 12. 今後の検証課題

- Composition / Block / Partのスキーマ
- Definition RegistryとMigration API
- Ownership / Reference / Scopeの詳細仕様
- Renderer Adapterの共通インターフェース
- 各フレームワークとの相互運用範囲
- SSRとEditorプレビューの描画一致
- iframe内Scriptの実行と隔離
- 複数ルートDOMのOverlay
- Block操作とTiptapの連携
- Vite HMR
- 既存CMS・EditorとのAdapter

---

## 一文で表すtajushin

**tajushinは、既存のRenderer、コンポーネント、
管理画面を再利用しながら、フレームワークに依存しない
Compositionとビジュアル編集を後付けできるCMS基盤である。**

