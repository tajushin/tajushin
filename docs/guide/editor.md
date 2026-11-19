# 編集画面

`mountEditor` で開く編集画面の構成と、それぞれの場所に何が出るかを、サイトの側で決めるものと合わせて説明する。
開き方は[Editor を開く](/guide/open-editor#editor-を開く)に、操作の手順（ブロックの追加・並べ替え・その場での編集・キーボード）は
[操作](/guide/editing)にある。

## 画面の構成

編集画面はページ全体を覆って開き、4 つの場所に分かれる。

<div style="display: grid; grid-template-columns: 1fr 2fr 1fr; gap: 4px; margin: 16px 0; font-size: 13px; line-height: 1.6;">
  <div style="grid-column: 1 / -1; padding: 8px 12px; border: 1px solid var(--vp-c-divider); border-radius: 6px; background: var(--vp-c-bg-soft);">
    <strong>ツールバー</strong><br>元に戻す・やり直す・保存・閉じる
  </div>
  <div style="min-height: 140px; padding: 8px 12px; border: 1px solid var(--vp-c-divider); border-radius: 6px; background: var(--vp-c-bg-soft);">
    <strong>パレット</strong><br>ブロックを追加する
  </div>
  <div style="padding: 8px 12px; border: 1px solid var(--vp-c-brand-1); border-radius: 6px;">
    <strong>プレビュー</strong><br>サイトの Renderer と CSS で描いたページ。ブロックを選び、文字をその場で書き換える
  </div>
  <div style="padding: 8px 12px; border: 1px solid var(--vp-c-divider); border-radius: 6px; background: var(--vp-c-bg-soft);">
    <strong>インスペクタ</strong><br>選んだブロックの設定を変える
  </div>
</div>
<br>

::: info 図（NOW PRINTING）
![NOW PRINTING](/figures/now-printing.svg)

入れる図: 上の配置の図の代わりに、編集画面のスクリーンショット。4 つの場所に名前を書き込んだもの（パレットの見出しの畳み方、インスペクタの余白と表示条件の開け閉めも見えるように）。
:::

| 場所 | 出るもの | サイトが決めるもの |
| --- | --- | --- |
| [ツールバー](#ツールバー)（上） | 編集するページ、未保存の印とお知らせ、元に戻す・やり直す・保存・閉じる | `rootId`・`storage`・`onClose` |
| [パレット](#パレット)（左） | 追加できるブロックのボタン。ブロックセットごとに見出しを付けて並べる | `blockSets`・`templateLabel`・`paletteGroups`・`allowedCapabilities`、Definition の `groups`・`editor.label` |
| [プレビュー](#プレビュー)（中央） | サイトの Renderer と CSS で描いたページ | `preview`・`template`、プレビューのページで起動する Preview Agent と Renderer |
| [インスペクタ](#インスペクタ)（右） | 選んだブロックの props の入力欄・並べ替え・削除・表示条件 | Definition の `props`、`devices`・`assets` |

開いている間は、後ろのページは操作もスクロールもできない（Tab も編集画面の中だけを回る）。
閉じると、開く前にフォーカスのあった要素（「編集」のボタンなど）にフォーカスが戻る。
Editor は Shadow DOM の中にあるので、サイトの CSS は編集画面の見た目に効かない（プレビューの中には効く）。

## 編集の流れ

編集中の内容の正本は Editor が持つ。プレビューは Editor から受け取った内容を描くだけで、保存先には触れない。

1. Editor が Storage から `rootId` の内容を読み、プレビューに送る。プレビューの Preview Agent が Renderer で描く。
2. パレットやインスペクタで変えると、Editor が内容を直してプレビューに送り直す。プレビューでの選択と、
   その場で書き換えた文字は、Agent が Editor に伝える。どちらから変えても、もう一方にすぐ映る。
3. 「保存」で Editor が Storage に書く。公開ページは保存するまで変わらない（描き直すのは `onClose` などのサイトの処理）。

Editor とプレビューは postMessage だけでやり取りする（[全体像](/guide/overview#_3-つの場所)）。

## ツールバー

- **編集するページ** … 「ページ: home」のように `rootId` を出す。
- **未保存の印とお知らせ** … 未保存の変更があると「未保存の変更があります」と出る。保存の結果や、ブロックを足せなかった理由なども
  ここに出る。変更を元に戻して保存した内容と同じになったら、未保存の扱いにはしない。
- **元に戻す・やり直す**（Ctrl+Z・Ctrl+Shift+Z）… パレット・インスペクタ・プレビューでの変更をまとめて戻す。
  その場での編集 1 回は 1 回分にまとまる。
- **保存**（Ctrl+S）… `storage` に書く。ほかのタブなどで先に保存されていたら保存せず、開き直すよう案内する。
- **閉じる**（Esc）… 未保存の変更があれば確かめてから閉じ、`onClose` を呼ぶ（`saved` は 1 度でも保存したか）。

## パレット

追加できるブロックを「＋ 見出し」のようなボタンで並べる。ボタンの名前は Definition の `editor.label`。
押すと、選んでいるブロックの後ろ（選んでいなければページの末尾）か、プレビューで選んだブロックの間に入る。

ボタンはブロックセットごとに見出しを付けて、次の順に並べる。見出しを押すと畳める。

1. どのブロックセットにも入っていないブロック（「カスタムブロック」。`blockSets` を省いたときは「ブロック」）
2. `blockSets` に渡したブロックセット（並べた順）
3. テンプレートが提供するブロック（見出しは `templateLabel`。`template` を渡したときだけ）
4. 土台のブロックセット（基本ブロックセットなど）

次のブロックはパレットに出さない。

- Definition の `groups` が `paletteGroups`（既定は `["block"]`）のどれにも入っていない型（ページの型・グリッドのマスなど）
- [テンプレート固有ブロック](/preview/template-blocks#テンプレート固有ブロック)と、ほかのテンプレートのブロック
- `allowedCapabilities` で許していない [capabilities](/guide/definition#capabilities) を宣言した型

ブロックセットの作り方は[パレットに見出しを付ける](/guide/custom-blocks#パレットに見出しを付ける)にある。

## プレビュー

プレビューは iframe で、何を読み込むか（サイトのページそのものか、テンプレートか）は `mountEditor` の `preview` で選ぶ
（[プレビューの 4 つの方式](/preview/)）。読み込んだページの Preview Agent が、公開ページと同じ Renderer で内容を描く。
まわり（ヘッダーなど）はそのページのままなので、公開したときの見え方で編集できる。

公開ページとは、次の点が違う（編集モードの描画）。

- ブロックをクリックすると選ばれ、枠と名札が付く。もう一度クリックするか Enter を押すと、文字をその場で書き換えられる
  （[リッチテキスト](/guide/richtext)の props と、`inline: true` の文字の props）。
- ブロックの間にポインタを置くと「＋」の付いた点線が出て、クリックするとブロックを入れる場所を選べる。
  ブロックの外（ページの余白など）をクリックすると、ページが選ばれる。
- リンクの遷移やフォームの送信は起きない（クリックは選択に使う）。
- [表示条件](/guide/conditions)にかかわらず、すべてのブロックを描く。条件のあるブロックには印が付く。
- 空いたグリッドのマスや中身の無いディスクロージャー・タブのパネルには、置き場所の枠が出る。ディスクロージャーは常に開いて描く。
- タブは、開いているパネルだけを描く。タブを押すと切り替わる（どれを開いているかは Preview Agent が持ち、保存しない）。
- `template` を渡すと、そのテンプレートの[テンプレートのブロック](/preview/template-blocks)も描く。

## インスペクタ

選んでいるものに合わせて中身が変わる。

| 選んでいるもの | 出るもの |
| --- | --- |
| 何も選んでいない | 選び方の案内 |
| ブロックの間 | 「ブロックを入れる場所」。パレットで選ぶとそこに入る |
| ブロック | そのブロックの props の入力欄・並べ替えと削除・表示条件 |
| ページ | ページの型（ルート）の props（デモでは「全ブロック共通の余白」） |

ブロックを選ぶと、次のものが出る。入力した内容はすぐにプレビューに映る。

- **位置** … グリッドの中などでは、「グリッド › マス › テキスト」のように入れ物をたどれる。押すとその入れ物を選ぶ。
- **ブロックの名前** … Definition の `editor.label`。テンプレート固有ブロックには、その印と、できることの説明が付く。
- **props の入力欄** … Definition の `props` を書いた順に並べる。入力欄の種類は `kind` で決まり（[props の種類](/guide/definition#props-の種類)）、
  `label`・`hint`・`visibleWhen`・`hidden` で名前・説明・出す条件を決める。`group` を付けた props（「余白」など）は、
  ほかの props の後ろに組の見出しを付けてまとめる。組は見出しで開け閉めでき、初めは閉じている。
- **上へ・下へ・削除** … 並べ替えと削除のボタン。
- **表示条件** … 表示する端末と期間（[表示条件](/guide/conditions#編集画面)）。選べる端末は `devices` で決める。
  余白の組と同じく、見出しで開け閉めでき、初めは閉じている。

開け閉めした状態は、別のブロックを選んでもそのまま保つ。
画像の props（`kind: "image"`）は、`assets` を渡したときだけ画像を選べる（[画像を扱う](/guide/storage#画像を扱う)）。
`allowedCapabilities` で許していない型を選ぶと、入力欄の代わりに権限が無いことを出す（移動と削除はできる）。

## 狭い画面

画面が狭いときは、プレビューの幅を優先する。幅が 960px 以下ではパレットを、640px 以下ではインスペクタも、
ツールバーのボタン（「＋ ブロック」「設定」）で開くドロワーにする。ドロワーは、プレビューに重なった幕を押すか Esc で閉じる。
パレットからブロックを追加すると、パレットのドロワーは閉じる。ツールバーのボタンは、狭いと文字を隠してアイコンだけにする。
