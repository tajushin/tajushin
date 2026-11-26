# tajushin ロゴ

ロゴの使い方の詳しい説明は [`tajushin-logo-guide.pdf`](tajushin-logo-guide.pdf)（A4 横 8 ページ）を参照してください。
このファイルはその要点と、ファイルの一覧です。

## ロゴの考え方

- **シンボル**：花火の八重芯（芯 2 つ＋親星＝点の輪 3 つ）と、中心の小文字 t（火）。
  - 輪は内側から、内側の芯＝サイトの Renderer、外側の芯＝サイトの CSS、親星＝公開されているページ。
  - 中心は中央の割薬＝コンテンツ（編集する場所）。t は時計回りに 5° 傾ける。
- **キーメッセージ**：「火が入ると全ての輪が綺麗に開く」
- **形のきまり**：真円に近い／星に抜けがない（輪の中の点の間隔をそろえる）／中心がそろう

## どのファイルを使うか

| 用途 | ファイル |
|---|---|
| README・ドキュメントのヘッダー | `svg/tajushin-lockup-horizontal-color.svg`（暗い背景なら `-color-ondark`） |
| 正方形に近い場所 | `svg/tajushin-lockup-stacked-*.svg` |
| 文字だけ | `svg/tajushin-wordmark-*.svg`（幅 160px 未満なら `tajushin-wordmark-dot-*.svg`） |
| シンボルだけ（40px 以上） | `svg/tajushin-symbol-*.svg` |
| シンボルだけ（32px 以下） | `svg/tajushin-symbol-favicon-*.svg` |
| SNS・GitHub のアイコン | `png/tajushin-sns-icon-1000.png` |
| Web サイトの favicon | `favicon/` 一式 |
| 編集画面のアイコン | `svg/app/tajushin-ui-closed.svg`（閲覧）、`tajushin-ui-open.svg`（編集） |
| 他者のサイトの上に出すとき | `svg/app/tajushin-ui-badge.svg` |
| OGP 画像 | `ogp/make_ogp.py` で作る（下を参照） |

ファイル名の末尾は、`-color`（明るい背景用のフルカラー）、`-color-ondark`（暗い背景用のフルカラー）、`-black`、`-white` です。

## 色

| 名前 | 役割 | 暗い背景用 | 明るい背景用 |
|---|---|---|---|
| 夜空 | 背景、明るい背景での文字 | `#0B1530`（RGB 11, 21, 48） | ― |
| 紙 | 明るい背景 | ― | `#F5F3EE`（RGB 245, 243, 238） |
| 火 | 中心の t、i・j の点の中心 | `#F04E30`（RGB 240, 78, 48） | 同じ |
| 月白 | 暗い背景でのワードマーク | `#DDE3EC`（RGB 221, 227, 236） | ― |
| 水色 | 内側の芯 | `#5FD3F5`（RGB 95, 211, 245） | `#0A7FA3`（RGB 10, 127, 163） |
| 青 | 外側の芯 | `#4C7DFF`（RGB 76, 125, 255） | `#2448C8`（RGB 36, 72, 200） |
| 瑠璃 | 親星 | `#6B5BFF`（RGB 107, 91, 255） | `#4A36C8`（RGB 74, 54, 200） |

- 輪の色の順番（内側から水色・青・瑠璃）は入れ替えません。
- 32px 以下の簡略版は 2 色まで（輪＝水色、t＝火）です。

## 余白と最小サイズ

- **余白**：シンボルとロックアップは c ＝ シンボルの直径（点の外側まで）÷ 4。ワードマーク単体は c ＝ x ハイト ÷ 2。上下左右に c 以上あけます。
- **最小サイズ（画面）**

| 種類 | 最小サイズ | 下回るとき |
|---|---|---|
| シンボル（八重芯） | 40px | 簡略版に切り替える |
| シンボル簡略版 | 16px | ― |
| 横組み | 高さ 41px（幅 約 195px） | ワードマークかシンボルだけにする |
| 縦組み | 幅 93px | 〃 |
| ワードマーク | 幅 160px | 点が丸い版に切り替える |
| ワードマーク（点が丸い版） | 幅 64px | ― |
| アプリ内アイコン | 16px | ― |

印刷ではシンボル 10mm 以上を目安にします。
16／20／32／40px での見え方は [`preview-small-sizes.png`](preview-small-sizes.png) を参照してください。

## やってはいけないこと

縦横比を変える、輪の色や順番を変える、t の角度を変える、全体を回転させる、影・光彩・グラデーションを足す、
背景になじむ色の上に置く、シンボルとワードマークの比率や位置を変える、32px 以下で八重芯を使う、
輪郭線だけにする、点の数や間隔を変える、ワードマークを別の書体で打ち直す。

## Web サイトでの使い方

`favicon/` の中身をサイトのルートに置いて、`<head>` に次を書きます。

```html
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
```

- `favicon.ico` には 16／32／48px が入っています。どのサイズも、t の縦棒と横棒をピクセルにそろえて描いた専用の版です。
- `icon-192.png`・`icon-512.png` は PWA 用です。シンボルを中央の円の内側に収めてあるので、maskable としても使えます。

## アプリ内アイコン

- `svg/app/` のアイコンは、色を `currentColor` で指定しています。そのままインラインで置けば、周りの文字色に合わせて変わります。
- 24px グリッド・線幅 2px・丸い線端で描いています。16px と 20px でもそのまま使えます。
- 閲覧（閉じた玉）と編集（輪が開く）の 2 状態です。どちらにも t が入っているので、ラジオボタンには見えません。

## OGP 画像

```sh
python3 ogp/make_ogp.py "ページのタイトル" -s "tajushin ドキュメント" -o ogp.png
```

- タイトルは自動で折り返します。最大 3 行で、入らなければ文字を縮め、それでも入らなければ末尾を「…」で省略します。
- 必要なもの：`rsvg-convert`（Debian では `librsvg2-bin`）と、書体 IBM Plex Sans JP。
- Inkscape では `ogp/tajushin-ogp-template.svg` の文字を直接書き換えられます。Windows 版の Inkscape で開くときは、Windows 側にも IBM Plex Sans JP を入れてください。
- Canva では `ogp/tajushin-ogp-background.png` を背景にして、文字を重ねます。

## 元データと書き出し

- `source/` が編集用の元データです（Inkscape のレイヤー付き SVG。線のまま）。
  - レイヤーの id が役割を表します。たとえば `ring-uchi`・`ring-soto`・`ring-oya`（内側の芯・外側の芯・親星）、`hi`（火）、`moji`（文字）です。
  - 色は書き出すときに差し替えるので、id は変えないでください。
- `svg/`・`png/`・`favicon/`・`ogp/`・`guide/` は、すべて `source/` から書き出したものです。

```sh
python3 tools/export.py        # source/ から全部を書き出し直す
python3 tools/make_source.py   # source/ を図形定義（tools/marks.py）から作る。既存のファイルは上書きしない（--force で上書き）
```

- 書き出しには、Inkscape 1.4（線のアウトライン化に使う）、`rsvg-convert`、ImageMagick（`magick`）、IBM Plex Sans JP が必要です。
- Inkscape は、WSL から Windows 版（`C:\Program Files\Inkscape`）を使います。ほかの場所にあるときは、環境変数 `INKSCAPE` で指定します。
- ロックアップ（横組み・縦組み）は、書き出すときにシンボルとワードマークの元データから組み立てます。比率と間隔は `tools/marks.py` の `LOCK_*`・`STACK_*` で決まっています。
