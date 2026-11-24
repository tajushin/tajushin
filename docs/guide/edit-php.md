# PHP のサーバで使う（edit.php）

PHP が動くレンタルサーバで、静的なサイトの一部を編集できるようにする例。`edit.php` を 1 つ置くと、
ログインの画面・編集画面・保存の API になる。保存するときにブラウザで描いた HTML を、サーバの断片のファイル
（`content/home.html`）に書き出し、公開ページはそれを読み込むだけにする。Node も、バンドラも、データベースも要らない。

公開ページが読むのは書き出した HTML と `tajushin-client.min.js`（約 3 kB）だけで、検索エンジンにも本文がそのまま見える。

::: tip 先に動かして見る
例はリポジトリの `examples/edit-php/` にある。リポジトリで `npm run build` すると、配布物と一緒に `dist/edit-php/` に出る。

```sh
php -S localhost:8000 -t dist/edit-php/public
```

`http://localhost:8000/edit.php` を開くと、編集する人を足す画面が出る（[編集する人を足す](#編集する人を足す)）。
:::

## 必要なもの

| もの | 内容 |
| --- | --- |
| PHP | 8.3 以上。拡張は標準のものだけを使う（mbstring・fileinfo が無くても動く） |
| 書き込めるフォルダ | 保存した内容（`data/`）・書き出す断片（`public/content/`）・画像（`public/media/`）。PHP が書き込めるようにする |
| HTTPS | パスワードと編集の内容を送るので、HTTPS で開く（`localhost` のほかで HTTP のまま開くと、画面に注意が出る） |
| 配布物 | `public/tajushin/0.1.0/` に置く（[インストール](/guide/installation#_2-サイトに置く)） |

## 置くもの

```
config.php          設定（編集する人・編集できるページ・置き場所）。公開ディレクトリの外
data/               保存した内容（JSON）・保存の記録・ログインの失敗の記録。公開ディレクトリの外（edit.php が作る）
public/             公開ディレクトリ（レンタルサーバの public_html など）
  index.php         公開ページの例。書き出した断片を #content に読み込む
  edit.php          ログイン・編集画面・保存の API
  editor.js         編集画面。edit.php の API を保存先にして mountEditor を開く
  site.js           ページの型（Definition）と描き方（Renderer）。編集画面とプレビューが読む
  page.js           公開ページの動き（表示条件・開閉）と、プレビューのときの Preview Agent
  tajushin-head.html  import map と tajushin.css。index.php と edit.php が head に入れる
  site.css          サイトの CSS
  content/          書き出した断片（edit.php が作る）
  media/            画像（edit.php が作る）
  tajushin/0.1.0/   配布物
```

保存した内容（JSON）と設定は、公開ディレクトリの外に置く。Web サーバの種類に関わらず、ブラウザから読めない。
`edit.php` は、自分のフォルダの 1 つ上にある `config.php` を読む（置き場所を変えたら、`edit.php` の `EDIT_CONFIG` を直す）。

::: details 公開ディレクトリの外に置けないとき（Apache）
`config.php` と `data/` を公開ディレクトリに置くしかないなら、それぞれの場所の `.htaccess` で読ませないようにする。
Apache の `.htaccess` が効くサーバでだけ守れる（nginx や `php -S` では読めてしまう）。

```apache
# data/.htaccess（中のファイルを、どれもブラウザから読ませない）
Require all denied
```

```apache
# config.php と同じフォルダの .htaccess
<Files "config.php">
  Require all denied
</Files>
```

`config.php` は PHP として動くので、開かれても中身は出ないが、ほかの拡張子で写したもの（`config.php.bak` など）を置かない。
:::

## 編集する人を足す

`config.php` の `users` に、ID とパスワードのハッシュを書く。1 人もいないうちに `edit.php` を開くと、ID とパスワードから
その行を作る画面が出る（その画面では保存しない）。出た行を `users` に足すと、ログインの画面になる。

```php
'users' => [
    'hanako' => '$2y$12$……',
],
```

シェルが使えるなら、`php -r 'echo password_hash("パスワード", PASSWORD_DEFAULT), "\n";'` でも作れる。
パスワードは 12 文字以上にする。編集する人を外すときは、その行を消す。

## 編集できるページを足す

`config.php` の `pages` に、ページの ID と、書き出す断片・プレビューの URL を書く。ここに無いページは、読むことも書くこともできない。

```php
'pages' => [
    'home' => [
        'label' => 'トップページ',
        'fragment' => __DIR__ . '/public/content/home.html',
        'preview' => '/index.php?tajushin=preview',
    ],
    'access' => [
        'label' => 'アクセス',
        'fragment' => __DIR__ . '/public/content/access.html',
        'preview' => '/access.php?tajushin=preview',
    ],
],
```

公開ページは、断片を読み込む場所を `#content` にし、`page.js` を読む（`index.php` と同じ形）。
`?tajushin=preview` を付けて開かれると、`page.js` が Preview Agent を起動し、編集中の内容を `#content` に描く
（[プレビューの方式: ページ全体](/preview/page)）。

<<< @/../examples/edit-php/public/index.php

::: warning 断片は include ではなく readfile で読む
`include` は、読み込んだファイルの中の `<?php` を PHP として動かす。断片は編集した内容から作るので、`readfile` で
そのまま出す。
:::

## 保存の流れ

1. 編集画面で「保存」を押すと、`editor.js` の Storage が、公開モードで描いた HTML（`renderPublished`）を作る。
   表示条件は評価せず、条件のあるブロックは `<template>` に入る（公開ページの `page.js` が評価する）。
2. 画像は先に `edit.php?api=asset` に送る。公開パスは編集する人が指定でき、空欄なら中身の SHA-256 で決まる（`naming: "either"`）。
3. ページの内容（JSON）と HTML を `edit.php?api=save` に送る。`edit.php` は、保存してある版（`revision`）と送られてきた
   `baseRevision` を比べ、違えば保存せずに、保存してある内容を返す（ほかの人が先に保存した）。
4. 合えば、断片 → JSON の順に書き、保存の記録（`data/save-log.jsonl`）に、誰がいつ保存したかを足す。

<<< @/../examples/edit-php/public/editor.js

<<< @/../examples/edit-php/public/page.js

::: details edit.php の全体
<<< @/../examples/edit-php/public/edit.php
:::

## 守っていること

- **ログイン。** 編集する人ごとの ID とパスワード（`password_hash` のハッシュ）。ログインするとセッションを作り直す
  （セッション固定を防ぐ）。しばらく操作しなければ、ログインし直す（`session_idle`）。同じ IP アドレスからのログインの失敗が
  続いたら、しばらく受け付けない（`login_max_failures`・`login_lock_seconds`）。
- **CSRF。** 書き換える要求（保存・画像・ログイン・ログアウト）は、セッションのトークンを確かめ、`Origin`・`Sec-Fetch-Site` で
  ほかのサイトからの要求を断る。Cookie は `SameSite=Strict`・`HttpOnly` で、HTTPS では `Secure` も付ける。
- **書き込める先。** 書き込むのは、`pages` に書いたページの JSON と断片、`media_dir` の中の画像だけ。ページの ID は英小文字・数字・
  `-` に、画像の公開パスは英数字と `.` `_` `-` の名前（`.` で始めない）と画像の拡張子に限る。
- **画像。** 中身の先頭のバイトで種類（PNG・JPEG・GIF・WebP・AVIF）を確かめ、拡張子と合わなければ断る。SVG は受け付けない。
  すでに別の画像がある公開パスには置かない（上書きしない）。自動で決めた公開パスは、中身のハッシュと合うものだけを受け付ける。
- **編集画面。** ほかのサイトの iframe に入れさせない（`X-Frame-Options`・`frame-ancestors`）。

## 守っていないこと

- **送られてきた HTML は検査しない。** HTML の安全は、ブラウザの tajushin の Renderer（リッチテキストのサニタイズなど）に任せている
  （[保存するときに描く](/guide/publish#保存するときに描く)）。保存の API を呼べるのはログインした人だけなので、
  編集する人を信頼できるときだけ使う。
- **編集する人の役割は分けない。** ログインした人は、`pages` のどのページも直せる。
- **下書き・承認・版の履歴・予約公開は無い。** 保存するとすぐ公開ページに出る。前の版には戻せない（保存の記録に残るのは、
  誰がいつ保存したかだけ）。

これらが要るなら、`edit.php` を直して使う（ただの PHP なので、サイトに合わせて書き換えてよい）か、
内容の管理を持つ仕組み（今後、別のリポジトリの CMS で扱う予定）を使う。保存した内容は tajushin の `RootSnapshot` の JSON のままなので、
同じ形を読むものに移せる。

## tajushin の版を上げるとき

1. 新しい版の配布物を `public/tajushin/<版>/` に置き、`tajushin-head.html` の URL をそこに向け直す。
2. 同じ系列（0.1.x）の中なら、書き出してある断片はそのまま表示できる（[版と互換性](/guide/compatibility#html)）。
   壊す版（0.x では minor を上げた版）でリリースノートに書き出し直しが要るとあれば、各ページを開いて保存し直す。
3. 保存した内容の形（`format`）が変わる版では、`edit.php` の `SNAPSHOT_FORMAT` も直す。

編集画面とプレビューは同じ版の配布物を読む（どちらも `tajushin-head.html` を使う）ので、そろえる手間は無い。
