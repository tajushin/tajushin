# tajushin — コンセプトと設計指針

この文書はコンセプトと指針を示す。
Core の具体的な設計（データモデル・Operation・Renderer の契約・プレビューの構成など）は
`CORE_DESIGN.md` にある。

## 1. コンセプト

**既存のRenderer、既存のコンポーネント、既存の管理画面を活かしながら、フレームワークに依存しないビジュアル編集を提供する。**

tajushinは、既存のWebアプリケーションやWebサイトに
後付けするビジュアル編集である。
その中核として、画面の構成（Composition）とその編集を担う。

既存システムを専用CMSに移行したり、
コンポーネントや管理画面を作り直したりすることを前提としない。

コンテンツの構造と操作をCompositionとして独立させ、
RendererとEditorを差し替え可能にする。

コンテンツの管理（保存先・版の履歴・認証・権限・公開の流れ・URLと階層）は、tajushinの外に置く。
別のリポジトリでCMSとして作る予定で、tajushinとは保存の契約（RootSnapshot・StorageAdapter・AssetDriver）でつなぐ。

既存サイトのHTMLを、構造化されたCompositionへ移行することも目的に含める。

## 2. 設計原則

1. 既存のWebサイト・管理画面・コンポーネントを再利用する。
2. Composition Coreを特定のフレームワークに依存させない。
3. Composition、Renderer、Editor、Storageを分離する。
4. Rendererは利用側が提供できる構成とする。
5. Editorと公開画面で同じRendererを利用する。
6. 既存システムへの後付け導入を可能にする。
7. Definitionとコンテンツ階層の拡張・再編成を可能にする。
8. SSRを必須要件とする。
9. 既存HTMLからの移行を支援する。
10. 同時編集は今は実装しないが、後から追加できる設計を保つ。

## 3. アーキテクチャ

### Composition Core

コンテンツの構造と操作を管理する。

- Node / Slot（Block / Part）
- Definition / Registry
- Composition Root（page / shared）
- Ownership / Reference / Scope
- 検証（不変条件と制約の2段）と循環参照の検出
- Definition Migration
- Operation / Transactionによる変更管理
- Resolve（Sharedの展開・リンクの解決・表示条件の評価）

DOMや特定のUIフレームワークに依存しない。
propsの意味（タグ・class・配置など）も知らず、それはDefinitionとRendererが決める。

### Renderer

CompositionをHTML/UIとして描画する。

- JavaScriptで実装する。
- 利用側がRendererを提供できる。
- Vue / React / Svelte等にAdapterで対応する。Reactは19.3以上を対象とする。
- 既存のコンポーネントを再利用する。
- SSRとクライアント側描画に対応する。
- Rendererを差し替え可能にする。
- 編集時は、各Nodeが描画されたDOMの範囲をEditorに示す。

PHP等のサーバサイドで描画したい場合は、
JSONを受けてHTMLを返すAPIを呼ぶRenderer（Remote HTML Renderer）で対応する。

### Editor

Compositionを視覚的に編集する。

- Blockの追加・削除・移動・入れ子操作
- Partの編集
- Overlayによる選択とハイライト
- CoreのOperationを通じた変更
- 既存管理画面への組み込み

描画そのものはRendererに委譲する。

Editorは、管理画面側のEditor UIと、
プレビューiframe内で動くPreview Agentからなる。
編集中の状態の正本はEditor UI側が持つ。

### Storage

永続化を独立させ、特定のDBやCMSに依存しない。

Composition Root単位で読み書きし、
保存時はrevisionによる楽観ロックで衝突を検出する。

tajushinが持つのは読み書きの契約（StorageAdapter・AssetDriver）と、開発用のlocalStorage版だけ。
実際の保存先は、CMSか利用者が用意する。

### Importer

既存HTMLをCompositionへ変換する。

各Definitionが変換の規則を任意で提供する。
変換結果を同じRendererで描画して元のHTMLと比べ、
移行の品質を確かめられるようにする。

### Catalog

Composition Rootを、Organization・Service・Pageなどの階層に配置する。

Compositionの外にある層で、URL・階層上の位置・公開状態を扱う。
コンテンツの管理にあたるので、tajushinではなくCMS（別のリポジトリ）が担う。
tajushinはRootのIDだけを知り、階層・URL・公開状態には関わらない。

## 4. Compositionモデル

- Definition: 型、props、Slot、制約、版、Migration、編集UIのヒント
- Node: Definitionに基づく具体的なコンテンツ（Instance）
- Slot: Nodeが子Nodeを持つ名前付きの場所
- Block: Block Slotに置かれたNode。配置や階層操作の対象
- Part: Part Slotに置かれたNode。Block内部の編集対象
- Composition Root: 変更管理・保存の境界。ページ単位とする

BlockかPartかは、型ではなく置かれたSlotで決まる。

Nodeは全体で一意な安定したIDを持つ。
選択・移動・参照・undoはこのIDを基準にする。

端末差（PC / SP）は、Rootを分けずに、Rootの中でNodeの表示条件として表す。
期間（時限表示）も表示条件で表す。表示条件は見た目の出し分けで、秘匿には使わない（`CORE_DESIGN.md` 7章）。

Definitionは外部から注入・登録可能とする。
宣言部分はデータとして読める形にし、
Editorの入力UIとCoreの検証の両方に使う。

Definition自身が版とMigrationを持ち、
定義変更に伴う既存データの移行に対応する。

OwnershipとReferenceを明確に区別する。
Root内のNodeは親を1つだけ持つ木構造とし、
別のRootの取り込みは参照Node（`core:ref`）で表す。

任意HTMLのようなDefinitionも定義できる。
それを使うかどうかは利用者が決める。

## 5. コンテンツ階層と再利用

Pageを固定的な最上位モデルにしない。

Organization、Service、Pageなどの階層は、
Catalogで必要に応じて後付け・再編成できる構造とする。
再編成してもRootのIDと中身は変わらない。

再利用可能なコンテンツは、shared種別のRootとして
最上位のShared領域で管理する方針。
どのRootからどのSharedを参照できるかはScopeの規則で決め、
規則は差し替えられるようにする。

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

Editorはフレームワークに依存しないmount APIで提供し、
既存の管理画面の任意の場所に置けるようにする。

RendererのJavaScriptをViteで管理する場合、
開発時のHMRが機能する構成を目指す。
状態はEditor UI側にあるため、Rendererが差し替わっても編集内容は失われない。

## 7. ビジュアルEditor

### iframeプレビュー

編集対象をiframe内に描画する。

- CSSの干渉を防ぐ。
- 公開環境に近い描画を再現する。
- 既存コンポーネントのスタイルを維持する。
- プレビューの拡大縮小に対応する。

iframe内のPreview Agentが、Editor UIから描画用の木（Resolved Tree）を受け取り、
Rendererで描画する。
Editor UIとiframeのやり取りはpostMessageのプロトコルだけで行い、
同じオリジンの場合もiframeのDOMを親から直接触らない。

### Overlay

Block操作用Overlayはiframe内部に配置する。

- 複数ルートDOMを持つBlockに対応する。
- 余分なラッパーdivを必須にしない。
- DOM要素の矩形からOverlay領域を計算する。
- コンテンツやレイアウト変更時に再計算する。
- イベント伝播を制御し、誤操作を抑制する。
- 親Editorとiframe間で座標を変換する。
- 拡大縮小時はscaleを考慮する。

各NodeのDOM範囲は、Rendererが編集時に出すコメントのマーカーで知る。
コメントは要素ではないため、既存CSSのセレクタに影響しない。

コメントを出せないReactでは、各NodeをFragment refで包み、
最上位のDOM子とその矩形を得る。

### Script実行と分離

プレビュー内の既存Scriptを動作させる要件がある。

プレビューは、管理画面と同じオリジンでも動作する構成とし、
別オリジンを推奨する。

- 同じオリジンでは、コンテンツ内のScriptが管理画面のセッションに触れられる。
  任意HTML・Scriptを扱うDefinitionの利用を、権限で制限することが安全性の主な手段になる。
- 別オリジンでは、コンテンツ内のScriptは管理画面から分離される。
- sandboxで`allow-same-origin`を外す方式は、既存Scriptが壊れやすいため採らない。

iframeだけで完全なセキュリティ分離が
保証されるわけではない。

Definitionは任意HTML・Scriptなどの危険な出力を宣言し、
管理画面はそれをもとに権限を判定できるようにする。

## 8. 編集ライブラリ

Blockの構造操作とPart内部の編集を分離する。

### Block管理

- 追加
- 削除
- 移動
- 並べ替え
- 入れ子操作

これらはtajushin側で管理し、すべてCoreのOperationとして表す。

Drag & Dropにはdnd-kitを候補とする。

### Part編集

ProseMirror / Tiptapを候補とする。

- リッチテキスト編集
- 独自コンポーネントへの拡張
- Block管理との責務分離

Part編集UIは、propsの値の型（リッチテキストなど）ごとにプラグインとして登録する。
インライン編集はプレビューiframe内で行い、
確定した値をOperationとしてCoreに渡す。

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
- 既存HTMLからの移行
- 利用側が提供するRenderer
- フレームワーク非依存のComposition
- 同一RendererによるWYSIWYG編集
- SSR対応
- Editor / Renderer / Storageの交換・拡張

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
- 検証
- Migration
- Resolve

### Renderer
- UIコンポーネント
- HTML生成
- フレームワーク統合
- SSR
- CSS適用
- 編集時のDOM範囲の提示（マーカーまたはlocate）

### Editor
- 選択状態
- Overlay
- 操作UI
- Drag & Drop
- Part編集UI
- Coreへの変更要求

### Storage（契約）
- Rootの読み書きの契約
- revisionによる楽観ロック

### CMS（別のリポジトリ）
- Rootの永続化と版の履歴
- 階層・URL・公開状態（Catalog）
- 認証・権限・公開の流れ

この境界を守ることが、
フレームワーク非依存性と
既存資産の再利用を両立させる基本条件となる。

## 12. 同時編集

今は、保存時の楽観ロックで衝突を検出するところまでを実装する。

後からリアルタイムの共同編集を足せるよう、
安定したID、IDで対象を指すOperation、キー単位のprops変更などの規則を守る。
規則と、同時編集の有無による差は `CORE_DESIGN.md` 14章にある。

## 13. 今後の検証課題

詳細は `CORE_DESIGN.md` 15章にある。主なもの:

- React AdapterでのFragment refによるOverlay
- 別オリジンのプレビューでの既存Script・CSS・Cookieの動作
- Definitionのスキーマ記法とTSの型推論
- Sharedの参照の版、ページ内でのShared編集
- 表示条件（期間・端末）の残り: 端末を JS なしで（CSS で）出し分ける方法（キャッシュの期限・描き直しの時刻は決めた）
- Remote HTML Rendererの部分描画とScriptの再実行
- CatalogとScopeの詳細
- Importerの往復検査
- 既存CMS・EditorとのAdapter

## 14. 構想: ブロックエディタ

独自のBlock（Definitionと描き方）を、画面の上で作る道具。
Blockの作成をAIに任せる場合も、AIが書いた定義を人が確かめて直す場所になる。

### 何を保存できるか

DefinitionはほとんどがJSONにできるデータである
（型名・版・groups・propsの種類と既定値・選択肢・範囲・visibleWhen・slots・表示名・maxNesting）。
関数は、ほかのpropsも合わせて変えるadjustと、Slotを埋める数と並べ方（fillのcount・place）だけ。

描き方（HtmlComponent・区画の上書き）はHTMLを返す関数なので、そのままでは保存できない。
画面で作るには、描き方を宣言的に書く方法が要る。

### 2段階

| 段階 | できること | 規模 |
| --- | --- | --- |
| 派生Blockのビルダー | 既存のBlockを元に、名前・既定値・選択肢・範囲・余白の既定を変える。外側の要素にclass・CSS変数を足し、決まったHTMLで包む | 小さい。extendTypeが受け取るデータと、区画（属性の追加・元のHTMLを包むテンプレート）に写せる |
| 一から作る | props・slots・HTMLを自由に作る | 大きい。propsの差し込み（エスケープ）・条件・Slotの位置・その場で編集する要素の印・リッチテキストのサニタイズを持つテンプレートの記法が要る |

まずは派生Blockのビルダーから始める。
adjust・fillを使うBlock（グリッドなど）は、一から作る段階でもコードで書く方が向く。

### 方針

- Blockの定義はJSONで保存し、読み込むときにDefinitionと描き方にしてRegistryに登録する。
  ビルドが要らないので、バンドラを使わないサイトへの組み込みに合う。
  RuntimeはDOMを使わないので、サーバ（SSR）も同じJSONを読める
- 作っている最中のBlockは、既存のプレビュー（Preview Agent）で見本のNodeを描いて確かめる
- AIと併用する。AIには決まった形のJSONを出させ（propsと同じように形を検査できる）、
  人がブロックエディタのプレビューで確かめて直してから保存する。
  AIに直接コードを書かせるより安全

### 決めること

- 使われているBlockの定義を変えたとき、保存済みの内容を新しい形に移す手順
  （Definitionのversionと移行）
- 編集できる人。ブロックエディタで書いたCSS・包むHTMLは公開ページに出るので、
  ページを編集する人とは分け、信頼できる役割（サイトの管理者・開発者）に限る

---

## 一文で表すtajushin

**tajushinは、既存のサイトに後付けするビジュアル編集である。
既存のRenderer、コンポーネント、管理画面を再利用しながら、
フレームワークに依存しない画面の構成（Composition）と、その編集を担う。
コンテンツの管理は、別のリポジトリのCMSが担う。**
